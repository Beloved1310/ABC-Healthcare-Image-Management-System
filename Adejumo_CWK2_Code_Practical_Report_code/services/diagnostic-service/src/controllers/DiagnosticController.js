const { diagnosticService } = require("../services");
const { asyncHandler } = require("../middleware/errorHandler");
const { NotFoundError } = require("@ims/shared").errors;

class DiagnosticController {
  /**
   * Create diagnostic record
   */
  createDiagnostic = asyncHandler(async (req, res) => {
    const result = await diagnosticService.createDiagnostic(req.body, req.user);
    res.status(201).json({
      success: true,
      message: 'Diagnostic record created successfully',
      data: result
    });
  });

  /**
   * Update draft diagnosis
   */
  updateDiagnostic = asyncHandler(async (req, res) => {
    const result = await diagnosticService.updateDiagnostic(req.params.id, req.body, req.user);
    res.json({
      success: true,
      message: 'Diagnostic updated successfully',
      data: result
    });
  });

  /**
   * Finalize diagnosis
   */
  finalizeDiagnosis = asyncHandler(async (req, res) => {
    const result = await diagnosticService.finalizeDiagnosis(req.params.id, req.body, req.user);
    res.json({
      success: true,
      message: 'Diagnosis finalized',
      data: result
    });
  });

  /**
   * Get all diagnostics
   */
  getDiagnostics = asyncHandler(async (req, res) => {
    const filters = {};
    if (req.query.patientId) filters.patientId = req.query.patientId;
    if (req.query.status) filters.status = req.query.status;
    if (req.query.severity) filters.severity = req.query.severity;
    if (req.query.searchText) filters.searchText = req.query.searchText;
    if (req.query.startDate || req.query.endDate) {
      filters.dateRange = {
        startDate: req.query.startDate,
        endDate: req.query.endDate
      };
    }

    // Use pagination from middleware if available, otherwise fallback to query params (SOA compatibility)
    const options = {
      limit: req.pagination?.limit || parseInt(req.query.limit) || 10,
      skip: req.pagination?.skip !== undefined ? req.pagination.skip : (parseInt(req.query.skip) || 0),
      sort: req.query.sort || { diagnosisTimestamp: -1 }
    };

    const diagnostics = await diagnosticService.getDiagnostics(filters, options, req.user);
    
    // Apply same filters for count (including patientId restriction for patients and searchText)
    const countFilters = { ...filters };
    if (req.user.role === 'patient') {
      // Support both id and _id from JWT token
      countFilters.patientId = req.user.id || req.user._id;
    }
    // Ensure searchText is included in count filters for accurate pagination
    if (req.query.searchText) {
      countFilters.searchText = req.query.searchText;
    }
    
    // Get total count for pagination
    const DiagnosticRepository = require('../repositories/DiagnosticRepository');
    const diagnosticRepository = new DiagnosticRepository();
    const total = await diagnosticRepository.count(countFilters);
    
    // Calculate page from skip if not provided (SOA compatibility)
    const limit = options.limit;
    const skip = options.skip;
    const page = req.pagination?.page || Math.floor(skip / limit) + 1;
    const totalPages = Math.ceil(total / limit);
    
    res.json({
      success: true,
      data: {
        diagnostics: diagnostics || [],
        pagination: {
          page,
          limit,
          total,
          totalPages,
          hasNextPage: page < totalPages,
          hasPrevPage: page > 1
        }
      }
    });
  });

  /**
   * Get diagnostic by ID
   */
  getDiagnosticById = asyncHandler(async (req, res) => {
    const diagnostic = await diagnosticService.getDiagnosticById(req.params.id, req.user);
    res.json({ 
      success: true,
      data: { diagnostic } 
    });
  });

  /**
   * Get workflow for image
   */
  getWorkflow = asyncHandler(async (req, res) => {
    const workflow = await diagnosticService.getWorkflow(req.params.imageId, req.user);
    res.json({ 
      success: true,
      data: { workflow } 
    });
  });

  /**
   * Generate diagnostic report
   */
  generateReport = asyncHandler(async (req, res) => {
    const reportText = await diagnosticService.generateReport(req.params.id, req.user);
    res.json({ 
      success: true,
      data: { reportText } 
    });
  });

  /**
   * Delete diagnostic
   */
  deleteDiagnostic = asyncHandler(async (req, res) => {
    const result = await diagnosticService.deleteDiagnostic(req.params.id, req.user);
    if (!result) {
      throw new NotFoundError('Diagnostic', req.params.id);
    }
    res.status(200).json({ 
      success: true,
      message: 'Diagnostic deleted successfully' 
    });
  });
}

module.exports = new DiagnosticController();

