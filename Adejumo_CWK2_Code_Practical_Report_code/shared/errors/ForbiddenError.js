const AppError = require('./AppError');
const { ERROR_CODES } = require('./errorCodes');

class ForbiddenError extends AppError {
  constructor(message = 'Access denied. Insufficient permissions.') {
    super(message, 403, ERROR_CODES.FORBIDDEN, true);
  }
}

module.exports = ForbiddenError;

