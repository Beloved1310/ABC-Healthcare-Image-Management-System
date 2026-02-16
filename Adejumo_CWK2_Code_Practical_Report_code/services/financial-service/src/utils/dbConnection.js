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
   * Check if MongoDB supports transactions (replica set or mongos)
   * @returns {Promise<boolean>} True if transactions are supported
   */
  async checkTransactionSupport() {
    // Return cached result if available
    if (this.transactionsSupported !== null) {
      return this.transactionsSupported;
    }

    try {
      const session = await mongoose.startSession();
      try {
        // Try to start a transaction - this will fail on standalone instances
        await session.startTransaction();
        await session.abortTransaction();
        this.transactionsSupported = true;
        return true;
      } catch (error) {
        // Check if error is due to standalone MongoDB
        if (error.code === 20 || 
            error.codeName === 'IllegalOperation' ||
            error.message?.includes('Transaction numbers are only allowed on a replica set') ||
            error.message?.includes('Transaction numbers are only allowed on a replica set member or mongos')) {
          this.transactionsSupported = false;
          // Only log warning once and in non-test environments
          if (!this.transactionWarningLogged && process.env.NODE_ENV !== 'test') {
            console.warn('⚠️  MongoDB transactions not supported (standalone instance detected). Operations will execute without transactions.');
            console.warn('   Note: Transactions require a MongoDB replica set. For production, consider setting up a replica set.');
            this.transactionWarningLogged = true;
          }
          return false;
        }
        // For other errors, assume transactions are supported and let them fail naturally
        this.transactionsSupported = true;
        return true;
      } finally {
        await session.endSession();
      }
    } catch (error) {
      // If we can't even start a session, assume no transactions
      this.transactionsSupported = false;
      return false;
    }
  }

  /**
   * Start a MongoDB session
   * @returns {Promise<ClientSession>} MongoDB session
   */
  async startSession() {
    if (!this.connection && !mongoose.connection.readyState) {
      throw new Error('Database not connected');
    }
    return await mongoose.startSession();
  }

  /**
   * Execute operation within transaction
   * Falls back to non-transactional execution if transactions aren't supported
   * @param {Function} operation - Operation to execute
   * @returns {Promise<any>} Operation result
   */
  async withTransaction(operation) {
    // Check if transactions are supported (cached after first check)
    const supportsTransactions = await this.checkTransactionSupport();

    // If transactions aren't supported, execute directly without session
    if (!supportsTransactions) {
      return await operation(null);
    }

    // Try to use transactions
    const session = await this.startSession();
    
    try {
      let result;
      // Use session.withTransaction which handles abort/commit automatically
      await session.withTransaction(async () => {
        result = await operation(session);
      });
      return result;
    } catch (error) {
      // If transaction fails because transactions aren't supported, fall back to no session
      if (error.code === 20 || 
          error.codeName === 'IllegalOperation' ||
          error.message?.includes('Transaction numbers are only allowed on a replica set') ||
          error.message?.includes('Transaction numbers are only allowed on a replica set member or mongos') ||
          error.message?.includes('illegal state transition')) {
        // Mark transactions as not supported for future calls
        this.transactionsSupported = false;
        // Only log warning in non-test environments
        if (!this.transactionWarningLogged && process.env.NODE_ENV !== 'test') {
          console.warn('⚠️  MongoDB transactions not supported (standalone instance detected). Operations will execute without transactions.');
          console.warn('   Note: Transactions require a MongoDB replica set. For production, consider setting up a replica set.');
          this.transactionWarningLogged = true;
        }
        // Execute without session
        return await operation(null);
      }
      // For other errors, re-throw
      throw error;
    } finally {
      await session.endSession();
      this.session = null;
    }
  }
}

// Export singleton instance
const dbConnection = new DatabaseConnection();

module.exports = dbConnection;

