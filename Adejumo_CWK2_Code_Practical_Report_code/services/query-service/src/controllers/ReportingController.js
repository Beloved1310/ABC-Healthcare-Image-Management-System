const { reportingService } = require("../services");
const { asyncHandler } = require("../middleware/errorHandler");

/**
 * Reporting Controller
 * Handles report generation requests
 */
class ReportingController {
  /**
   * Generate patient summary report
   */
  generatePatientSummary = asyncHandler(async (req, res) => {
    const report = await reportingService.generatePatientSummary(
      req.params.patientId,
      req.user
    );
    res.json({
      success: true,
      data: report
    });
  });

  /**
   * Generate system statistics
   */
  generateSystemStatistics = asyncHandler(async (req, res) => {
    const dateRange = req.query.startDate || req.query.endDate ? {
      startDate: req.query.startDate,
      endDate: req.query.endDate
    } : null;

    const statistics = await reportingService.generateSystemStatistics(
      req.user,
      dateRange
    );
    res.json({
      success: true,
      data: statistics
    });
  });

  /**
   * Generate workflow report
   */
  generateWorkflowReport = asyncHandler(async (req, res) => {
    const filters = {};
    if (req.query.startDate || req.query.endDate) {
      filters.dateRange = {
        startDate: req.query.startDate,
        endDate: req.query.endDate
      };
    }
    if (req.query.patientId) filters.patientId = req.query.patientId;

    const report = await reportingService.generateWorkflowReport(filters, req.user);
    res.json({
      success: true,
      data: report
    });
  });

  /**
   * Generate financial summary
   */
  generateFinancialSummary = asyncHandler(async (req, res) => {
    const filters = {};
    if (req.query.startDate || req.query.endDate) {
      filters.dateRange = {
        startDate: req.query.startDate,
        endDate: req.query.endDate
      };
    }
    if (req.query.patientId) filters.patientId = req.query.patientId;

    const summary = await reportingService.generateFinancialSummary(filters, req.user);
    res.json({
      success: true,
      data: summary
    });
  });
}

module.exports = new ReportingController();

