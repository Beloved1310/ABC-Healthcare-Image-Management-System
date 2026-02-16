const jwt = require('jsonwebtoken');
const { UnauthorizedError, ForbiddenError } = require('@ims/shared').errors;
const auditLogRepository = require('../repositories/AuditLogRepository');

/**
 * Middleware to verify JWT token
 */
const authenticate = async (req, res, next) => {
  try {
    let token = req.header('Authorization') || req.header('authorization') || req.headers.authorization;
    
    if (process.env.NODE_ENV === 'development' && !token) {
      const logger = require('@ims/shared').utils.logger;
      logger.debug('No Authorization header found', {
        headers: Object.keys(req.headers),
        hasAuthHeader: !!req.headers.authorization,
        path: req.path
      });
    }
    
    if (token && token.startsWith('Bearer ')) {
      token = token.replace('Bearer ', '');
    } else if (token && token.startsWith('bearer ')) {
      token = token.replace('bearer ', '');
    }
    
    if (!token || token === 'Bearer' || token === 'bearer') {
      throw new UnauthorizedError('No token provided, authorization denied');
    }
    
    const jwtSecret = process.env.JWT_SECRET || 'your_secret_key';
    
    if (process.env.NODE_ENV === 'development') {
      const logger = require('@ims/shared').utils.logger;
      logger.debug('Verifying JWT token', {
        tokenLength: token.length,
        jwtSecretSet: !!process.env.JWT_SECRET,
        path: req.path
      });
    }
    
    const decoded = jwt.verify(token, jwtSecret);
    req.user = {
      id: decoded.id,
      _id: decoded.id,
      role: decoded.role,
      ...decoded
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
    
    if (!req.user.role) {
      return next(new UnauthorizedError('Token missing role information. Please log in again to get a new token.'));
    }
    
    if (!roles.includes(req.user.role)) {
      return next(new ForbiddenError(`Access denied. Required roles: ${roles.join(', ')}. Your role: ${req.user.role}`));
    }
    
    next();
  };
};

/**
 * Middleware for service-to-service authentication
 * Allows internal services to authenticate using a service token
 */
const authenticateService = async (req, res, next) => {
  try {
    const serviceToken = req.header('X-Service-Token');
    const expectedToken = process.env.SERVICE_TOKEN || 'ims-service-token-secret-change-in-production';
    
    if (!serviceToken || serviceToken !== expectedToken) {
      const authHeader = req.header('Authorization');
      if (authHeader && authHeader.startsWith('Service ')) {
        const token = authHeader.replace('Service ', '');
        if (token === expectedToken) {
          req.service = { name: 'internal-service', type: 'service' };
          return next();
        }
      }
      
      throw new UnauthorizedError('Invalid service token, service-to-service authentication denied');
    }
    
    req.service = { name: 'internal-service', type: 'service' };
    next();
  } catch (error) {
    next(error);
  }
};

/**
 * Middleware to log audit trail
 * Note: For audit-service, we don't log audit logs of audit log access to avoid recursion
 */
const auditLog = async (req, res, next) => {
  next();
};

module.exports = {
  authenticate,
  authorize,
  authenticateService,
  auditLog
};

