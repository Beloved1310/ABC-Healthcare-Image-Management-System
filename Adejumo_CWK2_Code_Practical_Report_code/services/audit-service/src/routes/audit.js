const express = require('express');
const auditController = require('../controllers/AuditController');
const { authenticate, authorize, auditLog, authenticateService } = require('../middleware/auth');
const { sensitiveLimiter } = require('../middleware/security');

const router = express.Router();

router.post('/', authenticateService, auditController.createAuditLog);

router.use(authenticate);
router.use(auditLog);
router.use(sensitiveLimiter);

const requireAdmin = authorize('admin');

router.get('/', requireAdmin, auditController.getAuditLogs);
router.get('/user/:userId', 
  auditController.getUserAuditLogs);
router.get('/resource/:resourceType/:resourceId', 
  authorize('admin', 'doctor', 'radiologist'), 
  auditController.getResourceAuditLogs);

module.exports = router;
