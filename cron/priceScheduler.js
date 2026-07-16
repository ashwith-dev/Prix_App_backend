const cron = require('node-cron');
const Product = require('../models/Product');

/**
 * Hourly maintenance job.
 *
 * Since price fetching has moved to the client (user's device IP), the backend
 * scheduler no longer needs to scrape anything. It only runs maintenance:
 * - Downgrades refresh_level for products that haven't been checked recently
 * - Marks products as ARCHIVED if they've been stable for a long time
 *
 * Actual price updates come in via PUT /api/products/:productId/price
 * reported by each user's app.
 */
const maintenanceJob = async () => {
  console.log('[Scheduler] Running hourly maintenance cycle...');
  try {
    const products = await Product.find({ availability: 'IN_STOCK' });
    let updated = 0;

    for (const product of products) {
      const priceChangeAnchor = product.last_price_change_date || product.createdAt;
      const hoursSinceLastChange =
        (new Date() - new Date(priceChangeAnchor)) / (1000 * 60 * 60);
      const stableDays = Math.floor(hoursSinceLastChange / 24);

      let newRefreshLevel = product.refresh_level;

      if (stableDays >= 30) newRefreshLevel = 'ARCHIVED';
      else if (stableDays >= 14) newRefreshLevel = 'VERY_STABLE';
      else if (stableDays >= 1) newRefreshLevel = 'STABLE';
      else if (hoursSinceLastChange >= 2) newRefreshLevel = 'NORMAL';

      if (newRefreshLevel !== product.refresh_level || product.stable_days !== stableDays) {
        product.refresh_level = newRefreshLevel;
        product.stable_days = stableDays;
        await product.save();
        updated++;
      }
    }

    console.log(`[Scheduler] Maintenance complete. Updated stability for ${updated} products.`);
  } catch (error) {
    console.error('[Scheduler] Maintenance Error:', error);
  }
};

// Initialize the cron scheduler — runs every 1 hour
const initScheduler = () => {
  console.log('Initializing Hourly Maintenance Scheduler (Cron)...');
  cron.schedule('0 * * * *', maintenanceJob);
};

module.exports = {
  initScheduler,
  maintenanceJob, // exported for manual testing
};


