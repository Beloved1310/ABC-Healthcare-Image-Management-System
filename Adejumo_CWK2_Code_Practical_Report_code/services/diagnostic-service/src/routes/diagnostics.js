const express = require('express');
const { body } = require('express-validator');
const diagnosticController = require('../controllers/DiagnosticController');
const { authenticate, authorize, auditLog } = require('../middleware/auth');
const { pagination } = require('../middleware/pagination');
const { handleValidationErrors } = require('../middleware/validation');

const router = express.Router();

router.use(authenticate);
router.use(auditLog);

router.post('/', [
  body('imageId').isMongoId().withMessage('Image ID must be a valid MongoDB ObjectId'),
  body('diagnosis').trim().notEmpty().withMessage('Diagnosis is required'),
  body('findings').optional().trim(),
  body('recommendations').optional().trim(),
  body('severity').optional().isIn(['Low', 'Medium', 'High', 'Critical']).withMessage('Invalid severity level')
], handleValidationErrors, authorize('doctor', 'radiologist', 'admin'), 
  diagnosticController.createDiagnostic);

router.put('/:id', [
  body('diagnosis').optional().trim().notEmpty().withMessage('Diagnosis cannot be empty if provided'),
  body('findings').optional().trim(),
  body('recommendations').optional().trim(),
  body('severity').optional().isIn(['Low', 'Medium', 'High', 'Critical']).withMessage('Invalid severity level')
], handleValidationErrors, authorize('doctor', 'radiologist', 'admin'), 
  diagnosticController.updateDiagnostic);

router.put('/:id/diagnose', [
  body('diagnosis').optional().trim(),
  body('findings').optional().trim(),
  body('recommendations').optional().trim(),
  body('severity').optional().isIn(['Low', 'Medium', 'High', 'Critical'])
], handleValidationErrors, authorize('radiologist', 'admin'), 
  diagnosticController.finalizeDiagnosis);

router.get('/', pagination, diagnosticController.getDiagnostics);
router.get('/:id', diagnosticController.getDiagnosticById);
router.get('/workflow/:imageId', diagnosticController.getWorkflow);
router.get('/:id/report', diagnosticController.generateReport);
router.delete('/:id', authorize('admin'), 
  diagnosticController.deleteDiagnostic);

module.exports = router;
