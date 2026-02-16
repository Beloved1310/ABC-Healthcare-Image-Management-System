const ImageService = require('./ImageService');
const MedicalImageRepository = require('../repositories/MedicalImageRepository');
const ServiceClient = require('@ims/shared').clients.ServiceClient;

// Initialize repositories
const medicalImageRepository = new MedicalImageRepository();

// Initialize service clients for inter-service communication
// Use localhost for local development, Docker service names for Docker environment
const isDocker = process.env.DOCKER_ENV === 'true' || process.env.NODE_ENV === 'production';
const patientServiceUrl = process.env.PATIENT_SERVICE_URL || (isDocker ? 'http://patient-service:5002' : 'http://localhost:5002');
const financialServiceUrl = process.env.FINANCIAL_SERVICE_URL || (isDocker ? 'http://financial-service:5005' : 'http://localhost:5005');
const auditServiceUrl = process.env.AUDIT_SERVICE_URL || (isDocker ? 'http://audit-service:5008' : 'http://localhost:5008');

const patientClient = new ServiceClient('patient', patientServiceUrl);
const financialClient = new ServiceClient('financial', financialServiceUrl);
const auditClient = new ServiceClient('audit', auditServiceUrl);

// Initialize services
const imageService = new ImageService(medicalImageRepository, financialClient, patientClient, auditClient);

module.exports = {
  imageService
};

