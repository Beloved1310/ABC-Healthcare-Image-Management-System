const express = require('express');
const { body } = require('express-validator');
const authController = require('../controllers/authController');
const { authenticateService, authenticate } = require('../middleware/auth');
const { authLimiter } = require('../middleware/security');
const { handleValidationErrors } = require('../middleware/validation');

const router = express.Router();

router.use(authLimiter);
router.use(authenticateService);

router.post('/register', [
  body('email').isEmail().normalizeEmail(),
  body('password').isLength({ min: 6 }),
  body('firstName').trim().notEmpty(),
  body('lastName').trim().notEmpty(),
  body('role').isIn(['patient', 'doctor', 'radiologist', 'admin'])
], handleValidationErrors, authController.register);

router.post('/login', [
  body('email').isEmail().normalizeEmail(),
  body('password').exists()
], handleValidationErrors, authController.login);

router.get('/me', authenticate, authController.getCurrentUser);
router.get('/users/:id', authenticate, authController.getUserById);
router.get('/users/role/:role', authenticate, authController.getUsersByRole);

module.exports = router;
