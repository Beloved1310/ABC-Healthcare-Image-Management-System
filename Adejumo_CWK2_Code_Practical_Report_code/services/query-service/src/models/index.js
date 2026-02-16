// Export all models used by query-service
// Note: These are enum/constant models, not database models
const ImageType = require('./ImageType');
const DiseaseClassification = require('./DiseaseClassification');

module.exports = {
  ImageType,
  DiseaseClassification
};

