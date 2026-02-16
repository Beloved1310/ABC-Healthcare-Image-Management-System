const { FinancialRecord } = require("../models");
const IFinancialRepository = require('./interfaces/IFinancialRepository');
const DatabaseErrorHandler = require("../utils/dbErrorHandler");

/**
 * Financial Record Repository Implementation
 * Implements IFinancialRepository interface with Mongoose
 */
class FinancialRecordRepository extends IFinancialRepository {
  /**
   * Find financial record by ID
   * @param {string} id - Record ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Object>} Financial record document
   */
  async findById(id, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = FinancialRecord.findById(id);
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || null;
  }

  /**
   * Find financial records by patient ID
   * @param {string} patientId - Patient ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Array>} Array of financial record documents
   */
  async findByPatientId(patientId, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = FinancialRecord.find({ patientId })
        .sort({ billingDate: -1 });
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || [];
  }

  /**
   * Find financial records by payment status
   * @param {string} status - Payment status
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Array>} Array of financial record documents
   */
  async findByPaymentStatus(status, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      if (!FinancialRecord.PaymentStatus.isValid(status)) {
        throw new Error('Invalid payment status');
      }
      const query = FinancialRecord.find({ paymentStatus: status })
        .sort({ billingDate: -1 });
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || [];
  }

  /**
   * Find financial records by service type
   * @param {string} serviceType - Service type
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Array>} Array of financial record documents
   */
  async findByServiceType(serviceType, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      if (!FinancialRecord.ServiceType.isValid(serviceType)) {
        throw new Error('Invalid service type');
      }
      const query = FinancialRecord.find({ serviceType })
        .sort({ billingDate: -1 });
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || [];
  }

  /**
   * Find financial records by date range
   * @param {Date} startDate - Start date
   * @param {Date} endDate - End date
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Array>} Array of financial record documents
   */
  async findByDateRange(startDate, endDate, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = FinancialRecord.find({
        billingDate: {
          $gte: startDate,
          $lte: endDate
        }
      })
        .sort({ billingDate: -1 });
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || [];
  }

  /**
   * Calculate total revenue
   * @param {Object} filters - Optional filters
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<number>} Total revenue
   */
  async calculateTotalRevenue(filters = {}, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const pipeline = [
        { $match: filters },
        { $group: { _id: null, total: { $sum: '$amount' } } }
      ];
      
      const query = FinancialRecord.aggregate(pipeline);
      if (session) query.session(session);
      
      const results = await query.exec();
      return results.length > 0 ? results[0].total : 0;
    }, session);
    return result || 0;
  }

  /**
   * Calculate total by patient
   * @param {string} patientId - Patient ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<number>} Total amount for patient
   */
  async calculatePatientTotal(patientId, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const pipeline = [
        { $match: { patientId: patientId } },
        { $group: { _id: null, total: { $sum: '$amount' } } }
      ];
      
      const query = FinancialRecord.aggregate(pipeline);
      if (session) query.session(session);
      
      const results = await query.exec();
      return results.length > 0 ? results[0].total : 0;
    }, session);
    return result || 0;
  }

  /**
   * Complex search with multiple filters
   * @param {Object} filters - Filter criteria
   * @param {Object} options - Query options
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Array>} Array of financial record documents
   */
  async complexSearch(filters = {}, options = {}, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const queryFilters = {};

      // Patient ID filter
      if (filters.patientId) {
        queryFilters.patientId = filters.patientId;
      }

      // Payment status filter
      if (filters.paymentStatus && FinancialRecord.PaymentStatus.isValid(filters.paymentStatus)) {
        queryFilters.paymentStatus = filters.paymentStatus;
      }

      // Service type filter
      if (filters.serviceType && FinancialRecord.ServiceType.isValid(filters.serviceType)) {
        queryFilters.serviceType = filters.serviceType;
      }

      // Has diagnostic filter
      if (filters.hasDiagnostic === true) {
        queryFilters.diagnosticId = { $exists: true, $ne: null };
      }

      // Date range filter
      if (filters.dateRange) {
        queryFilters.billingDate = {};
        if (filters.dateRange.startDate) {
          queryFilters.billingDate.$gte = new Date(filters.dateRange.startDate);
        }
        if (filters.dateRange.endDate) {
          queryFilters.billingDate.$lte = new Date(filters.dateRange.endDate);
        }
      }

      // Amount range filter
      if (filters.amountRange) {
        queryFilters.amount = {};
        if (filters.amountRange.min !== undefined) {
          queryFilters.amount.$gte = filters.amountRange.min;
        }
        if (filters.amountRange.max !== undefined) {
          queryFilters.amount.$lte = filters.amountRange.max;
        }
      }

      const query = FinancialRecord.find(queryFilters)
        .sort({ billingDate: -1 });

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
   * Find all financial records with filters
   * @param {Object} filters - Filter criteria
   * @param {Object} options - Query options
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Array>} Array of financial record documents
   */
  async findAll(filters = {}, options = {}, session = null) {
    return await this.complexSearch(filters, options, session);
  }

  /**
   * Find all financial records (for totals calculation)
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Array>} Array of all financial record documents
   */
  async findAllForTotals(session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = FinancialRecord.find();
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || [];
  }

  /**
   * Generate unique record ID
   * @returns {Promise<string>} Unique record ID
   */
  async generateRecordId() {
    const crypto = require('crypto');
    const mongoose = require('mongoose');
    let unique = false;
    let recordId;
    
    while (!unique) {
      recordId = 'FIN-' + crypto.randomBytes(6).toString('hex').toUpperCase();
      const existing = await FinancialRecord.findOne({ recordId });
      if (!existing) {
        unique = true;
      }
    }
    
    return recordId;
  }

  /**
   * Create new financial record
   * @param {Object} recordData - Financial record data
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Object>} Created financial record document
   */
  async create(recordData, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      // Generate recordId before creating document (required field validation happens before pre-save hook)
      if (!recordData.recordId) {
        recordData.recordId = await this.generateRecordId();
      }
      
      const record = new FinancialRecord(recordData);
      if (session) {
        await record.save({ session });
      } else {
        await record.save();
      }
      return record;
    }, session);
    return result || null;
  }

  /**
   * Update financial record by ID
   * @param {string} id - Record ID
   * @param {Object} updateData - Data to update
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Object>} Updated financial record document
   */
  async updateById(id, updateData, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const options = { new: true, runValidators: true };
      if (session) options.session = session;
      
      return await FinancialRecord.findByIdAndUpdate(id, updateData, options);
    }, session);
    return result || null;
  }

  /**
   * Delete financial record by ID
   * @param {string} id - Record ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<boolean>} True if deleted
   */
  async deleteById(id, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const options = {};
      if (session) options.session = session;
      
      const deleted = await FinancialRecord.findByIdAndDelete(id, options);
      return !!deleted;
    }, session);
    return result || false;
  }

  /**
   * Delete financial records by patient ID (cascading deletion)
   * @param {string} patientId - Patient ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<number>} Number of deleted financial records
   */
  async deleteByPatientId(patientId, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const options = {};
      if (session) options.session = session;
      
      const deleteResult = await FinancialRecord.deleteMany({ patientId }, options);
      return deleteResult.deletedCount || 0;
    }, session);
    return result || 0;
  }

  /**
   * Count financial records matching filters
   * @param {Object} filters - Filter criteria
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<number>} Count of matching records
   */
  async count(filters = {}, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = FinancialRecord.countDocuments(filters);
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || 0;
  }

  /**
   * Check if financial record exists
   * @param {string} id - Record ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<boolean>} True if exists
   */
  async exists(id, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = FinancialRecord.exists({ _id: id });
      if (session) query.session(session);
      const result = await query.exec();
      return !!result;
    }, session);
    return result || false;
  }
}

module.exports = FinancialRecordRepository;
