const logger = require('@ims/shared').utils.logger;
const { AppError, ERROR_CODES } = require('@ims/shared').errors;

const asyncHandler = (fn) => {
  return (req, res, next) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
};

const errorHandler = (err, req, res, next) => {
  const isRequestAborted = err.message === 'request aborted' || 
                           err.message === 'socket hang up' ||
                           err.code === 'ECONNRESET';

  const isValidationError = err.name === 'ValidationError' || err.statusCode === 400;
  const isClientError = err.statusCode >= 400 && err.statusCode < 500;
  const isUnauthorizedError = err.statusCode === 401 || err.errorCode === 'UNAUTHORIZED';
  const isForbiddenError = err.statusCode === 403 || err.errorCode === 'FORBIDDEN' || err.name === 'ForbiddenError' || (err.message && err.message.includes('Access denied'));
  const isOperationalError = err.isOperational === true;

  if (isRequestAborted) {
    logger.debug(`Request aborted: ${req.method} ${req.path}`, {
      ip: req.ip
    });
  } else if (isUnauthorizedError || isForbiddenError) {
    let userRole = 'not-authenticated';
    let userId = 'unknown';
    
    if (req.user) {
      userId = req.user.id || req.user._id || 'unknown';
      if (req.user.role && typeof req.user.role === 'string') {
        userRole = req.user.role;
      } else if (req.user.id || req.user._id) {
        userRole = 'role-missing-in-token';
      }
    }
    
    logger.debug(`${isForbiddenError ? 'Forbidden' : 'Unauthorized'}: ${err.message}`, {
      path: req.path,
      method: req.method,
      ip: req.ip,
      statusCode: err.statusCode,
      errorCode: err.errorCode,
      userRole: userRole,
      userId: userId
    });
  } else if (isValidationError || (isClientError && isOperationalError)) {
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
