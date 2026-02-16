const jwt = require('jsonwebtoken');
const { UnauthorizedError } = require('@ims/shared').errors;

/**
 * Middleware to verify JWT token
 */
const authenticate = async (req, res, next) => {
  try {
    // Try multiple ways to get the token (header can come in different formats)
    let token = req.header('Authorization') || req.header('authorization') || req.headers.authorization;
    
    // Debug logging in development
    if (process.env.NODE_ENV === 'development' && !token) {
      const logger = require('@ims/shared').utils.logger;
      logger.debug('No Authorization header found', {
        headers: Object.keys(req.headers),
        hasAuthHeader: !!req.headers.authorization,
        path: req.path
      });
    }
    
    // Extract token from "Bearer <token>" format
    if (token && token.startsWith('Bearer ')) {
      token = token.replace('Bearer ', '');
    } else if (token && token.startsWith('bearer ')) {
      token = token.replace('bearer ', '');
    }
    
    if (!token || token === 'Bearer' || token === 'bearer') {
      throw new UnauthorizedError('No token provided, authorization denied');
    }
    
    // Use the same JWT_SECRET as auth-service
    const jwtSecret = process.env.JWT_SECRET || 'your_secret_key';
    
    // Debug logging in development
    if (process.env.NODE_ENV === 'development') {
      const logger = require('@ims/shared').utils.logger;
      logger.debug('Verifying JWT token', {
        tokenLength: token.length,
        jwtSecretSet: !!process.env.JWT_SECRET,
        path: req.path
      });
    }
    
    const decoded = jwt.verify(token, jwtSecret);
    // Attach decoded token (contains user id and role)
    // Ensure we preserve all token payload properties and support both id and _id
    // Also store the original token string for inter-service calls
    req.user = {
      id: decoded.id,
      _id: decoded.id, // Support both id and _id for compatibility
      role: decoded.role, // Role should be in token if it's a new token
      token: token, // Store original token for inter-service authentication
      ...decoded // Include any other properties from token
    };
    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError') {
      const logger = require('@ims/shared').utils.logger;
      if (process.env.NODE_ENV === 'development') {
        logger.debug('JWT verification failed', {
          error: error.message,
          path: req.path
        });
      }
      return next(new UnauthorizedError('Invalid or expired token'));
    }
    if (error.name === 'TokenExpiredError') {
      return next(new UnauthorizedError('Token expired'));
    }
    next(error);
  }
};

/**
 * Middleware to check user roles
 * @param {...string} roles - Allowed roles
 */
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      return next(new UnauthorizedError('User not authenticated'));
    }
    
    if (!roles.includes(req.user.role)) {
      return next(new UnauthorizedError(`Access denied. Required roles: ${roles.join(', ')}`));
    }
    
    next();
  };
};

/**
 * Middleware to log audit trail
 * Note: For image-service, audit logging is handled by audit-service via ServiceClient
 */
const auditLog = async (req, res, next) => {
  // Audit logging is handled by other services calling audit-service
  next();
};

module.exports = {
  authenticate,
  authorize,
  auditLog
};

