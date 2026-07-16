const mongoose = require('mongoose');

/**
 * Middleware generator that validates specified route parameter names are valid Mongo ObjectIds.
 * Returns 400 Bad Request on failure.
 * 
 * @param {string[]} [paramNames=['id', 'productId']] - Route parameter names to validate.
 * @returns {Function} - Express middleware function.
 */
const validateObjectId = (paramNames = ['id', 'productId']) => {
  return (req, res, next) => {
    for (const paramName of paramNames) {
      if (req.params[paramName] && !mongoose.Types.ObjectId.isValid(req.params[paramName])) {
        return res.status(400).json({ message: `Invalid ID format` });
      }
    }
    next();
  };
};

module.exports = validateObjectId;
