const logger = require('@ims/shared').utils.logger;
const { AppError, ERROR_CODES } = require('@ims/shared').errors;

const asyncHandler = (fn) => {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

const errorHandler = (err, req, res, next) => {
  logger.error(err, {
    path: req.path,
    method: req.method,
    ip: req.ip
  });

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
