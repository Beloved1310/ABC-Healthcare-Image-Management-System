const AppError = require('./AppError');
const { ERROR_CODES } = require('./errorCodes');

class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required') {
    super(message, 401, ERROR_CODES.UNAUTHORIZED, true);
  }
}

module.exports = UnauthorizedError;

