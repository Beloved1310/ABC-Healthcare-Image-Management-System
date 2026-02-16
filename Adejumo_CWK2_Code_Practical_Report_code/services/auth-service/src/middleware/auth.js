const jwt = require('jsonwebtoken');
const { UnauthorizedError } = require('@ims/shared').errors;

/**
 * Middleware to verify service-to-service authentication
 * Checks for X-Service-Token header
 */
const authenticateService = (req, res, next) => {
  // Check for service token in headers (Express converts headers to lowercase)
  const serviceToken = req.header('X-Service-Token') || 
                       req.header('x-service-token') || 
                       req.headers['x-service-token'];
  const expectedToken = process.env.SERVICE_TOKEN || 'ims-service-token-secret-change-in-production';
  
  if (serviceToken && serviceToken === expectedToken) {
    // Mark request as service-to-service call
    req.isServiceCall = true;
    // Set a minimal user object for service calls
    req.user = {
      role: 'system',
      isServiceCall: true
    };
    return next();
  }
  
  // If no service token, continue to regular authentication
  next();
};

/**
 * Middleware to verify JWT token
 * For auth-service, we just verify the token without querying the database
 * since the token already contains the user information
 */
const authenticate = async (req, res, next) => {
  // If already authenticated via service token, skip JWT authentication
  if (req.isServiceCall) {
    return next();
  }
  
  try {
    const token = req.header('Authorization')?.replace('Bearer ', '');
    
    if (!token) {
      throw new UnauthorizedError('No token provided, authorization denied');
    }
    
    const decoded = jwt.verify(token, process.env.JWT_SECRET || 'your_secret_key');
    req.user = decoded; // Attach decoded token (contains user id and role)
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

module.exports = {
  authenticateService,
  authenticate,
  authorize
};

