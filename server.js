require('dotenv').config();

// Fail fast if required environment variables are missing
const requiredEnv = ['MONGODB_URI', 'JWT_SECRET'];
for (const key of requiredEnv) {
  if (!process.env[key]) {
    console.error(`Missing required environment variable: ${key}`);
    process.exit(1);
  }
}if (!process.env.RESEND_API_KEY) {
  console.warn('WARNING: RESEND_API_KEY is not set in environment. Email verification sending will fail.');
}

const express = require('express');
const cors = require('cors');

const connectDB = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const productRoutes = require('./routes/productRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const { initScheduler } = require('./cron/priceScheduler');

// Connect to MongoDB
connectDB();

const app = express();
const PORT = process.env.PORT || 5001;

const corsOptions = {
  origin: process.env.ALLOWED_ORIGINS ? process.env.ALLOWED_ORIGINS.split(',') : '*',
  credentials: true,
};
app.use(cors(corsOptions));
app.use(express.json());

// Routes
app.use('/api/auth', authRoutes);
app.use('/api', productRoutes); // Contains /products and /wishlist
app.use('/api', notificationRoutes); // Contains /notifications

// Health check routes
app.get('/health', (req, res) => {
  res.json({ status: 'ok', message: 'Prix Backend is running' });
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'Prix Backend is running' });
});

// Start Scheduler
initScheduler();

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server running on port ${PORT}`);
});
