const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { body } = require('express-validator');
const imageController = require('../controllers/ImageController');
const { authenticate, authorize, auditLog } = require('../middleware/auth');
const { pagination } = require('../middleware/pagination');
const { handleValidationErrors } = require('../middleware/validation');
const { uploadLimiter } = require('../middleware/security');

const router = express.Router();

const uploadsDir = path.join(__dirname, '../../uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadsDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    cb(null, file.fieldname + '-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const fileFilter = (req, file, cb) => {
  const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/dicom', 'application/dicom'];
  if (allowedMimes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new Error('Invalid file type. Only JPEG, PNG, and DICOM files are allowed.'), false);
  }
};

const upload = multer({
  storage: storage,
  limits: {
    fileSize: 50 * 1024 * 1024
  },
  fileFilter: fileFilter
});

router.use(authenticate);
router.use(auditLog);

router.post('/upload', uploadLimiter, upload.single('image'), [
  body('imageType').isIn(['X-Ray', 'CT Scan', 'MRI', 'Ultrasound', 'Mammography', 'Other']),
  body('bodyPart').trim().notEmpty(),
  body('patientId').optional().isMongoId()
], handleValidationErrors, imageController.uploadImage);

router.get('/', pagination, imageController.getImages);
router.get('/:id/view', imageController.viewImage);
router.get('/:id/file', imageController.downloadImage);
router.get('/:id', imageController.getImageById);

router.put('/:id/assign', [
  body('assignedTo').optional().isMongoId().withMessage('Valid staff member ID is required if provided'),
  body('staffId').optional().isMongoId().withMessage('Valid staff member ID is required if provided'),
  body().custom((value) => {
    if (!value.assignedTo && !value.staffId) {
      throw new Error('Either assignedTo or staffId is required');
    }
    return true;
  })
], handleValidationErrors, authorize('doctor', 'radiologist', 'admin'), 
  imageController.assignToStaff);

router.put('/:id/transition', [
  body('newState').isIn(['uploaded', 'under_review', 'diagnosed', 'confirmed', 'archived']),
  body('reason').optional().trim(),
  body('notes').optional().trim(),
  body('assignedTo').optional().isMongoId()
], handleValidationErrors, authorize('doctor', 'radiologist', 'admin'), 
  imageController.transitionState);

router.put('/:id', [
  body('diseaseClassification').optional().isIn(['Normal', 'Pneumonia', 'Fracture', 'Tumor', 'Infection', 'Other', 'Pending']),
  body('description').optional().trim(),
  body('status').optional().isIn(['uploaded', 'under_review', 'diagnosed', 'archived', 'confirmed'])
], handleValidationErrors, authorize('doctor', 'radiologist', 'admin'), 
  imageController.updateImage);

router.delete('/:id', authorize('admin'), 
  imageController.deleteImage);

module.exports = router;
