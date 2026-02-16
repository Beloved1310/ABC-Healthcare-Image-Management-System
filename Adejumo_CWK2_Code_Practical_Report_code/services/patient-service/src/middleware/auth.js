const jwt = require('jsonwebtoken');
const { UnauthorizedError } = require('@ims/shared').errors;

/**
 * Middleware to verify service-to-service authentication
 * Checks for X-Service-Token header
 */
const authenticateService = (req, res, next) => {
  const serviceToken = req.header('X-Service-Token');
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
    
    console.log(`[PatientService Auth] Authenticated user - role: ${req.user.role}, path: ${req.path}`);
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
    
    // Allow service-to-service calls (system role or service token)
    // Service calls should bypass role checks as they're trusted internal calls
    if (req.isServiceCall || req.user.role === 'system' || req.user.isServiceCall) {
      console.log(`[PatientService Auth] Service call authorized - bypassing role check`);
      return next();
    }
    
    // Check if user role is in allowed roles
    if (!roles.includes(req.user.role)) {
      console.log(`[PatientService Auth] Authorization failed - user role: ${req.user.role}, required: ${roles.join(', ')}`);
      return next(new UnauthorizedError(`Access denied. Required roles: ${roles.join(', ')}`));
    }
    
    next();
  };
};

/**
 * Middleware to log audit trail
 * Note: For patient-service, audit logging is handled by audit-service via ServiceClient
 */
const auditLog = async (req, res, next) => {
  // Audit logging is handled by other services calling audit-service
  next();
};

module.exports = {
  authenticateService,
  authenticate,
  authorize,
  auditLog
};

