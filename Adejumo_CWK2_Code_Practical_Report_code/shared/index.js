/**
 * Shared Library Index
 * Exports all shared components for microservices
 */
module.exports = {
  errors: require('./errors'),
  utils: {
    logger: require('./utils/logger')
  },
  middleware: {
    auth: require('./middleware/auth')
  },
  clients: {
    ServiceClient: require('./clients/ServiceClient')
  },
  testUtils: {
    ServiceClientMock: require('./test-utils/ServiceClientMock')
  }
};
