const AppError = require('./AppError');
const { ERROR_CODES } = require('./errorCodes');

class DatabaseError extends AppError {
  constructor(message = 'Database operation failed', originalError = null) {
    super(message, 500, ERROR_CODES.DATABASE_ERROR, true);
    this.originalError = originalError;
  }

  toJSON() {
    const json = super.toJSON();
    if (process.env.NODE_ENV === 'development' && this.originalError) {
      json.originalError = {
        message: this.originalError.message,
        name: this.originalError.name,
        code: this.originalError.code
      };
    }
    return json;
  }
}

module.exports = DatabaseError;

