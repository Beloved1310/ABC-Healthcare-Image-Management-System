const logger = require('@ims/shared').utils.logger;
const { AppError, ERROR_CODES } = require('@ims/shared').errors;

const asyncHandler = (fn) => {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

const errorHandler = (err, req, res, next) => {
  // Check if request was aborted (client disconnected)
  const isRequestAborted = err.message === 'request aborted' || 
                           err.message === 'socket hang up' ||
                           err.code === 'ECONNRESET';

  // Categorize errors
  const isValidationError = err.name === 'ValidationError' || err.statusCode === 400;
  const isClientError = err.statusCode >= 400 && err.statusCode < 500;
  const isUnauthorizedError = err.statusCode === 401 || err.errorCode === 'UNAUTHORIZED';
  const isOperationalError = err.isOperational === true;

  // Log errors appropriately based on severity
  // Validation errors, client errors, and unauthorized errors are expected and shouldn't be logged as errors
  if (isRequestAborted) {
    // Client disconnections are normal - log at debug level
    logger.debug(`Request aborted: ${req.method} ${req.path}`, {
      ip: req.ip
    });
  } else if (isUnauthorizedError) {
    // Unauthorized errors are very common (missing/invalid tokens) - log at debug level
    // These are expected when users haven't authenticated yet
    logger.debug(`Unauthorized: ${err.message}`, {
      path: req.path,
      method: req.method,
      ip: req.ip,
      statusCode: err.statusCode,
      errorCode: err.errorCode
    });
  } else if (isValidationError || (isClientError && isOperationalError)) {
    // Log validation/operational errors at info level (not error)
    // These are expected business logic errors, not system failures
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

  // For aborted requests, try to send 499 if headers not sent
  if (isRequestAborted && !res.headersSent) {
    return res.status(499).json({
      success: false,
      error: {
        message: 'Client closed request',
        errorCode: 'CLIENT_CLOSED_REQUEST',
        statusCode: 499
      }
    });
  }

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
