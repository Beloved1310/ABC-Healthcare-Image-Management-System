const { User, Patient, MedicalStaff } = require('../models');
const { decrypt } = require('../utils/encryption');
const DatabaseErrorHandler = require('../utils/dbErrorHandler');
const IUserRepository = require('./interfaces/IUserRepository');

/**
 * User Repository Implementation
 * Implements IUserRepository interface with Mongoose
 */
class UserRepository extends IUserRepository {
  /**
   * Find user by email
   * @param {string} email - User email
   * @param {Object} session - Optional MongoDB session for transactions
   * @returns {Promise<Object>} User document
   */
  async findByEmail(email, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = User.findOne({ email: email.toLowerCase().trim() });
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || null;
  }

  /**
   * Find user by ID
   * @param {string} id - User ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Object>} User document
   */
  async findById(id, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = User.findById(id);
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || null;
  }

  /**
   * Find user by userId (custom ID)
   * @param {string} userId - Custom user ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Object>} User document
   */
  async findByUserId(userId, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = User.findOne({ userId });
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || null;
  }

  /**
   * Find all patients
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Array>} Array of patient documents
   */
  async findAllPatients(session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = Patient.find({ isActive: true })
        .select('-password -ssn -insuranceInfo')
        .sort({ createdAt: -1 });
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || [];
  }

  /**
   * Find all medical staff
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Array>} Array of medical staff documents
   */
  async findAllMedicalStaff(session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = MedicalStaff.find({ isActive: true })
        .select('-password')
        .sort({ createdAt: -1 });
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || [];
  }

  /**
   * Find users by role
   * @param {string} role - User role
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Array>} Array of user documents
   */
  async findByRole(role, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = User.find({ role, isActive: true })
        .select('-password')
        .sort({ createdAt: -1 });
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || [];
  }

  /**
   * Find all entities with optional filters
   * @param {Object} filters - Filter criteria
   * @param {Object} options - Query options (limit, skip, sort)
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Array>} Array of user documents
   */
  async findAll(filters = {}, options = {}, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      // Default to patients if role is not specified
      const queryFilters = { ...filters };
      if (!queryFilters.role) {
        queryFilters.role = 'patient';
      }
      
      // Ensure isActive is true by default if not specified
      if (queryFilters.isActive === undefined) {
        queryFilters.isActive = true;
      }

      console.log(`[UserRepository] findAll - queryFilters:`, JSON.stringify(queryFilters), 'options:', JSON.stringify(options));

      const query = User.find(queryFilters)
        .select('-password -ssn -insuranceInfo')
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
      const results = await query.exec();
      console.log(`[UserRepository] findAll - found ${results?.length || 0} users with filters:`, queryFilters);
      if (results && results.length > 0) {
        console.log(`[UserRepository] Sample users:`, results.slice(0, 3).map(u => ({
          userId: u.userId,
          role: u.role,
          firstName: u.firstName,
          lastName: u.lastName,
          isActive: u.isActive,
          userType: u.userType
        })));
      }
      return results;
    }, session);
    return result || [];
  }

  /**
   * Complex search with multiple filters
   * @param {Object} filters - Filter criteria
   * @param {Object} options - Query options
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Array>} Array of user documents
   */
  async complexSearch(filters = {}, options = {}, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const queryFilters = {};

      // Role filter
      if (filters.role) {
        queryFilters.role = filters.role;
      }

      // Name search (full-text)
      if (filters.$or) {
        queryFilters.$or = filters.$or;
      }

      // Email filter
      if (filters.email) {
        queryFilters.email = filters.email;
      }

      // User ID filter
      if (filters.userId) {
        queryFilters.userId = filters.userId;
      }

      // Date of birth filter
      if (filters.dateOfBirth) {
        queryFilters.dateOfBirth = filters.dateOfBirth;
      }

      // Active status filter
      if (filters.isActive !== undefined) {
        queryFilters.isActive = filters.isActive;
      }

      // Created date filter
      if (filters.createdAt) {
        queryFilters.createdAt = filters.createdAt;
      }

      // Medical history condition filter
      if (filters['medicalHistory.condition']) {
        queryFilters['medicalHistory.condition'] = filters['medicalHistory.condition'];
      }

      // Current condition filter
      if (filters['currentConditions.condition']) {
        queryFilters['currentConditions.condition'] = filters['currentConditions.condition'];
      }

      // Allergy filter
      if (filters['allergies.allergen']) {
        queryFilters['allergies.allergen'] = filters['allergies.allergen'];
      }

      // Medical history status filter
      if (filters['medicalHistory.status']) {
        queryFilters['medicalHistory.status'] = filters['medicalHistory.status'];
      }

      // Current condition severity filter
      if (filters['currentConditions.severity']) {
        queryFilters['currentConditions.severity'] = filters['currentConditions.severity'];
      }

      // Medical history diagnosis date filter
      if (filters['medicalHistory.diagnosisDate']) {
        queryFilters['medicalHistory.diagnosisDate'] = filters['medicalHistory.diagnosisDate'];
      }

      // Current condition diagnosed date filter
      if (filters['currentConditions.diagnosedDate']) {
        queryFilters['currentConditions.diagnosedDate'] = filters['currentConditions.diagnosedDate'];
      }

      const query = User.find(queryFilters)
        .select('-password')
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
   * Create new user
   * @param {Object} userData - User data
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Object>} Created user document
   */
  async create(userData, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      let user;
      if (userData.role === 'patient') {
        user = new Patient(userData);
      } else {
        user = new MedicalStaff(userData);
      }
      if (session) {
        await user.save({ session });
      } else {
        await user.save();
      }
      return user;
    }, session);
    return result || null;
  }

  /**
   * Update user by ID
   * @param {string} id - User ID
   * @param {Object} updateData - Data to update
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<Object>} Updated user document
   */
  async updateById(id, updateData, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const options = { new: true, runValidators: true };
      if (session) options.session = session;
      return await User.findByIdAndUpdate(id, updateData, options);
    }, session);
    return result || null;
  }

  /**
   * Delete user by ID
   * @param {string} id - User ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<boolean>} True if deleted
   */
  async deleteById(id, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const options = {};
      if (session) options.session = session;
      const deleted = await User.findByIdAndDelete(id, options);
      return !!deleted;
    }, session);
    return result || false;
  }

  /**
   * Count users matching filters
   * @param {Object} filters - Filter criteria
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<number>} Count of matching users
   */
  async count(filters = {}, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const queryFilters = { ...filters };

      // Default to patients if role is not specified
      if (!queryFilters.role) {
        queryFilters.role = 'patient';
      }

      // Ensure isActive is true by default if not specified
      if (queryFilters.isActive === undefined) {
        queryFilters.isActive = true;
      }

      const query = User.countDocuments(queryFilters);
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return result || 0;
  }

  /**
   * Check if user exists
   * @param {string} id - User ID
   * @param {Object} session - Optional MongoDB session
   * @returns {Promise<boolean>} True if exists
   */
  async exists(id, session = null) {
    const result = await DatabaseErrorHandler.wrapOperation(async () => {
      const query = User.exists({ _id: id });
      if (session) query.session(session);
      return await query.exec();
    }, session);
    return !!result;
  }

  /**
   * Decrypt sensitive data
   * @param {Object} user - User document
   * @returns {Object} User with decrypted sensitive data
   */
  async decryptSensitiveData(user) {
    if (!user) return null;
    
    const decrypted = user.toObject();
    if (user.ssn) {
      decrypted.ssn = decrypt(user.ssn);
    }
    if (user.insuranceInfo && user.insuranceInfo.policyNumber) {
      decrypted.insuranceInfo.policyNumber = decrypt(user.insuranceInfo.policyNumber);
    }
    return decrypted;
  }
}

module.exports = UserRepository;
