/**
 * Audit Service
 * Handles audit log operations
 */
class AuditService {
  /**
   * Constructor
   * @param {Object} auditLogRepository - Audit log repository instance
   */
  constructor(auditLogRepository) {
    if (!auditLogRepository) {
      throw new Error('AuditLogRepository is required');
    }
    this.auditLogRepository = auditLogRepository;
  }

  /**
   * Get audit logs with filters
   * @param {Object} filters - Filter criteria
   * @param {Object} options - Query options
   * @returns {Promise<Array>} Array of audit log documents
   */
  async getAuditLogs(filters = {}, options = {}) {
    return await this.auditLogRepository.findAll(filters, options);
  }

  /**
   * Count audit logs matching filters
   * @param {Object} filters - Filter criteria
   * @returns {Promise<number>} Count of matching audit logs
   */
  async count(filters = {}) {
    return await this.auditLogRepository.count(filters);
  }

  /**
   * Get audit log by ID
   * @param {string} logId - Audit log ID
   * @returns {Promise<Object>} Audit log document
   */
  async getAuditLogById(logId) {
    if (!logId) {
      throw new Error('Audit log ID is required');
    }

    const log = await this.auditLogRepository.findById(logId);
    if (!log) {
      throw new Error('Audit log not found');
    }

    return log;
  }

  /**
   * Get audit logs for a specific user
   * @param {string} userId - User ID
   * @param {Object} currentUser - Current user making the request
   * @param {Object} options - Query options (can include filters)
   * @returns {Promise<Array>} Array of audit log documents
   */
  async getUserAuditLogs(userId, currentUser, options = {}) {
    if (!userId) {
      throw new Error('User ID is required');
    }

    if (!currentUser) {
      throw new Error('Current user is required');
    }

    // Support both id and _id from JWT token
    const currentUserId = currentUser.id || currentUser._id;
    const isOwnLogs = currentUserId && currentUserId.toString() === userId;
    const isAdmin = currentUser.role === 'admin';

    if (!isOwnLogs && !isAdmin) {
      throw new Error('Access denied: Insufficient permissions');
    }

    // Build filters - userId is required, plus any additional filters from options
    const filters = { userId };
    if (options.filters) {
      Object.assign(filters, options.filters);
    }
    
    // Extract pagination options
    const queryOptions = {
      limit: options.limit,
      skip: options.skip
    };

    return await this.auditLogRepository.findAll(filters, queryOptions);
  }

  /**
   * Get audit logs for a specific resource
   * @param {string} resourceType - Resource type
   * @param {string} resourceId - Resource ID
   * @returns {Promise<Array>} Array of audit log documents
   */
  async getResourceAuditLogs(resourceType, resourceId) {
    if (!resourceType) {
      throw new Error('Resource type is required');
    }
    if (!resourceId) {
      throw new Error('Resource ID is required');
    }

    return await this.auditLogRepository.findByResource(resourceType, resourceId);
  }

  /**
   * Create audit log (internal service-to-service)
   * @param {Object} auditData - Audit log data
   * @returns {Promise<Object>} Created audit log document
   */
  async createAuditLog(auditData) {
    // Validate required fields
    if (!auditData || typeof auditData !== 'object') {
      throw new Error('Audit data is required');
    }
    if (!auditData.action) {
      throw new Error('Missing required field: action');
    }
    if (!auditData.resourceType) {
      throw new Error('Missing required field: resourceType');
    }

    // Convert userId string to ObjectId if provided, or set to null for system actions
    let userId = null;
    if (auditData.userId) {
      const mongoose = require('mongoose');
      // If it's already an ObjectId, use it; otherwise convert string to ObjectId
      if (mongoose.Types.ObjectId.isValid(auditData.userId)) {
        userId = typeof auditData.userId === 'string' 
          ? new mongoose.Types.ObjectId(auditData.userId)
          : auditData.userId;
      } else {
        // Invalid ObjectId format - log warning but continue with null
        const logger = require('@ims/shared').utils.logger;
        if (logger && logger.warn) {
          logger.warn('Invalid userId format in audit log', {
            userId: auditData.userId,
            action: auditData.action
          });
        }
      }
    }

    // Create audit log entry
    const logData = {
      userId: userId, // Can be null for system-level actions
      action: auditData.action,
      resourceType: auditData.resourceType,
      resourceId: auditData.resourceId || 'N/A',
      details: auditData.details || '',
      ipAddress: auditData.ipAddress || 'unknown',
      userAgent: auditData.userAgent || 'unknown',
      status: auditData.status || 'success',
      timestamp: new Date()
    };

    try {
      return await this.auditLogRepository.create(logData);
    } catch (error) {
      // Log error but don't expose internal details
      const logger = require('@ims/shared').utils.logger;
      if (logger && logger.error) {
        logger.error('Failed to create audit log', {
          error: error.message,
          action: auditData.action,
          resourceType: auditData.resourceType,
          stack: error.stack
        });
      }
      throw new Error('Failed to create audit log entry');
    }
  }
}

module.exports = AuditService;

