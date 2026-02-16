/**
 * ImageType enumeration
 */
class ImageType {
  static X_RAY = 'X-Ray';
  static CT_SCAN = 'CT Scan';
  static MRI = 'MRI';
  static ULTRASOUND = 'Ultrasound';
  static MAMMOGRAPHY = 'Mammography';
  static OTHER = 'Other';

  static getAll() {
    return [
      ImageType.X_RAY,
      ImageType.CT_SCAN,
      ImageType.MRI,
      ImageType.ULTRASOUND,
      ImageType.MAMMOGRAPHY,
      ImageType.OTHER
    ];
  }

  static isValid(type) {
    return ImageType.getAll().includes(type);
  }
}

module.exports = ImageType;

