const WorkflowService = require('./WorkflowService');
const ServiceClient = require('@ims/shared').clients.ServiceClient;

// Use localhost for local development, Docker service names for Docker environment
const isDocker = process.env.DOCKER_ENV === 'true' || process.env.NODE_ENV === 'production';
const imageServiceUrl = process.env.IMAGE_SERVICE_URL || (isDocker ? 'http://image-service:5003' : 'http://localhost:5003');
const diagnosticServiceUrl = process.env.DIAGNOSTIC_SERVICE_URL || (isDocker ? 'http://diagnostic-service:5004' : 'http://localhost:5004');
const auditServiceUrl = process.env.AUDIT_SERVICE_URL || (isDocker ? 'http://audit-service:5008' : 'http://localhost:5008');
const patientServiceUrl = process.env.PATIENT_SERVICE_URL || (isDocker ? 'http://patient-service:5002' : 'http://localhost:5002');
const authServiceUrl = process.env.AUTH_SERVICE_URL || (isDocker ? 'http://auth-service:5001' : 'http://localhost:5001');

const imageClient = new ServiceClient('image', imageServiceUrl);
const diagnosticClient = new ServiceClient('diagnostic', diagnosticServiceUrl);
const auditClient = new ServiceClient('audit', auditServiceUrl);
const patientClient = new ServiceClient('patient', patientServiceUrl);
const authClient = new ServiceClient('auth', authServiceUrl);

const workflowService = new WorkflowService(imageClient, diagnosticClient, auditClient, patientClient, authClient);

module.exports = {
  workflowService
};
