const express = require('express');
const { body } = require('express-validator');
const patientController = require('../controllers/PatientController');
const { authenticateService, authenticate, authorize, auditLog } = require('../middleware/auth');
const { pagination } = require('../middleware/pagination');
const { handleValidationErrors } = require('../middleware/validation');

const router = express.Router();

router.use(authenticateService);
router.use(authenticate);
router.use(auditLog);

router.post('/:id/medical-record', [
  body('ssn').optional().trim(),
  body('insuranceInfo').optional()
], handleValidationErrors, authorize('doctor', 'radiologist', 'admin'), 
  patientController.createOrUpdateMedicalRecord);

router.get('/', pagination, authorize('admin', 'doctor', 'radiologist'), 
  patientController.getAllPatients);

router.post('/:id/conditions', [
  body('condition').trim().notEmpty().withMessage('Condition is required'),
  body('diagnosedDate').optional().isISO8601().withMessage('Invalid date format'),
  body('status').optional().isIn(['active', 'resolved', 'chronic']).withMessage('Invalid status')
], handleValidationErrors, authorize('doctor', 'radiologist', 'admin'), 
  patientController.addMedicalCondition);

router.post('/:id/current-conditions', [
  body('condition').trim().notEmpty().withMessage('Condition is required'),
  body('severity').optional().isIn(['mild', 'moderate', 'severe']).withMessage('Invalid severity')
], handleValidationErrors, authorize('doctor', 'radiologist', 'admin'), 
  patientController.addCurrentCondition);

router.post('/:id/allergies', [
  body('allergen').trim().notEmpty().withMessage('Allergen is required'),
  body('reaction').optional().trim(),
  body('severity').optional().isIn(['mild', 'moderate', 'severe']).withMessage('Invalid severity')
], handleValidationErrors, authorize('doctor', 'radiologist', 'admin'), 
  patientController.addAllergy);

router.get('/staff', authorize('doctor', 'radiologist', 'admin'), 
  patientController.getStaffList);

router.get('/:id', patientController.getPatientById);
router.get('/:id/history', patientController.getPatientHistory);

router.put('/:id', [
  body('email').optional().isEmail().normalizeEmail(),
  body('phoneNumber').optional().trim(),
  body('address').optional()
], handleValidationErrors, patientController.updatePatient);

router.delete('/:id', authorize('admin'), 
  patientController.deletePatient);

module.exports = router;
