// Export all models
// Note: User must be loaded first as Patient and MedicalStaff are discriminators of User
const User = require('./entities/User');
const Patient = require('./entities/Patient');
const MedicalStaff = require('./entities/MedicalStaff');
const AuditLog = require('./AuditLog');

module.exports = {
  User,
  Patient,
  MedicalStaff,
  AuditLog
};

