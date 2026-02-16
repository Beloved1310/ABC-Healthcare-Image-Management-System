const BaseService = require('./BaseService');
const { FinancialRecord } = require('../models');
const { ValidationError, NotFoundError, ForbiddenError } = require('@ims/shared').errors;
const { 
  roundToCurrency, 
  add, 
  subtract, 
  multiply, 
  divide, 
  percentage, 
  sum,
  formatCurrency 
} = require('../utils/decimalPrecision');
const { 
  CostCategory, 
  getCategoryForServiceType, 
  categorizeRecords,
  getCategoryDisplayName 
} = require('../utils/costCategories');

/**
 * Financial Service
 * Calculates costs and generates financial summaries
 */
class FinancialService extends BaseService {
  constructor(financialRecordRepository, diagnosticClient, patientClient, authClient) {
    super({ financialRecordRepository });
    this.diagnosticClient = diagnosticClient;
    this.patientClient = patientClient;
    this.authClient = authClient;
  }

  /**
   * Get financial records with filters
   * @param {Object} filters - Filter criteria
   * @param {Object} options - Query options
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Records and totals
   */
  async getFinancialRecords(filters = {}, options = {}, currentUser) {
    try {
      // Business rule: Patients can only see their own records
      // Support both id and _id from JWT token
      if (currentUser.role === 'patient') {
        const userId = currentUser.id || currentUser._id;
        if (userId) {
          filters.patientId = userId.toString();
        }
      }

      const records = await this.repositories.financialRecordRepository.complexSearch(
        filters,
        options
      );

      // Calculate totals with decimal precision
      const amounts = records.map(r => r.amount || 0);
      const totalAmount = sum(amounts);
      const paidAmount = sum(
        records
          .filter(r => r.paymentStatus === 'paid')
          .map(r => r.amount || 0)
      );
      const pendingAmount = subtract(totalAmount, paidAmount);

      return {
        records,
        count: records.length,
        totals: {
          total: totalAmount,
          paid: paidAmount,
          pending: pendingAmount
        }
      };
    } catch (error) {
      this.handleError(error, 'GetFinancialRecords');
      throw error;
    }
  }

  /**
   * Get patient financial records
   * @param {string} patientId - Patient ID
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Patient financial records and summary
   */
  async getPatientFinancialRecords(patientId, currentUser) {
    try {
      this.validateObjectId(patientId, 'Patient ID');

      // Business rule: Check access permissions
      // Support both id and _id from JWT token
      const userId = currentUser.id || currentUser._id;
      const isOwnRecords = currentUser.role === 'patient' && 
        userId && userId.toString() === patientId;
      const isMedicalStaff = ['admin', 'doctor', 'radiologist'].includes(currentUser.role);

      if (!isOwnRecords && !isMedicalStaff) {
        throw new ForbiddenError('Access denied: Insufficient permissions');
      }

      const records = await this.repositories.financialRecordRepository.findByPatientId(patientId);

      // Calculate summary with decimal precision
      const amounts = records.map(r => r.amount || 0);
      const totalCost = sum(amounts);
      const paidCost = sum(
        records
          .filter(r => r.paymentStatus === 'paid')
          .map(r => r.amount || 0)
      );
      const pendingCost = subtract(totalCost, paidCost);

      // Group by service type
      const byServiceType = {};
      records.forEach(record => {
        if (!byServiceType[record.serviceType]) {
          byServiceType[record.serviceType] = {
            count: 0,
            total: 0,
            paid: 0
          };
        }
        byServiceType[record.serviceType].count++;
        byServiceType[record.serviceType].total = add(
          byServiceType[record.serviceType].total,
          record.amount || 0
        );
        if (record.paymentStatus === 'paid') {
          byServiceType[record.serviceType].paid = add(
            byServiceType[record.serviceType].paid,
            record.amount || 0
          );
        }
      });

      return {
        patientId,
        records,
        summary: {
          totalCost,
          paidCost,
          pendingCost,
          recordCount: records.length,
          byServiceType
        }
      };
    } catch (error) {
      this.handleError(error, 'GetPatientFinancialRecords');
      throw error;
    }
  }

  /**
   * Get financial record by ID with access control
   * @param {string} recordId - Financial record ID
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Financial record document
   */
  async getFinancialRecordById(recordId, currentUser) {
    try {
      this.validateObjectId(recordId, 'Record ID');

      const record = await this.repositories.financialRecordRepository.findById(recordId);
      if (!record) {
        throw new NotFoundError('FinancialRecord', recordId);
      }

      // Business rule: Check access permissions
      // Support both id and _id from JWT token
      const userId = currentUser.id || currentUser._id;
      const recordPatientId = record.patientId?.toString ? 
        record.patientId.toString() : 
        (record.patientId?._id ? record.patientId._id.toString() : String(record.patientId));
      
      const isOwnRecord = currentUser.role === 'patient' && 
        recordPatientId && 
        recordPatientId === (userId ? userId.toString() : String(userId));
      const isMedicalStaff = ['admin', 'doctor', 'radiologist'].includes(currentUser.role);

      if (!isOwnRecord && !isMedicalStaff) {
        throw new ForbiddenError('Access denied: Insufficient permissions');
      }

      return record;
    } catch (error) {
      this.handleError(error, 'GetFinancialRecordById');
      throw error;
    }
  }

  /**
   * Create financial record
   * @param {Object} recordData - Financial record data
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Created financial record
   */
  async createFinancialRecord(recordData, currentUser) {
    try {
      // Validate required fields
      this.validateRequiredFields(recordData, ['patientId', 'serviceType']);

      // Validate service type
      const { ServiceType } = require('../models/entities/FinancialRecord');
      if (!ServiceType.isValid(recordData.serviceType)) {
        throw new ValidationError(`Invalid service type. Must be one of: ${ServiceType.getAll().join(', ')}`, {
          serviceType: `Invalid service type: ${recordData.serviceType}`
        });
      }

      // Validate patient ID
      this.validateObjectId(recordData.patientId, 'Patient ID');

      // Validate imageId if provided
      if (recordData.imageId) {
        this.validateObjectId(recordData.imageId, 'Image ID');
      }

      // Validate diagnosticId if provided
      if (recordData.diagnosticId) {
        this.validateObjectId(recordData.diagnosticId, 'Diagnostic ID');
      }

      // Set default cost breakdown if not provided
      let costBreakdown = recordData.costBreakdown;
      if (!costBreakdown && recordData.amount) {
        // If amount is provided but no cost breakdown, create a simple breakdown
        costBreakdown = {
          baseAmount: recordData.amount,
          tax: 0,
          discount: 0,
          additionalFees: 0,
          totalAmount: recordData.amount
        };
      } else if (!costBreakdown) {
        // Default cost based on service type
        const defaultCosts = {
          'Image Upload': 50.00,
          'Image Review': 100.00,
          'Diagnostic Report': 150.00,
          'Consultation': 75.00
        };
        const baseAmount = defaultCosts[recordData.serviceType] || 0;
        costBreakdown = {
          baseAmount,
          tax: 0,
          discount: 0,
          additionalFees: 0,
          totalAmount: baseAmount
        };
      }

      // Ensure totalAmount is calculated
      if (!costBreakdown.totalAmount) {
        costBreakdown.totalAmount = (costBreakdown.baseAmount || 0) + 
                                   (costBreakdown.tax || 0) + 
                                   (costBreakdown.additionalFees || 0) - 
                                   (costBreakdown.discount || 0);
      }

      // Prepare record data
      // Convert string IDs to ObjectId for MongoDB
      const mongoose = require('mongoose');
      const sanitizedData = {
        patientId: mongoose.Types.ObjectId.isValid(recordData.patientId) 
          ? new mongoose.Types.ObjectId(recordData.patientId) 
          : recordData.patientId,
        serviceType: recordData.serviceType,
        costBreakdown,
        amount: costBreakdown.totalAmount,
        currency: recordData.currency || 'USD',
        paymentStatus: recordData.paymentStatus || 'pending',
        billingDate: recordData.billingDate || new Date(),
        notes: recordData.notes || ''
      };

      // Add optional fields with ObjectId conversion
      if (recordData.imageId) {
        sanitizedData.imageId = mongoose.Types.ObjectId.isValid(recordData.imageId)
          ? new mongoose.Types.ObjectId(recordData.imageId)
          : recordData.imageId;
      }
      if (recordData.diagnosticId) {
        sanitizedData.diagnosticId = mongoose.Types.ObjectId.isValid(recordData.diagnosticId)
          ? new mongoose.Types.ObjectId(recordData.diagnosticId)
          : recordData.diagnosticId;
      }
      if (recordData.paymentDate) {
        sanitizedData.paymentDate = recordData.paymentDate;
      }

      // Create financial record within transaction
      return await this.withTransaction(async (session) => {
        const record = await this.repositories.financialRecordRepository.create(sanitizedData, session);
        return record;
      });
    } catch (error) {
      this.handleError(error, 'CreateFinancialRecord');
      throw error;
    }
  }

  /**
   * Get total financial statistics (admin only)
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Total statistics
   */
  async getFinancialTotals(currentUser) {
    try {
      // Business rule: Only admins can view total statistics
      if (currentUser.role !== 'admin') {
        throw new ForbiddenError('Access denied: Only admins can view total statistics');
      }

      const allRecords = await this.repositories.financialRecordRepository.findAllForTotals();

      // Calculate overall totals with decimal precision
      const amounts = allRecords.map(r => r.amount || 0);
      const totalRevenue = sum(amounts);
      const paidRevenue = sum(
        allRecords
          .filter(r => r.paymentStatus === 'paid')
          .map(r => r.amount || 0)
      );

      // Group by patient (patientId is just an ObjectId in SOA, not populated)
      const patientTotals = {};
      allRecords.forEach(record => {
        // Handle both ObjectId and string patientId
        const patientId = record.patientId?.toString ? record.patientId.toString() : (record.patientId?._id?.toString() || record.patientId);
        if (!patientId) return;
        
        if (!patientTotals[patientId]) {
          patientTotals[patientId] = {
            patientId: patientId,
            totalAmount: 0,
            paidAmount: 0,
            recordCount: 0
          };
        }
        patientTotals[patientId].totalAmount = add(
          patientTotals[patientId].totalAmount,
          record.amount || 0
        );
        patientTotals[patientId].recordCount += 1;
        if (record.paymentStatus === 'paid') {
          patientTotals[patientId].paidAmount = add(
            patientTotals[patientId].paidAmount,
            record.amount || 0
          );
        }
      });

      // Group by service type
      const serviceTypeTotals = {};
      allRecords.forEach(record => {
        if (!serviceTypeTotals[record.serviceType]) {
          serviceTypeTotals[record.serviceType] = {
            totalAmount: 0,
            paidAmount: 0,
            count: 0
          };
        }
        serviceTypeTotals[record.serviceType].totalAmount = add(
          serviceTypeTotals[record.serviceType].totalAmount,
          record.amount || 0
        );
        serviceTypeTotals[record.serviceType].count += 1;
        if (record.paymentStatus === 'paid') {
          serviceTypeTotals[record.serviceType].paidAmount = add(
            serviceTypeTotals[record.serviceType].paidAmount,
            record.amount || 0
          );
        }
      });

      // Group by payment status
      const paymentStatusTotals = {};
      allRecords.forEach(record => {
        if (!paymentStatusTotals[record.paymentStatus]) {
          paymentStatusTotals[record.paymentStatus] = {
            count: 0,
            totalAmount: 0
          };
        }
        paymentStatusTotals[record.paymentStatus].count += 1;
        paymentStatusTotals[record.paymentStatus].totalAmount = add(
          paymentStatusTotals[record.paymentStatus].totalAmount,
          record.amount || 0
        );
      });

      return {
        overall: {
          totalRevenue,
          paidRevenue,
          pendingRevenue: subtract(totalRevenue, paidRevenue),
          totalRecords: allRecords.length
        },
        perPatient: Object.values(patientTotals),
        perServiceType: serviceTypeTotals,
        perPaymentStatus: paymentStatusTotals
      };
    } catch (error) {
      this.handleError(error, 'GetFinancialTotals');
      throw error;
    }
  }

  /**
   * Update payment status
   * @param {string} recordId - Financial record ID
   * @param {Object} updateData - Payment update data
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Updated financial record
   */
  async updatePaymentStatus(recordId, updateData, currentUser) {
    try {
      // Business rule: Only admins can update payment status
      if (currentUser.role !== 'admin') {
        throw new ForbiddenError('Access denied: Only admins can update payment status');
      }

      this.validateObjectId(recordId, 'Record ID');

      // Validate payment status
      if (updateData.paymentStatus && 
          !FinancialRecord.PaymentStatus.isValid(updateData.paymentStatus)) {
        throw new ValidationError(`Invalid payment status. Must be one of: ${FinancialRecord.PaymentStatus.getAll().join(', ')}`, {
          paymentStatus: `Invalid payment status: ${updateData.paymentStatus}`
        });
      }

      const record = await this.repositories.financialRecordRepository.findById(recordId);
      if (!record) {
        throw new NotFoundError('FinancialRecord', recordId);
      }

      return await this.withTransaction(async (session) => {
        const updated = await this.repositories.financialRecordRepository.updateById(
          recordId,
          updateData,
          session
        );
        return updated;
      });
    } catch (error) {
      this.handleError(error, 'UpdatePaymentStatus');
      throw error;
    }
  }

  /**
   * Calculate cost breakdown
   * @param {number} baseAmount - Base amount
   * @param {number} taxRate - Tax rate percentage
   * @param {number} discount - Discount amount
   * @param {number} additionalFees - Additional fees
   * @returns {Object} Cost breakdown
   */
  calculateCostBreakdown(baseAmount, taxRate = 0, discount = 0, additionalFees = 0) {
    // Business rule: Validate amounts
    if (baseAmount < 0) {
      throw new ValidationError('Base amount cannot be negative', {
        baseAmount: 'Base amount must be non-negative'
      });
    }
    if (taxRate < 0 || taxRate > 100) {
      throw new ValidationError('Tax rate must be between 0 and 100', {
        taxRate: `Tax rate (${taxRate}) must be between 0 and 100`
      });
    }
    if (discount < 0) {
      throw new ValidationError('Discount cannot be negative', {
        discount: 'Discount must be non-negative'
      });
    }
    if (additionalFees < 0) {
      throw new ValidationError('Additional fees cannot be negative', {
        additionalFees: 'Additional fees must be non-negative'
      });
    }

    // Calculate with decimal precision first to get total before discount
    const tax = percentage(baseAmount, taxRate);
    const subtotal = add(baseAmount, tax);
    const withFees = add(subtotal, additionalFees);
    
    // Business rule: Discount cannot exceed the total amount (base + tax + fees)
    if (discount > withFees) {
      throw new ValidationError(`Discount cannot exceed the total amount (base + tax + fees). Maximum discount: ${withFees}`, {
        discount: `Discount (${discount}) exceeds total amount (${withFees})`
      });
    }
    
    const totalAmount = Math.max(0, subtract(withFees, discount));

    return {
      baseAmount: roundToCurrency(baseAmount),
      tax: roundToCurrency(tax),
      discount: roundToCurrency(discount),
      additionalFees: roundToCurrency(additionalFees),
      totalAmount: roundToCurrency(totalAmount)
    };
  }

  /**
   * Calculate system-wide financial metrics
   * @param {Object} filters - Filter criteria (dateRange, etc.)
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} System metrics
   */
  async calculateSystemMetrics(filters = {}, currentUser) {
    try {
      // Business rule: Only admins can view system metrics
      if (currentUser.role !== 'admin') {
        throw new ForbiddenError('Access denied: Only admins can view system metrics');
      }

      // Build search filters
      const searchFilters = {};
      if (filters.dateRange) {
        if (filters.dateRange.startDate) {
          searchFilters.billingDate = { $gte: new Date(filters.dateRange.startDate) };
        }
        if (filters.dateRange.endDate) {
          const endDate = new Date(filters.dateRange.endDate);
          endDate.setHours(23, 59, 59, 999); // Include entire end date
          if (searchFilters.billingDate) {
            searchFilters.billingDate.$lte = endDate;
          } else {
            searchFilters.billingDate = { $lte: endDate };
          }
        }
      }

      const records = await this.repositories.financialRecordRepository.complexSearch(searchFilters);

      // Calculate revenue totals
      const amounts = records.map(r => r.amount || 0);
      const totalRevenue = sum(amounts);
      const paidRevenue = sum(
        records
          .filter(r => r.paymentStatus === 'paid')
          .map(r => r.amount || 0)
      );
      const pendingRevenue = subtract(totalRevenue, paidRevenue);
      const paidPercentage = totalRevenue > 0 
        ? roundToCurrency(divide(paidRevenue, totalRevenue) * 100)
        : 0;

      // Group by category (service type)
      const byCategory = {};
      records.forEach(record => {
        const category = getCategoryForServiceType(record.serviceType);
        const categoryKey = category || CostCategory.OTHER;
        const displayName = getCategoryDisplayName(categoryKey);

        if (!byCategory[categoryKey]) {
          byCategory[categoryKey] = {
            displayName,
            total: 0,
            paid: 0,
            pending: 0,
            count: 0
          };
        }

        byCategory[categoryKey].count++;
        byCategory[categoryKey].total = add(byCategory[categoryKey].total, record.amount || 0);
        
        if (record.paymentStatus === 'paid') {
          byCategory[categoryKey].paid = add(byCategory[categoryKey].paid, record.amount || 0);
        } else {
          byCategory[categoryKey].pending = add(byCategory[categoryKey].pending, record.amount || 0);
        }
      });

      // Calculate payment status distribution
      const paymentStatusDistribution = {};
      records.forEach(record => {
        const status = record.paymentStatus || 'pending';
        if (!paymentStatusDistribution[status]) {
          paymentStatusDistribution[status] = {
            count: 0,
            amount: 0,
            percentage: 0
          };
        }
        paymentStatusDistribution[status].count++;
        paymentStatusDistribution[status].amount = add(
          paymentStatusDistribution[status].amount,
          record.amount || 0
        );
      });

      // Calculate percentages for payment status
      Object.keys(paymentStatusDistribution).forEach(status => {
        const statusData = paymentStatusDistribution[status];
        statusData.percentage = totalRevenue > 0
          ? roundToCurrency(divide(statusData.amount, totalRevenue) * 100)
          : 0;
      });

      return {
        revenue: {
          total: roundToCurrency(totalRevenue),
          paid: roundToCurrency(paidRevenue),
          pending: roundToCurrency(pendingRevenue),
          paidPercentage: roundToCurrency(paidPercentage)
        },
        byCategory,
        paymentStatusDistribution
      };
    } catch (error) {
      this.handleError(error, 'CalculateSystemMetrics');
      throw error;
    }
  }

  /**
   * Delete financial record
   * @param {string} recordId - Financial record ID
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<boolean>} True if deleted
   */
  async deleteFinancialRecord(recordId, currentUser) {
    try {
      // Business rule: Only admins can delete financial records
      if (currentUser.role !== 'admin') {
        throw new ForbiddenError('Access denied: Only admins can delete financial records');
      }

      this.validateObjectId(recordId, 'Record ID');

      const record = await this.repositories.financialRecordRepository.findById(recordId);
      if (!record) {
        throw new NotFoundError('FinancialRecord', recordId);
      }

      return await this.withTransaction(async (session) => {
        const result = await this.repositories.financialRecordRepository.deleteById(recordId, session);
        return result;
      });
    } catch (error) {
      this.handleError(error, 'DeleteFinancialRecord');
      throw error;
    }
  }

  /**
   * Generate financial report by patient
   * @param {Object} filters - Filter criteria
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Report by patient
   */
  async generateReportByPatient(filters = {}, currentUser) {
    try {
      // Business rule: Only admins can generate reports
      if (currentUser.role !== 'admin') {
        throw new ForbiddenError('Access denied: Only admins can generate financial reports');
      }

      // Build search filters
      const searchFilters = {};
      if (filters.dateRange) {
        if (filters.dateRange.startDate) {
          searchFilters.billingDate = { $gte: new Date(filters.dateRange.startDate) };
        }
        if (filters.dateRange.endDate) {
          const endDate = new Date(filters.dateRange.endDate);
          endDate.setHours(23, 59, 59, 999);
          if (searchFilters.billingDate) {
            searchFilters.billingDate.$lte = endDate;
          } else {
            searchFilters.billingDate = { $lte: endDate };
          }
        }
      }
      if (filters.patientId) {
        searchFilters.patientId = filters.patientId;
      }

      const records = await this.repositories.financialRecordRepository.complexSearch(searchFilters);

      // Group by patient (patientId is just an ObjectId in SOA, not populated)
      const patientGroups = {};
      records.forEach(record => {
        // Handle both ObjectId and string patientId
        const patientId = record.patientId?.toString ? record.patientId.toString() : (record.patientId?._id?.toString() || record.patientId);
        if (!patientId) return;

        if (!patientGroups[patientId]) {
          patientGroups[patientId] = {
            patientId: patientId,
            patientName: 'Unknown', // Will be fetched from patient-service
            records: [],
            totals: {
              total: 0,
              paid: 0,
              pending: 0
            },
            byCategory: {},
            byServiceType: {},
            recordCount: 0
          };
        }

        patientGroups[patientId].records.push(record);
        patientGroups[patientId].recordCount++;
        
        // Add to totals
        patientGroups[patientId].totals.total = add(
          patientGroups[patientId].totals.total,
          record.amount || 0
        );
        
        if (record.paymentStatus === 'paid') {
          patientGroups[patientId].totals.paid = add(
            patientGroups[patientId].totals.paid,
            record.amount || 0
          );
        } else {
          patientGroups[patientId].totals.pending = add(
            patientGroups[patientId].totals.pending,
            record.amount || 0
          );
        }

        // Group by category
        const category = getCategoryForServiceType(record.serviceType);
        const categoryKey = category || CostCategory.OTHER;
        if (!patientGroups[patientId].byCategory[categoryKey]) {
          patientGroups[patientId].byCategory[categoryKey] = {
            displayName: getCategoryDisplayName(categoryKey),
            total: 0,
            paid: 0,
            pending: 0
          };
        }
        patientGroups[patientId].byCategory[categoryKey].total = add(
          patientGroups[patientId].byCategory[categoryKey].total,
          record.amount || 0
        );
        if (record.paymentStatus === 'paid') {
          patientGroups[patientId].byCategory[categoryKey].paid = add(
            patientGroups[patientId].byCategory[categoryKey].paid,
            record.amount || 0
          );
        } else {
          patientGroups[patientId].byCategory[categoryKey].pending = add(
            patientGroups[patientId].byCategory[categoryKey].pending,
            record.amount || 0
          );
        }

        // Group by service type
        if (!patientGroups[patientId].byServiceType[record.serviceType]) {
          patientGroups[patientId].byServiceType[record.serviceType] = {
            total: 0,
            paid: 0,
            pending: 0,
            count: 0
          };
        }
        patientGroups[patientId].byServiceType[record.serviceType].count++;
        patientGroups[patientId].byServiceType[record.serviceType].total = add(
          patientGroups[patientId].byServiceType[record.serviceType].total,
          record.amount || 0
        );
        if (record.paymentStatus === 'paid') {
          patientGroups[patientId].byServiceType[record.serviceType].paid = add(
            patientGroups[patientId].byServiceType[record.serviceType].paid,
            record.amount || 0
          );
        } else {
          patientGroups[patientId].byServiceType[record.serviceType].pending = add(
            patientGroups[patientId].byServiceType[record.serviceType].pending,
            record.amount || 0
          );
        }
      });

      // Calculate summary
      const amounts = records.map(r => r.amount || 0);
      const totalRevenue = sum(amounts);
      const paidRevenue = sum(
        records
          .filter(r => r.paymentStatus === 'paid')
          .map(r => r.amount || 0)
      );
      const pendingRevenue = subtract(totalRevenue, paidRevenue);

      // Fetch patient data from patient-service/auth-service
      const token = currentUser.token || '';
      const patientIds = Object.keys(patientGroups);
      const patientDataMap = {};

      // Fetch patient data in parallel (with error handling for unavailable services)
      await Promise.all(
        patientIds.map(async (patientId) => {
          try {
            // Try patient-service first
            const patientResponse = await this.patientClient.get(`/api/patients/${patientId}`, {
              headers: { Authorization: `Bearer ${token}` }
            }).catch(() => {
              // If patient-service fails, try auth-service
              // Auth-service route: /api/auth/users/:id
              return this.authClient && this.authClient.get(`/api/auth/users/${patientId}`, {
                headers: { Authorization: `Bearer ${token}` }
              }).catch(() => null);
            });

            // ServiceClient.get() returns response.data, so patientResponse = { success: true, data: { user/patient } }
            if (patientResponse?.data) {
              const patient = patientResponse.data.patient || patientResponse.data.user || patientResponse.data;
              if (patient && (patient.firstName || patient.name)) {
                patientDataMap[patientId] = {
                  patientId: patient._id?.toString() || patient.id?.toString() || patientId,
                  patientName: patient.firstName && patient.lastName
                    ? `${patient.firstName} ${patient.lastName}`.trim()
                    : (patient.name || `${patient.firstName || ''} ${patient.lastName || ''}`.trim() || 'Unknown')
                };
              }
            }
          } catch (error) {
            // If fetching fails, use default 'Unknown'
            patientDataMap[patientId] = {
              patientId: patientId,
              patientName: 'Unknown'
            };
          }
        })
      );

      // Merge patient data into groups
      Object.keys(patientGroups).forEach(patientId => {
        if (patientDataMap[patientId]) {
          patientGroups[patientId].patientId = patientDataMap[patientId].patientId;
          patientGroups[patientId].patientName = patientDataMap[patientId].patientName;
        }
      });

      // Convert to array and round totals
      const patients = Object.values(patientGroups).map(patient => ({
        ...patient,
        totals: {
          total: roundToCurrency(patient.totals.total),
          paid: roundToCurrency(patient.totals.paid),
          pending: roundToCurrency(patient.totals.pending)
        },
        byCategory: Object.keys(patient.byCategory).reduce((acc, key) => {
          acc[key] = {
            ...patient.byCategory[key],
            total: roundToCurrency(patient.byCategory[key].total),
            paid: roundToCurrency(patient.byCategory[key].paid),
            pending: roundToCurrency(patient.byCategory[key].pending)
          };
          return acc;
        }, {}),
        byServiceType: Object.keys(patient.byServiceType).reduce((acc, key) => {
          acc[key] = {
            ...patient.byServiceType[key],
            total: roundToCurrency(patient.byServiceType[key].total),
            paid: roundToCurrency(patient.byServiceType[key].paid),
            pending: roundToCurrency(patient.byServiceType[key].pending)
          };
          return acc;
        }, {})
      }));

      return {
        reportType: 'byPatient',
        period: {
          startDate: filters.dateRange?.startDate || null,
          endDate: filters.dateRange?.endDate || null
        },
        summary: {
          totalPatients: patients.length,
          totalRevenue: roundToCurrency(totalRevenue),
          paidRevenue: roundToCurrency(paidRevenue),
          pendingRevenue: roundToCurrency(pendingRevenue),
          totalRecords: records.length
        },
        patients,
        generatedAt: new Date()
      };
    } catch (error) {
      this.handleError(error, 'GenerateReportByPatient');
      throw error;
    }
  }

  /**
   * Generate financial report by time period
   * @param {Object} filters - Filter criteria
   * @param {string} periodType - 'daily', 'weekly', 'monthly', 'yearly'
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Report by time period
   */
  async generateReportByTimePeriod(filters = {}, periodType = 'monthly', currentUser) {
    try {
      // Business rule: Only admins can generate reports
      if (currentUser.role !== 'admin') {
        throw new ForbiddenError('Access denied: Only admins can generate financial reports');
      }

      // Build search filters
      const searchFilters = {};
      if (filters.dateRange) {
        if (filters.dateRange.startDate) {
          searchFilters.billingDate = { $gte: new Date(filters.dateRange.startDate) };
        }
        if (filters.dateRange.endDate) {
          const endDate = new Date(filters.dateRange.endDate);
          endDate.setHours(23, 59, 59, 999);
          if (searchFilters.billingDate) {
            searchFilters.billingDate.$lte = endDate;
          } else {
            searchFilters.billingDate = { $lte: endDate };
          }
        }
      }

      const records = await this.repositories.financialRecordRepository.complexSearch(searchFilters);

      // Group by time period
      const periodStats = {};
      records.forEach(record => {
        const periodKey = this.getPeriodKey(record.billingDate, periodType);
        if (!periodStats[periodKey]) {
          periodStats[periodKey] = {
            period: periodKey,
            totals: {
              total: 0,
              paid: 0,
              pending: 0
            },
            byCategory: {},
            recordCount: 0
          };
        }

        periodStats[periodKey].recordCount++;
        periodStats[periodKey].totals.total = add(
          periodStats[periodKey].totals.total,
          record.amount || 0
        );

        if (record.paymentStatus === 'paid') {
          periodStats[periodKey].totals.paid = add(
            periodStats[periodKey].totals.paid,
            record.amount || 0
          );
        } else {
          periodStats[periodKey].totals.pending = add(
            periodStats[periodKey].totals.pending,
            record.amount || 0
          );
        }

        // Group by category
        const category = getCategoryForServiceType(record.serviceType);
        const categoryKey = category || CostCategory.OTHER;
        if (!periodStats[periodKey].byCategory[categoryKey]) {
          periodStats[periodKey].byCategory[categoryKey] = {
            displayName: getCategoryDisplayName(categoryKey),
            total: 0,
            paid: 0,
            pending: 0
          };
        }
        periodStats[periodKey].byCategory[categoryKey].total = add(
          periodStats[periodKey].byCategory[categoryKey].total,
          record.amount || 0
        );
        if (record.paymentStatus === 'paid') {
          periodStats[periodKey].byCategory[categoryKey].paid = add(
            periodStats[periodKey].byCategory[categoryKey].paid,
            record.amount || 0
          );
        } else {
          periodStats[periodKey].byCategory[categoryKey].pending = add(
            periodStats[periodKey].byCategory[categoryKey].pending,
            record.amount || 0
          );
        }
      });

      // Convert to array and sort chronologically
      const periods = Object.values(periodStats)
        .map(period => ({
          ...period,
          totals: {
            total: roundToCurrency(period.totals.total),
            paid: roundToCurrency(period.totals.paid),
            pending: roundToCurrency(period.totals.pending)
          },
          byCategory: Object.keys(period.byCategory).reduce((acc, key) => {
            acc[key] = {
              ...period.byCategory[key],
              total: roundToCurrency(period.byCategory[key].total),
              paid: roundToCurrency(period.byCategory[key].paid),
              pending: roundToCurrency(period.byCategory[key].pending)
            };
            return acc;
          }, {})
        }))
        .sort((a, b) => {
          // Sort chronologically
          return a.period.localeCompare(b.period);
        });

      // Calculate overall summary
      const amounts = records.map(r => r.amount || 0);
      const totalRevenue = sum(amounts);
      const paidRevenue = sum(
        records
          .filter(r => r.paymentStatus === 'paid')
          .map(r => r.amount || 0)
      );
      const pendingRevenue = subtract(totalRevenue, paidRevenue);

      return {
        reportType: 'byTimePeriod',
        periodType,
        period: {
          startDate: filters.dateRange?.startDate || null,
          endDate: filters.dateRange?.endDate || null
        },
        summary: {
          totalPeriods: periods.length,
          totalRevenue: roundToCurrency(totalRevenue),
          paidRevenue: roundToCurrency(paidRevenue),
          pendingRevenue: roundToCurrency(pendingRevenue),
          totalRecords: records.length
        },
        periods,
        generatedAt: new Date()
      };
    } catch (error) {
      this.handleError(error, 'GenerateReportByTimePeriod');
      throw error;
    }
  }

  /**
   * Generate financial report by diagnosis type
   * @param {Object} filters - Filter criteria
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Report by diagnosis type
   */
  async generateReportByDiagnosisType(filters = {}, currentUser) {
    try {
      // Business rule: Only admins can generate reports
      if (currentUser.role !== 'admin') {
        throw new ForbiddenError('Access denied: Only admins can generate financial reports');
      }

      // Build search filters - only get records with diagnostics
      const searchFilters = {
        diagnosticId: { $exists: true, $ne: null }
      };
      if (filters.dateRange) {
        if (filters.dateRange.startDate) {
          searchFilters.billingDate = { $gte: new Date(filters.dateRange.startDate) };
        }
        if (filters.dateRange.endDate) {
          const endDate = new Date(filters.dateRange.endDate);
          endDate.setHours(23, 59, 59, 999);
          if (searchFilters.billingDate) {
            searchFilters.billingDate.$lte = endDate;
          } else {
            searchFilters.billingDate = { $lte: endDate };
          }
        }
      }

      const records = await this.repositories.financialRecordRepository.complexSearch(searchFilters);

      // Fetch diagnosis data from diagnostic-service
      const token = currentUser.token || '';
      const diagnosticIds = [...new Set(
        records
          .map(record => {
            // Handle both ObjectId and string diagnosticId
            return record.diagnosticId?.toString ? record.diagnosticId.toString() : (record.diagnosticId?._id?.toString() || record.diagnosticId);
          })
          .filter(id => id)
      )];

      const diagnosisDataMap = {};

      // Fetch diagnosis data in parallel (with error handling for unavailable services)
      await Promise.all(
        diagnosticIds.map(async (diagnosticId) => {
          try {
            const diagnosticResponse = await this.diagnosticClient.get(`/api/diagnostics/${diagnosticId}`, {
              headers: { Authorization: `Bearer ${token}` }
            }).catch(() => null);

            // ServiceClient.get() returns response.data, so diagnosticResponse = { success: true, data: { diagnostic } }
            if (diagnosticResponse?.data) {
              const diagnostic = diagnosticResponse.data.diagnostic || diagnosticResponse.data;
              if (diagnostic && diagnostic.diagnosis) {
                diagnosisDataMap[diagnosticId] = diagnostic.diagnosis;
              } else {
                // If diagnosis field not found, use default
                diagnosisDataMap[diagnosticId] = 'Unknown Diagnosis';
              }
            } else {
              // If no data, use default
              diagnosisDataMap[diagnosticId] = 'Unknown Diagnosis';
            }
          } catch (error) {
            // If fetching fails, use default 'Unknown Diagnosis'
            diagnosisDataMap[diagnosticId] = 'Unknown Diagnosis';
          }
        })
      );

      // Group by diagnosis type
      const diagnosisGroups = {};
      const patientSet = new Set();

      records.forEach(record => {
        // Handle both ObjectId and string diagnosticId
        const diagnosticId = record.diagnosticId?.toString ? record.diagnosticId.toString() : (record.diagnosticId?._id?.toString() || record.diagnosticId);
        const diagnosis = diagnosticId && diagnosisDataMap[diagnosticId] 
          ? diagnosisDataMap[diagnosticId] 
          : 'Unknown Diagnosis';
        const diagnosisKey = diagnosis;

        if (!diagnosisGroups[diagnosisKey]) {
          diagnosisGroups[diagnosisKey] = {
            diagnosis: diagnosisKey,
            totals: {
              total: 0,
              paid: 0,
              pending: 0
            },
            byCategory: {},
            patientCount: 0,
            recordCount: 0,
            patients: new Set()
          };
        }

        diagnosisGroups[diagnosisKey].recordCount++;
        diagnosisGroups[diagnosisKey].totals.total = add(
          diagnosisGroups[diagnosisKey].totals.total,
          record.amount || 0
        );

        if (record.paymentStatus === 'paid') {
          diagnosisGroups[diagnosisKey].totals.paid = add(
            diagnosisGroups[diagnosisKey].totals.paid,
            record.amount || 0
          );
        } else {
          diagnosisGroups[diagnosisKey].totals.pending = add(
            diagnosisGroups[diagnosisKey].totals.pending,
            record.amount || 0
          );
        }

        // Track unique patients (patientId is just an ObjectId in SOA)
        const patientId = record.patientId?.toString ? record.patientId.toString() : (record.patientId?._id?.toString() || record.patientId);
        if (patientId) {
          diagnosisGroups[diagnosisKey].patients.add(patientId);
          patientSet.add(patientId);
        }

        // Group by category
        const category = getCategoryForServiceType(record.serviceType);
        const categoryKey = category || CostCategory.OTHER;
        if (!diagnosisGroups[diagnosisKey].byCategory[categoryKey]) {
          diagnosisGroups[diagnosisKey].byCategory[categoryKey] = {
            displayName: getCategoryDisplayName(categoryKey),
            total: 0,
            paid: 0,
            pending: 0
          };
        }
        diagnosisGroups[diagnosisKey].byCategory[categoryKey].total = add(
          diagnosisGroups[diagnosisKey].byCategory[categoryKey].total,
          record.amount || 0
        );
        if (record.paymentStatus === 'paid') {
          diagnosisGroups[diagnosisKey].byCategory[categoryKey].paid = add(
            diagnosisGroups[diagnosisKey].byCategory[categoryKey].paid,
            record.amount || 0
          );
        } else {
          diagnosisGroups[diagnosisKey].byCategory[categoryKey].pending = add(
            diagnosisGroups[diagnosisKey].byCategory[categoryKey].pending,
            record.amount || 0
          );
        }
      });

      // Convert to array and calculate patient counts
      const diagnoses = Object.values(diagnosisGroups).map(group => ({
        diagnosis: group.diagnosis,
        totals: {
          total: roundToCurrency(group.totals.total),
          paid: roundToCurrency(group.totals.paid),
          pending: roundToCurrency(group.totals.pending)
        },
        byCategory: Object.keys(group.byCategory).reduce((acc, key) => {
          acc[key] = {
            ...group.byCategory[key],
            total: roundToCurrency(group.byCategory[key].total),
            paid: roundToCurrency(group.byCategory[key].paid),
            pending: roundToCurrency(group.byCategory[key].pending)
          };
          return acc;
        }, {}),
        patientCount: group.patients.size,
        recordCount: group.recordCount
      }));

      // Calculate overall summary
      const amounts = records.map(r => r.amount || 0);
      const totalRevenue = sum(amounts);
      const paidRevenue = sum(
        records
          .filter(r => r.paymentStatus === 'paid')
          .map(r => r.amount || 0)
      );
      const pendingRevenue = subtract(totalRevenue, paidRevenue);

      return {
        reportType: 'byDiagnosisType',
        period: {
          startDate: filters.dateRange?.startDate || null,
          endDate: filters.dateRange?.endDate || null
        },
        summary: {
          totalDiagnoses: diagnoses.length,
          totalPatients: patientSet.size,
          totalRevenue: roundToCurrency(totalRevenue),
          paidRevenue: roundToCurrency(paidRevenue),
          pendingRevenue: roundToCurrency(pendingRevenue),
          totalRecords: records.length
        },
        diagnoses,
        generatedAt: new Date()
      };
    } catch (error) {
      this.handleError(error, 'GenerateReportByDiagnosisType');
      throw error;
    }
  }

  /**
   * Get period key for time-based grouping
   * @param {Date} date - Date to get period for
   * @param {string} periodType - 'daily', 'weekly', 'monthly', 'yearly'
   * @returns {string} Period key
   */
  getPeriodKey(date, periodType) {
    const d = new Date(date);
    switch (periodType) {
      case 'daily':
        return d.toISOString().split('T')[0]; // YYYY-MM-DD
      case 'weekly':
        const weekStart = new Date(d);
        weekStart.setDate(d.getDate() - d.getDay());
        return weekStart.toISOString().split('T')[0];
      case 'monthly':
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; // YYYY-MM
      case 'yearly':
        return String(d.getFullYear()); // YYYY
      default:
        return d.toISOString().split('T')[0];
    }
  }
}

module.exports = FinancialService;
