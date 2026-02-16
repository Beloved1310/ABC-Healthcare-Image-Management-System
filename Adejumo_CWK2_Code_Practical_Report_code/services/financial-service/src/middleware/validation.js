const { validationResult } = require('express-validator');
const { ValidationError } = require('@ims/shared').errors;

/**
 * Validation Error Handler Middleware
 * Formats validation errors for consistent API responses
 */
const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  
  if (!errors.isEmpty()) {
    const formattedErrors = {};
    errors.array().forEach(error => {
      const field = error.param || error.path || 'unknown';
      formattedErrors[field] = error.msg;
    });

    const validationError = new ValidationError('Validation failed', formattedErrors);
    return next(validationError);
  }
  
  next();
};

module.exports = {
  handleValidationErrors
};

