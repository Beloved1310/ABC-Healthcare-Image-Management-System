const PatientService = require('./PatientService');
const PatientMedicalRecordRepository = require('../repositories/PatientMedicalRecordRepository');
const ServiceClient = require('@ims/shared').clients.ServiceClient;

const medicalRecordRepository = new PatientMedicalRecordRepository();
const imageClient = new ServiceClient('image', process.env.IMAGE_SERVICE_URL || 'http://image-service:5003');
const diagnosticClient = new ServiceClient('diagnostic', process.env.DIAGNOSTIC_SERVICE_URL || 'http://diagnostic-service:5004');
const financialClient = new ServiceClient('financial', process.env.FINANCIAL_SERVICE_URL || 'http://financial-service:5005');
// Use localhost for local development, Docker service names for Docker environment
const isDocker = process.env.DOCKER_ENV === 'true' || process.env.NODE_ENV === 'production';
const authServiceUrl = process.env.AUTH_SERVICE_URL || (isDocker ? 'http://auth-service:5001' : 'http://localhost:5001');
const authClient = new ServiceClient('auth', authServiceUrl);

// authClient is now required (not optional) - auth-service is source of truth
const patientService = new PatientService(medicalRecordRepository, imageClient, diagnosticClient, financialClient, authClient);

module.exports = {
  patientService
};
