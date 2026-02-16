const AuthenticationService = require('./authenticationService');
const UserRepository = require('../repositories/UserRepository');
const ServiceClient = require('@ims/shared').clients.ServiceClient;

// Initialize repositories
const userRepository = new UserRepository();

// Initialize service client for audit service
// Determine service URL: use environment variable, or detect Docker vs local
const getAuditServiceURL = () => {
  if (process.env.AUDIT_SERVICE_URL) {
    return process.env.AUDIT_SERVICE_URL;
  }
  
  // Check if running in Docker (service name resolution) or locally (localhost)
  // If DOCKER_ENV is set or HOSTNAME contains service name, use Docker service name
  const isDocker = process.env.DOCKER_ENV === 'true' || 
                   process.env.HOSTNAME?.includes('auth-service') ||
                   process.env.HOSTNAME?.includes('ims-auth');
  
  return isDocker 
    ? 'http://audit-service:5008'  // Docker service name
    : 'http://localhost:5008';     // Local development
};

const auditServiceURL = getAuditServiceURL();
const logger = require('@ims/shared').utils.logger;

// Log the audit service URL being used (helpful for debugging)
logger.debug('Initializing audit service client', {
  url: auditServiceURL,
  docker: process.env.DOCKER_ENV === 'true',
  hostname: process.env.HOSTNAME
});

const auditClient = new ServiceClient('audit', auditServiceURL);

// Initialize services
const authenticationService = new AuthenticationService(userRepository, auditClient);

module.exports = {
  authenticationService
};

