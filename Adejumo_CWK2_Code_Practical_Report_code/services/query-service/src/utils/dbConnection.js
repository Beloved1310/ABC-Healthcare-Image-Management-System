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
   * Execute operation within transaction
   * @param {Function} operation - Operation to execute
   * @returns {Promise<any>} Operation result
   */
  async withTransaction(operation) {
    const session = await mongoose.startSession();
    
    try {
      session.startTransaction();
      const result = await operation(session);
      await session.commitTransaction();
      return result;
    } catch (error) {
      await session.abortTransaction();
      throw error;
    } finally {
      session.endSession();
    }
  }
}

// Export singleton instance
const dbConnection = new DatabaseConnection();

module.exports = dbConnection;

