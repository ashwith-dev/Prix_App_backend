const admin = require('../config/firebase');
const User = require('../models/User');

/**
 * Middleware to verify Firebase ID token and inject user into request object.
 */
const authMiddleware = async (req, res, next) => {
  if (!req.headers.authorization || !req.headers.authorization.startsWith('Bearer')) {
    return res.status(401).json({ message: 'Not authorized, no token provided' });
  }

  try {
    const token = req.headers.authorization.split(' ')[1];
    let decodedToken;

    if (admin.getApps().length > 0) {
      decodedToken = await admin.auth().verifyIdToken(token);
    } else {
      if (token && token.startsWith('mock_')) {
        const parts = token.split('_');
        const uid = parts[1];
        const name = parts[2] ? decodeURIComponent(parts[2]) : `Mock User ${uid}`;
        const email = parts[3] ? decodeURIComponent(parts[3]) : `${uid}@mock.com`;
        decodedToken = {
          uid,
          email,
          name
        };
      } else {
        throw new Error('Firebase Admin is not configured and token format is invalid for mock mode.');
      }
    }

    // Lookup user profile in MongoDB by Firebase UID
    let user = await User.findOne({ firebase_uid: decodedToken.uid });

    // If Firebase Auth succeeded but MongoDB profile doesn't exist yet
    if (!user) {
      // For mock tokens, do NOT auto-create — the user must sign up first
      if (token.startsWith('mock_')) {
        return res.status(401).json({ message: 'Not authorized, please sign up first' });
      }
      // For real Firebase-verified users, auto-create the profile on demand
      console.log(`[Auth Middleware] Creating MongoDB profile for verified Firebase user: ${decodedToken.uid}`);
      user = await User.create({
        name: decodedToken.name || decodedToken.email.split('@')[0],
        email: decodedToken.email,
        firebase_uid: decodedToken.uid,
        isActive: true,
      });
    }

    if (!user.isActive) {
      return res.status(401).json({ message: 'Not authorized, account is inactive' });
    }

    req.user = user;
    next();
  } catch (error) {
    console.error('Auth Middleware Error:', error.message);
    return res.status(401).json({ message: 'Not authorized, token failed' });
  }
};

module.exports = authMiddleware;
