const mongoose = require('mongoose');
const runEmailMigration = require('../utils/migration');

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGODB_URI);
    console.log(`MongoDB Connected: ${conn.connection.host}`);
    
    // Run email migration to normalize and deduplicate users dynamically on startup
    console.log('Running startup database migrations...');
    await runEmailMigration();
  } catch (error) {
    console.error(`Error connecting to MongoDB: ${error.message}`);
    process.exit(1);
  }
};

module.exports = connectDB;
