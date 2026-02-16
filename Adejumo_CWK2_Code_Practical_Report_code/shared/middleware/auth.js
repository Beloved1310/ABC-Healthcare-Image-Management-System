/**
 * Authentication Middleware for Microservices
 * Verifies JWT tokens and extracts user information
 */
const jwt = require('jsonwebtoken');
const { UnauthorizedError } = require('../errors');
const logger = require('../utils/logger');

/**
 * Verify JWT token and attach user to request
 */
const authenticate = async (req, res, next) => {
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
      throw new UnauthorizedError('Invalid or expired token');
    }
    next(error);
  }
};

/**
 * Check user roles
 */
const authorize = (...roles) => {
  return (req, res, next) => {
    if (!req.user) {
      throw new UnauthorizedError('Authentication required');
    }
    
    if (!roles.includes(req.user.role)) {
      throw new UnauthorizedError(`Access denied. Required roles: ${roles.join(', ')}`);
    }
    
    next();
  };
};

module.exports = {
  authenticate,
  authorize
};

