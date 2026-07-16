const mongoose = require('mongoose');

const UserSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: false,
    },
    firebase_uid: {
      type: String,
      unique: true,
      sparse: true,
    },
    notification_enabled: {
      type: Boolean,
      required: false,
      default: null,
    },
    price_drop_alerts_enabled: {
      type: Boolean,
      required: false,
      default: null,
    },
    fcm_token: {
      type: String,
      default: null,
    },
    isActive: {
      type: Boolean,
      required: true,
      default: true,
    },
  },
  {
    timestamps: true, // Automatically manages createdAt and updatedAt
  }
);

module.exports = mongoose.model('User', UserSchema);
