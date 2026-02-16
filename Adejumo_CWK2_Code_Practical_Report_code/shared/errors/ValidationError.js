const AppError = require('./AppError');
const { ERROR_CODES } = require('./errorCodes');

class ValidationError extends AppError {
  constructor(message = 'Validation failed', errors = {}) {
    super(message, 400, ERROR_CODES.VALIDATION_ERROR, true);
    this.errors = errors;
  }

  toJSON() {
    return {
      ...super.toJSON(),
      errors: this.errors
    };
  }
}

module.exports = ValidationError;

