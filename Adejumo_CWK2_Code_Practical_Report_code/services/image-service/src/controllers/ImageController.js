const { imageService } = require("../services");
const { asyncHandler } = require("../middleware/errorHandler");
const { NotFoundError, BadRequestError, ForbiddenError } = require("@ims/shared").errors;

class ImageController {
  /**
   * Upload medical image
   */
  uploadImage = asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new BadRequestError('No image file provided');
    }

    try {
      const result = await imageService.uploadImage(req.file, req.body, req.user);
      res.status(201).json({
        success: true,
        message: 'Image uploaded successfully',
        data: result
      });
    } catch (error) {
      // Clean up uploaded file if database save failed
      if (req.file) {
        imageService.cleanupFile(req.file.path);
      }
      throw error;
    }
  });

  /**
   * Get all images
   */
  getImages = asyncHandler(async (req, res) => {
    const filters = {};
    if (req.query.patientId) filters.patientId = req.query.patientId;
    if (req.query.imageType) filters.imageType = req.query.imageType;
    // Map diseaseClassification to classification for repository
    if (req.query.diseaseClassification) filters.classification = req.query.diseaseClassification;
    if (req.query.status) filters.status = req.query.status;
    
    // Handle assignedTo filter
    // If assignedTo is "null" or empty, treat as unassigned filter
    if (req.query.assignedTo) {
      if (req.query.assignedTo === 'null' || req.query.assignedTo === '' || req.query.assignedTo === 'undefined') {
        filters.unassigned = true;
      } else {
        filters.assignedTo = req.query.assignedTo;
      }
    }
    
    if (req.query.bodyPart) filters.bodyPart = req.query.bodyPart;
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
      sort: req.query.sort || { uploadTimestamp: -1 }
    };

    const images = await imageService.getImages(filters, options, req.user);
    
    // Apply same filters for count (including patientId restriction for patients)
    const countFilters = { ...filters };
    if (req.user.role === 'patient') {
      // Support both id and _id from JWT token
      countFilters.patientId = req.user.id || req.user._id;
    }
    
    // Get total count for pagination
    const MedicalImageRepository = require('../repositories/MedicalImageRepository');
    const medicalImageRepository = new MedicalImageRepository();
    const total = await medicalImageRepository.count(countFilters);
    
    // Calculate page from skip if not provided (SOA compatibility)
    const limit = options.limit;
    const skip = options.skip;
    const page = req.pagination?.page || Math.floor(skip / limit) + 1;
    const totalPages = Math.ceil(total / limit);
    
    res.json({
      success: true,
      data: {
        images: images || [],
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
   * Get image by ID
   */
  getImageById = asyncHandler(async (req, res) => {
    const image = await imageService.getImageById(req.params.id, req.user);
    res.json({ 
      success: true,
      data: { image } 
    });
  });

  /**
   * View image file (inline)
   */
  viewImage = asyncHandler(async (req, res) => {
    const fileInfo = await imageService.getImageFile(req.params.id, req.user);
    const path = require('path');
    const fs = require('fs');
    
    // Use stored mimeType from database, fallback to file extension
    let mimeType = fileInfo.mimeType;
    if (!mimeType) {
    const ext = path.extname(fileInfo.filePath).toLowerCase();
    const mimeTypes = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.gif': 'image/gif',
      '.bmp': 'image/bmp',
      '.dicom': 'application/dicom',
      '.dcm': 'application/dicom'
    };
      mimeType = mimeTypes[ext] || 'image/jpeg';
    }
    
    // Check if file exists
    if (!fs.existsSync(fileInfo.filePath)) {
      throw new NotFoundError('Image file', req.params.id);
    }
    
    res.setHeader('Content-Type', mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${fileInfo.fileName}"`);
    res.setHeader('Cache-Control', 'public, max-age=31536000'); // Cache for 1 year
    res.sendFile(path.resolve(fileInfo.filePath));
  });

  /**
   * Download image file
   */
  downloadImage = asyncHandler(async (req, res) => {
    const fileInfo = await imageService.getImageFile(req.params.id, req.user);
    res.download(fileInfo.filePath, fileInfo.fileName);
  });

  /**
   * Update image
   */
  updateImage = asyncHandler(async (req, res) => {
    let image;
    if (req.body.diseaseClassification) {
      image = await imageService.updateClassification(req.params.id, req.body.diseaseClassification, req.user);
    } else if (req.body.status) {
      image = await imageService.updateStatus(req.params.id, req.body.status, req.user);
    } else {
      throw new BadRequestError('No valid update field provided');
    }
    res.json({ 
      success: true,
      data: { image } 
    });
  });

  /**
   * Transition image workflow state
   */
  transitionState = asyncHandler(async (req, res) => {
    const image = await imageService.transitionState(
      req.params.id,
      req.body.newState,
      req.user,
      {
        reason: req.body.reason,
        notes: req.body.notes,
        assignedTo: req.body.assignedTo
      }
    );
    res.json({ 
      success: true,
      message: 'Workflow state transitioned successfully',
      data: { image } 
    });
  });

  /**
   * Assign image to staff member
   */
  assignToStaff = asyncHandler(async (req, res) => {
    const image = await imageService.assignToStaff(
      req.params.id,
      req.body.assignedTo || req.body.staffId,
      req.user
    );
    res.json({ 
      success: true,
      message: 'Image assigned to staff member successfully',
      data: { image } 
    });
  });

  /**
   * Delete image
   */
  deleteImage = asyncHandler(async (req, res) => {
    const result = await imageService.deleteImage(req.params.id, req.user);
    if (!result) {
      throw new NotFoundError('Image', req.params.id);
    }
    res.status(200).json({ 
      success: true,
      message: 'Image deleted successfully' 
    });
  });
}

module.exports = new ImageController();

