const FinancialService = require('./FinancialService');
const FinancialRecordRepository = require('../repositories/FinancialRecordRepository');
const ServiceClient = require('@ims/shared').clients.ServiceClient;

const financialRecordRepository = new FinancialRecordRepository();

// Create service clients for inter-service communication
const diagnosticClient = new ServiceClient('diagnostic', process.env.DIAGNOSTIC_SERVICE_URL || 'http://diagnostic-service:5004');
const patientClient = new ServiceClient('patient', process.env.PATIENT_SERVICE_URL || 'http://patient-service:5002');
// authClient is optional, mainly for user data - use patientClient if auth service unavailable
const authClient = new ServiceClient('auth', process.env.AUTH_SERVICE_URL || process.env.PATIENT_SERVICE_URL || 'http://auth-service:5001');

const financialService = new FinancialService(
  financialRecordRepository,
  diagnosticClient,
  patientClient,
  authClient
);

module.exports = {
  financialService
};
