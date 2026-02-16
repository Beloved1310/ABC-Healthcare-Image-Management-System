// Export all models
// Note: patient-service only stores medical-specific data
// User/Patient/MedicalStaff data comes from auth-service (source of truth)
const PatientMedicalRecord = require('./entities/PatientMedicalRecord');

module.exports = {
  PatientMedicalRecord
};

