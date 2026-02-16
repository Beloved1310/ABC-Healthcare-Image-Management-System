const express = require('express');
const { body } = require('express-validator');
const financialController = require('../controllers/FinancialController');
const { authenticate, authorize, auditLog } = require('../middleware/auth');
const { pagination } = require('../middleware/pagination');
const { handleValidationErrors } = require('../middleware/validation');
const { sensitiveLimiter } = require('../middleware/security');

const router = express.Router();

router.use(authenticate);
router.use(auditLog);
router.use(sensitiveLimiter);

router.post('/', [
  body('patientId').isMongoId().withMessage('Valid patient ID is required'),
  body('serviceType').isIn(['Image Upload', 'Image Review', 'Diagnostic Report', 'Consultation']).withMessage('Valid service type is required'),
  body('imageId').optional().isMongoId().withMessage('Valid image ID is required if provided'),
  body('diagnosticId').optional().isMongoId().withMessage('Valid diagnostic ID is required if provided'),
  body('amount').optional().isFloat({ min: 0 }).withMessage('Amount must be a positive number'),
  body('costBreakdown').optional().isObject().withMessage('Cost breakdown must be an object')
], handleValidationErrors, financialController.createFinancialRecord);

router.get('/', pagination, financialController.getFinancialRecords);
router.get('/patient/:patientId', 
  financialController.getPatientFinancialRecords);
router.get('/totals', authorize('admin'), 
  financialController.getFinancialTotals);

router.put('/:id/payment', [
  body('paymentStatus').isIn(['pending', 'paid', 'partial', 'cancelled']).withMessage('Invalid payment status'),
  body('paymentDate').optional().isISO8601().withMessage('Invalid date format')
], handleValidationErrors, authorize('admin'), 
  financialController.updatePaymentStatus);

router.delete('/:id', authorize('admin'), 
  financialController.deleteFinancialRecord);
router.get('/reports/by-patient', authorize('admin'), 
  financialController.generateReportByPatient);
router.get('/reports/by-time-period', authorize('admin'), 
  financialController.generateReportByTimePeriod);
router.get('/reports/by-diagnosis-type', authorize('admin'), 
  financialController.generateReportByDiagnosisType);
router.get('/metrics', authorize('admin'), 
  financialController.calculateSystemMetrics);
router.get('/export/csv', authorize('admin'), 
  financialController.exportReportCSV);
router.get('/export/pdf', authorize('admin'), 
  financialController.exportReportPDF);

module.exports = router;
