require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../models/User');
const Wishlist = require('../models/Wishlist');
const Notification = require('../models/Notification');

async function migrate() {
  try {
    const shouldCloseConnection = mongoose.connection.readyState === 0;
    if (shouldCloseConnection) {
      console.log('Connecting to MongoDB for email migration...');
      await mongoose.connect(process.env.MONGODB_URI);
      console.log('Connected.');
    }

    // 1. Fetch all users
    const users = await User.find({});
    console.log(`Fetched ${users.length} users to process.`);

    const emailGroups = {};
    for (const user of users) {
      const normalized = user.email.trim().toLowerCase();
      if (!emailGroups[normalized]) {
        emailGroups[normalized] = [];
      }
      emailGroups[normalized].push(user);
    }

    // 2. Identify and resolve duplicates
    for (const [email, userList] of Object.entries(emailGroups)) {
      if (userList.length > 1) {
        console.log(`Found duplicate accounts for email: "${email}". Count: ${userList.length}`);
        
        // We keep the first one
        const primaryUser = userList[0];
        const secondaryUsers = userList.slice(1);

        console.log(`Primary user to KEEP: id=${primaryUser._id}, name="${primaryUser.name}", email="${primaryUser.email}"`);

        for (const secondaryUser of secondaryUsers) {
          console.log(`Duplicate user to REMOVE & MERGE: id=${secondaryUser._id}, name="${secondaryUser.name}", email="${secondaryUser.email}"`);
          
          // Re-assign wishlists
          const wishlistUpdate = await Wishlist.updateMany(
            { user_id: secondaryUser._id },
            { user_id: primaryUser._id }
          );
          console.log(`Updated ${wishlistUpdate.modifiedCount} wishlist items.`);

          // Re-assign notifications
          const notificationUpdate = await Notification.updateMany(
            { user_id: secondaryUser._id },
            { user_id: primaryUser._id }
          );
          console.log(`Updated ${notificationUpdate.modifiedCount} notifications.`);

          // Delete duplicate user
          await User.findByIdAndDelete(secondaryUser._id);
          console.log(`Deleted duplicate user account: ${secondaryUser._id}`);
        }

        // Normalize primary user's email to lowercase and trim
        primaryUser.email = email;
        await primaryUser.save();
        console.log(`Normalized primary user's email to: ${email}`);
      } else {
        // Only one user, normalize their email if not already normalized
        const singleUser = userList[0];
        const normalized = singleUser.email.trim().toLowerCase();
        if (singleUser.email !== normalized) {
          singleUser.email = normalized;
          await singleUser.save();
          console.log(`Normalized email for user "${singleUser.name}": ${normalized}`);
        }
      }
    }

    // 3. Rebuild indexes
    console.log('Rebuilding indexes to enforce uniqueness...');
    await User.syncIndexes();
    console.log('Indexes synchronized successfully.');

    console.log('Email migration complete.');
  } catch (error) {
    console.error('Migration failed:', error);
  } finally {
    const shouldCloseConnection = mongoose.connection.readyState !== 0 && require.main === module;
    if (shouldCloseConnection) {
      await mongoose.disconnect();
      console.log('Database disconnected.');
    }
  }
}

// Run the migration if executed directly
if (require.main === module) {
  migrate();
}

module.exports = migrate;
