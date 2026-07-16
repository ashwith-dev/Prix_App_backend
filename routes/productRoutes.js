const express = require('express');
const router = express.Router();
const {
  addProduct,
  getWishlist,
  removeFromWishlist,
  getProductDeal,
  getProductShare,
  updateProductPrice,
} = require('../controllers/productController');
const authMiddleware = require('../middlewares/auth');
const validateObjectId = require('../middlewares/validateObjectId');

// All product & wishlist routes are protected
router.use(authMiddleware);

// Products
router.post('/products', addProduct);
router.put('/products/:productId/price', validateObjectId(['productId']), updateProductPrice);
router.get('/products/:productId/deal', validateObjectId(['productId']), getProductDeal);
router.get('/products/:productId/share', validateObjectId(['productId']), getProductShare);

// Wishlist
router.get('/wishlist', getWishlist);
router.delete('/wishlist/:productId', validateObjectId(['productId']), removeFromWishlist);

module.exports = router;
