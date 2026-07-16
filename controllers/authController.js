const bcrypt = require('bcryptjs');
const admin = require('../config/firebase');
const User = require('../models/User');

/**
 * @route   POST /api/auth/signup
 * @desc    Register a new user in Firebase Auth and MongoDB (Validates domain MX records first)
 * @access  Public
 */
const signup = async (req, res) => {
  try {
    const { name, email, password } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Please provide all required fields' });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Check syntax
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(normalizedEmail)) {
      return res.status(400).json({ message: 'Invalid email format' });
    }

    // Check if email already exists in MongoDB profile
    const mongoUser = await User.findOne({ email: normalizedEmail });
    if (mongoUser) {
      return res.status(400).json({ message: 'User already exists with this email' });
    }

    // Check if email already exists in Firebase Auth
    if (admin.getApps().length > 0) {
      try {
        const firebaseUser = await admin.auth().getUserByEmail(normalizedEmail);
        if (firebaseUser) {
          return res.status(400).json({ message: 'User already exists with this email' });
        }
      } catch (fbErr) {
        if (fbErr.code !== 'auth/user-not-found') {
          throw fbErr;
        }
      }
    }

    // Perform DNS MX record lookup to prevent typos/fake email registration
    const dns = require('dns').promises;
    const domain = normalizedEmail.split('@')[1];
    try {
      const mxRecords = await dns.resolveMx(domain);
      if (!mxRecords || mxRecords.length === 0) {
        return res.status(400).json({ message: 'Email domain is invalid or does not exist' });
      }
    } catch (dnsErr) {
      console.warn(`[Signup] DNS MX lookup failed for ${domain}:`, dnsErr.message);
      return res.status(400).json({ message: 'Email domain does not exist or has no active mail servers' });
    }

    let firebaseUid;
    let customToken;

    if (admin.getApps().length > 0) {
      try {
        // Create user in Firebase Auth
        const userRecord = await admin.auth().createUser({
          email: normalizedEmail,
          password: password,
          displayName: name,
        });
        firebaseUid = userRecord.uid;

        // Generate Custom Token for client SDK login
        customToken = await admin.auth().createCustomToken(firebaseUid);
      } catch (fbCreateErr) {
        console.error('Firebase User Creation Error:', fbCreateErr);
        return res.status(400).json({ message: fbCreateErr.message || 'Failed to create user in Firebase Auth' });
      }
    } else {
      // Mock mode: encode name and email in the custom token
      firebaseUid = normalizedEmail.split('@')[0];
      customToken = `mock_${firebaseUid}_${encodeURIComponent(name)}_${encodeURIComponent(normalizedEmail)}`;
    }


    // Create profile document in MongoDB
    const user = await User.create({
      name,
      email: normalizedEmail,
      firebase_uid: firebaseUid,
      isActive: true,
    });

    res.status(201).json({
      message: 'Account created successfully',
      _id: user._id,
      name: user.name,
      email: user.email,
      firebase_token: customToken,
    });
  } catch (error) {
    console.error('Signup Error:', error);
    res.status(500).json({ message: 'Server error during signup' });
  }
};

/**
 * @route   GET /api/auth/profile
 * @desc    Get user profile
 * @access  Private
 */
const getProfile = async (req, res) => {
  try {
    res.json(req.user);
  } catch (error) {
    console.error('Profile Error:', error);
    res.status(500).json({ message: 'Server error fetching profile' });
  }
};

/**
 * @route   PUT /api/auth/settings
 * @desc    Update user settings
 * @access  Private
 */
const updateSettings = async (req, res) => {
  try {
    const { fcm_token, notification_enabled, price_drop_alerts_enabled } = req.body;

    const user = await User.findById(req.user.id);

    if (user) {
      if (fcm_token !== undefined) {
        user.fcm_token = fcm_token;
      }
      if (notification_enabled !== undefined) {
        user.notification_enabled = notification_enabled;
      }
      if (price_drop_alerts_enabled !== undefined) {
        user.price_drop_alerts_enabled = price_drop_alerts_enabled;
      }

      const updatedUser = await user.save();

      res.json({
        _id: updatedUser.id,
        name: updatedUser.name,
        email: updatedUser.email,
        fcm_token: updatedUser.fcm_token,
        notification_enabled: updatedUser.notification_enabled,
        price_drop_alerts_enabled: updatedUser.price_drop_alerts_enabled,
      });
    } else {
      res.status(404).json({ message: 'User not found' });
    }
  } catch (error) {
    console.error('Settings Update Error:', error);
    res.status(500).json({ message: 'Server error updating settings' });
  }
};

/**
 * @route   POST /api/auth/google
 * @desc    Authenticate with Google (Bypasses verification)
 * @access  Public
 */
const googleSignIn = async (req, res) => {
  try {
    const { idToken, isSignUp } = req.body;

    if (!idToken) {
      return res.status(400).json({ message: 'No Google ID Token provided' });
    }

    const isSignUpActive = isSignUp === true || isSignUp === 'true';

    // Handle Mock/Offline Google token during development
    if (idToken.startsWith('mock_google_')) {
      const parts = idToken.split('_');
      // Format: mock_google_${name}_${email}_${uid}
      const name = parts[2] ? decodeURIComponent(parts[2]) : 'Mock Google User';
      const email = parts[3] ? decodeURIComponent(parts[3]) : 'mockgoogle@example.com';
      const uid = parts[4] || `google_${Date.now()}`;

      const normalizedEmail = email.trim().toLowerCase();

      // Check if user already exists
      let user = await User.findOne({ email: normalizedEmail });

      if (!user) {
        if (!isSignUpActive) {
          return res.status(404).json({ message: 'No account found with this Google email. Please Sign Up first.' });
        }
        // Create user profile in MongoDB
        user = await User.create({
          name: name,
          email: normalizedEmail,
          firebase_uid: uid,
          isActive: true,
        });
      } else if (!user.firebase_uid) {
        // Sync firebase_uid if missing
        user.firebase_uid = uid;
        await user.save();
      }

      // Generate a mock Custom Token
      const customToken = `mock_${uid}_${encodeURIComponent(name)}_${encodeURIComponent(normalizedEmail)}`;

      return res.json({
        _id: user._id,
        name: user.name,
        email: user.email,
        firebase_token: customToken,
      });
    }

    if (admin.getApps().length === 0) {
      return res.status(400).json({ message: 'Google sign in not supported in mock mode' });
    }

    // Verify token using firebase-admin SDK
    const decodedToken = await admin.auth().verifyIdToken(idToken);
    const { email, name, uid } = decodedToken;

    const normalizedEmail = email.trim().toLowerCase();

    // Check if user already exists
    let user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      if (!isSignUpActive) {
        return res.status(404).json({ message: 'No account found with this Google email. Please Sign Up first.' });
      }
      // Create user profile in MongoDB
      user = await User.create({
        name: name || email.split('@')[0],
        email: normalizedEmail,
        firebase_uid: uid,
        isActive: true,
      });
    } else if (!user.firebase_uid) {
      // Sync firebase_uid if missing
      user.firebase_uid = uid;
      await user.save();
    }

    // Generate Custom Token for client SDK login
    const customToken = await admin.auth().createCustomToken(uid);

    res.json({
      _id: user._id,
      name: user.name,
      email: user.email,
      firebase_token: customToken,
    });
  } catch (error) {
    console.error('Google Sign-In Error:', error);
    res.status(401).json({ message: 'Invalid Google authentication' });
  }
};

const login = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({ message: 'Please provide email' });
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Check if user exists in MongoDB profile
    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(401).json({ message: "Invalid credentials. If you don't have an account? Please Sign Up." });
    }

    if (!user.isActive) {
      return res.status(401).json({ message: 'Not authorized, account is inactive' });
    }

    // In mock/offline mode, return a custom mock token
    if (admin.getApps().length === 0) {
      const mockToken = `mock_${user.firebase_uid || normalizedEmail.split('@')[0]}_${encodeURIComponent(user.name)}_${encodeURIComponent(normalizedEmail)}`;
      return res.json({
        message: 'Login successful (mock mode)',
        firebase_token: mockToken,
        _id: user._id,
        name: user.name,
        email: user.email,
      });
    }

    res.json({ message: 'User verified in database', exists: true });
  } catch (error) {
    console.error('Login Error:', error);
    res.status(500).json({ message: 'Server error during login' });
  }
};

module.exports = {
  signup,
  login,
  getProfile,
  updateSettings,
  googleSignIn,
};
