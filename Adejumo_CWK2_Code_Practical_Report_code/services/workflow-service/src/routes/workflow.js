const express = require('express');
const { body } = require('express-validator');
const workflowController = require('../controllers/WorkflowController');
const { authenticate, authorize, auditLog } = require('../middleware/auth');
const { handleValidationErrors } = require('../middleware/validation');
const ImageWorkflowState = require('../models/entities/ImageWorkflow');

const router = express.Router();

router.use(authenticate);
router.use(auditLog);

router.put('/images/:id/transition', [
  body('newState')
    .isIn(ImageWorkflowState.getAll())
    .withMessage(`Invalid state. Must be one of: ${ImageWorkflowState.getAll().join(', ')}`),
  body('reason').optional().trim(),
  body('notes').optional().trim(),
  body('assignedTo').optional().isMongoId()
], handleValidationErrors, authorize('doctor', 'radiologist', 'admin'), 
  workflowController.transitionState);

router.put('/:id/transition', [
  body('newState')
    .isIn(ImageWorkflowState.getAll())
    .withMessage(`Invalid state. Must be one of: ${ImageWorkflowState.getAll().join(', ')}`),
  body('reason').optional().trim(),
  body('notes').optional().trim(),
  body('assignedTo').optional().isMongoId()
], handleValidationErrors, authorize('doctor', 'radiologist', 'admin'), 
  workflowController.transitionState);

router.put('/images/:id/assign', [
  body('staffId')
    .isMongoId()
    .withMessage('Valid staff member ID is required')
], handleValidationErrors, authorize('doctor', 'radiologist', 'admin'), 
  workflowController.assignToStaff);

router.get('/tasks/:staffId?', 
  workflowController.getPendingTasks);
router.get('/pending-tasks', 
  workflowController.getPendingTasks);
router.get('/statistics', authorize('doctor', 'radiologist', 'admin'), 
  workflowController.getWorkflowStatistics);
router.get('/images/:id/history', 
  workflowController.getWorkflowHistory);
router.get('/staff', authorize('doctor', 'radiologist', 'admin'), 
  workflowController.getStaffList);

module.exports = router;

