const logger = require('@ims/shared').utils.logger;
const { AppError, ERROR_CODES } = require('@ims/shared').errors;

const asyncHandler = (fn) => {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

const errorHandler = (err, req, res, next) => {
  // Categorize errors
  const isValidationError = err.name === 'ValidationError' || err.statusCode === 400;
  const isNotFoundError = err.name === 'NotFoundError' || err.statusCode === 404;
  const isForbiddenError = err.name === 'ForbiddenError' || err.statusCode === 403;
  const isUnauthorizedError = err.name === 'UnauthorizedError' || err.statusCode === 401;
  const isClientError = err.statusCode >= 400 && err.statusCode < 500;
  const isOperationalError = err.isOperational === true;

  // Log errors appropriately based on severity
  if (isNotFoundError || isForbiddenError || isUnauthorizedError) {
    // These are expected business logic errors - log at INFO level, not ERROR
    logger.info(`${err.name || 'Client Error'}: ${err.message}`, {
      path: req.path,
      method: req.method,
      ip: req.ip,
      statusCode: err.statusCode,
      errorCode: err.errorCode
    });
  } else if (isValidationError || (isClientError && isOperationalError)) {
    // Log validation/operational errors at info level (not error)
    logger.info(`${err.name || 'Client Error'}: ${err.message}`, {
      path: req.path,
      method: req.method,
      ip: req.ip,
      statusCode: err.statusCode,
      errorCode: err.errorCode
    });
  } else {
    // Log actual system errors at error level
    logger.error(err, {
      path: req.path,
      method: req.method,
      ip: req.ip
    });
  }

  const statusCode = err.statusCode || 500;
  const errorCode = err.errorCode || ERROR_CODES.INTERNAL_ERROR;
  const message = err.message || 'Internal server error';

  res.status(statusCode).json({
    success: false,
    error: {
      message,
      errorCode,
      statusCode,
      ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
    }
  });
};

const notFoundHandler = (req, res, next) => {
  const error = new AppError(
    `Route ${req.method} ${req.originalUrl} not found`,
    404,
    ERROR_CODES.NOT_FOUND,
    true
  );
  next(error);
};

module.exports = {
  asyncHandler,
  errorHandler,
  notFoundHandler
};
