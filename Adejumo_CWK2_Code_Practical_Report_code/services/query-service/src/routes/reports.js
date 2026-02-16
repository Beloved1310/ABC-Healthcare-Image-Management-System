const express = require('express');
const reportingController = require('../controllers/ReportingController');
const { authenticate, authorize, auditLog } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);
router.use(auditLog);

router.get('/patient/:patientId/summary', 
  reportingController.generatePatientSummary);
router.get('/system/statistics', authorize('admin'), 
  reportingController.generateSystemStatistics);
router.get('/workflow', authorize('doctor', 'radiologist', 'admin'), 
  reportingController.generateWorkflowReport);
router.get('/financial/summary', 
  reportingController.generateFinancialSummary);

module.exports = router;

