const Product = require('../models/Product');
const Wishlist = require('../models/Wishlist');
const Notification = require('../models/Notification');
const User = require('../models/User');
const notificationService = require('../services/notificationService');
const normalizeUrl = require('../utils/normalizeUrl');

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Basic URL format validation (no DNS lookup / no SSRF concern since
 * the backend no longer fetches external URLs — the client does).
 */
function validateUrlFormat(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    if (!['http:', 'https:'].includes(parsed.protocol)) {
      throw new Error('Only HTTP(S) product URLs are supported');
    }
    return parsed.toString();
  } catch {
    throw new Error('Invalid product URL');
  }
}

/**
 * Handles price-change logic: updates product fields, notifies users.
 * Shared by both the scheduler and the client-reported price update endpoint.
 */
const handlePriceChange = async (product, oldPrice, newPrice) => {
  const price_change_amount = newPrice - oldPrice;
  const price_change_percent = (Math.abs(price_change_amount) / oldPrice) * 100;
  let price_direction = 'SAME';

  if (newPrice < oldPrice) price_direction = 'DOWN';
  else if (newPrice > oldPrice) price_direction = 'UP';

  product.last_price = oldPrice;
  product.current_price = newPrice;
  product.price_change_amount = price_change_amount;
  product.price_change_percent = price_change_percent;
  product.price_direction = price_direction;
  product.last_checked = new Date();

  if (newPrice < product.lowest_price) product.lowest_price = newPrice;
  if (newPrice > product.highest_price) product.highest_price = newPrice;

  product.refresh_level = 'HOT';
  product.stable_days = 0;
  product.last_price_change_date = new Date();

  await product.save();

  // Notify users if price went down
  if (price_direction === 'DOWN') {
    const wishlists = await Wishlist.find({ product_id: product._id }).populate('user_id');

    for (const item of wishlists) {
      const user = item.user_id;

      await Notification.create({
        user_id: user._id,
        product_id: product._id,
        title: 'Price Drop Alert! 🚨',
        message: `${product.name} has dropped to ₹${newPrice}!`,
        type: 'PRICE_DROP',
      });

      if (user.notification_enabled && user.fcm_token) {
        await notificationService.sendPushNotification(
          user.fcm_token,
          'Price Drop Alert! 🚨',
          `${product.name} is now ₹${newPrice} (was ₹${oldPrice}). Grab the deal!`,
          { productId: product._id.toString() }
        );
      }
    }
  }
};

// ─── Controllers ──────────────────────────────────────────────────────────────

/**
 * @route   POST /api/products
 * @desc    Add a product to the DB and the user's wishlist.
 *          Accepts pre-scraped data from the frontend (preferred) so the backend
 *          doesn't need to scrape anything. If only a URL is provided and the
 *          product already exists in the DB, that cached record is used.
 * @access  Private
 *
 * Body (when frontend scraping succeeded):
 *   { url, name, current_price, image, category, brand }
 *
 * Body (fallback — product already in DB or frontend scrape failed):
 *   { url }
 */
const addProduct = async (req, res) => {
  try {
    const { url, name, current_price, image, category, brand } = req.body;

    if (!url) {
      return res.status(400).json({ message: 'Product URL is required' });
    }

    // Basic URL format check
    let validatedUrl;
    try {
      validatedUrl = validateUrlFormat(url);
    } catch (validationError) {
      return res.status(400).json({ message: validationError.message });
    }

    const normalizedUrl = normalizeUrl(validatedUrl);

    // Check if the product already exists globally (shared across users)
    let product = await Product.findOne({ original_url: normalizedUrl });

    if (!product) {
      // Product is new — we need name + price to create it
      if (!name || !current_price || current_price <= 0) {
        return res.status(422).json({
          message:
            'Could not fetch product data. Please make sure the URL is correct and try again.',
        });
      }

      console.log(`[AddProduct] Creating new product from client-provided data: ${normalizedUrl}`);

      product = await Product.create({
        original_url: normalizedUrl,
        name: String(name).trim(),
        image: image || '',
        category: category || 'General',
        current_price: Number(current_price),
        lowest_price: Number(current_price),
        highest_price: Number(current_price),
      });
    } else {
      console.log(`[AddProduct] Product already exists in DB. Reusing: ${normalizedUrl}`);
    }

    // Add to the user's wishlist
    try {
      const wishlistEntry = await Wishlist.create({
        user_id: req.user.id,
        product_id: product._id,
        price_when_added: product.current_price,
      });

      res.status(201).json({
        message: 'Product added to wishlist successfully',
        product,
        wishlist_entry: wishlistEntry,
      });
    } catch (wishlistError) {
      if (wishlistError.code === 11000) {
        return res.status(400).json({ message: 'Product is already in your wishlist', product });
      }
      throw wishlistError;
    }
  } catch (error) {
    console.error('Add Product Error:', error);
    res.status(500).json({ message: 'Server error while adding product' });
  }
};

/**
 * @route   GET /api/wishlist
 * @desc    Get user's wishlist
 * @access  Private
 */
const getWishlist = async (req, res) => {
  try {
    const wishlist = await Wishlist.find({ user_id: req.user.id })
      .populate('product_id')
      .sort({ added_at: -1 });

    const formattedWishlist = wishlist.map((item) => ({
      wishlist_id: item._id,
      price_when_added: item.price_when_added,
      added_at: item.added_at,
      product: item.product_id,
    }));

    res.json(formattedWishlist);
  } catch (error) {
    console.error('Get Wishlist Error:', error);
    res.status(500).json({ message: 'Server error while fetching wishlist' });
  }
};

/**
 * @route   DELETE /api/wishlist/:productId
 * @desc    Remove product from wishlist
 * @access  Private
 */
const removeFromWishlist = async (req, res) => {
  try {
    const { productId } = req.params;

    const deletedItem = await Wishlist.findOneAndDelete({
      user_id: req.user.id,
      product_id: productId,
    });

    if (deletedItem) {
      const remainingCount = await Wishlist.countDocuments({ product_id: productId });
      if (remainingCount === 0) {
        await Product.findByIdAndDelete(productId);
      }
      res.json({ message: 'Product removed from wishlist successfully' });
    } else {
      res.status(404).json({ message: 'Product not found in your wishlist' });
    }
  } catch (error) {
    console.error('Remove Wishlist Error:', error);
    res.status(500).json({ message: 'Server error while removing from wishlist' });
  }
};

/**
 * @route   GET /api/products/:productId/deal
 * @desc    Get original URL for a product
 * @access  Private
 */
const getProductDeal = async (req, res) => {
  try {
    const { productId } = req.params;
    const product = await Product.findById(productId).select('original_url');
    if (product) {
      res.json({ original_url: product.original_url });
    } else {
      res.status(404).json({ message: 'Product not found' });
    }
  } catch (error) {
    console.error('Get Deal Error:', error);
    res.status(500).json({ message: 'Server error while fetching product deal' });
  }
};

/**
 * @route   GET /api/products/:productId/share
 * @desc    Get shareable text for a product
 * @access  Private
 */
const getProductShare = async (req, res) => {
  try {
    const { productId } = req.params;
    const product = await Product.findById(productId).select('original_url');
    if (product) {
      res.json({ message: 'Check out this product!\n' + product.original_url });
    } else {
      res.status(404).json({ message: 'Product not found' });
    }
  } catch (error) {
    console.error('Share Error:', error);
    res.status(500).json({ message: 'Server error while sharing product' });
  }
};

/**
 * @route   PUT /api/products/:productId/price
 * @desc    Accept a client-reported price update for a product.
 *          The frontend fetches the product page on the user's IP and reports
 *          the fresh price here. The backend then handles price-drop detection
 *          and push notifications.
 * @access  Private
 *
 * Body: { price: number }
 */
const updateProductPrice = async (req, res) => {
  try {
    const { productId } = req.params;
    const { price } = req.body;

    if (!price || isNaN(Number(price)) || Number(price) <= 0) {
      return res.status(400).json({ message: 'A valid price is required' });
    }

    const newPrice = Number(price);
    const product = await Product.findById(productId);

    if (!product) {
      return res.status(404).json({ message: 'Product not found' });
    }

    const oldPrice = product.current_price;

    if (newPrice !== oldPrice) {
      // Price changed — run full update + notification logic
      await handlePriceChange(product, oldPrice, newPrice);
      console.log(`[UpdatePrice] "${product.name}": ₹${oldPrice} → ₹${newPrice}`);
    } else {
      // Price unchanged — just update last_checked and stability metrics
      product.last_checked = new Date();

      const priceChangeAnchor = product.last_price_change_date || product.createdAt;
      const hoursSinceLastChange =
        (new Date() - new Date(priceChangeAnchor)) / (1000 * 60 * 60);
      product.stable_days = Math.floor(hoursSinceLastChange / 24);

      if (product.stable_days >= 30) product.refresh_level = 'ARCHIVED';
      else if (product.stable_days >= 14) product.refresh_level = 'VERY_STABLE';
      else if (product.stable_days >= 1) product.refresh_level = 'STABLE';
      else if (hoursSinceLastChange >= 2) product.refresh_level = 'NORMAL';

      await product.save();
    }

    res.json({ message: 'Price updated successfully', current_price: product.current_price });
  } catch (error) {
    console.error('Update Price Error:', error);
    res.status(500).json({ message: 'Server error while updating price' });
  }
};

module.exports = {
  addProduct,
  getWishlist,
  removeFromWishlist,
  getProductDeal,
  getProductShare,
  updateProductPrice,
};

