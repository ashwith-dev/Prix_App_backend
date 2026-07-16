require('dotenv').config();
const mongoose = require('mongoose');

async function fixIndex() {
  try {
    console.log('Connecting to MongoDB...');
    await mongoose.connect(process.env.MONGODB_URI);
    
    console.log('Connected. Accessing Notifications collection...');
    const db = mongoose.connection.db;
    const collection = db.collection('notifications');
    
    // Check if the old index exists
    const indexes = await collection.indexes();
    const ttlIndex = indexes.find(i => i.key.createdAt === 1 && i.name !== '_id_');

    if (ttlIndex) {
      console.log(`Found existing TTL index: ${ttlIndex.name}. Dropping it...`);
      await collection.dropIndex(ttlIndex.name);
      console.log('Successfully dropped old TTL index.');
      console.log('The new 1-day TTL index will be automatically created next time you start the server!');
    } else {
      console.log('No existing TTL index found on createdAt. You are good to go!');
    }

  } catch (error) {
    console.error('Error fixing index:', error);
  } finally {
    await mongoose.disconnect();
    console.log('Disconnected.');
  }
}

fixIndex();
