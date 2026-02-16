const { MedicalImage, ImageType, DiseaseClassification } = require("../models");
const IImageRepository = require('./interfaces/IImageRepository');
const DatabaseErrorHandler = require("../utils/dbErrorHandler");
const logger = require('@ims/shared').utils.logger;

/**
 * Medical Image Repository Implementation
 * Implements IImageRepository interface with Mongoose
 */
class MedicalImageRepository extends IImageRepository {
  /**
   * Find image by ID
   * @param {string} id - Image ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Object>} Image document
   */
  async findById(id, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = MedicalImage.findById(id);
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || null;
  }

  /**
   * Find images by patient ID
   * @param {string} patientId - Patient ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Array>} Array of image documents
   */
  async findByPatientId(patientId, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = MedicalImage.find({ patientId })
        .sort({ uploadTimestamp: -1 });
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || [];
  }

  /**
   * Find images by image type
   * @param {string} imageType - Image type
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Array>} Array of image documents
   */
  async findByImageType(imageType, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = MedicalImage.find({ imageType })
        .sort({ uploadTimestamp: -1 });
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || [];
  }

  /**
   * Find images by disease classification
   * @param {string} classification - Disease classification
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Array>} Array of image documents
   */
  async findByClassification(classification, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = MedicalImage.find({ diseaseClassification: classification })
        .sort({ uploadTimestamp: -1 });
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || [];
  }

  /**
   * Find images by date range
   * @param {Date} startDate - Start date
   * @param {Date} endDate - End date
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Array>} Array of image documents
   */
  async findByDateRange(startDate, endDate, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = MedicalImage.find({
        uploadTimestamp: {
          $gte: startDate,
          $lte: endDate
        }
      })
        .sort({ uploadTimestamp: -1 });
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || [];
  }

  /**
   * Find images by status
   * @param {string} status - Image status
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Array>} Array of image documents
   */
  async findByStatus(status, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = MedicalImage.find({ status })
        .sort({ uploadTimestamp: -1 });
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || [];
  }

  /**
   * Complex search with multiple filters
   * @param {Object} filters - Filter criteria
   * @param {Object} options - Query options
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Array>} Array of image documents
   */
  async complexSearch(filters = {}, options = {}, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const queryFilters = {};

      // Patient ID filter - Mongoose handles ObjectId conversion automatically
      if (filters.patientId) {
        queryFilters.patientId = filters.patientId;
      }

      // Image type filter
      if (filters.imageType && ImageType.isValid(filters.imageType)) {
        queryFilters.imageType = filters.imageType;
      }

      // Disease classification filter
      if (filters.classification && DiseaseClassification.isValid(filters.classification)) {
        queryFilters.diseaseClassification = filters.classification;
      }

      // Status filter
      if (filters.status) {
        queryFilters.status = filters.status;
      }

      // Assigned to filter
      // Note: unassigned filter takes precedence if both are specified
      if (filters.unassigned === true) {
        // Images without assignment (field doesn't exist or is null)
        // MongoDB: $or to match both null values and missing fields
        // Note: This $or will be ANDed with other filters (like status), which is correct
        queryFilters.$or = [
          { assignedTo: null },
          { assignedTo: { $exists: false } }
        ];
      } else if (filters.assignedTo) {
        // Mongoose automatically converts string ObjectId to ObjectId for comparison
        // So we can pass the string directly and Mongoose will handle conversion
        // However, we should ensure it's a valid ObjectId format
        const mongoose = require('mongoose');
        if (mongoose.Types.ObjectId.isValid(filters.assignedTo)) {
          queryFilters.assignedTo = filters.assignedTo;
          logger.debug('Filtering by assignedTo:', {
            assignedTo: filters.assignedTo,
            status: filters.status,
            otherFilters: Object.keys(filters)
          });
        } else {
          // Invalid ObjectId, skip this filter
          logger.warn('Invalid assignedTo ObjectId in filter:', filters.assignedTo);
        }
      }

      // Date range filter
      if (filters.dateRange) {
        queryFilters.uploadTimestamp = {};
        if (filters.dateRange.startDate) {
          queryFilters.uploadTimestamp.$gte = new Date(filters.dateRange.startDate);
        }
        if (filters.dateRange.endDate) {
          queryFilters.uploadTimestamp.$lte = new Date(filters.dateRange.endDate);
        }
      }

      // Body part filter
      if (filters.bodyPart) {
        queryFilters.bodyPart = { $regex: filters.bodyPart, $options: 'i' };
      }

      const query = MedicalImage.find(queryFilters)
        .sort({ uploadTimestamp: -1 });

      if (options.limit) {
        query.limit(parseInt(options.limit));
      }
      if (options.skip) {
        query.skip(parseInt(options.skip));
      }
      if (options.sort) {
        query.sort(options.sort);
      }

      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || [];
  }

  /**
   * Find all images with filters
   * @param {Object} filters - Filter criteria
   * @param {Object} options - Query options
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Array>} Array of image documents
   */
  async findAll(filters = {}, options = {}, session = null) {
    return await this.complexSearch(filters, options, session);
  }

  /**
   * Create new medical image
   * @param {Object} imageData - Image data
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Object>} Created image document
   */
  async create(imageData, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const image = new MedicalImage(imageData);
      if (session) {
        await image.save({ session });
      } else {
        await image.save();
      }
      return image;
    }, session);
    return result || null;
  }

  /**
   * Update image by ID
   * @param {string} id - Image ID
   * @param {Object} updateData - Data to update
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Object>} Updated image document
   */
  async updateById(id, updateData, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      updateData.updatedAt = new Date();
      const options = { new: true, runValidators: true };
      if (session) options.session = session;
      
      return await MedicalImage.findByIdAndUpdate(id, updateData, options);
    }, session);
    return result || null;
  }

  /**
   * Delete image by ID
   * @param {string} id - Image ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<boolean>} True if deleted
   */
  async deleteById(id, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const options = {};
      if (session) options.session = session;
      
      const deleted = await MedicalImage.findByIdAndDelete(id, options);
      return !!deleted;
    }, session);
    return result || false;
  }

  /**
   * Delete images by patient ID (cascading deletion)
   * @param {string} patientId - Patient ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<number>} Number of deleted images
   */
  async deleteByPatientId(patientId, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const options = {};
      if (session) options.session = session;
      
      const deleteResult = await MedicalImage.deleteMany({ patientId }, options);
      return deleteResult.deletedCount || 0;
    }, session);
    return result || 0;
  }

  /**
   * Unassign images from staff member (set assignedTo to null)
   * @param {string} staffId - Staff ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<number>} Number of updated images
   */
  async unassignFromStaff(staffId, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const options = {};
      if (session) options.session = session;
      
      const updateResult = await MedicalImage.updateMany(
        { assignedTo: staffId },
        { $unset: { assignedTo: '', assignedAt: '' } },
        options
      );
      return updateResult.modifiedCount || 0;
    }, session);
    return result || 0;
  }

  /**
   * Count images matching filters
   * @param {Object} filters - Filter criteria
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<number>} Count of matching images
   */
  async count(filters = {}, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = MedicalImage.countDocuments(filters);
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || 0;
  }

  /**
   * Check if image exists
   * @param {string} id - Image ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<boolean>} True if exists
   */
  async exists(id, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = MedicalImage.exists({ _id: id });
      if (session) query.session(session);
      const result = await query.exec();
      return !!result;
    }, session);
    return result || false;
  }

  /**
   * Find image by imageId (custom ID)
   * @param {string} imageId - Custom image ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Object>} Image document
   */
  async findByImageId(imageId, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = MedicalImage.findOne({ imageId });
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || null;
  }
}

module.exports = MedicalImageRepository;
