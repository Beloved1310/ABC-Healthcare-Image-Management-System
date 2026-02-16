const AppError = require('./AppError');
const { ERROR_CODES } = require('./errorCodes');

class NotFoundError extends AppError {
  constructor(resource = 'Resource', identifier = '') {
    const message = identifier 
      ? `${resource} with identifier '${identifier}' not found`
      : `${resource} not found`;
    super(message, 404, ERROR_CODES.NOT_FOUND, true);
    this.resource = resource;
    this.identifier = identifier;
  }
}

module.exports = NotFoundError;

