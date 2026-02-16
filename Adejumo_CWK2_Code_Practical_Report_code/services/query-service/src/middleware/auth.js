const jwt = require('jsonwebtoken');
const { UnauthorizedError } = require('@ims/shared').errors;

/**
 * Middleware to verify JWT token
 */
const authenticate = async (req, res, next) => {
  try {
    const token = req.header('Authorization')?.replace('Bearer ', '');
    
    if (!token) {
      throw new UnauthorizedError('No token provided, authorization denied');
    }
    
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your_secret_key');
    // Attach decoded token (contains user id and role)
    // Ensure we preserve all token payload properties and support both id and _id
    // Also store the original token string for inter-service calls
    req.user = {
      id: decoded.id || decoded._id,
      _id: decoded.id || decoded._id, // Support both id and _id for compatibility
      role: decoded.role, // Role should be in token if it's a new token
      token: token, // Store original token for inter-service authentication
      ...decoded // Include any other properties from token
    };
    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      return next(new UnauthorizedError('Invalid or expired token'));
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
 * Note: For query-service, audit logging is handled by audit-service via ServiceClient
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

