const { PatientMedicalRecord } = require('../models');
const DatabaseErrorHandler = require('../utils/dbErrorHandler');
const IPatientMedicalRecordRepository = require('./interfaces/IPatientMedicalRecordRepository');

/**
 * Patient Medical Record Repository Implementation
 * Implements IPatientMedicalRecordRepository interface with Mongoose
 */
class PatientMedicalRecordRepository extends IPatientMedicalRecordRepository {
  /**
   * Find medical record by patient ID
   * @param {string} patientId - Patient ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Object>} Medical record document
   */
  async findByPatientId(patientId, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = PatientMedicalRecord.findOne({ patientId });
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || null;
  }

  /**
   * Find medical record by ID
   * @param {string} id - Record ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Object>} Medical record document
   */
  async findById(id, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = PatientMedicalRecord.findById(id);
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || null;
  }

  /**
   * Find all medical records with optional filters
   * @param {Object} filters - Filter criteria
   * @param {Object} options - Query options (limit, skip, sort)
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Array>} Array of medical record documents
   */
  async findAll(filters = {}, options = {}, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = PatientMedicalRecord.find(filters)
        .sort(options.sort || { createdAt: -1 });

      if (options.limit) {
        query.limit(parseInt(options.limit));
      }
      if (options.skip) {
        query.skip(parseInt(options.skip));
      }
      if (options.sort) {
        query.sort(options.sort);
      }

      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || [];
  }

  /**
   * Create new medical record
   * @param {Object} medicalData - Medical record data
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Object>} Created medical record document
   */
  async create(medicalData, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const record = new PatientMedicalRecord(medicalData);
      if (session) {
        await record.save({ session });
      } else {
        await record.save();
      }
      return record;
    }, session);
    return result || null;
  }

  /**
   * Update medical record by patient ID
   * @param {string} patientId - Patient ID
   * @param {Object} updateData - Data to update
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Object>} Updated medical record document
   */
  async updateByPatientId(patientId, updateData, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const options = { new: true, runValidators: true };
      if (session) options.session = session;
      return await PatientMedicalRecord.findOneAndUpdate(
        { patientId },
        updateData,
        options
      );
    }, session);
    return result || null;
  }

  /**
   * Create or update medical record for patient (upsert)
   * @param {string} patientId - Patient ID
   * @param {Object} medicalData - Medical data
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Object>} Medical record document
   */
  async upsertByPatientId(patientId, medicalData, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const options = { 
        upsert: true, 
        new: true, 
        runValidators: true,
        setDefaultsOnInsert: true
      };
      if (session) options.session = session;
      
      return await PatientMedicalRecord.findOneAndUpdate(
        { patientId },
        medicalData,
        options
      );
    }, session);
    return result || null;
  }

  /**
   * Update medical record by ID
   * @param {string} id - Record ID
   * @param {Object} updateData - Data to update
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Object>} Updated medical record document
   */
  async updateById(id, updateData, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const options = { new: true, runValidators: true };
      if (session) options.session = session;
      return await PatientMedicalRecord.findByIdAndUpdate(id, updateData, options);
    }, session);
    return result || null;
  }

  /**
   * Delete medical record by patient ID
   * @param {string} patientId - Patient ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<boolean>} True if deleted
   */
  async deleteByPatientId(patientId, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const options = {};
      if (session) options.session = session;
      const deleted = await PatientMedicalRecord.findOneAndDelete({ patientId }, options);
      return !!deleted;
    }, session);
    return !!result;
  }

  /**
   * Delete medical record by ID
   * @param {string} id - Record ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<boolean>} True if deleted
   */
  async deleteById(id, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const options = {};
      if (session) options.session = session;
      const deleted = await PatientMedicalRecord.findByIdAndDelete(id, options);
      return !!deleted;
    }, session);
    return !!result;
  }

  /**
   * Count medical records matching filters
   * @param {Object} filters - Filter criteria
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<number>} Count of matching records
   */
  async count(filters = {}, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = PatientMedicalRecord.countDocuments(filters);
      if (session) query.session = session;
      return await query.exec();
    }, session);
    return result || 0;
  }

  /**
   * Check if medical record exists for patient
   * @param {string} patientId - Patient ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<boolean>} True if exists
   */
  async exists(patientId, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = PatientMedicalRecord.exists({ patientId });
      if (session) query.session = session;
      return await query.exec();
    }, session);
    return !!result;
  }
}

module.exports = PatientMedicalRecordRepository;
