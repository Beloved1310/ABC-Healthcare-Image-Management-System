const { financialService } = require("../services");
const { asyncHandler } = require("../middleware/errorHandler");
const { NotFoundError, BadRequestError } = require("@ims/shared").errors;
const { formatFinancialReportCSV, formatFinancialReportPDF } = require('../utils/exportFormats');

class FinancialController {
  /**
   * Get financial records
   */
  getFinancialRecords = asyncHandler(async (req, res) => {
    const filters = {};
    if (req.query.patientId) filters.patientId = req.query.patientId;
    if (req.query.paymentStatus) filters.paymentStatus = req.query.paymentStatus;
    if (req.query.serviceType) filters.serviceType = req.query.serviceType;
    if (req.query.startDate || req.query.endDate) {
      filters.dateRange = {
        startDate: req.query.startDate,
        endDate: req.query.endDate
      };
    }

    const options = {
      limit: req.pagination?.limit || 10,
      skip: req.pagination?.skip || 0,
      sort: req.query.sort || { billingDate: -1 }
    };

    const result = await financialService.getFinancialRecords(filters, options, req.user);
    // Get total count for pagination - apply same patient filtering
    const FinancialRecordRepository = require('../repositories/FinancialRecordRepository');
    const financialRecordRepository = new FinancialRecordRepository();
    const countFilters = { ...filters };
    // Ensure patient filtering is applied for count as well
    if (req.user.role === 'patient') {
      // Support both id and _id from JWT token
      countFilters.patientId = req.user.id || req.user._id;
    }
    const total = await financialRecordRepository.count(countFilters);
    
    const paginationInfo = req.pagination || { page: 1, limit: 10 };
    const totalPages = Math.ceil(total / paginationInfo.limit);
    
    res.json({
      success: true,
      data: {
        records: result.records || [],
        totals: result.totals,
        pagination: {
          page: paginationInfo.page,
          limit: paginationInfo.limit,
          total,
          totalPages,
          hasNextPage: paginationInfo.page < totalPages,
          hasPrevPage: paginationInfo.page > 1
        }
      }
    });
  });

  /**
   * Create financial record
   */
  createFinancialRecord = asyncHandler(async (req, res) => {
    const logger = require('@ims/shared').utils.logger;
    
    // Log incoming request for debugging
    logger.debug('Creating financial record', {
      patientId: req.body.patientId,
      serviceType: req.body.serviceType,
      imageId: req.body.imageId,
      amount: req.body.amount
    });
    
    const record = await financialService.createFinancialRecord(req.body, req.user);
    
    // Log successful creation
    logger.info('Financial record created successfully', {
      recordId: record.recordId,
      patientId: record.patientId,
      serviceType: record.serviceType,
      amount: record.amount
    });
    
    res.status(201).json({
      success: true,
      message: 'Financial record created successfully',
      data: { record }
    });
  });

  /**
   * Get patient financial records
   */
  getPatientFinancialRecords = asyncHandler(async (req, res) => {
    const result = await financialService.getPatientFinancialRecords(req.params.patientId, req.user);
    res.json({
      success: true,
      data: result
    });
  });

  /**
   * Get financial totals
   */
  getFinancialTotals = asyncHandler(async (req, res) => {
    const totals = await financialService.getFinancialTotals(req.user);
    res.json({
      success: true,
      data: totals
    });
  });

  /**
   * Update payment status
   */
  updatePaymentStatus = asyncHandler(async (req, res) => {
    const record = await financialService.updatePaymentStatus(req.params.id, req.body, req.user);
    res.json({
      success: true,
      data: { record }
    });
  });

  /**
   * Delete financial record
   */
  deleteFinancialRecord = asyncHandler(async (req, res) => {
    const result = await financialService.deleteFinancialRecord(req.params.id, req.user);
    if (!result) {
      throw new NotFoundError('Financial record', req.params.id);
    }
    res.status(200).json({ 
      success: true,
      message: 'Financial record deleted successfully' 
    });
  });

  /**
   * Generate financial report by patient
   */
  generateReportByPatient = asyncHandler(async (req, res) => {
    const filters = {};
    if (req.query.startDate) filters.dateRange = { startDate: req.query.startDate };
    if (req.query.endDate) {
      filters.dateRange = { ...filters.dateRange, endDate: req.query.endDate };
    }
    if (req.query.patientId) filters.patientId = req.query.patientId;

    const report = await financialService.generateReportByPatient(filters, req.user);
    res.json({
      success: true,
      data: report
    });
  });

  /**
   * Generate financial report by time period
   */
  generateReportByTimePeriod = asyncHandler(async (req, res) => {
    const filters = {};
    if (req.query.startDate) filters.dateRange = { startDate: req.query.startDate };
    if (req.query.endDate) {
      filters.dateRange = { ...filters.dateRange, endDate: req.query.endDate };
    }
    const periodType = req.query.periodType || 'monthly';

    const report = await financialService.generateReportByTimePeriod(
      filters, 
      periodType, 
      req.user
    );
    res.json({
      success: true,
      data: report
    });
  });

  /**
   * Generate financial report by diagnosis type
   */
  generateReportByDiagnosisType = asyncHandler(async (req, res) => {
    const filters = {};
    if (req.query.startDate) filters.dateRange = { startDate: req.query.startDate };
    if (req.query.endDate) {
      filters.dateRange = { ...filters.dateRange, endDate: req.query.endDate };
    }

    const report = await financialService.generateReportByDiagnosisType(filters, req.user);
    res.json({
      success: true,
      data: report
    });
  });

  /**
   * Calculate system-wide metrics
   */
  calculateSystemMetrics = asyncHandler(async (req, res) => {
    const filters = {};
    if (req.query.startDate) filters.dateRange = { startDate: req.query.startDate };
    if (req.query.endDate) {
      filters.dateRange = { ...filters.dateRange, endDate: req.query.endDate };
    }

    const metrics = await financialService.calculateSystemMetrics(filters, req.user);
    res.json({
      success: true,
      data: metrics
    });
  });

  /**
   * Export financial report as CSV
   */
  exportReportCSV = asyncHandler(async (req, res) => {
    const reportType = req.query.reportType || 'byPatient';
    const filters = {};
    if (req.query.startDate) filters.dateRange = { startDate: req.query.startDate };
    if (req.query.endDate) {
      filters.dateRange = { ...filters.dateRange, endDate: req.query.endDate };
    }

    let report;
    switch (reportType) {
      case 'byPatient':
        report = await financialService.generateReportByPatient(filters, req.user);
        break;
      case 'byTimePeriod':
        const periodType = req.query.periodType || 'monthly';
        report = await financialService.generateReportByTimePeriod(
          filters, 
          periodType, 
          req.user
        );
        break;
      case 'byDiagnosisType':
        report = await financialService.generateReportByDiagnosisType(filters, req.user);
        break;
      default:
        throw new BadRequestError('Invalid report type');
    }

    const csv = formatFinancialReportCSV(report);
    const filename = `financial-report-${reportType}-${Date.now()}.csv`;

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(csv);
  });

  /**
   * Export financial report as PDF (HTML format)
   */
  exportReportPDF = asyncHandler(async (req, res) => {
    const reportType = req.query.reportType || 'byPatient';
    const filters = {};
    if (req.query.startDate) filters.dateRange = { startDate: req.query.startDate };
    if (req.query.endDate) {
      filters.dateRange = { ...filters.dateRange, endDate: req.query.endDate };
    }

    let report;
    switch (reportType) {
      case 'byPatient':
        report = await financialService.generateReportByPatient(filters, req.user);
        break;
      case 'byTimePeriod':
        const periodType = req.query.periodType || 'monthly';
        report = await financialService.generateReportByTimePeriod(
          filters, 
          periodType, 
          req.user
        );
        break;
      case 'byDiagnosisType':
        report = await financialService.generateReportByDiagnosisType(filters, req.user);
        break;
      default:
        throw new BadRequestError('Invalid report type');
    }

    const html = formatFinancialReportPDF(report);
    const filename = `financial-report-${reportType}-${Date.now()}.html`;

    res.setHeader('Content-Type', 'text/html');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(html);
  });
}

module.exports = new FinancialController();

