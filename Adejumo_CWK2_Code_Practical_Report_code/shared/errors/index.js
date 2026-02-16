const AppError = require('./AppError');
const ValidationError = require('./ValidationError');
const NotFoundError = require('./NotFoundError');
const UnauthorizedError = require('./UnauthorizedError');
const ForbiddenError = require('./ForbiddenError');
const ConflictError = require('./ConflictError');
const DatabaseError = require('./DatabaseError');
const BadRequestError = require('./BadRequestError');
const { ERROR_CODES, getErrorCodeFromStatus } = require('./errorCodes');

module.exports = {
  AppError,
  ValidationError,
  NotFoundError,
  UnauthorizedError,
  ForbiddenError,
  ConflictError,
  DatabaseError,
  BadRequestError,
  ERROR_CODES,
  getErrorCodeFromStatus
};

