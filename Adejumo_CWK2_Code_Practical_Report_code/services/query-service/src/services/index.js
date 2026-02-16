const QueryService = require('./QueryService');
const ReportingService = require('./ReportingService');
const ServiceClient = require('@ims/shared').clients.ServiceClient;

const patientClient = new ServiceClient('patient', process.env.PATIENT_SERVICE_URL || 'http://patient-service:5002');
const imageClient = new ServiceClient('image', process.env.IMAGE_SERVICE_URL || 'http://image-service:5003');
const diagnosticClient = new ServiceClient('diagnostic', process.env.DIAGNOSTIC_SERVICE_URL || 'http://diagnostic-service:5004');
const financialClient = new ServiceClient('financial', process.env.FINANCIAL_SERVICE_URL || 'http://financial-service:5005');

const queryService = new QueryService(patientClient, imageClient, diagnosticClient, financialClient);
const reportingService = new ReportingService(patientClient, imageClient, diagnosticClient, financialClient);

module.exports = {
  queryService,
  reportingService
};
