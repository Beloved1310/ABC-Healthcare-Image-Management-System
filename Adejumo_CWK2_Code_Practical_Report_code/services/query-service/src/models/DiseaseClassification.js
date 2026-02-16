/**
 * DiseaseClassification enumeration
 */
class DiseaseClassification {
  static NORMAL = 'Normal';
  static PNEUMONIA = 'Pneumonia';
  static FRACTURE = 'Fracture';
  static TUMOR = 'Tumor';
  static INFECTION = 'Infection';
  static OTHER = 'Other';
  static PENDING = 'Pending';

  static getAll() {
    return [
      DiseaseClassification.NORMAL,
      DiseaseClassification.PNEUMONIA,
      DiseaseClassification.FRACTURE,
      DiseaseClassification.TUMOR,
      DiseaseClassification.INFECTION,
      DiseaseClassification.OTHER,
      DiseaseClassification.PENDING
    ];
  }

  static isValid(classification) {
    return DiseaseClassification.getAll().includes(classification);
  }
}

module.exports = DiseaseClassification;

