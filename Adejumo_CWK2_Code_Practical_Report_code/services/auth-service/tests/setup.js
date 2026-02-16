/**
 * Test Setup for Auth Service
 */

const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

let mongoServer;
let originalConnection;

/**
 * Setup test database
 */
async function setupTestDB() {
  // Disconnect existing connection if any (from app initialization)
  if (mongoose.connection.readyState !== 0) {
    originalConnection = mongoose.connection.getClient();
    await mongoose.connection.close();
  }

  mongoServer = await MongoMemoryServer.create();
  const mongoUri = mongoServer.getUri();
  await mongoose.connect(mongoUri, {
    useNewUrlParser: true,
    useUnifiedTopology: true
  });
  return mongoUri;
}

/**
 * Teardown test database
 */
async function teardownTestDB() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.dropDatabase();
    await mongoose.connection.close();
  }
  if (mongoServer) {
    await mongoServer.stop();
  }
}

/**
 * Clear all collections
 */
async function clearCollections() {
  const collections = mongoose.connection.collections;
  for (const key in collections) {
    await collections[key].deleteMany({});
  }
}

module.exports = {
  setupTestDB,
  teardownTestDB,
  clearCollections
};

