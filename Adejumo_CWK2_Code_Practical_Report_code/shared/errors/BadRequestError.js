const AppError = require('./AppError');
const { ERROR_CODES } = require('./errorCodes');

class BadRequestError extends AppError {
  constructor(message = 'Bad request') {
    super(message, 400, ERROR_CODES.BAD_REQUEST, true);
  }
}

module.exports = BadRequestError;

