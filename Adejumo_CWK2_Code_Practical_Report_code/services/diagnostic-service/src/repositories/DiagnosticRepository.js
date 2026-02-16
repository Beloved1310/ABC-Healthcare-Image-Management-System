const { Diagnosis, Severity } = require("../models");
const IDiagnosticRepository = require('./interfaces/IDiagnosticRepository');
const DatabaseErrorHandler = require("../utils/dbErrorHandler");
const crypto = require('crypto');

/**
 * Diagnostic Repository Implementation
 * Implements IDiagnosticRepository interface with Mongoose
 */
class DiagnosticRepository extends IDiagnosticRepository {
  /**
   * Find diagnostic by ID
   * @param {string} id - Diagnostic ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Object>} Diagnostic document
   */
  async findById(id, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = Diagnosis.findById(id);
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || null;
  }

  /**
   * Find diagnostics by patient ID
   * @param {string} patientId - Patient ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Array>} Array of diagnostic documents
   */
  async findByPatientId(patientId, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = Diagnosis.find({ patientId })
        .sort({ diagnosisTimestamp: -1 });
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || [];
  }

  /**
   * Find diagnostic by image ID
   * @param {string} imageId - Image ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Object>} Diagnostic document
   */
  async findByImageId(imageId, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = Diagnosis.findOne({ imageId });
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || null;
  }

  /**
   * Find diagnostics by severity
   * @param {string} severity - Severity level
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Array>} Array of diagnostic documents
   */
  async findBySeverity(severity, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      if (!Severity.isValid(severity)) {
        throw new Error('Invalid severity level');
      }
      const query = Diagnosis.find({ severity })
        .sort({ diagnosisTimestamp: -1 });
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || [];
  }

  /**
   * Find diagnostics by status
   * @param {string} status - Diagnostic status
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Array>} Array of diagnostic documents
   */
  async findByStatus(status, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = Diagnosis.find({ status })
        .sort({ diagnosisTimestamp: -1 });
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || [];
  }

  /**
   * Find diagnostics by date range
   * @param {Date} startDate - Start date
   * @param {Date} endDate - End date
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Array>} Array of diagnostic documents
   */
  async findByDateRange(startDate, endDate, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = Diagnosis.find({
        diagnosisTimestamp: {
          $gte: startDate,
          $lte: endDate
        }
      })
        .sort({ diagnosisTimestamp: -1 });
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || [];
  }

  /**
   * Find diagnostics by reviewer
   * @param {string} reviewerId - Reviewer user ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Array>} Array of diagnostic documents
   */
  async findByReviewer(reviewerId, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = Diagnosis.find({ reviewedBy: reviewerId })
        .sort({ diagnosisTimestamp: -1 });
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || [];
  }

  /**
   * Complex search with multiple filters
   * @param {Object} filters - Filter criteria
   * @param {Object} options - Query options
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Array>} Array of diagnostic documents
   */
  async complexSearch(filters = {}, options = {}, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const queryFilters = {};

      // Patient ID filter
      if (filters.patientId) {
        queryFilters.patientId = filters.patientId;
      }

      // Image ID filter
      if (filters.imageId) {
        queryFilters.imageId = filters.imageId;
      }

      // Severity filter
      if (filters.severity && Severity.isValid(filters.severity)) {
        queryFilters.severity = filters.severity;
      }

      // Status filter
      if (filters.status) {
        queryFilters.status = filters.status;
      }

      // Reviewer filter
      if (filters.reviewerId) {
        queryFilters.reviewedBy = filters.reviewerId;
      }

      // Date range filter
      if (filters.dateRange) {
        queryFilters.diagnosisTimestamp = {};
        if (filters.dateRange.startDate) {
          queryFilters.diagnosisTimestamp.$gte = new Date(filters.dateRange.startDate);
        }
        if (filters.dateRange.endDate) {
          queryFilters.diagnosisTimestamp.$lte = new Date(filters.dateRange.endDate);
        }
      }

      // Diagnosis text search
      if (filters.searchText) {
        queryFilters.$or = [
          { diagnosis: { $regex: filters.searchText, $options: 'i' } },
          { findings: { $regex: filters.searchText, $options: 'i' } },
          { recommendations: { $regex: filters.searchText, $options: 'i' } }
        ];
      }

      const query = Diagnosis.find(queryFilters)
        .sort({ diagnosisTimestamp: -1 });

      if (options.limit) {
        query.limit(parseInt(options.limit));
      }
      if (options.skip) {
        query.skip(parseInt(options.skip));
      }
      if (options.sort) {
        query.sort(options.sort);
      }

      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || [];
  }

  /**
   * Find all diagnostics with filters
   * @param {Object} filters - Filter criteria
   * @param {Object} options - Query options
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Array>} Array of diagnostic documents
   */
  async findAll(filters = {}, options = {}, session = null) {
    return await this.complexSearch(filters, options, session);
  }

  /**
   * Generate unique diagnostic ID
   * @returns {Promise<string>} Unique diagnostic ID
   */
  async generateDiagnosticId() {
    let unique = false;
    let diagnosticId;
    
    while (!unique) {
      diagnosticId = 'DIA-' + crypto.randomBytes(6).toString('hex').toUpperCase();
      const existing = await Diagnosis.findOne({ diagnosticId });
      if (!existing) {
        unique = true;
      }
    }
    
    return diagnosticId;
  }

  /**
   * Create new diagnostic
   * @param {Object} diagnosticData - Diagnostic data
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Object>} Created diagnostic document
   */
  async create(diagnosticData, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      // Generate diagnosticId if not provided
      if (!diagnosticData.diagnosticId) {
        diagnosticData.diagnosticId = await this.generateDiagnosticId();
      }
      
      const diagnostic = new Diagnosis(diagnosticData);
      if (session) {
        await diagnostic.save({ session });
      } else {
        await diagnostic.save();
      }
      return diagnostic;
    }, session);
    return result || null;
  }

  /**
   * Update diagnostic by ID
   * @param {string} id - Diagnostic ID
   * @param {Object} updateData - Data to update
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Object>} Updated diagnostic document
   */
  async updateById(id, updateData, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      updateData.updatedAt = new Date();
      const options = { new: true, runValidators: true };
      if (session) options.session = session;
      
      return await Diagnosis.findByIdAndUpdate(id, updateData, options);
    }, session);
    return result || null;
  }

  /**
   * Delete diagnostic by ID
   * @param {string} id - Diagnostic ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<boolean>} True if deleted
   */
  async deleteById(id, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const options = {};
      if (session) options.session = session;
      
      const deleted = await Diagnosis.findByIdAndDelete(id, options);
      return !!deleted;
    }, session);
    return result || false;
  }

  /**
   * Delete diagnostics by patient ID (cascading deletion)
   * @param {string} patientId - Patient ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<number>} Number of deleted diagnostics
   */
  async deleteByPatientId(patientId, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const options = {};
      if (session) options.session = session;
      
      const deleteResult = await Diagnosis.deleteMany({ patientId }, options);
      return deleteResult.deletedCount || 0;
    }, session);
    return result || 0;
  }

  /**
   * Delete diagnostics by reviewedBy (staff ID) - for staff deletion
   * @param {string} staffId - Staff ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<number>} Number of deleted diagnostics
   */
  async deleteByReviewedBy(staffId, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const options = {};
      if (session) options.session = session;
      
      const deleteResult = await Diagnosis.deleteMany({ reviewedBy: staffId }, options);
      return deleteResult.deletedCount || 0;
    }, session);
    return result || 0;
  }

  /**
   * Count diagnostics matching filters
   * @param {Object} filters - Filter criteria
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<number>} Count of matching diagnostics
   */
  async count(filters = {}, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const queryFilters = {};

      // Patient ID filter
      if (filters.patientId) {
        queryFilters.patientId = filters.patientId;
      }

      // Image ID filter
      if (filters.imageId) {
        queryFilters.imageId = filters.imageId;
      }

      // Severity filter
      if (filters.severity) {
        const Severity = require('../utils/severity');
        if (Severity.isValid(filters.severity)) {
          queryFilters.severity = filters.severity;
        }
      }

      // Status filter
      if (filters.status) {
        queryFilters.status = filters.status;
      }

      // Reviewer filter
      if (filters.reviewerId) {
        queryFilters.reviewedBy = filters.reviewerId;
      }

      // Date range filter
      if (filters.dateRange) {
        queryFilters.diagnosisTimestamp = {};
        if (filters.dateRange.startDate) {
          queryFilters.diagnosisTimestamp.$gte = new Date(filters.dateRange.startDate);
        }
        if (filters.dateRange.endDate) {
          queryFilters.diagnosisTimestamp.$lte = new Date(filters.dateRange.endDate);
        }
      }

      // Diagnosis text search (same as complexSearch)
      if (filters.searchText) {
        queryFilters.$or = [
          { diagnosis: { $regex: filters.searchText, $options: 'i' } },
          { findings: { $regex: filters.searchText, $options: 'i' } },
          { recommendations: { $regex: filters.searchText, $options: 'i' } }
        ];
      }

      const query = Diagnosis.countDocuments(queryFilters);
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || 0;
  }

  /**
   * Check if diagnostic exists
   * @param {string} id - Diagnostic ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<boolean>} True if exists
   */
  async exists(id, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = Diagnosis.exists({ _id: id });
      if (session) query.session(session);
      const result = await query.exec();
      return !!result;
    }, session);
    return result || false;
  }
}

module.exports = DiagnosticRepository;
