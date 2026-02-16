const { DatabaseError, ValidationError, ConflictError, ERROR_CODES } = require('@ims/shared').errors;
const logger = require('@ims/shared').utils.logger;

/**
 * Database Error Handler
 * Provides standardized error handling and rollback capabilities
 * Now integrated with the centralized error handling system
 */
class DatabaseErrorHandler {
  /**
   * Handle database errors with rollback
   * @param {Error} error - Error object
   * @param {Object} session - MongoDB session (for transaction rollback)
   * @throws {AppError} Throws appropriate AppError subclass
   */
  static handleError(error, session = null) {
    // Rollback transaction if session exists
    if (session && session.inTransaction()) {
      session.abortTransaction().catch(err => {
        logger.error(err, { context: 'Transaction rollback' });
      });
    }

    // Log the error
    logger.error(error, { context: 'Database operation' });

    // Convert to appropriate AppError and throw
    throw this.convertToAppError(error);
  }

  /**
   * Convert database error to AppError
   * @param {Error} error - Database error
   * @returns {AppError} Appropriate AppError instance
   */
  static convertToAppError(error) {
    // Handle duplicate key errors (MongoDB unique constraint violations)
    if (error.code === 11000 || error.codeName === 'DuplicateKey') {
      const field = error.keyPattern ? Object.keys(error.keyPattern)[0] : 'field';
      const value = error.keyValue ? Object.values(error.keyValue)[0] : 'value';
      return new ConflictError(
        `${field} '${value}' already exists`,
        { [field]: `${field} must be unique` }
      );
    }

    // Handle validation errors
    if (error.name === 'ValidationError') {
      const errors = {};
      if (error.errors) {
        Object.keys(error.errors).forEach(key => {
          errors[key] = error.errors[key].message;
        });
      }
      return new ValidationError('Validation failed', errors);
    }

    // Handle cast errors (invalid ObjectId, etc.)
    if (error.name === 'CastError') {
      return new ValidationError(`Invalid ${error.kind} for field ${error.path}`);
    }

    // Handle MongoDB connection errors
    if (error.name === 'MongoNetworkError' || 
        error.name === 'MongooseServerSelectionError' ||
        error.message?.includes('connection')) {
      return new DatabaseError('Database connection failed. Please try again later.');
    }

    // Handle other MongoDB errors
    if (error.name === 'MongoError' || error.name === 'MongoServerError') {
      return new DatabaseError(`Database error: ${error.message}`);
    }

    // Default: wrap as DatabaseError
    return new DatabaseError(`Database operation failed: ${error.message}`);
  }

  /**
   * Wrap database operation with error handling
   * @param {Function} operation - Database operation to wrap
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<any>} Operation result
   */
  static async wrapOperation(operation, session = null) {
    try {
      return await operation();
    } catch (error) {
      return this.handleError(error, session);
    }
  }
}

module.exports = DatabaseErrorHandler;

