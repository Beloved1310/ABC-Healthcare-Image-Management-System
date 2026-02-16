const BaseService = require('./BaseService');
const fs = require('fs');
const crypto = require('crypto');
const mongoose = require('mongoose');
const { MedicalImage, ImageType, DiseaseClassification, ImageWorkflowState } = require('../models');
const { ValidationError, NotFoundError, ForbiddenError, BadRequestError } = require('@ims/shared').errors;
const logger = require('@ims/shared').utils.logger;

/**
 * Image Service
 * Processes uploads with automatic classification and patient linking
 */
class ImageService extends BaseService {
  constructor(medicalImageRepository, financialClient, patientClient, auditClient = null) {
    super({
      medicalImageRepository
    });
    this.financialClient = financialClient;
    this.patientClient = patientClient;
    this.auditClient = auditClient;
  }

  /**
   * Log audit event (non-blocking, fails silently if audit service unavailable)
   * @param {Object} auditData - Audit log data
   * @returns {Promise<void>}
   */
  async logAuditEvent(auditData) {
    if (!this.auditClient) {
      return;
    }

    try {
      await this.auditClient.post('/api/audit', auditData);
    } catch (error) {
      const isServiceUnavailable = error.statusCode === 503 || 
                                   error.errorCode === 'SERVICE_UNAVAILABLE' ||
                                   error.message?.includes('unavailable');
      
      if (!isServiceUnavailable) {
        logger.warn('Audit logging failed', {
          error: error.message,
          errorCode: error.errorCode,
          service: 'audit'
        });
      } else if (process.env.NODE_ENV === 'development') {
        logger.debug('Audit service unavailable (non-critical)', {
          service: 'audit',
          message: error.message
        });
      }
    }
  }

  /**
   * Upload medical image
   * @param {Object} file - Uploaded file object
   * @param {Object} imageData - Image metadata
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Created image and financial record
   */
  async uploadImage(file, imageData, currentUser) {
    try {
      this.validateRequiredFields(imageData, ['imageType', 'bodyPart']);

      if (!file) {
        throw new BadRequestError('No image file provided');
      }

      const maxSize = 50 * 1024 * 1024;
      if (file.size > maxSize) {
        throw new ValidationError('File size exceeds maximum allowed size of 50MB', {
          file: 'File size exceeds maximum allowed size of 50MB'
        });
      }

      const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/dicom', 'application/dicom'];
      if (!allowedMimes.includes(file.mimetype)) {
        throw new ValidationError('Invalid file type. Only JPEG, PNG, and DICOM files are allowed', {
          file: 'Invalid file type. Only JPEG, PNG, and DICOM files are allowed'
        });
      }

      if (!ImageType.isValid(imageData.imageType)) {
        throw new ValidationError(`Invalid image type. Must be one of: ${ImageType.getAll().join(', ')}`, {
          imageType: `Invalid image type. Must be one of: ${ImageType.getAll().join(', ')}`
        });
      }

      const currentUserId = currentUser.id || currentUser._id;
      
      let patientId = imageData.patientId;
      const isPatientUploadingToSelf = currentUser.role === 'patient';
      
      if (isPatientUploadingToSelf) {
        patientId = currentUserId;
      } else if (!patientId) {
        throw new ValidationError('Patient ID is required', {
          patientId: 'Patient ID is required'
        });
      }

      const patientIdString = patientId.toString ? patientId.toString() : String(patientId);
      this.validateObjectId(patientIdString, 'Patient ID');
      patientId = patientIdString;

      if (!isPatientUploadingToSelf || currentUser.token) {
        try {
          const patientResponse = await this.patientClient.get(`/api/patients/${patientId}`, {
            headers: { Authorization: `Bearer ${currentUser.token}` }
          });
          
          if (patientResponse && patientResponse.success && patientResponse.data) {
            const patientData = patientResponse.data.patient || patientResponse.data;
            
            if (patientData && patientData.role !== 'patient') {
              throw new ValidationError('User is not a patient', {
                patientId: 'User does not have patient role'
              });
            }
          }
        } catch (error) {
          if (isPatientUploadingToSelf && 
              (error.name === 'NotFoundError' || 
               error.statusCode === 404 || 
               error.errorCode === 'NOT_FOUND')) {
            logger.warn(`Patient ${patientId} not found in patient-service, but user is authenticated as patient. Allowing upload.`, {
              patientId,
              userId: currentUserId,
              role: currentUser.role
            });
          } else if (error.name === 'UnauthorizedError' || error.statusCode === 401 || error.errorCode === 'UNAUTHORIZED') {
            throw new ValidationError('Failed to verify patient: Authentication failed', {
              token: 'Invalid or expired token'
            });
          } else if (!isPatientUploadingToSelf) {
            // For non-patient users, patient verification is required
            if (error.name === 'NotFoundError' || error.statusCode === 404 || error.errorCode === 'NOT_FOUND') {
        throw new NotFoundError('Patient', patientId);
            }
            // Re-throw other errors
            throw error;
          }
          // For patient uploading to self with other errors, log and continue
          logger.warn(`Patient verification failed for ${patientId}, but allowing upload for authenticated patient`, {
            error: error.message,
            patientId,
            userId: currentUserId
          });
        }
      }

      // Sanitize inputs
      const sanitizedData = {
        imageType: imageData.imageType,
        bodyPart: this.sanitizeString(imageData.bodyPart),
        description: imageData.description ? this.sanitizeString(imageData.description) : undefined,
        diseaseClassification: imageData.diseaseClassification || DiseaseClassification.PENDING
      };

      // Validate disease classification
      if (sanitizedData.diseaseClassification && 
          !DiseaseClassification.isValid(sanitizedData.diseaseClassification)) {
        throw new ValidationError(`Invalid disease classification. Must be one of: ${DiseaseClassification.getAll().join(', ')}`, {
          diseaseClassification: `Invalid disease classification. Must be one of: ${DiseaseClassification.getAll().join(', ')}`
        });
      }

      // Create image and financial record within transaction
      // Retry logic for handling duplicate key errors (race conditions)
      let retries = 0;
      const maxRetries = 3;
      
      while (retries < maxRetries) {
        try {
          // Generate unique imageId before creating document
          let unique = false;
          let imageId;
          const MedicalImageModel = mongoose.model('MedicalImage');
          
          while (!unique) {
            imageId = 'IMG-' + crypto.randomBytes(6).toString('hex').toUpperCase();
            const existing = await MedicalImageModel.findOne({ imageId });
            if (!existing) {
              unique = true;
            }
          }

          return await this.withTransaction(async (session) => {
            // Get user ID (support both id and _id from JWT token)
            const userId = currentUser.id || currentUser._id;
            
            // Create medical image
            const medicalImage = new MedicalImage({
              imageId: imageId,
              patientId,
              uploadedBy: userId,
              fileName: file.originalname,
              filePath: file.path,
              fileSize: file.size,
              mimeType: file.mimetype,
              ...sanitizedData,
              status: ImageWorkflowState.UPLOADED
            });
            
            // Initialize workflow history with upload
            medicalImage.workflowHistory = [{
              fromState: null,
              toState: ImageWorkflowState.UPLOADED,
              transitionedBy: userId,
              transitionedAt: new Date(),
              reason: 'Image uploaded',
              notes: `Image ${file.originalname} uploaded successfully`
            }];
            
            if (session) {
              await medicalImage.save({ session });
            } else {
              await medicalImage.save();
            }

            // Log audit event for image upload (non-blocking)
            await this.logAuditEvent({
              userId: userId ? userId.toString() : null,
              action: 'CREATE',
              resourceType: 'MedicalImage',
              resourceId: medicalImage.imageId,
              details: JSON.stringify({
                fileName: file.originalname,
                imageType: sanitizedData.imageType,
                bodyPart: sanitizedData.bodyPart,
                patientId: patientId ? patientId.toString() : null
              }),
              status: 'success'
            });

            // Create financial record via financial-service
            // Following the pattern from the previous layered architecture (server/services/ImageService.js)
            // Financial records are created automatically when images are uploaded
            const uploadCost = 50.00;
            
            // Ensure patientId and imageId are strings (MongoDB ObjectId as string)
            const patientIdString = patientId.toString ? patientId.toString() : String(patientId);
            const imageIdString = medicalImage._id.toString ? medicalImage._id.toString() : String(medicalImage._id);
            
            try {
              logger.debug('Creating financial record for image upload', {
                patientId: patientIdString,
                imageId: imageIdString,
                serviceType: 'Image Upload',
                amount: uploadCost
              });

              // Call financial-service to create the record
              // Service type: 'Image Upload' (matches ServiceType.IMAGE_UPLOAD enum)
              const financialRecordResponse = await this.financialClient.post('/api/financial', {
                patientId: patientIdString,
                imageId: imageIdString,
                serviceType: 'Image Upload',
                costBreakdown: {
                  baseAmount: uploadCost,
                  tax: 0,
                  discount: 0,
                  additionalFees: 0,
                  totalAmount: uploadCost
                },
                amount: uploadCost,
                currency: 'USD',
                paymentStatus: 'pending',
                notes: `Image upload: ${file.originalname}`
              }, {
                headers: { Authorization: `Bearer ${currentUser.token}` }
              });

              // Log successful creation
              if (financialRecordResponse && financialRecordResponse.success) {
                logger.info('Financial record created successfully for image upload', {
                  imageId: imageIdString,
                  patientId: patientIdString,
                  recordId: financialRecordResponse.data?.record?.recordId,
                  amount: uploadCost
                });
              } else {
                logger.warn('Financial record creation returned unsuccessful response', {
                  imageId: imageIdString,
                  patientId: patientIdString,
                  response: financialRecordResponse
                });
              }
            } catch (error) {
              // Log error with full details for debugging
              // This ensures image uploads succeed even if financial-service is temporarily unavailable
              logger.error('Failed to create financial record for image upload', {
                imageId: imageIdString,
                patientId: patientIdString,
                error: error.message,
                errorName: error.name,
                errorCode: error.errorCode || error.statusCode,
                errorStack: error.stack,
                requestData: {
                  patientId: patientIdString,
                  imageId: imageIdString,
                  serviceType: 'Image Upload',
                  amount: uploadCost
                },
                // Include response details if available
                response: error.response?.data || error.response
              });
              
              // Don't fail the image upload, but log the error prominently
              // The image was saved successfully, but financial tracking failed
            }

            return {
              image: medicalImage
            };
          });
        } catch (error) {
          // Retry on duplicate key errors (race condition)
          // Check for both raw MongoDB errors and converted ConflictError
          const isDuplicateError = error.code === 11000 || 
                                   error.name === 'MongoServerError' ||
                                   (error.isOperational && error.errorCode === 'CONFLICT');
          
          if (isDuplicateError && retries < maxRetries - 1) {
            retries++;
            // Wait a bit before retrying (exponential backoff)
            await new Promise(resolve => setTimeout(resolve, 100 * retries));
            continue; // Retry with a new imageId
          }
          // If not a duplicate key error or max retries reached, throw
          throw error;
        }
      }
      
      // If we get here, all retries failed
      throw new Error('Failed to create image after multiple attempts due to duplicate key conflicts');
    } catch (error) {
      // Clean up uploaded file if database save failed
      if (file && file.path && fs.existsSync(file.path)) {
        try {
          fs.unlinkSync(file.path);
        } catch (cleanupError) {
          console.error('Error cleaning up file:', cleanupError);
        }
      }
      this.handleError(error, 'UploadImage');
      throw error;
    }
  }

  /**
   * Get images with filters
   * @param {Object} filters - Filter criteria
   * @param {Object} options - Query options
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Array>} Array of images
   */
  async getImages(filters = {}, options = {}, currentUser) {
    try {
      // Business rule: Patients can only see their own images
      if (currentUser.role === 'patient') {
        // Support both id and _id from JWT token
        filters.patientId = currentUser.id || currentUser._id;
      }

      return await this.repositories.medicalImageRepository.complexSearch(filters, options);
    } catch (error) {
      this.handleError(error, 'GetImages');
      throw error;
    }
  }

  /**
   * Get image by ID with access control
   * @param {string} imageId - Image ID
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Image document
   */
  async getImageById(imageId, currentUser) {
    try {
      this.validateObjectId(imageId, 'Image ID');

      const image = await this.repositories.medicalImageRepository.findById(imageId);
      if (!image) {
        throw new NotFoundError('Image', imageId);
      }

      // Business rule: Check access permissions
      // Support both id and _id from JWT token
      const userId = currentUser.id || currentUser._id;
      
      // patientId is an ObjectId (not populated), so we need to convert it to string for comparison
      const imagePatientId = image.patientId ? 
        (image.patientId.toString ? image.patientId.toString() : String(image.patientId)) : 
        null;
      
      const isOwnImage = currentUser.role === 'patient' && 
        imagePatientId && 
        imagePatientId === (userId ? userId.toString() : String(userId));
      const isMedicalStaff = ['admin', 'doctor', 'radiologist'].includes(currentUser.role);

      if (!isOwnImage && !isMedicalStaff) {
        throw new ForbiddenError('Access denied: Insufficient permissions');
      }

      return image;
    } catch (error) {
      this.handleError(error, 'GetImageById');
      throw error;
    }
  }

  /**
   * Update image classification
   * @param {string} imageId - Image ID
   * @param {string} classification - Disease classification
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Updated image
   */
  async updateClassification(imageId, classification, currentUser) {
    try {
      // Business rule: Only medical staff can update classification
      if (!['admin', 'doctor', 'radiologist'].includes(currentUser.role)) {
        throw new Error('Access denied: Only medical staff can update classification');
      }

      this.validateObjectId(imageId, 'Image ID');

      // Validate classification
      if (!DiseaseClassification.isValid(classification)) {
        throw new Error(`Invalid disease classification. Must be one of: ${DiseaseClassification.getAll().join(', ')}`);
      }

      const image = await this.repositories.medicalImageRepository.findById(imageId);
      if (!image) {
        throw new NotFoundError('Image', imageId);
      }

      return await this.withTransaction(async (session) => {
        image.updateClassification(classification);
        if (session) {
          await image.save({ session });
        } else {
          await image.save();
        }
        return image;
      });
    } catch (error) {
      this.handleError(error, 'UpdateClassification');
      throw error;
    }
  }

  /**
   * Update image status
   * @param {string} imageId - Image ID
   * @param {string} status - New status
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Updated image
   */
  async updateStatus(imageId, status, currentUser) {
    try {
      // Business rule: Only medical staff can update status
      if (!['admin', 'doctor', 'radiologist'].includes(currentUser.role)) {
        throw new Error('Access denied: Only medical staff can update status');
      }

      this.validateObjectId(imageId, 'Image ID');

      // Validate status
      const validStatuses = ['uploaded', 'under_review', 'diagnosed', 'archived', 'confirmed'];
      if (!validStatuses.includes(status)) {
        throw new Error(`Invalid status. Must be one of: ${validStatuses.join(', ')}`);
      }

      const image = await this.repositories.medicalImageRepository.findById(imageId);
      if (!image) {
        throw new NotFoundError('Image', imageId);
      }

      return await this.withTransaction(async (session) => {
        image.updateStatus(status);
        if (session) {
          await image.save({ session });
        } else {
          await image.save();
        }
        return image;
      });
    } catch (error) {
      this.handleError(error, 'UpdateStatus');
      throw error;
    }
  }

  /**
   * Transition image workflow state (with workflow history)
   * @param {string} imageId - Image ID
   * @param {string} newState - Target state
   * @param {Object} currentUser - Current user making request
   * @param {Object} transitionData - Additional transition data (reason, notes, assignedTo)
   * @returns {Promise<Object>} Updated image
   */
  async transitionState(imageId, newState, currentUser, transitionData = {}) {
    try {
      // Business rule: Only medical staff can transition states
      if (!['admin', 'doctor', 'radiologist'].includes(currentUser.role)) {
        throw new ForbiddenError('Access denied: Only medical staff can transition workflow states');
      }

      this.validateObjectId(imageId, 'Image ID');

      // Validate state
      if (!ImageWorkflowState.isValid(newState)) {
        throw new ValidationError(`Invalid workflow state: ${newState}`, {
          newState: `Must be one of: ${ImageWorkflowState.getAll().join(', ')}`
        });
      }

      const image = await this.repositories.medicalImageRepository.findById(imageId);
      if (!image) {
        throw new NotFoundError('Image', imageId);
      }

      // Validate transition is allowed
      const currentStatus = image.status || ImageWorkflowState.UPLOADED;
      
      // #region agent log
      fetch('http://127.0.0.1:7243/ingest/17c82805-b34e-4714-9662-197aaca30b76',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'ImageService.js:560',message:'Image-service state check',data:{imageId,currentStatus,newState,statusEqual:currentStatus===newState,imageStatus:image.status},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'C,D'})}).catch(()=>{});
      // #endregion
      
      // Check if state is already the target state (idempotent operation)
      if (currentStatus === newState) {
        // #region agent log
        fetch('http://127.0.0.1:7243/ingest/17c82805-b34e-4714-9662-197aaca30b76',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'ImageService.js:565',message:'Same state in image-service - returning early',data:{imageId,currentStatus,newState},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'C'})}).catch(()=>{});
        // #endregion
        // Return the current image without making a transition
        return image;
      }
      
      if (!ImageWorkflowState.isValidTransition(currentStatus, newState)) {
        throw new ValidationError(
          `Invalid state transition from ${currentStatus} to ${newState}`,
          {
            currentState: currentStatus,
            newState: newState,
            validNextStates: ImageWorkflowState.getNextStates(currentStatus)
          }
        );
      }

      return await this.withTransaction(async (session) => {
        // Get user ID for transition
        const userId = currentUser.id || currentUser._id;
        
        // Transition state (this handles workflow history)
        image.transitionState(
          newState,
          { _id: userId, id: userId },
          transitionData.reason || '',
          transitionData.notes || ''
        );

        // Handle assignment if provided
        if (transitionData.assignedTo && newState === ImageWorkflowState.UNDER_REVIEW) {
          image.assignedTo = transitionData.assignedTo;
          image.assignedAt = new Date();
        }

        if (session) {
          await image.save({ session });
        } else {
          await image.save();
        }
        return image;
      });
    } catch (error) {
      this.handleError(error, 'TransitionState');
      throw error;
    }
  }

  /**
   * Assign image to staff member
   * @param {string} imageId - Image ID
   * @param {string} staffId - Staff member ID
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Updated image
   */
  async assignToStaff(imageId, staffId, currentUser) {
    try {
      this.validateObjectId(imageId, 'Image ID');
      this.validateObjectId(staffId, 'Staff ID');

      // Business rule: Only medical staff can assign images
      if (!['admin', 'doctor', 'radiologist'].includes(currentUser.role)) {
        throw new ForbiddenError('Only medical staff can assign images');
      }

      const image = await this.repositories.medicalImageRepository.findById(imageId);
      if (!image) {
        throw new NotFoundError('Image', imageId);
      }

      // Business rule: When assigning an image, if it's in 'uploaded' status, transition to 'under_review'
      // This ensures assigned images appear in the "Assigned to Me" list which filters by status='under_review'
      const userId = currentUser.id || currentUser._id;
      
      // If image is in 'uploaded' status, transition to 'under_review' when assigning
      if (image.status === ImageWorkflowState.UPLOADED) {
        // Initialize workflow history if not exists
        if (!image.workflowHistory) {
          image.workflowHistory = [];
        }
        
        // Record transition in history
        image.workflowHistory.push({
          fromState: image.status,
          toState: ImageWorkflowState.UNDER_REVIEW,
          transitionedBy: userId,
          transitionedAt: new Date(),
          reason: 'Image assigned to staff member',
          notes: `Image assigned to staff member ${staffId}`
        });
        
        // Update status to under_review
        image.status = ImageWorkflowState.UNDER_REVIEW;
        if (!image.reviewRequestedAt) {
          image.reviewRequestedAt = new Date();
        }
      }

      // Assign to staff (or reassign if already assigned)
      // Mongoose will automatically convert string staffId to ObjectId if needed
      image.assignedTo = staffId;
      image.assignedAt = new Date();
      image.updatedAt = new Date();

      await image.save();

      // Log assignment for debugging
      logger.debug('Image assigned to staff', {
        imageId: image.imageId,
        assignedTo: image.assignedTo?.toString ? image.assignedTo.toString() : image.assignedTo,
        assignedAt: image.assignedAt,
        status: image.status,
        staffId: staffId
      });

      // Log audit via audit-service if available
      if (this.auditClient) {
        try {
          await this.auditClient.post('/api/audit', {
            action: 'ASSIGN',
            resourceType: 'MedicalImage',
            resourceId: image.imageId,
            userId: currentUser.id || currentUser._id,
            details: `Image assigned to staff member ${staffId}`,
            ipAddress: currentUser.ipAddress,
            userAgent: currentUser.userAgent,
            status: 'success'
          }, {
            headers: { 'X-Service-Token': process.env.SERVICE_TOKEN || 'ims-service-token-secret-change-in-production' }
          });
        } catch (auditError) {
          // Don't fail the operation if audit logging fails
          console.error('Failed to log audit for image assignment:', auditError.message);
        }
      }

      return image;
    } catch (error) {
      this.handleError(error, 'AssignToStaff');
      throw error;
    }
  }

  /**
   * Get image file for download/viewing
   * @param {string} imageId - Image ID
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} File information
   */
  async getImageFile(imageId, currentUser) {
    try {
      this.validateObjectId(imageId, 'Image ID');

      const image = await this.repositories.medicalImageRepository.findById(imageId);
      if (!image) {
        throw new NotFoundError('Image', imageId);
      }

      // Business rule: Check access permissions
      // Support both id and _id from JWT token
      const userId = currentUser.id || currentUser._id;
      
      // patientId is an ObjectId (not populated), so we need to convert it to string for comparison
      const imagePatientId = image.patientId ? 
        (image.patientId.toString ? image.patientId.toString() : String(image.patientId)) : 
        null;
      
      const isOwnImage = currentUser.role === 'patient' && 
        imagePatientId && 
        imagePatientId === (userId ? userId.toString() : String(userId));
      const isMedicalStaff = ['admin', 'doctor', 'radiologist'].includes(currentUser.role);

      if (!isOwnImage && !isMedicalStaff) {
        throw new ForbiddenError('Access denied: Insufficient permissions');
      }

      // Check if file exists
      if (!image.filePath) {
        throw new NotFoundError('Image file path not found', imageId);
      }

      if (!fs.existsSync(image.filePath)) {
        throw new NotFoundError('Image file', image.filePath);
      }

      return {
        filePath: image.filePath,
        fileName: image.fileName || `image-${imageId}${this.getFileExtension(image.filePath)}`,
        mimeType: image.mimeType || this.getMimeTypeFromPath(image.filePath)
      };
    } catch (error) {
      this.handleError(error, 'GetImageFile');
      throw error;
    }
  }

  /**
   * Get file extension from file path
   * @param {string} filePath - File path
   * @returns {string} File extension
   */
  getFileExtension(filePath) {
    const path = require('path');
    return path.extname(filePath);
  }

  /**
   * Get MIME type from file path
   * @param {string} filePath - File path
   * @returns {string} MIME type
   */
  getMimeTypeFromPath(filePath) {
    const path = require('path');
    const ext = path.extname(filePath).toLowerCase();
    const mimeTypes = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.gif': 'image/gif',
      '.bmp': 'image/bmp',
      '.dicom': 'application/dicom',
      '.dcm': 'application/dicom'
    };
    return mimeTypes[ext] || 'image/jpeg';
  }

  /**
   * Delete image
   * @param {string} imageId - Image ID
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<boolean>} True if deleted
   */
  async deleteImage(imageId, currentUser) {
    try {
      // Business rule: Only admins can delete images
      if (currentUser.role !== 'admin') {
        throw new ForbiddenError('Access denied: Only admins can delete images');
      }

      this.validateObjectId(imageId, 'Image ID');

      const image = await this.repositories.medicalImageRepository.findById(imageId);
      if (!image) {
        throw new NotFoundError('Image', imageId);
      }

      return await this.withTransaction(async (session) => {
        // Delete file from filesystem
        if (image.filePath && fs.existsSync(image.filePath)) {
          try {
            fs.unlinkSync(image.filePath);
          } catch (error) {
            console.error('Error deleting file:', error);
          }
        }

        // Soft delete in database (or hard delete if preferred)
        await this.repositories.medicalImageRepository.deleteById(imageId, session);
        return true;
      });
    } catch (error) {
      this.handleError(error, 'DeleteImage');
      throw error;
    }
  }

  /**
   * Clean up uploaded file
   * @param {string} filePath - File path to delete
   */
  cleanupFile(filePath) {
    if (filePath && fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch (error) {
        console.error('Error cleaning up file:', error);
      }
    }
  }
}

module.exports = ImageService;
