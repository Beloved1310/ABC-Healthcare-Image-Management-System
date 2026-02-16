const DiagnosticService = require('./DiagnosticService');
const DiagnosticRepository = require('../repositories/DiagnosticRepository');
const ServiceClient = require('@ims/shared').clients.ServiceClient;

// Use localhost for local development, Docker service names for Docker environment
const isDocker = process.env.DOCKER_ENV === 'true' || process.env.NODE_ENV === 'production';
const imageServiceUrl = process.env.IMAGE_SERVICE_URL || (isDocker ? 'http://image-service:5003' : 'http://localhost:5003');
const financialServiceUrl = process.env.FINANCIAL_SERVICE_URL || (isDocker ? 'http://financial-service:5005' : 'http://localhost:5005');
const authServiceUrl = process.env.AUTH_SERVICE_URL || (isDocker ? 'http://auth-service:5001' : 'http://localhost:5001');

const diagnosticRepository = new DiagnosticRepository();
const imageClient = new ServiceClient('image', imageServiceUrl);
const financialClient = new ServiceClient('financial', financialServiceUrl);
const authClient = new ServiceClient('auth', authServiceUrl);

const diagnosticService = new DiagnosticService(diagnosticRepository, imageClient, financialClient, authClient);

module.exports = {
  diagnosticService
};
