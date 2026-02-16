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
    // Mongoose validation errors
    if (error.name === 'ValidationError') {
      const errors = {};
      if (error.errors) {
        for (const field in error.errors) {
          errors[field] = error.errors[field].message;
        }
      }
      return new ValidationError('Data validation failed', errors);
    }

    // Duplicate key errors
    if (error.code === 11000 || (error.name === 'MongoServerError' && error.code === 11000)) {
      const field = error.keyPattern ? Object.keys(error.keyPattern)[0] : 'field';
      const value = error.keyValue ? error.keyValue[field] : 'value';
      return new ConflictError(
        `${field} '${value}' already exists. Please try again.`,
        field
      );
    }

    // Cast errors (invalid ObjectId, etc.)
    if (error.name === 'CastError') {
      return new ValidationError('Invalid ID format', { id: 'Invalid ID format' });
    }

    // Connection errors
    if (error.name === 'MongoNetworkError' || error.name === 'MongooseServerSelectionError') {
      return new DatabaseError('Database connection failed. Please try again later.', error);
    }

    // Transaction errors - standalone MongoDB doesn't support transactions
    if (error.message?.includes('Transaction numbers are only allowed on a replica set') ||
        error.code === 20 ||
        error.codeName === 'IllegalOperation') {
      return new DatabaseError(
        'Database operation failed. Please ensure your MongoDB instance supports transactions or is configured correctly.',
        error
      );
    }

    // Transaction errors
    if (error.errorLabels && error.errorLabels.includes('TransientTransactionError')) {
      return new DatabaseError('Transaction failed. Please retry.', error);
    }

    // Generic database error - preserve original error message
    const errorMessage = error.message || 'A database error occurred';
    return new DatabaseError(errorMessage, error);
  }

  /**
   * Categorize database error (deprecated - use convertToAppError instead)
   * @deprecated Use convertToAppError instead
   * @param {Error} error - Error object
   * @returns {Object} Error information
   */
  static categorizeError(error) {
    const appError = this.convertToAppError(error);
    return {
      code: appError.errorCode,
      type: appError.name,
      userMessage: appError.message
    };
  }

  /**
   * Format validation errors
   * @param {Error} error - Validation error
   * @returns {Object} Formatted validation errors
   */
  static formatValidationErrors(error) {
    const errors = {};
    if (error.errors) {
      for (const field in error.errors) {
        errors[field] = error.errors[field].message;
      }
    }
    return errors;
  }

  /**
   * Wrap database operation with error handling
   * @param {Function} operation - Database operation to execute
   * @param {Object} session - Optional session for transactions
   * @returns {Promise<any>} Operation result
   * @throws {AppError} Throws appropriate AppError on failure
   */
  static async wrapOperation(operation, session = null) {
    try {
      return await operation(session);
    } catch (error) {
      this.handleError(error, session);
      // handleError throws, so this won't be reached, but TypeScript/ESLint may complain
      throw error;
    }
  }

  /**
   * Retry operation with exponential backoff
   * @param {Function} operation - Operation to retry
   * @param {number} maxRetries - Maximum number of retries
   * @param {number} initialDelay - Initial delay in milliseconds
   * @returns {Promise<any>} Operation result
   */
  static async retryOperation(operation, maxRetries = 3, initialDelay = 1000) {
    let lastError;
    
    for (let attempt = 0; attempt < maxRetries; attempt++) {
      try {
        return await operation();
      } catch (error) {
        lastError = error;
        
        // Don't retry on validation or duplicate key errors
        if (error.name === 'ValidationError' || error.code === 11000) {
          throw error;
        }

        // Calculate delay with exponential backoff
        const delay = initialDelay * Math.pow(2, attempt);
        
        if (attempt < maxRetries - 1) {
          console.log(`Retrying operation (attempt ${attempt + 1}/${maxRetries}) after ${delay}ms`);
          await new Promise(resolve => setTimeout(resolve, delay));
        }
      }
    }
    
    throw lastError;
  }
}

module.exports = DatabaseErrorHandler;

