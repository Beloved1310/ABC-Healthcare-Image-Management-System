const mongoose = require('mongoose');

/**
 * Database Connection Manager
 * Handles connection pooling, transactions, and error management
 */
class DatabaseConnection {
  constructor() {
    this.connection = null;
    this.session = null;
    this.transactionsSupported = null; // Cache transaction support status
    this.transactionWarningLogged = false; // Track if warning was logged
  }

  /**
   * Connect to MongoDB with connection pooling
   * @param {string} uri - MongoDB connection URI
   * @param {Object} options - Connection options
   * @returns {Promise<void>}
   */
  async connect(uri, options = {}) {
    const defaultOptions = {
      maxPoolSize: 10, // Maximum number of connections in the pool
      minPoolSize: 2, // Minimum number of connections in the pool
      maxIdleTimeMS: 30000, // Close connections after 30 seconds of inactivity
      serverSelectionTimeoutMS: 5000, // How long to try selecting a server
      socketTimeoutMS: 45000, // How long to wait for a socket to be established
      family: 4, // Use IPv4, skip trying IPv6
      ...options
    };

    try {
      this.connection = await mongoose.connect(uri, defaultOptions);
      
      // Connection event handlers
      mongoose.connection.on('connected', () => {
        console.log('MongoDB connected successfully');
      });

      mongoose.connection.on('error', (err) => {
        console.error('MongoDB connection error:', err);
      });

      mongoose.connection.on('disconnected', () => {
        console.log('MongoDB disconnected');
      });

      // Handle application termination
      process.on('SIGINT', async () => {
        await this.disconnect();
        process.exit(0);
      });

      return this.connection;
    } catch (error) {
      console.error('Failed to connect to MongoDB:', error);
      throw error;
    }
  }

  /**
   * Disconnect from MongoDB
   * @returns {Promise<void>}
   */
  async disconnect() {
    if (this.connection) {
      await mongoose.disconnect();
      this.connection = null;
    }
  }

  /**
   * Check if transactions are supported (requires replica set)
   * @returns {Promise<boolean>} True if transactions are supported
   */
  async checkTransactionSupport() {
    if (this.transactionsSupported !== null) {
      return this.transactionsSupported;
    }

    try {
      // Try to start a transaction to check if it's supported
      const testSession = await mongoose.startSession();
      try {
        testSession.startTransaction();
        await testSession.abortTransaction();
        this.transactionsSupported = true;
        return true;
      } catch (error) {
        // If error code is 20, transactions are not supported (standalone MongoDB)
        if (error.code === 20 || 
            error.codeName === 'IllegalOperation' ||
            error.message?.includes('Transaction numbers are only allowed on a replica set')) {
          this.transactionsSupported = false;
          if (!this.transactionWarningLogged) {
            console.warn('[DatabaseConnection] Transactions not supported - MongoDB is running as standalone. Operations will run without transactions.');
            this.transactionWarningLogged = true;
          }
          return false;
        }
        // For other errors, assume transactions are supported
        this.transactionsSupported = true;
        return true;
      } finally {
        await testSession.endSession();
      }
    } catch (error) {
      // If we can't check, assume transactions are not supported
      console.warn('[DatabaseConnection] Could not check transaction support, assuming standalone:', error.message);
      this.transactionsSupported = false;
      return false;
    }
  }

  /**
   * Execute operation within transaction (if supported) or without transaction
   * @param {Function} operation - Operation to execute
   * @returns {Promise<any>} Operation result
   */
  async withTransaction(operation) {
    const transactionsSupported = await this.checkTransactionSupport();
    
    if (!transactionsSupported) {
      // Run without transaction if not supported
      return await operation(null);
    }
    
    // Run with transaction if supported
    const session = await mongoose.startSession();
    let transactionStarted = false;
    
    try {
      // Try to start transaction
      await session.startTransaction();
      transactionStarted = true;
      
      // Execute operation with session
      const result = await operation(session);
      
      // Commit transaction
      await session.commitTransaction();
      return result;
    } catch (error) {
      // Handle transaction errors
      if (error.code === 20 || 
          error.codeName === 'IllegalOperation' ||
          error.message?.includes('Transaction numbers are only allowed on a replica set')) {
        // Mark transactions as not supported and retry without session
        this.transactionsSupported = false;
        if (!this.transactionWarningLogged) {
          console.warn('[DatabaseConnection] Transactions not supported - MongoDB is running as standalone. Operations will run without transactions.');
          this.transactionWarningLogged = true;
        }
        // Retry without session
        return await operation(null);
      }
      
      // Abort transaction if it was started
      if (transactionStarted) {
        try {
          // Check if transaction is still active before aborting
          if (session.inTransaction()) {
            await session.abortTransaction();
          }
        } catch (abortError) {
          // Ignore abort errors - transaction may already be aborted
          // Only log if it's not the expected "already aborted" error
          if (!abortError.message?.includes('TRANSACTION_ABORTED') && 
              !abortError.message?.includes('Illegal state transition') &&
              !abortError.message?.includes('Transaction')) {
            console.warn('[DatabaseConnection] Error aborting transaction:', abortError.message);
          }
        }
      }
      
      // Re-throw the original error
      throw error;
    } finally {
      // Always end session
      try {
        await session.endSession();
      } catch (endError) {
        // Ignore session end errors
        if (process.env.NODE_ENV === 'development') {
          console.warn('[DatabaseConnection] Error ending session:', endError.message);
        }
      }
    }
  }
}

// Export singleton instance
const dbConnection = new DatabaseConnection();

module.exports = dbConnection;

