const logger = require('@ims/shared').utils.logger;
const { AppError, ERROR_CODES } = require('@ims/shared').errors;

const asyncHandler = (fn) => {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

const errorHandler = (err, req, res, next) => {
  const isRequestAborted = err.message === 'request aborted' || 
                           err.code === 'ECONNRESET' ||
                           err.code === 'EPIPE' ||
                           (err.name === 'BadRequestError' && err.message?.includes('aborted'));

  if (isRequestAborted) {
    logger.debug('Request aborted by client', {
      path: req.path,
      method: req.method,
      ip: req.ip
    });
    if (!res.headersSent && !res.destroyed) {
      res.status(499).end();
    }
    return;
  }

  if (res.headersSent) {
    return next(err);
  }

  const isValidationError = err.name === 'ValidationError' || 
                           err.errorCode === 'VALIDATION_ERROR' ||
                           err.statusCode === 400;
  const isClientError = err.statusCode >= 400 && err.statusCode < 500;
  const isOperationalError = err.isOperational === true;

  if (isValidationError || (isClientError && isOperationalError)) {
    logger.info(`${err.name || 'Client Error'}: ${err.message}`, {
      path: req.path,
      method: req.method,
      ip: req.ip,
      statusCode: err.statusCode,
      errorCode: err.errorCode
    });
  } else {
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

