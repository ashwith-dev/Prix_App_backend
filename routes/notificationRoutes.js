const express = require('express');
const router = express.Router();
const { getNotifications, markAsRead, clearNotifications } = require('../controllers/notificationController');
const authMiddleware = require('../middlewares/auth');
const validateObjectId = require('../middlewares/validateObjectId');

// All notification routes are protected
router.use(authMiddleware);

router.get('/notifications', getNotifications);
router.patch('/notifications/:id/read', validateObjectId(['id']), markAsRead);
router.delete('/notifications', clearNotifications);

module.exports = router;
