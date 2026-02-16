const DatabaseErrorHandler = require('../utils/dbErrorHandler');
const dbConnection = require('../utils/dbConnection');
const { ValidationError, NotFoundError, BadRequestError, ForbiddenError, ConflictError, UnauthorizedError, DatabaseError: AppDatabaseError } = require('@ims/shared').errors;
const logger = require('@ims/shared').utils.logger;

/**
 * Base Service Class
 * Provides common functionality for all services
 */
class BaseService {
  constructor(repositories = {}) {
    this.repositories = repositories;
  }

  /**
   * Execute operation within transaction
   * @param {Function} operation - Operation to execute
   * @returns {Promise<any>} Operation result
   */
  async withTransaction(operation) {
    return await dbConnection.withTransaction(async (session) => {
      return await operation(session);
    });
  }

  /**
   * Validate required fields
   * @param {Object} data - Data to validate
   * @param {Array<string>} requiredFields - Required field names
   * @throws {ValidationError} If validation fails
   */
  validateRequiredFields(data, requiredFields) {
    const missing = requiredFields.filter(field => {
      const value = data[field];
      return value === undefined || value === null || value === '';
    });

    if (missing.length > 0) {
      const errors = {};
      missing.forEach(field => {
        errors[field] = `${field} is required`;
      });
      throw new ValidationError('Missing required fields', errors);
    }
  }

  /**
   * Validate email format
   * @param {string} email - Email to validate
   * @throws {ValidationError} If email is invalid
   */
  validateEmail(email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      throw new ValidationError('Invalid email format', { email: 'Email format is invalid' });
    }
  }

  /**
   * Validate ObjectId format
   * @param {string} id - ID to validate
   * @param {string} fieldName - Field name for error message
   * @throws {BadRequestError} If ID is invalid
   */
  validateObjectId(id, fieldName = 'ID') {
    const objectIdRegex = /^[0-9a-fA-F]{24}$/;
    if (!objectIdRegex.test(id)) {
      throw new BadRequestError(`Invalid ${fieldName} format`);
    }
  }

  /**
   * Validate date range
   * @param {Date} startDate - Start date
   * @param {Date} endDate - End date
   * @throws {ValidationError} If date range is invalid
   */
  validateDateRange(startDate, endDate) {
    if (startDate && endDate && startDate > endDate) {
      throw new ValidationError('Start date must be before end date', {
        startDate: 'Start date must be before end date',
        endDate: 'End date must be after start date'
      });
    }
  }

  /**
   * Sanitize string input
   * @param {string} input - Input to sanitize
   * @returns {string} Sanitized string
   */
  sanitizeString(input) {
    if (typeof input !== 'string') return input;
    return input.trim().replace(/[<>]/g, '');
  }

  /**
   * Save document with optional session
   * Handles null sessions when transactions aren't supported
   * @param {Object} document - Mongoose document to save
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Object>} Saved document
   */
  async saveDocument(document, session = null) {
    if (session) {
      return await document.save({ session });
    } else {
      return await document.save();
    }
  }

  /**
   * Handle service errors
   * @param {Error} error - Error object
   * @param {string} context - Error context
   * @throws {AppError} Formatted error
   */
  handleError(error, context = '') {
    // Import error types to check
    const { ValidationError, NotFoundError, ForbiddenError, BadRequestError, ConflictError, UnauthorizedError } = require('@ims/shared').errors;
    
    // Re-throw operational errors (AppError instances and known error types) - but still log them
    if (error.isOperational !== undefined || 
        error instanceof ValidationError ||
        error instanceof NotFoundError ||
        error instanceof ForbiddenError ||
        error instanceof BadRequestError ||
        error instanceof ConflictError ||
        error instanceof UnauthorizedError ||
        error.name === 'ValidationError' ||
        error.name === 'NotFoundError' ||
        error.name === 'ForbiddenError' ||
        error.name === 'BadRequestError' ||
        error.name === 'ConflictError' ||
        error.name === 'UnauthorizedError') {
      logger.error(error, { context, service: this.constructor.name, isOperational: true });
      throw error;
    }
    
    // Log the original error with full details BEFORE conversion
    logger.error(error, { 
      context, 
      service: this.constructor.name,
      errorName: error.name,
      errorMessage: error.message,
      errorStack: error.stack,
      errorCode: error.code,
      errorCodeName: error.codeName,
      ...(error.errors && { validationErrors: error.errors }),
      ...(error.keyPattern && { keyPattern: error.keyPattern }),
      ...(error.keyValue && { keyValue: error.keyValue })
    });
    
    // Handle Mongoose/MongoDB errors using DatabaseErrorHandler
    if (error.name === 'MongoError' || 
        error.name === 'MongoServerError' || 
        error.name === 'MongooseError' ||
        error.name === 'ValidationError' ||
        error.name === 'CastError' ||
        error.name === 'MongoNetworkError' ||
        error.name === 'MongooseServerSelectionError' ||
        error.code === 11000) { // Also catch duplicate key errors by code
      // Use DatabaseErrorHandler to properly convert Mongoose errors
      const convertedError = DatabaseErrorHandler.convertToAppError(error);
      // Log the converted error as well
      logger.error(convertedError, { 
        context: `${context} (converted)`, 
        service: this.constructor.name,
        originalError: error.message
      });
      throw convertedError;
    }
    
    // Wrap unknown errors as internal errors
    const { AppError } = require('@ims/shared').errors;
    throw new AppError(
      context ? `${context}: ${error.message || 'An unexpected error occurred'}` : error.message || 'An unexpected error occurred',
      500,
      'INTERNAL_ERROR',
      false // Non-operational error
    );
  }
}

module.exports = BaseService;

