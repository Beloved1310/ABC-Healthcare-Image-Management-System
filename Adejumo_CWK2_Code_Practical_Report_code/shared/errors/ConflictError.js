const AppError = require('./AppError');
const { ERROR_CODES } = require('./errorCodes');

class ConflictError extends AppError {
  constructor(message = 'Resource conflict', field = '') {
    const fullMessage = field ? `${field} already exists` : message;
    super(fullMessage, 409, ERROR_CODES.CONFLICT, true);
    this.field = field;
  }
}

module.exports = ConflictError;

