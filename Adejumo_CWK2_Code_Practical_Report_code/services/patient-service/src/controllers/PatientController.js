const { patientService } = require("../services");
const { asyncHandler } = require("../middleware/errorHandler");
const { NotFoundError } = require("@ims/shared").errors;

class PatientController {
  /**
   * Create or update patient medical record
   * Note: Patient user creation happens in auth-service
   */
  createOrUpdateMedicalRecord = asyncHandler(async (req, res) => {
    const record = await patientService.createOrUpdateMedicalRecord(req.params.id, req.body, req.user);
    res.status(200).json({ 
      success: true,
      message: 'Medical record created/updated successfully',
      data: { record } 
    });
  });

  /**
   * Get all patients
   */
  getAllPatients = asyncHandler(async (req, res) => {
    const filters = {};
    if (req.query.role) filters.role = req.query.role;
    if (req.query.isActive !== undefined) filters.isActive = req.query.isActive === 'true';

    const options = {
      limit: req.pagination?.limit || 10,
      skip: req.pagination?.skip || 0,
      sort: req.query.sort || { createdAt: -1 }
    };

    const result = await patientService.getAllPatients(filters, options, req.user);
    
    const paginationInfo = req.pagination || { page: 1, limit: 10 };
    const totalPages = Math.ceil(result.total / paginationInfo.limit);
    
    res.json({
      success: true,
      data: {
        patients: result.patients || [],
        pagination: {
          page: paginationInfo.page,
          limit: paginationInfo.limit,
          total: result.total,
          totalPages,
          hasNextPage: paginationInfo.page < totalPages,
          hasPrevPage: paginationInfo.page > 1
        }
      }
    });
  });

  /**
   * Get patient by ID
   */
  getPatientById = asyncHandler(async (req, res) => {
    const patient = await patientService.getPatientById(req.params.id, req.user);
    res.json({ 
      success: true,
      data: { patient } 
    });
  });

  /**
   * Get patient history
   */
  getPatientHistory = asyncHandler(async (req, res) => {
    const history = await patientService.getPatientHistory(req.params.id, req.user);
    res.json({ 
      success: true,
      data: history 
    });
  });

  /**
   * Update patient
   * Note: User data updates happen in auth-service
   * This endpoint is kept for backward compatibility but redirects to auth-service
   */
  updatePatient = asyncHandler(async (req, res) => {
    // User updates should go to auth-service
    // This is kept for backward compatibility
    res.status(400).json({ 
      success: false,
      message: 'Patient user data updates should be made through auth-service. Use /api/auth/users/:id for user updates.' 
    });
  });

  /**
   * Add medical condition
   */
  addMedicalCondition = asyncHandler(async (req, res) => {
    const patient = await patientService.addMedicalCondition(
      req.params.id,
      req.body,
      req.user
    );
    res.json({ 
      success: true,
      data: { patient } 
    });
  });

  /**
   * Add current condition
   */
  addCurrentCondition = asyncHandler(async (req, res) => {
    const patient = await patientService.addCurrentCondition(
      req.params.id,
      req.body,
      req.user
    );
    res.json({ 
      success: true,
      data: { patient } 
    });
  });

  /**
   * Add allergy
   */
  addAllergy = asyncHandler(async (req, res) => {
    const patient = await patientService.addAllergy(
      req.params.id,
      req.body,
      req.user
    );
    res.json({ 
      success: true,
      data: { patient } 
    });
  });

  /**
   * Get list of medical staff for assignment
   */
  getStaffList = asyncHandler(async (req, res) => {
    const staff = await patientService.getStaffListForAssignment(req.user);
    res.json({
      success: true,
      data: { staff }
    });
  });

  /**
   * Delete patient
   */
  deletePatient = asyncHandler(async (req, res) => {
    const result = await patientService.deletePatient(req.params.id, req.user);
    if (!result) {
      throw new NotFoundError('Patient', req.params.id);
    }
    res.status(200).json({ 
      success: true,
      message: 'Patient deleted successfully' 
    });
  });
}

module.exports = new PatientController();

