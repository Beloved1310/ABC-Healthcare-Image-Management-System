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
    if (this.session) {
      await this.session.endSession();
      this.session = null;
    }
    
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
      console.log('MongoDB connection closed');
    }
  }

  /**
   * Start a new transaction session
   * @returns {Promise<Object>} MongoDB session
   */
  async startSession() {
    if (!mongoose.connection.readyState) {
      throw new Error('Database not connected');
    }
    this.session = await mongoose.startSession();
    return this.session;
  }

  /**
   * Check if transactions are supported by the MongoDB deployment
   * @returns {Promise<boolean>} True if transactions are supported
   */
  async checkTransactionSupport() {
    if (this.transactionsSupported !== null) {
      return this.transactionsSupported;
    }

    try {
      const session = await this.startSession();
      try {
        // Try to start a transaction to check if it's supported
        await session.startTransaction();
        await session.abortTransaction();
        this.transactionsSupported = true;
        return true;
      } catch (error) {
        if (error.code === 20 || 
            error.codeName === 'IllegalOperation' ||
            error.message?.includes('Transaction numbers are only allowed on a replica set')) {
          this.transactionsSupported = false;
          // Only log warning in non-test environments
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
   * Start a transaction
   * @param {Function} callback - Function to execute within transaction
   * @returns {Promise<any>} Result of callback
   */
  async withTransaction(callback) {
    // Check if transactions are supported (cached after first check)
    const supportsTransactions = await this.checkTransactionSupport();

    // If transactions aren't supported, execute directly without session
    if (!supportsTransactions) {
      return await callback(null);
    }

    // Try to use transactions
    try {
      const session = await this.startSession();
      
      try {
        let result;
        await session.withTransaction(async () => {
          result = await callback(session);
        });
        return result;
      } finally {
        await session.endSession();
        this.session = null;
      }
    } catch (error) {
      // If transaction fails because transactions aren't supported, fall back to no session
      if (error.code === 20 || 
          error.codeName === 'IllegalOperation' ||
          error.message?.includes('Transaction numbers are only allowed on a replica set')) {
        // Mark transactions as not supported for future calls
        this.transactionsSupported = false;
        // Only log warning in non-test environments
        if (!this.transactionWarningLogged && process.env.NODE_ENV !== 'test') {
          console.warn('⚠️  MongoDB transactions not supported (standalone instance detected). Operations will execute without transactions.');
          console.warn('   Note: Transactions require a MongoDB replica set. For production, consider setting up a replica set.');
          this.transactionWarningLogged = true;
        }
        // Execute without session
        return await callback(null);
      }
      // For other errors, log and re-throw (only in non-test environments)
      if (process.env.NODE_ENV !== 'test') {
      console.error('Transaction error:', error);
      }
      throw error;
    }
  }

  /**
   * Get current connection status
   * @returns {string} Connection state
   */
  getConnectionState() {
    const states = {
      0: 'disconnected',
      1: 'connected',
      2: 'connecting',
      3: 'disconnecting'
    };
    return states[mongoose.connection.readyState] || 'unknown';
  }

  /**
   * Get connection pool statistics
   * @returns {Object} Pool statistics
   */
  getPoolStats() {
    return {
      readyState: this.getConnectionState(),
      host: mongoose.connection.host,
      port: mongoose.connection.port,
      name: mongoose.connection.name
    };
  }

  /**
   * Check if database is connected
   * @returns {boolean} True if connected
   */
  isConnected() {
    return mongoose.connection.readyState === 1;
  }
}

// Singleton instance
const dbConnection = new DatabaseConnection();

module.exports = dbConnection;

