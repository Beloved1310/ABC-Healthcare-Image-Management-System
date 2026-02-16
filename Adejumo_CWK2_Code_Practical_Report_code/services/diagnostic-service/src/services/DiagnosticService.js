const BaseService = require('./BaseService');
const crypto = require('crypto');
const mongoose = require('mongoose');
const { Diagnosis, Severity } = require('../models');
const ImageWorkflowState = require('../models/entities/ImageWorkflow');
const { ValidationError, NotFoundError, ForbiddenError, ConflictError, BadRequestError } = require('@ims/shared').errors;
const logger = require('@ims/shared').utils.logger;

/**
 * Diagnosis Service
 * Orchestrates diagnostic workflow and report generation
 */
class DiagnosticService extends BaseService {
  constructor(diagnosticRepository, imageClient, financialClient, authClient = null) {
    super({
      diagnosticRepository
    });
    this.imageClient = imageClient;
    this.financialClient = financialClient;
    this.authClient = authClient;
  }

  /**
   * Create diagnostic record (review)
   * @param {Object} diagnosticData - Diagnostic data
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Created diagnostic and financial record
   */
  async createDiagnostic(diagnosticData, currentUser) {
    try {
      if (!['admin', 'doctor', 'radiologist'].includes(currentUser.role)) {
        throw new ForbiddenError('Access denied: Only medical staff can create diagnostics');
      }

      this.validateRequiredFields(diagnosticData, ['imageId', 'diagnosis']);
      this.validateObjectId(diagnosticData.imageId, 'Image ID');

      let image;
      try {
        const imageResponse = await this.imageClient.get(`/api/images/${diagnosticData.imageId}`, {
          headers: { Authorization: `Bearer ${currentUser.token || ''}` }
        });
        image = imageResponse.data?.data?.image || 
                imageResponse.data?.image || 
                imageResponse.data?.data || 
                imageResponse.data;
        
        if (!image) {
          throw new NotFoundError('Image', diagnosticData.imageId);
        }
      } catch (error) {
        if (error.statusCode === 404) {
          throw new NotFoundError('Image', diagnosticData.imageId);
        }
        throw error;
      }

      const patientId = image.patientId || image.patientId?._id || image.patientId?.id;
      if (!patientId) {
        throw new ValidationError('Image does not have a patientId', {
          imageId: 'Image must be associated with a patient'
        });
      }

      const existingDiagnostic = await this.repositories.diagnosticRepository.findByImageId(diagnosticData.imageId);
      if (existingDiagnostic) {
        throw new ConflictError('Diagnostic already exists for this image', 'imageId');
      }

      const severity = diagnosticData.severity || Severity.MEDIUM;
      if (!Severity.isValid(severity)) {
        throw new ValidationError(`Invalid severity. Must be one of: ${Severity.getAll().join(', ')}`, {
          severity: `Invalid severity. Must be one of: ${Severity.getAll().join(', ')}`
        });
      }

      const sanitizedData = {
        diagnosis: this.sanitizeString(diagnosticData.diagnosis),
        findings: diagnosticData.findings ? this.sanitizeString(diagnosticData.findings) : undefined,
        recommendations: diagnosticData.recommendations ? this.sanitizeString(diagnosticData.recommendations) : undefined,
        severity
      };

      return await this.withTransaction(async (session) => {
        const diagnosticId = await this.repositories.diagnosticRepository.generateDiagnosticId();
        
        const diagnostic = new Diagnosis({
          diagnosticId: diagnosticId,
          imageId: diagnosticData.imageId,
          patientId: patientId,
          reviewedBy: currentUser.id || currentUser._id,
          ...sanitizedData,
          status: 'reviewed'
        });
        if (session) {
          await diagnostic.save({ session });
        } else {
          await diagnostic.save();
        }

        try {
          await this.imageClient.put(`/api/images/${diagnosticData.imageId}`, {
            status: 'under_review',
            diseaseClassification: diagnosticData.diseaseClassification
          }, {
            headers: { Authorization: `Bearer ${currentUser.token || ''}` }
          });
        } catch (error) {
          console.error('Failed to update image status:', error);
          // Continue with diagnostic creation
        }

        // Create financial record for review via financial-service
        try {
          await this.financialClient.post('/api/financial', {
            patientId: patientId?.toString() || patientId, // Use extracted patientId
            imageId: diagnosticData.imageId,
            diagnosticId: diagnostic._id.toString(),
            serviceType: 'Image Review', // Must match ServiceType enum: 'Image Review', not 'IMAGE_REVIEW'
            amount: 100.00
          }, {
            headers: { Authorization: `Bearer ${currentUser.token || ''}` }
          });
        } catch (error) {
          console.error('Failed to create financial record for IMAGE_REVIEW:', error);
          console.error('Error details:', error.response?.data || error.message);
          // Continue with diagnostic creation even if financial record creation fails
        }

        // Populate diagnostic
        const populatedDiagnostic = await this.repositories.diagnosticRepository.findById(
          diagnostic._id
        );

        return {
          diagnostic: populatedDiagnostic
        };
      });
    } catch (error) {
      this.handleError(error, 'CreateDiagnostic');
      throw error;
    }
  }

  /**
   * Update draft diagnosis (before finalization)
   * @param {string} diagnosticId - Diagnostic ID
   * @param {Object} updateData - Data to update
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Updated diagnostic
   */
  async updateDiagnostic(diagnosticId, updateData, currentUser) {
    try {
      // Business rule: Only medical staff can update diagnostics
      if (!['admin', 'doctor', 'radiologist'].includes(currentUser.role)) {
        throw new ForbiddenError('Access denied: Only medical staff can update diagnostics');
      }

      this.validateObjectId(diagnosticId, 'Diagnostic ID');

      const diagnostic = await this.repositories.diagnosticRepository.findById(diagnosticId);
      if (!diagnostic) {
        throw new NotFoundError('Diagnostic', diagnosticId);
      }

      // Business rule: Prevent editing confirmed/finalized diagnoses
      if (diagnostic.status === 'diagnosed' || diagnostic.status === 'confirmed') {
        throw new ForbiddenError('Cannot edit a confirmed or finalized diagnosis. Only draft (reviewed) diagnoses can be edited.');
      }

      // Business rule: Only allow editing if status is 'reviewed' (draft)
      if (diagnostic.status !== 'reviewed') {
        throw new ForbiddenError(`Cannot edit diagnosis with status '${diagnostic.status}'. Only 'reviewed' (draft) diagnoses can be edited.`);
      }

      // Sanitize inputs
      const sanitizedData = {};
      if (updateData.diagnosis !== undefined) {
        sanitizedData.diagnosis = this.sanitizeString(updateData.diagnosis);
      }
      if (updateData.findings !== undefined) {
        sanitizedData.findings = updateData.findings ? this.sanitizeString(updateData.findings) : undefined;
      }
      if (updateData.recommendations !== undefined) {
        sanitizedData.recommendations = updateData.recommendations ? this.sanitizeString(updateData.recommendations) : undefined;
      }
      if (updateData.severity !== undefined) {
        if (!Severity.isValid(updateData.severity)) {
          throw new ValidationError(`Invalid severity. Must be one of: ${Severity.getAll().join(', ')}`, {
            severity: `Invalid severity. Must be one of: ${Severity.getAll().join(', ')}`
          });
        }
        sanitizedData.severity = updateData.severity;
      }

      // Update diagnostic within transaction
      return await this.withTransaction(async (session) => {
        // Update diagnostic fields
        if (sanitizedData.diagnosis !== undefined) diagnostic.diagnosis = sanitizedData.diagnosis;
        if (sanitizedData.findings !== undefined) diagnostic.findings = sanitizedData.findings;
        if (sanitizedData.recommendations !== undefined) diagnostic.recommendations = sanitizedData.recommendations;
        if (sanitizedData.severity !== undefined) diagnostic.setSeverity(sanitizedData.severity);
        
        // Update timestamp
        diagnostic.updatedAt = new Date();
        
        if (session) {
          await diagnostic.save({ session });
        } else {
          await diagnostic.save();
        }

        // Populate diagnostic
        const populatedDiagnostic = await this.repositories.diagnosticRepository.findById(
          diagnostic._id
        );

        return {
          diagnostic: populatedDiagnostic
        };
      });
    } catch (error) {
      this.handleError(error, 'UpdateDiagnostic');
      throw error;
    }
  }

  /**
   * Finalize diagnosis
   * @param {string} diagnosticId - Diagnostic ID
   * @param {Object} updateData - Data to update
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Updated diagnostic and financial record
   */
  async finalizeDiagnosis(diagnosticId, updateData, currentUser) {
    try {
      // Business rule: Only radiologists and admins can finalize diagnoses
      // Per README.md: "Radiologist - Finalize diagnostic reports" (not doctors)
      if (!['admin', 'radiologist'].includes(currentUser.role)) {
        throw new ForbiddenError('Access denied: Only radiologists and admins can finalize diagnoses. Doctors can create diagnostic reports but cannot finalize them.');
      }

      this.validateObjectId(diagnosticId, 'Diagnostic ID');

      const diagnostic = await this.repositories.diagnosticRepository.findById(diagnosticId);
      if (!diagnostic) {
        throw new NotFoundError('Diagnostic', diagnosticId);
      }

      // Business rule: Any radiologist or admin can finalize any diagnosis
      // This allows the workflow: Doctor creates diagnostic → Radiologist finalizes it
      // The route middleware already enforces radiologist/admin only, but we keep this as defense-in-depth

      // Sanitize inputs
      const sanitizedData = {};
      if (updateData.diagnosis) sanitizedData.diagnosis = this.sanitizeString(updateData.diagnosis);
      if (updateData.findings) sanitizedData.findings = this.sanitizeString(updateData.findings);
      if (updateData.recommendations) sanitizedData.recommendations = this.sanitizeString(updateData.recommendations);
      if (updateData.severity) {
        if (!Severity.isValid(updateData.severity)) {
          throw new Error(`Invalid severity. Must be one of: ${Severity.getAll().join(', ')}`);
        }
        sanitizedData.severity = updateData.severity;
      }

      // Finalize diagnosis and update related records within transaction
      return await this.withTransaction(async (session) => {
        // Update diagnostic
        if (sanitizedData.diagnosis) diagnostic.diagnosis = sanitizedData.diagnosis;
        if (sanitizedData.findings) diagnostic.findings = sanitizedData.findings;
        if (sanitizedData.recommendations) diagnostic.recommendations = sanitizedData.recommendations;
        if (sanitizedData.severity) diagnostic.setSeverity(sanitizedData.severity);
        
        diagnostic.finalize(); // Sets status to 'diagnosed' and generates report text
        if (session) {
          await diagnostic.save({ session });
        } else {
          await diagnostic.save();
        }

        // Extract imageId (it's an ObjectId, not an object)
        const imageId = diagnostic.imageId?.toString ? diagnostic.imageId.toString() : String(diagnostic.imageId);

        // Update image status via image-service using transition endpoint
        try {
          await this.imageClient.put(`/api/images/${imageId}/transition`, {
            newState: 'diagnosed',
            reason: 'Diagnosis finalized',
            notes: `Diagnosis completed: ${sanitizedData.diagnosis || diagnostic.diagnosis}`
          }, {
            headers: { Authorization: `Bearer ${currentUser.token || ''}` }
          });
        } catch (error) {
          console.error('Failed to update image status via transition:', error);
          // Continue with diagnostic finalization even if image update fails
        }

        // Create financial record for diagnostic report via financial-service
        try {
          await this.financialClient.post('/api/financial', {
            patientId: diagnostic.patientId?.toString ? diagnostic.patientId.toString() : String(diagnostic.patientId),
            imageId: imageId,
            diagnosticId: diagnostic._id.toString(),
            serviceType: 'Diagnostic Report', // Must match ServiceType enum: 'Diagnostic Report', not 'DIAGNOSTIC_REPORT'
            amount: 150.00
          }, {
            headers: { Authorization: `Bearer ${currentUser.token || ''}` }
          });
        } catch (error) {
          console.error('Failed to create financial record for DIAGNOSTIC_REPORT:', error);
          console.error('Error details:', error.response?.data || error.message);
          // Continue with diagnostic finalization even if financial record creation fails
        }

        // Populate diagnostic
        const populatedDiagnostic = await this.repositories.diagnosticRepository.findById(
          diagnostic._id
        );

        return {
          diagnostic: populatedDiagnostic
        };
      });
    } catch (error) {
      this.handleError(error, 'FinalizeDiagnosis');
      throw error;
    }
  }

  /**
   * Get diagnostics with filters
   * @param {Object} filters - Filter criteria
   * @param {Object} options - Query options
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Array>} Array of diagnostics
   */
  async getDiagnostics(filters = {}, options = {}, currentUser) {
    try {
      // Business rule: Patients can only see their own diagnostics
      if (currentUser.role === 'patient') {
        filters.patientId = currentUser.id || currentUser._id;
      }

      const diagnostics = await this.repositories.diagnosticRepository.complexSearch(filters, options);
      
      // Enrich diagnostics with patient data
      return await this.enrichDiagnosticsWithPatientData(diagnostics, currentUser);
    } catch (error) {
      this.handleError(error, 'GetDiagnostics');
      throw error;
    }
  }

  /**
   * Get diagnostic by ID with access control
   * @param {string} diagnosticId - Diagnostic ID
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Diagnostic document
   */
  async getDiagnosticById(diagnosticId, currentUser) {
    try {
      this.validateObjectId(diagnosticId, 'Diagnostic ID');

      const diagnostic = await this.repositories.diagnosticRepository.findById(diagnosticId);
      if (!diagnostic) {
        throw new NotFoundError('Diagnostic', diagnosticId);
      }

      // Business rule: Check access permissions
      // Support both id and _id from JWT token
      const userId = currentUser.id || currentUser._id;
      const diagnosticPatientId = diagnostic.patientId?.toString ? 
        diagnostic.patientId.toString() : 
        (diagnostic.patientId?._id ? diagnostic.patientId._id.toString() : String(diagnostic.patientId));
      
      const isOwnDiagnostic = currentUser.role === 'patient' && 
        diagnosticPatientId && 
        diagnosticPatientId === (userId ? userId.toString() : String(userId));
      const isMedicalStaff = ['admin', 'doctor', 'radiologist'].includes(currentUser.role);

      if (!isOwnDiagnostic && !isMedicalStaff) {
        throw new ForbiddenError('Access denied: Insufficient permissions');
      }

      // Enrich diagnostic with patient data
      const enrichedDiagnostics = await this.enrichDiagnosticsWithPatientData([diagnostic], currentUser);
      return enrichedDiagnostics[0] || diagnostic;
    } catch (error) {
      this.handleError(error, 'GetDiagnosticById');
      throw error;
    }
  }

  /**
   * Enrich diagnostics with patient, reviewer, and image data
   * @param {Array} diagnostics - Array of diagnostic objects
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Array>} Enriched diagnostics with patient, reviewer, and image data
   */
  async enrichDiagnosticsWithPatientData(diagnostics, currentUser) {
    if (!diagnostics || diagnostics.length === 0) {
      return diagnostics;
    }

    try {
      // Collect unique IDs for enrichment
      const patientIds = new Set();
      const reviewerIds = new Set();
      const imageIds = new Set();

      diagnostics.forEach(diag => {
        // Collect patient IDs
        const patientId = diag.patientId;
        if (patientId) {
          const idStr = patientId.toString ? patientId.toString() : String(patientId);
          if (idStr && idStr !== 'null' && idStr !== 'undefined') {
            patientIds.add(idStr);
          }
        }

        // Collect reviewer IDs
        const reviewedBy = diag.reviewedBy;
        if (reviewedBy) {
          const idStr = reviewedBy.toString ? reviewedBy.toString() : String(reviewedBy);
          if (idStr && idStr !== 'null' && idStr !== 'undefined') {
            reviewerIds.add(idStr);
          }
        }

        // Collect image IDs
        const imageId = diag.imageId;
        if (imageId) {
          const idStr = imageId.toString ? imageId.toString() : String(imageId);
          if (idStr && idStr !== 'null' && idStr !== 'undefined') {
            imageIds.add(idStr);
          }
        }
      });

      const serviceToken = process.env.SERVICE_TOKEN || 'ims-service-token-secret-change-in-production';
      const patientDataMap = new Map();
      const reviewerDataMap = new Map();
      const imageDataMap = new Map();

      // Fetch patient data from auth-service
      if (this.authClient && patientIds.size > 0) {
        try {
          const response = await this.authClient.get(`/api/auth/users/role/patient`, {
            params: { limit: 1000 },
            headers: { 'X-Service-Token': serviceToken }
          });

          const authData = response.data?.data || response.data || {};
          const patients = authData.users || [];
          
          patients.forEach(patient => {
            const mongoId = patient._id?.toString() || patient.id?.toString();
            const customUserId = patient.userId || '';
            
            if (mongoId && patientIds.has(mongoId)) {
              patientDataMap.set(mongoId, {
                userId: customUserId,
                firstName: patient.firstName || '',
                lastName: patient.lastName || ''
              });
            }
          });
        } catch (error) {
          logger.debug('Failed to fetch patient data from auth-service:', error.message);
        }
      }

      // Fetch reviewer (staff) data from auth-service
      if (this.authClient && reviewerIds.size > 0) {
        try {
          // Fetch all medical staff (doctor, radiologist, admin)
          const staffRoles = ['doctor', 'radiologist', 'admin'];
          for (const role of staffRoles) {
            const response = await this.authClient.get(`/api/auth/users/role/${role}`, {
              params: { limit: 1000 },
              headers: { 'X-Service-Token': serviceToken }
            });

            const authData = response.data?.data || response.data || {};
            const staff = authData.users || [];
            
            staff.forEach(member => {
              const mongoId = member._id?.toString() || member.id?.toString();
              const customUserId = member.userId || '';
              
              if (mongoId && reviewerIds.has(mongoId)) {
                reviewerDataMap.set(mongoId, {
                  userId: customUserId,
                  firstName: member.firstName || '',
                  lastName: member.lastName || ''
                });
              }
            });
          }
        } catch (error) {
          logger.debug('Failed to fetch reviewer data from auth-service:', error.message);
        }
      }

      // Fetch image data from image-service
      if (this.imageClient && imageIds.size > 0) {
        try {
          // Fetch images in parallel
          await Promise.all(Array.from(imageIds).map(async (imageId) => {
            try {
              const imageResponse = await this.imageClient.get(`/api/images/${imageId}`, {
                headers: { Authorization: `Bearer ${currentUser.token || ''}` }
              });
              
              const image = imageResponse.data?.data?.image || 
                           imageResponse.data?.image || 
                           imageResponse.data?.data || 
                           imageResponse.data;
              
              if (image) {
                imageDataMap.set(imageId, {
                  imageId: image.imageId || imageId,
                  imageType: image.imageType || '',
                  fileName: image.fileName || '',
                  bodyPart: image.bodyPart || ''
                });
              }
            } catch (error) {
              logger.debug(`Failed to fetch image ${imageId}:`, error.message);
            }
          }));
        } catch (error) {
          logger.debug('Failed to fetch image data from image-service:', error.message);
        }
      }

      // Enrich diagnostics with all data
      return diagnostics.map(diag => {
        const diagnosticObj = diag.toObject ? diag.toObject() : diag;
        const enriched = { ...diagnosticObj };
        
        // Ensure status field is preserved (important for frontend role-based UI)
        if (diagnosticObj.status) {
          enriched.status = diagnosticObj.status;
        }

        // Enrich patientId
        if (diag.patientId) {
          const patientIdStr = diag.patientId.toString ? diag.patientId.toString() : String(diag.patientId);
          const patientData = patientDataMap.get(patientIdStr);
          enriched.patientId = patientData ? {
            userId: patientData.userId,
            firstName: patientData.firstName,
            lastName: patientData.lastName
          } : {
            userId: patientIdStr,
            firstName: '',
            lastName: ''
          };
        } else {
          enriched.patientId = { userId: '', firstName: '', lastName: '' };
        }

        // Enrich reviewedBy
        if (diag.reviewedBy) {
          const reviewerIdStr = diag.reviewedBy.toString ? diag.reviewedBy.toString() : String(diag.reviewedBy);
          const reviewerData = reviewerDataMap.get(reviewerIdStr);
          enriched.reviewedBy = reviewerData ? {
            userId: reviewerData.userId,
            firstName: reviewerData.firstName,
            lastName: reviewerData.lastName
          } : {
            userId: reviewerIdStr,
            firstName: '',
            lastName: ''
          };
        } else {
          enriched.reviewedBy = { userId: '', firstName: '', lastName: '' };
        }

        // Enrich imageId
        if (diag.imageId) {
          const imageIdStr = diag.imageId.toString ? diag.imageId.toString() : String(diag.imageId);
          const imageData = imageDataMap.get(imageIdStr);
          enriched.imageId = imageData ? {
            imageId: imageData.imageId,
            imageType: imageData.imageType,
            fileName: imageData.fileName,
            bodyPart: imageData.bodyPart
          } : {
            imageId: imageIdStr,
            imageType: '',
            fileName: '',
            bodyPart: ''
          };
        } else {
          enriched.imageId = { imageId: '', imageType: '', fileName: '', bodyPart: '' };
        }

        return enriched;
      });
    } catch (error) {
      logger.warn('Failed to enrich diagnostics:', error.message);
      // Return original diagnostics with default structure if enrichment fails
      return diagnostics.map(diag => {
        const diagnosticObj = diag.toObject ? diag.toObject() : diag;
        return {
          ...diagnosticObj,
          patientId: diag.patientId ? {
            userId: diag.patientId.toString ? diag.patientId.toString() : String(diag.patientId),
            firstName: '',
            lastName: ''
          } : { userId: '', firstName: '', lastName: '' },
          reviewedBy: diag.reviewedBy ? {
            userId: diag.reviewedBy.toString ? diag.reviewedBy.toString() : String(diag.reviewedBy),
            firstName: '',
            lastName: ''
          } : { userId: '', firstName: '', lastName: '' },
          imageId: diag.imageId ? {
            imageId: diag.imageId.toString ? diag.imageId.toString() : String(diag.imageId),
            imageType: '',
            fileName: '',
            bodyPart: ''
          } : { imageId: '', imageType: '', fileName: '', bodyPart: '' }
        };
      });
    }
  }

  /**
   * Get complete workflow for an image
   * @param {string} imageId - Image ID
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Workflow information
   */
  async getWorkflow(imageId, currentUser) {
    try {
      this.validateObjectId(imageId, 'Image ID');

      // Get image via image-service
      let image;
      try {
        const imageResponse = await this.imageClient.get(`/api/images/${imageId}`, {
          headers: { Authorization: `Bearer ${currentUser.token || ''}` }
        });
        // ServiceClient.get() returns response.data directly
        image = imageResponse.data?.image || imageResponse.data?.data || imageResponse.data;
      } catch (error) {
        if (error.statusCode === 404) {
          throw new NotFoundError('Image', imageId);
        }
        throw error;
      }
      if (!image) {
        throw new Error('Image not found');
      }

      // Business rule: Check access
      const isOwnImage = currentUser.role === 'patient' && 
        image.patientId._id.toString() === currentUser._id.toString();
      const isMedicalStaff = ['admin', 'doctor', 'radiologist'].includes(currentUser.role);

      if (!isOwnImage && !isMedicalStaff) {
        throw new Error('Access denied: Insufficient permissions');
      }

      const diagnostic = await this.repositories.diagnosticRepository.findByImageId(imageId);

      return {
        image: {
          imageId: image.imageId,
          fileName: image.fileName,
          imageType: image.imageType,
          bodyPart: image.bodyPart,
          uploadTimestamp: image.uploadTimestamp,
          status: image.status,
          diseaseClassification: image.diseaseClassification
        },
        review: diagnostic ? {
          diagnosticId: diagnostic.diagnosticId,
          reviewedBy: diagnostic.reviewedBy,
          reviewTimestamp: diagnostic.reviewTimestamp,
          status: diagnostic.status
        } : null,
        diagnosis: diagnostic && diagnostic.status === 'diagnosed' ? {
          diagnosis: diagnostic.diagnosis,
          findings: diagnostic.findings,
          recommendations: diagnostic.recommendations,
          severity: diagnostic.severity,
          diagnosisTimestamp: diagnostic.diagnosisTimestamp,
          reportText: diagnostic.reportText
        } : null
      };
    } catch (error) {
      this.handleError(error, 'GetWorkflow');
      throw error;
    }
  }

  /**
   * Generate diagnostic report
   * @param {string} diagnosticId - Diagnostic ID
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<string>} Generated report text
   */
  async generateReport(diagnosticId, currentUser) {
    try {
      this.validateObjectId(diagnosticId, 'Diagnostic ID');

      const diagnostic = await this.repositories.diagnosticRepository.findById(diagnosticId);
      if (!diagnostic) {
        throw new NotFoundError('Diagnostic', diagnosticId);
      }

      // Business rule: Check access permissions
      const isOwnDiagnostic = currentUser.role === 'patient' && 
        diagnostic.patientId._id.toString() === currentUser._id.toString();
      const isMedicalStaff = ['admin', 'doctor', 'radiologist'].includes(currentUser.role);

      if (!isOwnDiagnostic && !isMedicalStaff) {
        throw new ForbiddenError('Access denied: Insufficient permissions');
      }

      // Generate report text if not already generated
      if (!diagnostic.reportText || diagnostic.status !== 'diagnosed') {
        diagnostic.generateReportText();
      }

      return diagnostic.reportText;
    } catch (error) {
      this.handleError(error, 'GenerateReport');
      throw error;
    }
  }

  /**
   * Delete diagnostic
   * @param {string} diagnosticId - Diagnostic ID
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<boolean>} True if deleted
   */
  async deleteDiagnostic(diagnosticId, currentUser) {
    try {
      // Business rule: Only admins can delete diagnostics
      if (currentUser.role !== 'admin') {
        throw new ForbiddenError('Access denied: Only admins can delete diagnostics');
      }

      this.validateObjectId(diagnosticId, 'Diagnostic ID');

      const diagnostic = await this.repositories.diagnosticRepository.findById(diagnosticId);
      if (!diagnostic) {
        throw new NotFoundError('Diagnostic', diagnosticId);
      }

      return await this.withTransaction(async (session) => {
        const result = await this.repositories.diagnosticRepository.deleteById(diagnosticId, session);
        return result;
      });
    } catch (error) {
      this.handleError(error, 'DeleteDiagnostic');
      throw error;
    }
  }
}

module.exports = DiagnosticService;
