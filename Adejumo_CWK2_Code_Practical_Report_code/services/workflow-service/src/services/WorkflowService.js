const BaseService = require('./BaseService');
const ImageWorkflowState = require('../models/entities/ImageWorkflow');
const { ValidationError, NotFoundError, ForbiddenError, BadRequestError } = require('@ims/shared').errors;
const logger = require('@ims/shared').utils.logger;

/**
 * Workflow Service
 * Manages image workflow state transitions, notifications, and queries
 */
class WorkflowService extends BaseService {
  constructor(imageClient, diagnosticClient, auditClient, patientClient = null, authClient = null) {
    super({});
    this.imageClient = imageClient;
    this.diagnosticClient = diagnosticClient;
    this.auditClient = auditClient;
    this.patientClient = patientClient; // ServiceClient for patient-service (for getting medical staff)
    this.authClient = authClient; // ServiceClient for auth-service (for getting patient/user data)
  }

  /**
   * Transition image workflow state
   * @param {string} imageId - Image ID
   * @param {string} newState - Target state
   * @param {Object} currentUser - User making the transition
   * @param {Object} transitionData - Additional transition data
   * @returns {Promise<Object>} Updated image
   */
  async transitionState(imageId, newState, currentUser, transitionData = {}) {
    try {
      this.validateObjectId(imageId, 'Image ID');

      // Validate state
      if (!ImageWorkflowState.isValid(newState)) {
        throw new ValidationError(`Invalid workflow state: ${newState}`, {
          newState: `Must be one of: ${ImageWorkflowState.getAll().join(', ')}`
        });
      }

      // Get image via image-service
      let image;
      try {
        const imageResponse = await this.imageClient.get(`/api/images/${imageId}`, {
          headers: { Authorization: `Bearer ${currentUser.token || ''}` }
        });
        // Extract image from response - could be nested in data.image or data.data
        image = imageResponse.data?.data?.image || 
                imageResponse.data?.image || 
                imageResponse.data?.data || 
                imageResponse.data;
      } catch (error) {
        if (error.statusCode === 404) {
          throw new NotFoundError('Medical image', imageId);
        }
        throw error;
      }
      if (!image) {
        throw new NotFoundError('Medical image', imageId);
      }

      // Default status to 'uploaded' if not set (for images created before status was added)
      const currentStatus = image.status || ImageWorkflowState.UPLOADED;
      
      // #region agent log
      fetch('http://127.0.0.1:7243/ingest/17c82805-b34e-4714-9662-197aaca30b76',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'WorkflowService.js:61',message:'State transition check',data:{imageId,currentStatus,newState,statusEqual:currentStatus===newState,imageStatus:image.status},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'A,B,C'})}).catch(()=>{});
      // #endregion
      
      // Check if state is already the target state (idempotent operation)
      if (currentStatus === newState) {
        // #region agent log
        fetch('http://127.0.0.1:7243/ingest/17c82805-b34e-4714-9662-197aaca30b76',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'WorkflowService.js:66',message:'Same state detected - returning early',data:{imageId,currentStatus,newState},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'B'})}).catch(()=>{});
        // #endregion
        // Return the current image without making a transition
        return image;
      }
      
      // Validate transition is allowed
      if (!ImageWorkflowState.isValidTransition(currentStatus, newState)) {
        throw new ValidationError(
          `Invalid state transition from ${currentStatus || 'undefined'} to ${newState}`,
          {
            currentState: currentStatus,
            newState: newState,
            validNextStates: ImageWorkflowState.getNextStates(currentStatus)
          }
        );
      }

      // Business rule: Check permissions based on transition
      this.validateTransitionPermissions(currentStatus, newState, currentUser);

      // Record old state for audit
      const oldState = currentStatus;

      // Perform transition via image-service
      try {
        const transitionPayload = {
          newState: newState,
          ...(transitionData.assignedTo && { assignedTo: transitionData.assignedTo }),
          ...(transitionData.reason && { reason: transitionData.reason }),
          ...(transitionData.notes && { notes: transitionData.notes })
        };
        // #region agent log
        fetch('http://127.0.0.1:7243/ingest/17c82805-b34e-4714-9662-197aaca30b76',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'WorkflowService.js:89',message:'Calling image-service transition',data:{imageId,currentStatus,newState,payload:transitionPayload},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'C'})}).catch(()=>{});
        // #endregion
        await this.imageClient.put(`/api/images/${imageId}/transition`, transitionPayload, {
          headers: { Authorization: `Bearer ${currentUser.token || ''}` }
        });
        // #region agent log
        fetch('http://127.0.0.1:7243/ingest/17c82805-b34e-4714-9662-197aaca30b76',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'WorkflowService.js:95',message:'Image-service transition successful',data:{imageId,newState},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'C'})}).catch(()=>{});
        // #endregion
      } catch (error) {
        // #region agent log
        fetch('http://127.0.0.1:7243/ingest/17c82805-b34e-4714-9662-197aaca30b76',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({location:'WorkflowService.js:98',message:'Image-service transition failed',data:{imageId,currentStatus,newState,error:error.message,statusCode:error.statusCode},timestamp:Date.now(),sessionId:'debug-session',runId:'run1',hypothesisId:'C'})}).catch(()=>{});
        // #endregion
        logger.error('Failed to transition image state:', error);
        throw error;
      }

        // Log audit trail via audit-service
        try {
          await this.auditClient.post('/api/audit', {
            userId: currentUser._id?.toString() || currentUser._id,
          action: 'UPDATE',
          resourceType: 'MedicalImage',
            resourceId: image.imageId || imageId,
          details: JSON.stringify({
            workflowTransition: {
              from: oldState,
              to: newState,
              reason: transitionData.reason,
              imageId: image.imageId
            }
          }),
          ipAddress: transitionData.ipAddress,
          userAgent: transitionData.userAgent,
          status: 'success'
        }, {
          headers: { Authorization: `Bearer ${currentUser.token || ''}` }
        });
      } catch (auditError) {
        console.error('Failed to log audit:', auditError);
      }

      // Get updated image
      const updatedImageResponse = await this.imageClient.get(`/api/images/${imageId}`, {
        headers: { Authorization: `Bearer ${currentUser.token || ''}` }
      });
      return updatedImageResponse.data?.data || updatedImageResponse.data;
    } catch (error) {
      this.handleError(error, 'TransitionState');
      throw error;
    }
  }

  /**
   * Assign image to staff member
   * @param {string} imageId - Image ID
   * @param {string} staffId - Staff member ID
   * @param {Object} currentUser - User making the assignment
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

      // Get image via image-service
      let image;
      try {
        const imageResponse = await this.imageClient.get(`/api/images/${imageId}`, {
          headers: { Authorization: `Bearer ${currentUser.token || ''}` }
        });
        image = imageResponse.data?.data || imageResponse.data;
      } catch (error) {
        if (error.statusCode === 404) {
          throw new NotFoundError('Medical image', imageId);
        }
        throw error;
      }
      if (!image) {
        throw new NotFoundError('Medical image', imageId);
      }

      // Assign to staff via image-service
      try {
        await this.imageClient.put(`/api/images/${imageId}/assign`, {
          assignedTo: staffId
        }, {
          headers: { Authorization: `Bearer ${currentUser.token || ''}` }
        });
      } catch (error) {
        console.error('Failed to assign image:', error);
        throw error;
        }

      // Log audit via audit-service
      try {
        await this.auditClient.post('/api/audit', {
          userId: currentUser._id?.toString() || currentUser._id,
          action: 'UPDATE',
          resourceType: 'MedicalImage',
          resourceId: image.imageId || imageId,
          details: JSON.stringify({
            assignment: {
              imageId: image.imageId || imageId,
              assignedTo: staffId,
              assignedBy: currentUser._id?.toString() || currentUser._id
            }
          }),
          status: 'success'
        }, {
          headers: { Authorization: `Bearer ${currentUser.token || ''}` }
        });
      } catch (auditError) {
        console.error('Failed to log audit:', auditError);
      }

      // Get updated image
      const updatedImageResponse = await this.imageClient.get(`/api/images/${imageId}`, {
        headers: { Authorization: `Bearer ${currentUser.token || ''}` }
      });
      return updatedImageResponse.data?.data || updatedImageResponse.data;
    } catch (error) {
      this.handleError(error, 'AssignToStaff');
      throw error;
    }
  }

  /**
   * Get pending tasks for a staff member
   * @param {string} staffId - Staff member ID
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Pending tasks
   */
  async getPendingTasks(staffId, currentUser) {
    try {
      this.validateObjectId(staffId, 'Staff ID');

      // Business rule: Only medical staff can view workflow tasks
      if (!['admin', 'doctor', 'radiologist'].includes(currentUser.role)) {
        throw new ForbiddenError('Only medical staff can view workflow tasks');
      }

      // Business rule: Users can only view their own tasks, or admins can view all
      // Support both id and _id from JWT token
      const userId = currentUser.id || currentUser._id;
      if (currentUser.role !== 'admin' && userId && userId.toString() !== staffId) {
        throw new ForbiddenError('Can only view own tasks');
      }

      // Note: In microservices architecture, we don't have direct access to userRepository
      // Staff validation will be handled by image-service when assigning

      // Get images assigned to this staff member
      // Query for assigned images - "Assigned to Me" should show all assigned images in active statuses
      // Filter to exclude archived/confirmed images as those are terminal states
      logger.debug('Fetching assigned images for staff', { staffId });
      const assignedImagesResponse = await this.imageClient.get(`/api/images?assignedTo=${staffId}`, {
        headers: { Authorization: `Bearer ${currentUser.token || ''}` }
      });
      
      // Extract images array from the nested data structure
      // ServiceClient.get() returns response.data, so assignedImagesResponse = { success: true, data: { images: [...], pagination: {...} } }
      let assignedImages = Array.isArray(assignedImagesResponse?.data?.images) 
        ? assignedImagesResponse.data.images 
        : Array.isArray(assignedImagesResponse?.images) 
          ? assignedImagesResponse.images 
          : Array.isArray(assignedImagesResponse?.data) 
            ? assignedImagesResponse.data 
            : [];
      
      logger.debug('Assigned images query result', {
        staffId,
        totalFound: assignedImages.length,
        responseStructure: {
          hasData: !!assignedImagesResponse?.data,
          hasImages: !!assignedImagesResponse?.data?.images,
          isArray: Array.isArray(assignedImagesResponse?.data?.images),
          imageCount: assignedImagesResponse?.data?.images?.length
        },
        sampleImage: assignedImages[0] ? {
          imageId: assignedImages[0].imageId,
          assignedTo: assignedImages[0].assignedTo?.toString ? assignedImages[0].assignedTo.toString() : assignedImages[0].assignedTo,
          status: assignedImages[0].status
        } : null
      });
      
      // Filter to only include images in statuses that need attention (under_review, diagnosed, uploaded if assigned)
      // Exclude archived/confirmed as those are terminal states
      assignedImages = assignedImages.filter(img => 
        img.status === ImageWorkflowState.UNDER_REVIEW || 
        img.status === ImageWorkflowState.DIAGNOSED ||
        (img.status === ImageWorkflowState.UPLOADED && img.assignedTo) // Include uploaded if assigned
      );
      
      logger.debug('Assigned images after status filter', {
        staffId,
        count: assignedImages.length,
        statusBreakdown: assignedImages.reduce((acc, img) => {
          acc[img.status] = (acc[img.status] || 0) + 1;
          return acc;
        }, {})
      });

      // Get images needing review (not assigned but in review state)
      const unassignedResponse = await this.imageClient.get(`/api/images?status=under_review&assignedTo=null`, {
        headers: { Authorization: `Bearer ${currentUser.token || ''}` }
      });
      const unassignedReviewImages = Array.isArray(unassignedResponse?.data?.images) 
        ? unassignedResponse.data.images 
        : Array.isArray(unassignedResponse?.images) 
          ? unassignedResponse.images 
          : Array.isArray(unassignedResponse?.data) 
            ? unassignedResponse.data 
            : [];

      // Get uploaded images that need assignment
      const uploadedResponse = await this.imageClient.get(`/api/images?status=uploaded`, {
        headers: { Authorization: `Bearer ${currentUser.token || ''}` }
      });
      const uploadedImages = Array.isArray(uploadedResponse?.data?.images) 
        ? uploadedResponse.data.images 
        : Array.isArray(uploadedResponse?.images) 
          ? uploadedResponse.images 
          : Array.isArray(uploadedResponse?.data) 
            ? uploadedResponse.data 
            : [];

      // Get diagnosed images awaiting confirmation
      const diagnosedResponse = await this.imageClient.get(`/api/images?status=diagnosed`, {
        headers: { Authorization: `Bearer ${currentUser.token || ''}` }
      });
      const diagnosedImages = Array.isArray(diagnosedResponse?.data?.images) 
        ? diagnosedResponse.data.images 
        : Array.isArray(diagnosedResponse?.images) 
          ? diagnosedResponse.images 
          : Array.isArray(diagnosedResponse?.data) 
            ? diagnosedResponse.data 
            : [];

      // Enrich images with patient data
      const allImages = [
        ...assignedImages,
        ...unassignedReviewImages,
        ...uploadedImages,
        ...diagnosedImages
      ];
      
      // Enrich all images with patient information
      const enrichedImages = await this.enrichImagesWithPatientData(allImages, currentUser);
      
      // Create a map of imageId to enriched image
      const imageMap = new Map();
      enrichedImages.forEach(img => {
        imageMap.set(img._id?.toString() || img.imageId, img);
      });
      
      // Map back to original arrays
      const enrichedAssignedImages = assignedImages.map(img => 
        imageMap.get(img._id?.toString() || img.imageId) || img
      );
      const enrichedUnassignedReviewImages = unassignedReviewImages.map(img => 
        imageMap.get(img._id?.toString() || img.imageId) || img
      );
      const enrichedUploadedImages = uploadedImages.map(img => 
        imageMap.get(img._id?.toString() || img.imageId) || img
      );
      const enrichedDiagnosedImages = diagnosedImages.map(img => 
        imageMap.get(img._id?.toString() || img.imageId) || img
      );

      // Get staff member info
      // Note: Staff members are not patients, so we can't use /api/patients/:id
      // We use the information from the JWT token (role, id) and default name
      // If we need full staff details, we would need to call auth-service or have a staff-specific endpoint
      const staffInfo = {
        userId: staffId,
        name: 'Staff Member', // Default name - could be enhanced by calling auth-service if needed
        role: currentUser.role // Use role from JWT token
      };
      
      // Optional: If the staffId matches the current user, we could fetch full details from auth-service
      // For now, we'll use the default info to avoid unnecessary API calls and warnings

      return {
        staffMember: staffInfo,
        tasks: {
          assigned: {
            count: enrichedAssignedImages.length,
            images: enrichedAssignedImages
          },
          unassignedReview: {
            count: enrichedUnassignedReviewImages.length,
            images: enrichedUnassignedReviewImages
          },
          uploaded: {
            count: enrichedUploadedImages.length,
            images: enrichedUploadedImages
          },
          awaitingConfirmation: {
            count: enrichedDiagnosedImages.length,
            images: enrichedDiagnosedImages
          }
        },
        summary: {
          totalPending: enrichedAssignedImages.length + enrichedUnassignedReviewImages.length + enrichedUploadedImages.length + enrichedDiagnosedImages.length,
          assignedCount: enrichedAssignedImages.length,
          unassignedCount: enrichedUnassignedReviewImages.length + enrichedUploadedImages.length
        }
      };
    } catch (error) {
      this.handleError(error, 'GetPendingTasks');
      throw error;
    }
  }

  /**
   * Enrich images with patient data from auth-service
   * @param {Array} images - Array of image objects
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Array>} Enriched images with patient data
   */
  async enrichImagesWithPatientData(images, currentUser) {
    if (!this.authClient || !images || images.length === 0) {
      return images;
    }

    try {
      // Collect unique patient IDs
      const patientIds = new Set();
      images.forEach(img => {
        const patientId = img.patientId;
        if (patientId) {
          // Handle both ObjectId and string formats
          const idStr = patientId.toString ? patientId.toString() : String(patientId);
          if (idStr && idStr !== 'null' && idStr !== 'undefined') {
            patientIds.add(idStr);
          }
        }
      });

      if (patientIds.size === 0) {
        return images;
      }

      // Fetch patient data from auth-service using service token
      const serviceToken = process.env.SERVICE_TOKEN || 'ims-service-token-secret-change-in-production';
      const patientDataMap = new Map();

      // Fetch all patients once and create a map
      try {
        const response = await this.authClient.get(`/api/auth/users/role/patient`, {
          params: { limit: 1000 }, // Get all patients (could be paginated in production)
          headers: {
            'X-Service-Token': serviceToken
          }
        });

        const authData = response.data?.data || response.data || {};
        const patients = authData.users || [];
        
        // Create a map of patient MongoDB _id to patient data (using custom userId field)
        patients.forEach(patient => {
          // Match by MongoDB _id (this is what's stored in image.patientId)
          const mongoId = patient._id?.toString() || patient.id?.toString();
          // But use the custom userId field for display (not the MongoDB _id)
          const customUserId = patient.userId || '';
          
          if (mongoId && patientIds.has(mongoId)) {
            patientDataMap.set(mongoId, {
              userId: customUserId, // Use custom userId, not MongoDB _id
              firstName: patient.firstName || '',
              lastName: patient.lastName || ''
            });
          }
        });
      } catch (error) {
        logger.debug('Failed to fetch patient data from auth-service:', error.message);
        // Continue with empty map if fetch fails
      }

      // Enrich images with patient data
      return images.map(img => {
        const patientId = img.patientId;
        if (!patientId) {
          return { ...img, patientId: { userId: '', firstName: '', lastName: '' } };
        }

        const idStr = patientId.toString ? patientId.toString() : String(patientId);
        const patientData = patientDataMap.get(idStr);

        if (patientData) {
          return {
            ...img,
            patientId: {
              userId: patientData.userId,
              firstName: patientData.firstName,
              lastName: patientData.lastName
            }
          };
        } else {
          // If patient data not found, return with patientId as userId
          return {
            ...img,
            patientId: {
              userId: idStr,
              firstName: '',
              lastName: ''
            }
          };
        }
      });
    } catch (error) {
      logger.warn('Failed to enrich images with patient data:', error.message);
      // Return original images with default patient structure if enrichment fails
      return images.map(img => ({
        ...img,
        patientId: img.patientId ? {
          userId: img.patientId.toString ? img.patientId.toString() : String(img.patientId),
          firstName: '',
          lastName: ''
        } : { userId: '', firstName: '', lastName: '' }
      }));
    }
  }

  /**
   * Get workflow statistics
   * @param {Object} filters - Filter criteria
   * @param {Object} currentUser - Current user
   * @returns {Promise<Object>} Workflow statistics
   */
  async getWorkflowStatistics(filters = {}, currentUser) {
    try {
      // Business rule: Only medical staff can view statistics
      if (!['admin', 'doctor', 'radiologist'].includes(currentUser.role)) {
        throw new ForbiddenError('Only medical staff can view workflow statistics');
      }

      // Get all images via image-service
      const queryParams = new URLSearchParams();
      if (filters.status) queryParams.append('status', filters.status);
      if (filters.patientId) queryParams.append('patientId', filters.patientId);
      if (filters.imageType) queryParams.append('imageType', filters.imageType);

      const imagesResponse = await this.imageClient.get(`/api/images?${queryParams.toString()}`, {
        headers: { Authorization: `Bearer ${currentUser.token || ''}` }
      });
      const allImages = imagesResponse.data?.data || imagesResponse.data || [];

      // Calculate statistics by state
      const byState = {};
      ImageWorkflowState.getAll().forEach(state => {
        byState[state] = allImages.filter(img => img.status === state).length;
      });

      // Calculate average time in each state
      const avgTimePerState = {};
      const timeData = {};
      
      allImages.forEach(image => {
        const timePerState = image.getTimePerState ? image.getTimePerState() : {};
        Object.keys(timePerState).forEach(state => {
          if (!timeData[state]) {
            timeData[state] = [];
          }
          timeData[state].push(timePerState[state]);
        });
      });

      Object.keys(timeData).forEach(state => {
        const times = timeData[state];
        avgTimePerState[state] = times.length > 0 
          ? Math.round(times.reduce((a, b) => a + b, 0) / times.length / (1000 * 60 * 60)) // Convert to hours
          : 0;
      });

      // Count images requiring attention
      const requiringAttention = allImages.filter(img => 
        ImageWorkflowState.requiresAttention(img.status)
      ).length;

      // Count unassigned images
      const unassigned = allImages.filter(img => 
        !img.assignedTo && ImageWorkflowState.requiresAttention(img.status)
      ).length;

      return {
        byState,
        averageTimePerState: avgTimePerState,
        requiringAttention,
        unassigned,
        total: allImages.length,
        generatedAt: new Date()
      };
    } catch (error) {
      this.handleError(error, 'GetWorkflowStatistics');
      throw error;
    }
  }

  /**
   * Get workflow history for an image
   * @param {string} imageId - Image ID
   * @param {Object} currentUser - Current user
   * @returns {Promise<Object>} Workflow history
   */
  async getWorkflowHistory(imageId, currentUser) {
    try {
      this.validateObjectId(imageId, 'Image ID');

      // Get image via image-service
      let image;
      try {
        const imageResponse = await this.imageClient.get(`/api/images/${imageId}`, {
          headers: { Authorization: `Bearer ${currentUser.token || ''}` }
        });
        // Image-service returns: { success: true, data: { image: {...} } }
        // axios wraps it so imageResponse.data = { success: true, data: { image } }
        image = imageResponse.data?.data?.image || imageResponse.data?.image || imageResponse.data?.data || imageResponse.data;
      } catch (error) {
        if (error.statusCode === 404 || error.response?.status === 404) {
          throw new NotFoundError('Medical image', imageId);
        }
        throw error;
      }
      if (!image) {
        throw new NotFoundError('Medical image', imageId);
      }

      // Debug: Log workflow history to help diagnose issues
      logger.debug('Workflow history check', {
        imageId: image.imageId || imageId,
        hasWorkflowHistory: !!image.workflowHistory,
        workflowHistoryLength: image.workflowHistory?.length || 0,
        workflowHistory: image.workflowHistory ? JSON.stringify(image.workflowHistory) : 'none'
      });

      // Business rule: Check access (handle both ObjectId and populated patientId in SOA)
      const imagePatientId = image.patientId?.toString ? image.patientId.toString() : (image.patientId?._id?.toString() || image.patientId);
      const currentUserId = currentUser.id?.toString() || currentUser._id?.toString();
      const isOwnImage = currentUser.role === 'patient' && 
        imagePatientId && currentUserId && imagePatientId === currentUserId;
      const isMedicalStaff = ['admin', 'doctor', 'radiologist'].includes(currentUser.role);

      if (!isOwnImage && !isMedicalStaff) {
        throw new ForbiddenError('Insufficient permissions to view workflow history');
      }

      // Initialize workflow history if it doesn't exist (for older images)
      // If image has status but no history, create initial history entry
      if (!image.workflowHistory || image.workflowHistory.length === 0) {
        logger.debug('Initializing workflow history for image without history', {
          imageId: image.imageId,
          status: image.status,
          uploadedBy: image.uploadedBy,
          uploadTimestamp: image.uploadTimestamp,
          createdAt: image.createdAt
        });
        
        // Use uploadedBy if available, otherwise use currentUser for the transition
        const initialTransitionedBy = image.uploadedBy || (currentUser.id || currentUser._id);
        const initialTransitionTime = image.uploadTimestamp || image.createdAt || new Date();
        
        image.workflowHistory = [{
          fromState: null,
          toState: image.status || ImageWorkflowState.UPLOADED,
          transitionedBy: initialTransitionedBy,
          transitionedAt: initialTransitionTime,
          reason: 'Image uploaded',
          notes: `Image ${image.fileName || image.imageId || 'uploaded'} uploaded successfully`
        }];
        
        logger.debug('Workflow history initialized', {
          imageId: image.imageId,
          workflowHistoryLength: image.workflowHistory.length,
          firstTransition: image.workflowHistory[0]
        });
      }

      // Fetch user data from auth-service for each transitionedBy ObjectId
      // For service-to-service calls, X-Service-Token is automatically added by ServiceClient
      // We can optionally include JWT token for authorization, but service token should be sufficient
      const token = currentUser.token || '';
      const transitionedByIds = [...new Set(
        (image.workflowHistory || [])
          .map(transition => {
            // Handle both ObjectId and string transitionedBy
            return transition.transitionedBy?.toString ? transition.transitionedBy.toString() : (transition.transitionedBy?._id?.toString() || transition.transitionedBy);
          })
          .filter(id => id)
      )];

      const userDataMap = {};

      // Fetch user data in parallel (with error handling for unavailable services)
      await Promise.all(
        transitionedByIds.map(async (userId) => {
          try {
            if (this.authClient) {
              // Auth-service route: /api/auth/users/:id
              // ServiceClient automatically adds X-Service-Token header for service-to-service authentication
              // Optionally include JWT token if available (for additional authorization)
              const headers = {};
              if (token) {
                headers.Authorization = `Bearer ${token}`;
              }
              const userResponse = await this.authClient.get(`/api/auth/users/${userId}`, {
                headers
              }).catch((error) => {
                logger.warn(`Failed to fetch user ${userId} from auth-service:`, {
                  message: error.message,
                  status: error.status || error.response?.status,
                  url: `/api/auth/users/${userId}`
                });
                return null;
              });

              // ServiceClient.get() returns response.data, so userResponse = { success: true, data: { user } }
              if (userResponse?.data) {
                const user = userResponse.data.user || userResponse.data;
                if (user && (user.firstName || user.name)) {
                  userDataMap[userId] = {
                    userId: user._id?.toString() || user.id?.toString() || userId,
                    name: user.firstName && user.lastName 
                      ? `${user.firstName} ${user.lastName}`.trim()
                      : (user.name || `${user.firstName || ''} ${user.lastName || ''}`.trim() || 'Unknown'),
                    role: user.role || 'Unknown'
                  };
                  logger.debug(`Fetched user data for ${userId}:`, userDataMap[userId]);
                } else {
                  logger.warn(`User data incomplete for ${userId}:`, user);
                }
              } else {
                logger.warn(`No user data in response for ${userId}:`, userResponse);
              }
            } else if (this.patientClient) {
              // Fallback to patient-service if auth-service unavailable
              // Note: patient-service only has patients, not all users
              const headers = {};
              if (token) {
                headers.Authorization = `Bearer ${token}`;
              }
              const userResponse = await this.patientClient.get(`/api/patients/${userId}`, {
                headers
              }).catch((error) => {
                logger.warn(`Failed to fetch user ${userId} from patient-service:`, error.message);
                return null;
              });

              // ServiceClient.get() returns response.data, so userResponse = { success: true, data: { patient } }
              if (userResponse?.data) {
                const user = userResponse.data.patient || userResponse.data.user || userResponse.data;
                if (user && (user.firstName || user.name)) {
                  userDataMap[userId] = {
                    userId: user._id?.toString() || user.id?.toString() || userId,
                    name: user.firstName && user.lastName 
                      ? `${user.firstName} ${user.lastName}`.trim()
                      : (user.name || `${user.firstName || ''} ${user.lastName || ''}`.trim() || 'Unknown'),
                    role: user.role || 'Unknown'
                  };
                  logger.debug(`Fetched user data from patient-service for ${userId}:`, userDataMap[userId]);
                } else {
                  logger.warn(`User data incomplete from patient-service for ${userId}:`, user);
                }
              } else {
                logger.warn(`No user data in response from patient-service for ${userId}:`, userResponse);
              }
            }
          } catch (error) {
            // If fetching fails, use default values
            userDataMap[userId] = {
              userId: userId,
              name: 'Unknown',
              role: 'Unknown'
            };
          }
        })
      );

      // Populate workflow history with fetched user data
      const populatedHistory = (image.workflowHistory || []).map((transition) => {
        // Handle both ObjectId and string transitionedBy
        const transitionedById = transition.transitionedBy?.toString ? transition.transitionedBy.toString() : (transition.transitionedBy?._id?.toString() || transition.transitionedBy);
        
        // Use fetched user data or fallback to object if already populated
        let transitionedBy = null;
        if (transitionedById && userDataMap[transitionedById]) {
          transitionedBy = userDataMap[transitionedById];
        } else if (transition.transitionedBy && typeof transition.transitionedBy === 'object') {
          // Already populated (fallback)
          transitionedBy = {
            userId: transition.transitionedBy.userId || transition.transitionedBy._id?.toString() || transitionedById,
            name: transition.transitionedBy.firstName && transition.transitionedBy.lastName 
              ? `${transition.transitionedBy.firstName} ${transition.transitionedBy.lastName}`.trim()
              : (transition.transitionedBy.name || 'Unknown'),
            role: transition.transitionedBy.role || 'Unknown'
          };
        } else if (transitionedById) {
          // Fallback: just userId if no user data found
          transitionedBy = {
            userId: transitionedById,
            name: 'Unknown',
            role: 'Unknown'
          };
        }

        return {
          fromState: transition.fromState,
          toState: transition.toState,
          fromStateDisplay: transition.fromState 
            ? ImageWorkflowState.getDisplayName(transition.fromState) 
            : 'Initial',
          toStateDisplay: ImageWorkflowState.getDisplayName(transition.toState),
          transitionedBy: transitionedBy,
          transitionedAt: transition.transitionedAt,
          reason: transition.reason || '',
          notes: transition.notes || ''
        };
      });

      return {
        image: {
          imageId: image.imageId,
          fileName: image.fileName,
          currentState: image.status,
          currentStateDisplay: ImageWorkflowState.getDisplayName(image.status),
          assignedTo: image.assignedTo ? {
            userId: image.assignedTo.userId || image.assignedTo,
            name: image.assignedTo.firstName && image.assignedTo.lastName 
              ? `${image.assignedTo.firstName} ${image.assignedTo.lastName}`
              : null
          } : null
        },
        history: populatedHistory,
        timeline: this.buildTimeline(image, populatedHistory)
      };
    } catch (error) {
      this.handleError(error, 'GetWorkflowHistory');
      throw error;
    }
  }

  /**
   * Build timeline from workflow history
   * @param {Object} image - Image document
   * @param {Array} history - Workflow history
   * @returns {Array} Timeline events
   */
  buildTimeline(image, history) {
    const timeline = [];

    // Add upload event
    timeline.push({
      event: 'Image Uploaded',
      state: ImageWorkflowState.UPLOADED,
      timestamp: image.uploadTimestamp,
      user: image.uploadedBy
    });

    // Add all transitions
    history.forEach(transition => {
      timeline.push({
        event: `Transitioned to ${transition.toStateDisplay}`,
        state: transition.toState,
        fromState: transition.fromState,
        timestamp: transition.transitionedAt,
        user: transition.transitionedBy,
        reason: transition.reason,
        notes: transition.notes
      });
    });

    // Sort by timestamp
    timeline.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

    return timeline;
  }

  /**
   * Validate transition permissions
   * @param {string} currentState - Current state
   * @param {string} newState - Target state
   * @param {Object} user - User making transition
   */
  validateTransitionPermissions(currentState, newState, user) {
    // Admin can transition to any valid state
    if (user.role === 'admin') {
      return;
    }

    // Patients cannot change workflow state
    if (user.role === 'patient') {
      throw new ForbiddenError('Patients cannot change workflow state');
    }

    // Medical staff can transition to review and diagnosed
    if (newState === ImageWorkflowState.UNDER_REVIEW || 
        newState === ImageWorkflowState.DIAGNOSED) {
      return;
    }

    // Only admins can confirm or archive
    if (newState === ImageWorkflowState.CONFIRMED || 
        newState === ImageWorkflowState.ARCHIVED) {
      throw new ForbiddenError('Only administrators can confirm or archive images');
    }
  }

  /**
   * Send workflow notification
   * @param {Object} image - Image document
   * @param {string} state - New state
   * @param {Object} session - MongoDB session
   */
  async sendWorkflowNotification(image, state, session) {
    // In SOA, notifications would be sent via a notification service
    // This method is kept for compatibility but doesn't do anything in SOA
    console.log('Workflow notification:', { imageId: image?.imageId, state });
  }

  /**
   * Send assignment notification
   * @param {Object} image - Image document
   * @param {Object} staffMember - Assigned staff member
   * @param {Object} session - MongoDB session
   */
  async sendAssignmentNotification(image, staffMember, session) {
    // In SOA, notifications would be sent via a notification service
    // This method is kept for compatibility but doesn't do anything in SOA
    console.log('Assignment notification:', { imageId: image?.imageId, staffId: staffMember?.userId || staffMember });
    try {
      const notificationData = {
        imageId: image.imageId,
        assignedTo: staffMember._id,
        patientId: image.patientId,
        message: `Image ${image.imageId} has been assigned to you for review`
      };

      // Log notification
      console.log('Assignment Notification:', JSON.stringify(notificationData));

      // Future: Integrate with notification service
    } catch (error) {
      console.error('Error sending assignment notification:', error);
    }
  }

  /**
   * Get list of medical staff for assignment
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Array>} Array of staff members
   */
  async getStaffListForAssignment(currentUser) {
    try {
      // Business rule: Medical staff can view other medical staff for assignment
      if (!['admin', 'doctor', 'radiologist'].includes(currentUser.role)) {
        throw new ForbiddenError('Access denied: Only medical staff can view staff list');
      }

      if (!this.patientClient) {
        throw new Error('Patient service client not configured');
      }

      // Get medical staff via patient-service
      // We'll query for users with medical staff roles
      const token = currentUser.token || '';
      
      try {
        // Use service token for inter-service calls to patient-service
        // This is an inter-service operation, so we use service token instead of user JWT
        const serviceToken = process.env.SERVICE_TOKEN || 'ims-service-token-secret-change-in-production';
        
        logger.debug('Fetching staff list from patient-service using service token');
        const response = await this.patientClient.get('/api/patients/staff', {
          headers: { 
            'X-Service-Token': serviceToken,
            // Also include user token as fallback for authorization if needed
            Authorization: `Bearer ${token}` 
          }
        });
        
        logger.debug('Received response from patient-service', {
          status: response.status,
          hasData: !!response.data,
          dataKeys: response.data ? Object.keys(response.data) : []
        });
        
        // Extract staff array from response: { success: true, data: { staff: [...] } }
        let staff = response.data?.data?.staff || response.data?.staff || response.data || [];
        
        // Ensure staff is an array
        if (!Array.isArray(staff)) {
          logger.warn('Staff list is not an array', { staff, responseData: response.data });
          staff = [];
        }
        
        logger.debug(`Extracted ${staff.length} staff members from patient-service response`);
        
        // Sort by name
        if (staff.length > 0) {
        staff.sort((a, b) => {
          const nameA = `${a.firstName || ''} ${a.lastName || ''}`.trim();
          const nameB = `${b.firstName || ''} ${b.lastName || ''}`.trim();
          return nameA.localeCompare(nameB);
        });
        }
        
        return staff;
      } catch (error) {
        // If patient-service doesn't support this query, return empty array as fallback
        logger.warn('Could not fetch staff list from patient-service', {
          error: error.message,
          statusCode: error.response?.status,
          statusText: error.response?.statusText,
          responseData: error.response?.data,
          errorCode: error.errorCode,
          stack: error.stack
        });
        return [];
      }
    } catch (error) {
      this.handleError(error, 'GetStaffListForAssignment');
      throw error;
    }
  }
}

module.exports = WorkflowService;

