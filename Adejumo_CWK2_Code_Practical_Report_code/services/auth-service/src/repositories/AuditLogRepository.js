const { AuditLog } = require("../models");
const crypto = require('crypto');

class AuditLogRepository {
  /**
   * Generate unique audit ID
   * @returns {Promise<string>} Unique audit ID
   */
  async generateAuditId() {
    let unique = false;
    let auditId;
    
    while (!unique) {
      auditId = 'AUD-' + crypto.randomBytes(6).toString('hex').toUpperCase();
      const existing = await AuditLog.findOne({ auditId });
      if (!existing) {
        unique = true;
      }
    }
    
    return auditId;
  }

  /**
   * Create new audit log entry
   * @param {Object} logData - Audit log data
   * @param {Object} session - Optional MongoDB session for transactions
   * @returns {Promise<Object>} Created audit log document
   */
  async create(logData, session = null) {
    // Generate auditId before creating document (required field validation happens before pre-save hook)
    if (!logData.auditId) {
      logData.auditId = await this.generateAuditId();
    }
    
    const log = new AuditLog(logData);
    if (session) {
      await log.save({ session });
    } else {
      await log.save();
    }
    return log;
  }

  /**
   * Find audit logs with filters
   * @param {Object} filters - Filter criteria
   * @param {Object} options - Query options (limit, skip)
   * @returns {Promise<Array>} Array of audit log documents
   */
  async findAll(filters = {}, options = {}) {
    const query = AuditLog.find(filters)
      .populate('userId', 'userId firstName lastName role')
      .sort({ timestamp: -1 });

    if (options.limit) {
      query.limit(parseInt(options.limit));
    }
    if (options.skip) {
      query.skip(parseInt(options.skip));
    }

    return await query.exec();
  }

  /**
   * Find audit logs by user ID
   * @param {string} userId - User ID
   * @param {Object} options - Query options (limit, skip)
   * @returns {Promise<Array>} Array of audit log documents
   */
  async findByUserId(userId, options = {}) {
    const query = AuditLog.find({ userId })
      .populate('userId', 'userId firstName lastName role')
      .sort({ timestamp: -1 });

    if (options.limit) {
      query.limit(parseInt(options.limit));
    }
    if (options.skip) {
      query.skip(parseInt(options.skip));
    }

    return await query.exec();
  }

  /**
   * Find audit logs by resource
   * @param {string} resourceType - Resource type
   * @param {string} resourceId - Resource ID
   * @returns {Promise<Array>} Array of audit log documents
   */
  async findByResource(resourceType, resourceId) {
    return await AuditLog.find({
      resourceType,
      resourceId
    })
      .populate('userId', 'userId firstName lastName role')
      .sort({ timestamp: -1 });
  }

  /**
   * Delete audit logs by user ID
   * @param {string} userId - User ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<number>} Number of deleted audit logs
   */
  async deleteByUserId(userId, session = null) {
    const options = {};
    if (session) options.session = session;
    
    const result = await AuditLog.deleteMany({ userId }, options);
    return result.deletedCount || 0;
  }

  /**
   * Delete audit logs by resource
   * @param {string} resourceType - Resource type
   * @param {string} resourceId - Resource ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<number>} Number of deleted audit logs
   */
  async deleteByResource(resourceType, resourceId, session = null) {
    const options = {};
    if (session) options.session = session;
    
    const result = await AuditLog.deleteMany({ resourceType, resourceId }, options);
    return result.deletedCount || 0;
  }
}

module.exports = new AuditLogRepository();

