const BaseService = require('./BaseService');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const mongoose = require('mongoose');
const { Patient, MedicalStaff } = require('../models');
const { encrypt } = require('../utils/encryption');
const { Role, ALL_ROLES, isValidRole } = require('../utils/roles');
const { ValidationError, UnauthorizedError, ConflictError, BadRequestError } = require('@ims/shared').errors;
const logger = require('@ims/shared').utils.logger;

/**
 * Authentication Service
 * Implements JWT-based authentication with password hashing
 */
class AuthenticationService extends BaseService {
  constructor(userRepository, auditClient) {
    super({
      userRepository
    });
    this.auditClient = auditClient; // ServiceClient for audit-service
  }

  /**
   * Log audit event (non-blocking, fails silently if audit service unavailable)
   * @param {Object} auditData - Audit log data
   * @returns {Promise<void>}
   */
  async logAuditEvent(auditData) {
    if (!this.auditClient) {
      return; // No audit client configured
    }

    try {
      await this.auditClient.post('/api/audit', auditData);
    } catch (error) {
      // Audit logging failures should not affect main operations
      // Only log in development or if it's a critical error (not service unavailable)
      const isServiceUnavailable = error.statusCode === 503 || 
                                   error.errorCode === 'SERVICE_UNAVAILABLE' ||
                                   error.message?.includes('unavailable');
      
      if (!isServiceUnavailable) {
        // Non-availability errors might indicate a bug, log as warn
        logger.warn('Audit logging failed', {
          error: error.message,
          errorCode: error.errorCode,
          service: 'audit'
        });
      } else if (process.env.NODE_ENV === 'development') {
        // In development, log service unavailability for debugging
        logger.debug('Audit service unavailable (non-critical)', {
          service: 'audit',
          message: error.message
        });
      }
      // In production, silently ignore audit service unavailability
    }
  }

  /**
   * Generate JWT token
   * @param {string} userId - User ID
   * @param {string} role - User role (optional, will be fetched if not provided)
   * @returns {string} JWT token
   */
  async generateToken(userId, role = null) {
    const secret = process.env.JWT_SECRET || 'your_secret_key';
    const expiresIn = process.env.JWT_EXPIRE || '7d';
    
    // If role is not provided, fetch it from the database
    let userRole = role;
    if (!userRole) {
      const user = await this.repositories.userRepository.findById(userId);
      if (user) {
        userRole = user.role;
      }
    }
    
    // Include both id and role in token payload
    return jwt.sign(
      { 
        id: userId,
        role: userRole || 'patient' // Default to patient if role not found
      },
      secret,
      { expiresIn }
    );
  }

  /**
   * Verify JWT token
   * @param {string} token - JWT token
   * @returns {Object} Decoded token payload
   */
  verifyToken(token) {
    try {
      const secret = process.env.JWT_SECRET || 'your_secret_key';
      return jwt.verify(token, secret);
    } catch (error) {
      throw new UnauthorizedError('Invalid or expired token');
    }
  }

  /**
   * Register a new user
   * @param {Object} userData - User registration data
   * @param {Object} requestInfo - Request information (ip, userAgent)
   * @returns {Promise<Object>} Token and user object
   */
  async register(userData, requestInfo = {}) {
    try {
      // Validate required fields
      this.validateRequiredFields(userData, [
        'email', 'password', 'firstName', 'lastName', 'role'
      ]);

      // Validate email
      this.validateEmail(userData.email);

      // Business rule: Validate password strength
      if (userData.password.length < 6) {
        throw new ValidationError('Password must be at least 6 characters long', {
          password: 'Password must be at least 6 characters long'
        });
      }

      // Business rule: Validate role
      if (!isValidRole(userData.role)) {
        throw new BadRequestError(`Invalid role. Must be one of: ${ALL_ROLES.join(', ')}`);
      }

      // Business rule: Validate patient-specific required fields
      if (userData.role === 'patient') {
        if (!userData.dateOfBirth) {
          throw new ValidationError('Date of birth is required for patients', {
            dateOfBirth: 'Date of birth is required for patients'
          });
        }
        if (!userData.ssn) {
          throw new ValidationError('SSN is required for patients', {
            ssn: 'SSN is required for patients'
          });
        }
        // Validate dateOfBirth is a valid date
        const dob = new Date(userData.dateOfBirth);
        if (isNaN(dob.getTime())) {
          throw new ValidationError('Invalid date of birth format', {
            dateOfBirth: 'Invalid date of birth format'
          });
        }
      }

      // Check if user exists
      const existing = await this.repositories.userRepository.findByEmail(userData.email);
      if (existing) {
        throw new ConflictError('User already exists with this email', 'email');
      }

      // Note: SSN and policyNumber encryption are handled by Patient schema pre-save hook

      // Generate unique userId before creating document
      let unique = false;
      let userId;
      const User = mongoose.model('User');
      
      while (!unique) {
        if (userData.role === 'patient') {
          userId = 'PAT-' + crypto.randomBytes(4).toString('hex').toUpperCase();
        } else if (userData.role === 'doctor') {
          userId = 'DOC-' + crypto.randomBytes(4).toString('hex').toUpperCase();
        } else if (userData.role === 'radiologist') {
          userId = 'RAD-' + crypto.randomBytes(4).toString('hex').toUpperCase();
        } else {
          userId = 'ADM-' + crypto.randomBytes(4).toString('hex').toUpperCase();
        }
        
        const existing = await User.findOne({ userId });
        if (!existing) {
          unique = true;
        }
      }

      // Sanitize inputs
      const sanitizedData = {
        ...userData,
        userId: userId,
        email: userData.email.toLowerCase().trim(),
        firstName: this.sanitizeString(userData.firstName),
        lastName: this.sanitizeString(userData.lastName),
        // SSN and policyNumber will be encrypted by Patient schema pre-save hook
        dateOfBirth: userData.role === 'patient' && userData.dateOfBirth ? new Date(userData.dateOfBirth) : undefined
      };

      // Create user within transaction
      return await this.withTransaction(async (session) => {
        let user;
        if (userData.role === 'patient') {
          user = new Patient(sanitizedData);
        } else {
          user = new MedicalStaff(sanitizedData);
        }
        await user.save({ session });

        // Log audit via audit-service (non-blocking)
        // If audit service is unavailable, registration should still succeed
        await this.logAuditEvent({
          userId: user._id.toString(),
          action: 'CREATE',
          resourceType: 'User',
          resourceId: user.userId,
          details: 'User registration',
          ipAddress: requestInfo.ip,
          userAgent: requestInfo.userAgent,
          status: 'success'
        });

        const token = await this.generateToken(user._id, user.role);

        return {
          token,
          user: user.toSafeObject()
        };
      });
    } catch (error) {
      this.handleError(error, 'Register');
      throw error;
    }
  }

  /**
   * Login user
   * @param {string} email - User email
   * @param {string} password - User password
   * @param {Object} requestInfo - Request information (ip, userAgent)
   * @returns {Promise<Object>} Token and user object
   */
  async login(email, password, requestInfo = {}) {
    try {
      // Validate inputs
      if (!email || !password) {
        throw new ValidationError('Email and password are required', {
          email: !email ? 'Email is required' : undefined,
          password: !password ? 'Password is required' : undefined
        });
      }

      this.validateEmail(email);

      // Find user
      const user = await this.repositories.userRepository.findByEmail(email);
      if (!user) {
        // Log failed attempt via audit-service (non-blocking)
        await this.logAuditEvent({
          userId: null,
          action: 'LOGIN',
          resourceType: 'System',
          resourceId: 'N/A',
          details: 'Failed login attempt - user not found',
          ipAddress: requestInfo.ip,
          userAgent: requestInfo.userAgent,
          status: 'failure'
        });
        throw new UnauthorizedError('Invalid credentials');
      }

      // Check password
      const isMatch = await user.comparePassword(password);
      if (!isMatch) {
        // Log failed attempt via audit-service (non-blocking)
        await this.logAuditEvent({
          userId: user._id.toString(),
          action: 'LOGIN',
          resourceType: 'System',
          resourceId: 'N/A',
          details: 'Failed login attempt - incorrect password',
          ipAddress: requestInfo.ip,
          userAgent: requestInfo.userAgent,
          status: 'failure'
        });
        throw new UnauthorizedError('Invalid credentials');
      }

      // Business rule: Check if account is active
      if (!user.isActive) {
        throw new UnauthorizedError('Account is inactive. Please contact administrator');
      }

      // Log successful login via audit-service (non-blocking)
      await this.logAuditEvent({
        userId: user._id.toString(),
        action: 'LOGIN',
        resourceType: 'System',
        resourceId: 'N/A',
        details: 'Successful login',
        ipAddress: requestInfo.ip,
        userAgent: requestInfo.userAgent,
        status: 'success'
      });

      const token = await this.generateToken(user._id, user.role);

      return {
        token,
        user: user.toSafeObject()
      };
    } catch (error) {
      this.handleError(error, 'Login');
      throw error;
    }
  }

  /**
   * Get current user
   * @param {Object} user - User object from request (decoded JWT token)
   * @returns {Promise<Object>} User object
   */
  async getCurrentUser(user) {
    try {
      // user is the decoded JWT token, which contains id and role
      // We need to fetch the full user document from the database
      const userId = user.id || user._id;
      if (!userId) {
        throw new Error('User ID not found in token');
      }

      const userDoc = await this.repositories.userRepository.findById(userId);
      if (!userDoc) {
        throw new Error('User not found');
      }

      // Return safe object (without password)
      return userDoc.toSafeObject();
    } catch (error) {
      this.handleError(error, 'GetCurrentUser');
      throw error;
    }
  }

  /**
   * Get user by ID (for inter-service queries)
   * @param {string} userId - User ID
   * @param {Object} currentUser - Current user making request (for authorization)
   * @returns {Promise<Object>} User object
   */
  async getUserById(userId, currentUser = null) {
    try {
      this.validateObjectId(userId, 'User ID');

      const userDoc = await this.repositories.userRepository.findById(userId);
      if (!userDoc) {
        throw new Error('User not found');
      }

      // Business rule: Allow service-to-service calls or if current user is admin
      // If no currentUser provided, assume service-to-service call
      const isServiceCall = !currentUser || currentUser.isServiceCall;
      const isAdmin = currentUser && currentUser.role === 'admin';
      const isOwnProfile = currentUser && (currentUser.id || currentUser._id)?.toString() === userId;

      if (!isServiceCall && !isAdmin && !isOwnProfile) {
        throw new Error('Access denied: Insufficient permissions to view user');
      }

      // Return safe object (without password)
      return userDoc.toSafeObject();
    } catch (error) {
      this.handleError(error, 'GetUserById');
      throw error;
    }
  }

  /**
   * Change password
   * @param {string} userId - User ID
   * @param {string} currentPassword - Current password
   * @param {string} newPassword - New password
   * @returns {Promise<boolean>} True if successful
   */
  async changePassword(userId, currentPassword, newPassword) {
    try {
      this.validateObjectId(userId, 'User ID');

      // Business rule: Validate new password strength
      if (newPassword.length < 6) {
        throw new Error('New password must be at least 6 characters long');
      }

      const user = await this.repositories.userRepository.findById(userId);
      if (!user) {
        throw new Error('User not found');
      }

      // Verify current password
      const isMatch = await user.comparePassword(currentPassword);
      if (!isMatch) {
        throw new Error('Current password is incorrect');
      }

      // Update password within transaction
      return await this.withTransaction(async (session) => {
        user.password = newPassword; // Will be hashed by pre-save hook
        await user.save({ session });
        return true;
      });
    } catch (error) {
      this.handleError(error, 'ChangePassword');
      throw error;
    }
  }

  /**
   * Refresh token
   * @param {string} token - Current JWT token
   * @returns {Promise<Object>} New token and user
   */
  async refreshToken(token) {
    try {
      const decoded = this.verifyToken(token);
      const user = await this.repositories.userRepository.findById(decoded.id);
      
      if (!user || !user.isActive) {
        throw new Error('User not found or inactive');
      }

      const newToken = await this.generateToken(user._id, user.role);

      return {
        token: newToken,
        user: user.toSafeObject()
      };
    } catch (error) {
      this.handleError(error, 'RefreshToken');
      throw error;
    }
  }

  /**
   * Get users by role (for inter-service queries)
   * @param {string} role - User role to filter by
   * @param {Object} filters - Additional filters (isActive, search, etc.)
   * @param {Object} options - Query options (limit, skip, sort)
   * @returns {Promise<Object>} Users array with pagination info
   */
  async getUsersByRole(role, filters = {}, options = {}) {
    try {
      const queryFilters = { role, ...filters };
      
      // Default to active users if not specified
      if (queryFilters.isActive === undefined) {
        queryFilters.isActive = true;
      }

      console.log(`[AuthenticationService] getUsersByRole - queryFilters:`, queryFilters, 'options:', options);
      const users = await this.repositories.userRepository.findAll(queryFilters, options);
      const total = await this.repositories.userRepository.count(queryFilters);
      
      console.log(`[AuthenticationService] getUsersByRole - found ${users?.length || 0} users, total: ${total}`);
      
      return {
        users: users || [],
        total: total || 0,
        page: options.page || 1,
        limit: options.limit || 10,
        totalPages: Math.ceil((total || 0) / (options.limit || 10))
      };
    } catch (error) {
      console.error(`[AuthenticationService] getUsersByRole error:`, error);
      this.handleError(error, 'GetUsersByRole');
      throw error;
    }
  }
}

module.exports = AuthenticationService;

