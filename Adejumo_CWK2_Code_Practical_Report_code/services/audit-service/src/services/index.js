const AuditService = require('./AuditService');
const AuditLogRepository = require('../repositories/AuditLogRepository');

const auditLogRepository = new AuditLogRepository();
const auditService = new AuditService(auditLogRepository);

module.exports = {
  auditService,
  AuditService // Export class for testing
};
