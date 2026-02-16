const BaseService = require('./BaseService');
const { ValidationError, NotFoundError, ForbiddenError, ConflictError, BadRequestError } = require('@ims/shared').errors;
const { Role, MEDICAL_STAFF_ROLES } = require('../utils/roles');

/**
 * Patient Service (Refactored)
 * Handles patient medical data management
 * Aggregates user data from auth-service (source of truth)
 * Stores only medical-specific data in patient-service
 */
class PatientService extends BaseService {
  constructor(medicalRecordRepository, imageClient, diagnosticClient, financialClient, authClient) {
    super({
      medicalRecordRepository
    });
    this.imageClient = imageClient;
    this.diagnosticClient = diagnosticClient;
    this.financialClient = financialClient;
    this.authClient = authClient; // Required - auth-service is source of truth
  }

  /**
   * Get patient by ID - Aggregates data from auth-service and patient-service
   * @param {string} patientId - Patient ID
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Aggregated patient data
   */
  async getPatientById(patientId, currentUser) {
    try {
      this.validateObjectId(patientId, 'Patient ID');

      // Business rule: Check access permissions
      const userId = currentUser.id || currentUser._id;
      const isOwnProfile = currentUser.role === Role.PATIENT && 
        userId && userId.toString() === patientId;
      const isMedicalStaff = MEDICAL_STAFF_ROLES.includes(currentUser.role);

      if (!isOwnProfile && !isMedicalStaff) {
        throw new ForbiddenError('Access denied: Insufficient permissions');
      }

      if (!this.authClient) {
        throw new Error('Auth service client not configured');
      }

      // Fetch user data from auth-service (source of truth)
      const serviceToken = process.env.SERVICE_TOKEN || 'ims-service-token-secret-change-in-production';
      const token = currentUser.token || '';
      
      const [userResponse, medicalRecord] = await Promise.all([
        this.authClient.get(`/api/auth/users/${patientId}`, {
          headers: { 
            Authorization: `Bearer ${token}`,
            'X-Service-Token': serviceToken
          }
        }).catch(() => null),
        this.repositories.medicalRecordRepository.findByPatientId(patientId)
      ]);

      if (!userResponse || !userResponse.data) {
        throw new NotFoundError('Patient', patientId);
      }

      const user = userResponse.data.user || userResponse.data;
      
      // Verify it's a patient
      if (user.role !== 'patient') {
        throw new NotFoundError('Patient', patientId);
      }

      // Aggregate data
      const aggregatedPatient = {
        ...user,
        // Medical data from patient-service
        medicalHistory: medicalRecord?.medicalHistory || [],
        allergies: medicalRecord?.allergies || [],
        currentConditions: medicalRecord?.currentConditions || [],
        ssn: medicalRecord?.ssn || null,
        insuranceInfo: medicalRecord?.insuranceInfo || null
      };

      // Remove password
      delete aggregatedPatient.password;

      return aggregatedPatient;
    } catch (error) {
      if (!error.isOperational || error.statusCode >= 500) {
        this.handleError(error, 'GetPatientById');
      }
      throw error;
    }
  }

  /**
   * Create or update patient medical record
   * Note: User creation happens in auth-service, this only creates medical record
   * @param {string} patientId - Patient ID (from auth-service)
   * @param {Object} medicalData - Medical data (ssn, insuranceInfo, etc.)
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Created/updated medical record
   */
  async createOrUpdateMedicalRecord(patientId, medicalData, currentUser) {
    try {
      this.validateObjectId(patientId, 'Patient ID');

      // Business rule: Only medical staff can create/update medical records
      // Allow service-to-service calls (system role or service call flag)
      const isServiceCall = currentUser.isServiceCall || currentUser.role === 'system';
      if (!isServiceCall && !['admin', 'doctor', 'radiologist'].includes(currentUser.role)) {
        throw new ForbiddenError('Access denied: Only medical staff can manage medical records');
      }

      // Verify patient exists in auth-service
      if (!this.authClient) {
        throw new Error('Auth service client not configured');
      }

      const serviceToken = process.env.SERVICE_TOKEN || 'ims-service-token-secret-change-in-production';
      const userResponse = await this.authClient.get(`/api/auth/users/${patientId}`, {
        headers: { 'X-Service-Token': serviceToken }
      }).catch(() => null);

      if (!userResponse || !userResponse.data) {
        throw new NotFoundError('Patient', patientId);
      }

      const user = userResponse.data.user || userResponse.data;
      if (user.role !== 'patient') {
        throw new NotFoundError('Patient', patientId);
      }

      // Prepare medical record data
      const recordData = {
        patientId,
        ...(medicalData.ssn && { ssn: medicalData.ssn }),
        ...(medicalData.insuranceInfo && { insuranceInfo: medicalData.insuranceInfo })
      };

      // Create or update medical record
      return await this.withTransaction(async (session) => {
        const record = await this.repositories.medicalRecordRepository.upsertByPatientId(
          patientId,
          recordData,
          session
        );
        return record;
      });
    } catch (error) {
      this.handleError(error, 'CreateOrUpdateMedicalRecord');
      throw error;
    }
  }

  /**
   * Get complete patient history - Aggregates from multiple services
   * @param {string} patientId - Patient ID
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Patient history
   */
  async getPatientHistory(patientId, currentUser) {
    try {
      this.validateObjectId(patientId, 'Patient ID');

      // Business rule: Check access permissions
      const userId = currentUser.id || currentUser._id;
      const isOwnProfile = currentUser.role === Role.PATIENT && 
        userId && userId.toString() === patientId;
      const isMedicalStaff = MEDICAL_STAFF_ROLES.includes(currentUser.role);

      if (!isOwnProfile && !isMedicalStaff) {
        throw new ForbiddenError('Access denied: Insufficient permissions');
      }

      // Fetch all related data in parallel
      const token = currentUser.token || '';
      const serviceToken = process.env.SERVICE_TOKEN || 'ims-service-token-secret-change-in-production';
      
      const [userResponse, medicalRecord, imagesResponse, diagnosticsResponse, financialResponse] = await Promise.all([
        this.authClient.get(`/api/auth/users/${patientId}`, {
          headers: { 
            Authorization: `Bearer ${token}`,
            'X-Service-Token': serviceToken
          }
        }).catch(() => null),
        this.repositories.medicalRecordRepository.findByPatientId(patientId),
        this.imageClient.get(`/api/images?patientId=${patientId}`, {
          headers: { Authorization: `Bearer ${token}` }
        }).catch(() => ({ data: { data: [] } })),
        this.diagnosticClient.get(`/api/diagnostics?patientId=${patientId}`, {
          headers: { Authorization: `Bearer ${token}` }
        }).catch(() => ({ data: { data: [] } })),
        this.financialClient.get(`/api/financial/patient/${patientId}`, {
          headers: { Authorization: `Bearer ${token}` }
        }).catch(() => ({ data: { data: [] } }))
      ]);

      if (!userResponse || !userResponse.data) {
        throw new NotFoundError('Patient', patientId);
      }

      const user = userResponse.data.user || userResponse.data;
      const images = imagesResponse.data?.data || imagesResponse.data || [];
      const diagnostics = diagnosticsResponse.data?.data || diagnosticsResponse.data || [];
      const financialRecords = financialResponse.data?.data || financialResponse.data || [];

      // Calculate totals
      const totalCost = financialRecords.reduce((sum, record) => sum + record.amount, 0);
      const paidCost = financialRecords
        .filter(r => r.paymentStatus === 'paid')
        .reduce((sum, record) => sum + record.amount, 0);

      // Calculate age from dateOfBirth
      let age = null;
      if (user.dateOfBirth) {
        const today = new Date();
        const birthDate = new Date(user.dateOfBirth);
        age = today.getFullYear() - birthDate.getFullYear();
        const monthDiff = today.getMonth() - birthDate.getMonth();
        if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
          age--;
        }
      }

      return {
        patient: {
          userId: user.userId,
          firstName: user.firstName,
          lastName: user.lastName,
          email: user.email,
          dateOfBirth: user.dateOfBirth,
          age,
          medicalHistory: medicalRecord?.medicalHistory || [],
          allergies: medicalRecord?.allergies || [],
          currentConditions: medicalRecord?.currentConditions || []
        },
        images,
        diagnostics,
        financialRecords,
        summary: {
          totalCost,
          paidCost,
          pendingCost: totalCost - paidCost,
          imageCount: images.length,
          diagnosticCount: diagnostics.length,
          recordCount: financialRecords.length
        }
      };
    } catch (error) {
      this.handleError(error, 'GetPatientHistory');
      throw error;
    }
  }

  /**
   * Add medical condition to patient history
   * @param {string} patientId - Patient ID
   * @param {Object} conditionData - Condition data
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Updated medical record
   */
  async addMedicalCondition(patientId, conditionData, currentUser) {
    try {
      this.validateObjectId(patientId, 'Patient ID');
      this.validateRequiredFields(conditionData, ['condition']);

      // Business rule: Only medical staff can add conditions
      // Allow service-to-service calls (system role or service call flag)
      const isServiceCall = currentUser.isServiceCall || currentUser.role === 'system';
      if (!isServiceCall && !['admin', 'doctor', 'radiologist'].includes(currentUser.role)) {
        throw new ForbiddenError('Access denied: Only medical staff can add medical conditions');
      }

      // Validate condition status
      const validStatuses = ['Active', 'Resolved', 'Chronic', 'Monitoring'];
      const status = conditionData.status || 'Active';
      if (!validStatuses.includes(status)) {
        throw new ValidationError(`Invalid condition status. Must be one of: ${validStatuses.join(', ')}`, {
          status: `Invalid condition status. Must be one of: ${validStatuses.join(', ')}`
        });
      }

      // Get or create medical record
      let medicalRecord = await this.repositories.medicalRecordRepository.findByPatientId(patientId);
      
      if (!medicalRecord) {
        // Create medical record if it doesn't exist
        medicalRecord = await this.repositories.medicalRecordRepository.create({
          patientId,
          medicalHistory: [],
          allergies: [],
          currentConditions: []
        });
      }

      return await this.withTransaction(async (session) => {
        medicalRecord.addMedicalCondition(
          this.sanitizeString(conditionData.condition),
          status,
          conditionData.notes ? this.sanitizeString(conditionData.notes) : ''
        );
        await medicalRecord.save({ session });
        return medicalRecord;
      });
    } catch (error) {
      this.handleError(error, 'AddMedicalCondition');
      throw error;
    }
  }

  /**
   * Add current condition
   * @param {string} patientId - Patient ID
   * @param {Object} conditionData - Condition data
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Updated medical record
   */
  async addCurrentCondition(patientId, conditionData, currentUser) {
    try {
      this.validateObjectId(patientId, 'Patient ID');
      this.validateRequiredFields(conditionData, ['condition']);

      // Business rule: Only medical staff can add current conditions
      // Allow service-to-service calls (system role or service call flag)
      const isServiceCall = currentUser.isServiceCall || currentUser.role === 'system';
      if (!isServiceCall && !['admin', 'doctor', 'radiologist'].includes(currentUser.role)) {
        throw new ForbiddenError('Access denied: Only medical staff can add current conditions');
      }

      // Validate severity
      const validSeverities = ['Low', 'Medium', 'High', 'Critical'];
      const severity = conditionData.severity || 'Medium';
      if (!validSeverities.includes(severity)) {
        throw new ValidationError(`Invalid severity. Must be one of: ${validSeverities.join(', ')}`, {
          severity: `Invalid severity. Must be one of: ${validSeverities.join(', ')}`
        });
      }

      // Get or create medical record
      let medicalRecord = await this.repositories.medicalRecordRepository.findByPatientId(patientId);
      
      if (!medicalRecord) {
        medicalRecord = await this.repositories.medicalRecordRepository.create({
          patientId,
          medicalHistory: [],
          allergies: [],
          currentConditions: []
        });
      }

      return await this.withTransaction(async (session) => {
        medicalRecord.addCurrentCondition(
          this.sanitizeString(conditionData.condition),
          severity,
          conditionData.treatmentPlan ? this.sanitizeString(conditionData.treatmentPlan) : ''
        );
        await medicalRecord.save({ session });
        return medicalRecord;
      });
    } catch (error) {
      this.handleError(error, 'AddCurrentCondition');
      throw error;
    }
  }

  /**
   * Add allergy
   * @param {string} patientId - Patient ID
   * @param {Object} allergyData - Allergy data
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Updated medical record
   */
  async addAllergy(patientId, allergyData, currentUser) {
    try {
      this.validateObjectId(patientId, 'Patient ID');
      this.validateRequiredFields(allergyData, ['allergen']);

      // Business rule: Only medical staff can add allergies
      // Allow service-to-service calls (system role or service call flag)
      const isServiceCall = currentUser.isServiceCall || currentUser.role === 'system';
      if (!isServiceCall && !['admin', 'doctor', 'radiologist'].includes(currentUser.role)) {
        throw new ForbiddenError('Access denied: Only medical staff can add allergies');
      }

      // Validate severity
      const validSeverities = ['Mild', 'Moderate', 'Severe', 'Life-threatening'];
      const severity = allergyData.severity || 'Moderate';
      if (!validSeverities.includes(severity)) {
        throw new ValidationError(`Invalid severity. Must be one of: ${validSeverities.join(', ')}`, {
          severity: `Invalid severity. Must be one of: ${validSeverities.join(', ')}`
        });
      }

      // Get or create medical record
      let medicalRecord = await this.repositories.medicalRecordRepository.findByPatientId(patientId);
      
      if (!medicalRecord) {
        medicalRecord = await this.repositories.medicalRecordRepository.create({
          patientId,
          medicalHistory: [],
          allergies: [],
          currentConditions: []
        });
      }

      return await this.withTransaction(async (session) => {
        medicalRecord.addAllergy(
          this.sanitizeString(allergyData.allergen),
          severity,
          allergyData.notes ? this.sanitizeString(allergyData.notes) : ''
        );
        await medicalRecord.save({ session });
        return medicalRecord;
      });
    } catch (error) {
      this.handleError(error, 'AddAllergy');
      throw error;
    }
  }

  /**
   * Get all patients (for medical staff)
   * Queries auth-service for patients (source of truth)
   * @param {Object} filters - Filter criteria
   * @param {Object} options - Query options
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Array of patients with pagination info
   */
  async getAllPatients(filters = {}, options = {}, currentUser) {
    try {
      // Business rule: Only medical staff can view all patients
      // Allow service-to-service calls (system role or service call flag)
      const isServiceCall = currentUser.isServiceCall || currentUser.role === 'system';
      if (!isServiceCall && !['admin', 'doctor', 'radiologist'].includes(currentUser.role)) {
        throw new ForbiddenError('Access denied: Insufficient permissions');
      }

      if (!this.authClient) {
        throw new Error('Auth service client not configured');
      }

      // Build query parameters
      const queryParams = {
        role: 'patient',
        ...(filters.isActive !== undefined && { isActive: filters.isActive }),
        ...(filters.search && { search: filters.search }),
        limit: options.limit || 10,
        skip: options.skip || 0,
        page: options.page || 1,
        sort: options.sort || '-createdAt'
      };

      // Use service token for inter-service authentication
      const serviceToken = process.env.SERVICE_TOKEN || 'ims-service-token-secret-change-in-production';
      
      const response = await this.authClient.get(`/api/auth/users/role/patient`, {
        params: queryParams,
        headers: {
          'X-Service-Token': serviceToken
        }
      });

      const authData = response.data?.data || response.data || {};
      const patients = authData.users || [];
      const total = authData.total || 0;
      
      return {
        patients,
        total,
        page: authData.page || options.page || 1,
        limit: authData.limit || options.limit || 10,
        totalPages: authData.totalPages || Math.ceil(total / (options.limit || 10))
      };
    } catch (error) {
      this.handleError(error, 'GetAllPatients');
      throw error;
    }
  }

  /**
   * Get list of medical staff for assignment
   * Queries auth-service for staff (source of truth)
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Array>} Array of medical staff members
   */
  async getStaffListForAssignment(currentUser) {
    try {
      // Allow service-to-service calls (system role or service call flag)
      const isServiceCall = currentUser.isServiceCall || currentUser.role === 'system';
      const isMedicalStaff = ['admin', 'doctor', 'radiologist'].includes(currentUser.role);
      
      if (!isServiceCall && !isMedicalStaff) {
        throw new ForbiddenError('Access denied: Only medical staff can view staff list');
      }

      if (!this.authClient) {
        throw new Error('Auth service client not configured');
      }

      const staffRoles = ['admin', 'doctor', 'radiologist'];
      const allStaff = [];
      const serviceToken = process.env.SERVICE_TOKEN || 'ims-service-token-secret-change-in-production';

      // Query each role from auth-service
      for (const role of staffRoles) {
        try {
          const response = await this.authClient.get(`/api/auth/users/role/${role}`, {
            params: {
              isActive: true,
              limit: 1000
            },
            headers: {
              'X-Service-Token': serviceToken
            }
          });

          const authData = response.data?.data || response.data || {};
          const roleStaff = authData.users || [];
          
          const cleanStaff = roleStaff.map(member => {
            const staffObj = member.toObject ? member.toObject() : member;
            delete staffObj.password;
            return {
              _id: staffObj._id,
              userId: staffObj.userId,
              firstName: staffObj.firstName,
              lastName: staffObj.lastName,
              email: staffObj.email,
              role: staffObj.role,
              specialization: staffObj.specialization || null,
              ...staffObj
            };
          });
          
          allStaff.push(...cleanStaff);
        } catch (error) {
          // Continue with other roles even if one fails
          console.error(`Error fetching ${role} staff:`, error.message);
        }
      }

      // Sort by name
      allStaff.sort((a, b) => {
        const nameA = `${a.firstName || ''} ${a.lastName || ''}`.trim();
        const nameB = `${b.firstName || ''} ${b.lastName || ''}`.trim();
        return nameA.localeCompare(nameB);
      });

      return allStaff;
    } catch (error) {
      this.handleError(error, 'GetStaffListForAssignment');
      throw error;
    }
  }

  /**
   * Delete patient medical record
   * Note: User deletion happens in auth-service
   * @param {string} patientId - Patient ID
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<boolean>} True if deleted
   */
  async deletePatient(patientId, currentUser) {
    try {
      // Business rule: Only admins can delete medical records
      if (currentUser.role !== 'admin') {
        throw new ForbiddenError('Access denied: Only admins can delete medical records');
      }

      this.validateObjectId(patientId, 'Patient ID');

      // Delete medical record
      return await this.withTransaction(async (session) => {
        const result = await this.repositories.medicalRecordRepository.deleteByPatientId(patientId, session);
        return result;
      });
    } catch (error) {
      this.handleError(error, 'DeletePatient');
      throw error;
    }
  }
}

module.exports = PatientService;
