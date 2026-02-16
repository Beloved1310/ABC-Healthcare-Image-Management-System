// Export all models
const MedicalImage = require('./entities/MedicalImage');
const ImageType = require('./entities/ImageType');
const DiseaseClassification = require('./entities/DiseaseClassification');
const ImageWorkflowState = require('./entities/ImageWorkflow');

module.exports = {
  MedicalImage,
  ImageType,
  DiseaseClassification,
  ImageWorkflowState
};

