const express = require('express');
const queryController = require('../controllers/QueryController');
const { authenticate, authorize, auditLog } = require('../middleware/auth');
const { pagination } = require('../middleware/pagination');

const router = express.Router();

router.use(authenticate);
router.use(auditLog);

router.get('/patients', authorize('doctor', 'radiologist', 'admin'), 
  queryController.searchPatients);
router.get('/images/by-type', 
  queryController.searchImagesByType);
router.get('/patients/by-disease', authorize('doctor', 'radiologist', 'admin'), 
  queryController.searchPatientsByDisease);
router.get('/date-range/:entityType?', 
  queryController.queryByDateRange);
router.get('/statistics/conditions', authorize('doctor', 'radiologist', 'admin'), 
  queryController.getPatientCountsByCondition);
router.get('/statistics/time-period', authorize('doctor', 'radiologist', 'admin'), 
  queryController.getPatientCountsByTimePeriod);
router.get('/export', authorize('doctor', 'radiologist', 'admin'), 
  queryController.exportQueryResults);

module.exports = router;

