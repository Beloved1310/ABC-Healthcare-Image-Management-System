const BaseService = require('./BaseService');
const { ImageType, DiseaseClassification } = require('../models');

/**
 * Query Service
 * Provides flexible search and reporting capabilities
 */
class QueryService extends BaseService {
  constructor(patientClient, imageClient, diagnosticClient, financialClient) {
    super({});
    this.patientClient = patientClient;
    this.imageClient = imageClient;
    this.diagnosticClient = diagnosticClient;
    this.financialClient = financialClient;
  }

  /**
   * Flexible patient search with multiple optional parameters
   * @param {Object} searchParams - Search parameters
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Search results
   */
  async searchPatients(searchParams = {}, currentUser) {
    try {
      // Business rule: Only medical staff can search all patients
      if (currentUser.role === 'patient') {
        throw new Error('Access denied: Patients cannot search other patients');
      }

      const options = {
        limit: searchParams.limit || 50,
        skip: searchParams.skip || 0,
        sort: searchParams.sort || { createdAt: -1 }
      };

      // Build query string for patient-service
      const queryParams = new URLSearchParams();
      if (searchParams.name) queryParams.append('name', searchParams.name);
      if (searchParams.email) queryParams.append('email', searchParams.email);
      if (searchParams.userId) queryParams.append('userId', searchParams.userId);
      if (searchParams.dateOfBirthFrom) queryParams.append('dateOfBirthFrom', searchParams.dateOfBirthFrom);
      if (searchParams.dateOfBirthTo) queryParams.append('dateOfBirthTo', searchParams.dateOfBirthTo);
      if (searchParams.isActive !== undefined) queryParams.append('isActive', searchParams.isActive);
      if (searchParams.createdFrom) queryParams.append('createdFrom', searchParams.createdFrom);
      if (searchParams.createdTo) queryParams.append('createdTo', searchParams.createdTo);
      if (searchParams.medicalHistory) queryParams.append('medicalHistory', searchParams.medicalHistory);
      if (searchParams.currentCondition) queryParams.append('currentCondition', searchParams.currentCondition);
      if (searchParams.allergy) queryParams.append('allergy', searchParams.allergy);
      if (searchParams.disease) queryParams.append('disease', searchParams.disease);
      if (searchParams.conditionStatus) queryParams.append('conditionStatus', searchParams.conditionStatus);
      if (searchParams.severity) queryParams.append('severity', searchParams.severity);
      if (searchParams.diagnosedFrom) queryParams.append('diagnosedFrom', searchParams.diagnosedFrom);
      if (searchParams.diagnosedTo) queryParams.append('diagnosedTo', searchParams.diagnosedTo);
      queryParams.append('limit', options.limit);
      queryParams.append('skip', options.skip);

      const patientResponse = await this.patientClient.get(`/api/patients?${queryParams.toString()}`, {
        headers: { Authorization: `Bearer ${currentUser.token || ''}` }
      });
      const patients = patientResponse.data?.data || patientResponse.data || [];
      const total = patients.length;

      return {
        patients,
        count: patients.length,
        total,
        filters: searchParams
      };
    } catch (error) {
      this.handleError(error, 'SearchPatients');
      throw error;
    }
  }

  /**
   * Search images by type (MRI/CT/X-ray)
   * @param {Object} searchParams - Search parameters
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Search results
   */
  async searchImagesByType(searchParams = {}, currentUser) {
    try {
      const filters = {};

      // Image type filter (required)
      if (searchParams.imageType) {
        if (!ImageType.isValid(searchParams.imageType)) {
          throw new Error(`Invalid image type. Must be one of: ${ImageType.getAll().join(', ')}`);
        }
        filters.imageType = searchParams.imageType;
      }

      // Patient ID filter
      if (searchParams.patientId) {
        this.validateObjectId(searchParams.patientId, 'Patient ID');
        filters.patientId = searchParams.patientId;
      } else if (currentUser.role === 'patient') {
        // Patients can only see their own images
        filters.patientId = currentUser._id;
      }

      // Date range filter
      if (searchParams.startDate || searchParams.endDate) {
        filters.dateRange = {
          startDate: searchParams.startDate,
          endDate: searchParams.endDate
        };
      }

      // Status filter
      if (searchParams.status) {
        filters.status = searchParams.status;
      }

      // Disease classification filter
      if (searchParams.classification) {
        if (!DiseaseClassification.isValid(searchParams.classification)) {
          throw new Error(`Invalid classification. Must be one of: ${DiseaseClassification.getAll().join(', ')}`);
        }
        filters.classification = searchParams.classification;
      }

      // Body part filter
      if (searchParams.bodyPart) {
        filters.bodyPart = { $regex: searchParams.bodyPart, $options: 'i' };
      }

      const options = {
        limit: searchParams.limit || 50,
        skip: searchParams.skip || 0,
        sort: searchParams.sort || { uploadTimestamp: -1 }
      };

      // Search images via image-service
      const queryParams = new URLSearchParams();
      if (searchParams.imageType) queryParams.append('imageType', searchParams.imageType);
      if (searchParams.patientId) queryParams.append('patientId', searchParams.patientId);
      if (searchParams.startDate) queryParams.append('startDate', searchParams.startDate);
      if (searchParams.endDate) queryParams.append('endDate', searchParams.endDate);
      if (searchParams.status) queryParams.append('status', searchParams.status);
      if (searchParams.classification) queryParams.append('diseaseClassification', searchParams.classification);
      if (searchParams.bodyPart) queryParams.append('bodyPart', searchParams.bodyPart);
      queryParams.append('limit', options.limit);
      queryParams.append('skip', options.skip);

      const imageResponse = await this.imageClient.get(`/api/images?${queryParams.toString()}`, {
        headers: { Authorization: `Bearer ${currentUser.token || ''}` }
      });
      // Extract images array from response structure: { success: true, data: { images: [...], pagination: {...} } }
      const images = imageResponse.data?.data?.images || imageResponse.data?.images || [];
      const total = imageResponse.data?.data?.pagination?.total || images.length;

      return {
        images: Array.isArray(images) ? images : [],
        count: Array.isArray(images) ? images.length : 0,
        total,
        imageType: searchParams.imageType,
        filters: searchParams
      };
    } catch (error) {
      this.handleError(error, 'SearchImagesByType');
      throw error;
    }
  }

  /**
   * Search patients by disease/condition
   * @param {Object} searchParams - Search parameters
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Search results
   */
  async searchPatientsByDisease(searchParams = {}, currentUser) {
    try {
      // Business rule: Only medical staff can search by disease
      if (currentUser.role === 'patient') {
        throw new Error('Access denied: Patients cannot search by disease');
      }

      if (!searchParams.disease) {
        throw new Error('Disease/condition parameter is required');
      }

      const filters = {
        role: 'patient',
        $or: [
          { 'medicalHistory.condition': { $regex: searchParams.disease, $options: 'i' } },
          { 'currentConditions.condition': { $regex: searchParams.disease, $options: 'i' } }
        ]
      };

      // Status filter for conditions
      if (searchParams.conditionStatus) {
        filters['medicalHistory.status'] = searchParams.conditionStatus;
      }

      // Severity filter for current conditions
      if (searchParams.severity) {
        filters['currentConditions.severity'] = searchParams.severity;
      }

      // Date range for diagnosis
      if (searchParams.diagnosedFrom || searchParams.diagnosedTo) {
        filters.$or = filters.$or || [];
        if (searchParams.diagnosedFrom || searchParams.diagnosedTo) {
          const dateFilter = {};
          if (searchParams.diagnosedFrom) {
            dateFilter.$gte = new Date(searchParams.diagnosedFrom);
          }
          if (searchParams.diagnosedTo) {
            dateFilter.$lte = new Date(searchParams.diagnosedTo);
          }
          filters['medicalHistory.diagnosisDate'] = dateFilter;
          filters['currentConditions.diagnosedDate'] = dateFilter;
        }
      }

      const options = {
        limit: searchParams.limit || 50,
        skip: searchParams.skip || 0,
        sort: searchParams.sort || { createdAt: -1 }
      };

      // Search patients via patient-service
      const queryParams = new URLSearchParams();
      if (searchParams.disease) queryParams.append('medicalHistory', searchParams.disease);
      if (searchParams.conditionStatus) queryParams.append('conditionStatus', searchParams.conditionStatus);
      if (searchParams.severity) queryParams.append('severity', searchParams.severity);
      if (searchParams.diagnosedFrom) queryParams.append('diagnosedFrom', searchParams.diagnosedFrom);
      if (searchParams.diagnosedTo) queryParams.append('diagnosedTo', searchParams.diagnosedTo);
      queryParams.append('limit', options.limit);
      queryParams.append('skip', options.skip);

      const patientResponse = await this.patientClient.get(`/api/patients?${queryParams.toString()}`, {
        headers: { Authorization: `Bearer ${currentUser.token || ''}` }
      });
      const patients = patientResponse.data?.data || patientResponse.data || [];
      const total = patients.length;

      return {
        patients,
        count: patients.length,
        total,
        disease: searchParams.disease,
        filters: searchParams
      };
    } catch (error) {
      this.handleError(error, 'SearchPatientsByDisease');
      throw error;
    }
  }

  /**
   * Date-range query for temporal analysis
   * @param {Object} searchParams - Search parameters
   * @param {string} entityType - 'patients', 'images', 'diagnostics', 'financial'
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Search results
   */
  async queryByDateRange(searchParams = {}, entityType, currentUser) {
    try {
      if (!searchParams.startDate && !searchParams.endDate) {
        throw new Error('At least one date (startDate or endDate) is required');
      }

      const filters = {};

      // Date range filter
      if (searchParams.startDate || searchParams.endDate) {
        const dateField = this.getDateFieldForEntity(entityType);
        filters[dateField] = {};
        if (searchParams.startDate) {
          filters[dateField].$gte = new Date(searchParams.startDate);
        }
        if (searchParams.endDate) {
          filters[dateField].$lte = new Date(searchParams.endDate);
        }
      }

      // Additional filters based on entity type
      if (entityType === 'patients' && currentUser.role === 'patient') {
        throw new Error('Access denied: Patients cannot query other patients');
      }

      if (entityType === 'images' && currentUser.role === 'patient') {
        filters.patientId = currentUser._id;
      }

      const options = {
        limit: searchParams.limit || 100,
        skip: searchParams.skip || 0,
        sort: searchParams.sort || { [this.getDateFieldForEntity(entityType)]: -1 }
      };

      let results = [];
      let total = 0;

      switch (entityType) {
        case 'patients':
          results = await this.repositories.userRepository.complexSearch(filters, options);
          total = await this.repositories.userRepository.count(filters);
          break;
        case 'images':
          results = await this.repositories.medicalImageRepository.complexSearch(filters, options);
          total = await this.repositories.medicalImageRepository.count(filters);
          break;
        case 'diagnostics':
          results = await this.repositories.diagnosticRepository.complexSearch(filters, options);
          total = await this.repositories.diagnosticRepository.count(filters);
          break;
        case 'financial':
          results = await this.repositories.financialRecordRepository.complexSearch(filters, options);
          total = await this.repositories.financialRecordRepository.count(filters);
          break;
        default:
          throw new Error(`Invalid entity type: ${entityType}`);
      }

      return {
        [entityType]: results,
        count: results.length,
        total,
        dateRange: {
          startDate: searchParams.startDate,
          endDate: searchParams.endDate
        },
        entityType
      };
    } catch (error) {
      this.handleError(error, 'QueryByDateRange');
      throw error;
    }
  }

  /**
   * Statistical reporting - patient counts by condition
   * @param {Object} searchParams - Search parameters
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Statistical report
   */
  async getPatientCountsByCondition(searchParams = {}, currentUser) {
    try {
      // Business rule: Only medical staff can view condition statistics
      if (currentUser.role === 'patient') {
        throw new Error('Access denied: Patients cannot view condition statistics');
      }

      const filters = { role: 'patient' };

      // Date range filter
      if (searchParams.startDate || searchParams.endDate) {
        if (searchParams.startDate) {
          filters.createdAt = { $gte: new Date(searchParams.startDate) };
        }
        if (searchParams.endDate) {
          filters.createdAt = { ...filters.createdAt, $lte: new Date(searchParams.endDate) };
        }
      }

      // Get all patients via patient-service
      const queryParams = new URLSearchParams();
      if (searchParams.startDate) queryParams.append('createdFrom', searchParams.startDate);
      if (searchParams.endDate) queryParams.append('createdTo', searchParams.endDate);
      
      const patientResponse = await this.patientClient.get(`/api/patients?${queryParams.toString()}`, {
        headers: { Authorization: `Bearer ${currentUser.token || ''}` }
      });
      const allPatients = patientResponse.data?.data || patientResponse.data || [];

      // Aggregate by condition
      const conditionStats = {};
      
      allPatients.forEach(patient => {
        // Count medical history conditions
        if (patient.medicalHistory && patient.medicalHistory.length > 0) {
          patient.medicalHistory.forEach(history => {
            const condition = history.condition || 'Unknown';
            if (!conditionStats[condition]) {
              conditionStats[condition] = {
                condition,
                patientCount: 0,
                totalOccurrences: 0,
                byStatus: {},
                patients: []
              };
            }
            conditionStats[condition].patientCount += 1;
            conditionStats[condition].totalOccurrences += 1;
            conditionStats[condition].byStatus[history.status] = 
              (conditionStats[condition].byStatus[history.status] || 0) + 1;
            
            if (!conditionStats[condition].patients.find(p => p._id.toString() === patient._id.toString())) {
              conditionStats[condition].patients.push({
                userId: patient.userId,
                name: `${patient.firstName} ${patient.lastName}`,
                diagnosedDate: history.diagnosisDate
              });
            }
          });
        }

        // Count current conditions
        if (patient.currentConditions && patient.currentConditions.length > 0) {
          patient.currentConditions.forEach(current => {
            const condition = current.condition || 'Unknown';
            if (!conditionStats[condition]) {
              conditionStats[condition] = {
                condition,
                patientCount: 0,
                totalOccurrences: 0,
                bySeverity: {},
                patients: []
              };
            }
            conditionStats[condition].patientCount += 1;
            conditionStats[condition].totalOccurrences += 1;
            conditionStats[condition].bySeverity[current.severity] = 
              (conditionStats[condition].bySeverity[current.severity] || 0) + 1;
            
            if (!conditionStats[condition].patients.find(p => p.userId === patient.userId)) {
              conditionStats[condition].patients.push({
                userId: patient.userId,
                name: `${patient.firstName} ${patient.lastName}`,
                diagnosedDate: current.diagnosedDate,
                severity: current.severity
              });
            }
          });
        }
      });

      // Convert to array and sort by patient count
      const statsArray = Object.values(conditionStats).sort((a, b) => b.patientCount - a.patientCount);

      return {
        statistics: statsArray,
        totalConditions: statsArray.length,
        totalPatients: allPatients.length,
        dateRange: {
          startDate: searchParams.startDate,
          endDate: searchParams.endDate
        },
        generatedAt: new Date()
      };
    } catch (error) {
      this.handleError(error, 'GetPatientCountsByCondition');
      throw error;
    }
  }

  /**
   * Statistical reporting - patient counts by time period
   * @param {Object} searchParams - Search parameters
   * @param {string} periodType - 'daily', 'weekly', 'monthly', 'yearly'
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Statistical report
   */
  async getPatientCountsByTimePeriod(searchParams = {}, periodType = 'monthly', currentUser) {
    try {
      // Business rule: Only medical staff can view time period statistics
      if (currentUser.role === 'patient') {
        throw new Error('Access denied: Patients cannot view time period statistics');
      }

      const filters = { role: 'patient' };

      // Date range filter
      if (searchParams.startDate || searchParams.endDate) {
        filters.createdAt = {};
        if (searchParams.startDate) {
          filters.createdAt.$gte = new Date(searchParams.startDate);
        }
        if (searchParams.endDate) {
          filters.createdAt.$lte = new Date(searchParams.endDate);
        }
      }

      // Get all patients via patient-service
      const queryParams = new URLSearchParams();
      if (searchParams.startDate) queryParams.append('createdFrom', searchParams.startDate);
      if (searchParams.endDate) queryParams.append('createdTo', searchParams.endDate);
      
      const patientResponse = await this.patientClient.get(`/api/patients?${queryParams.toString()}`, {
        headers: { Authorization: `Bearer ${currentUser.token || ''}` }
      });
      const allPatients = patientResponse.data?.data || patientResponse.data || [];

      // Group by time period
      const periodStats = {};
      
      allPatients.forEach(patient => {
        const periodKey = this.getPeriodKey(patient.createdAt, periodType);
        if (!periodStats[periodKey]) {
          periodStats[periodKey] = {
            period: periodKey,
            patientCount: 0,
            patients: []
          };
        }
        periodStats[periodKey].patientCount += 1;
        periodStats[periodKey].patients.push({
          userId: patient.userId,
          name: `${patient.firstName} ${patient.lastName}`,
          createdAt: patient.createdAt
        });
      });

      // Convert to array and sort chronologically
      const statsArray = Object.values(periodStats).sort((a, b) => {
        return new Date(a.period) - new Date(b.period);
      });

      return {
        statistics: statsArray,
        periodType,
        totalPeriods: statsArray.length,
        totalPatients: allPatients.length,
        dateRange: {
          startDate: searchParams.startDate,
          endDate: searchParams.endDate
        },
        generatedAt: new Date()
      };
    } catch (error) {
      this.handleError(error, 'GetPatientCountsByTimePeriod');
      throw error;
    }
  }

  /**
   * Get date field name for entity type
   * @param {string} entityType - Entity type
   * @returns {string} Date field name
   */
  getDateFieldForEntity(entityType) {
    const dateFields = {
      patients: 'createdAt',
      images: 'uploadTimestamp',
      diagnostics: 'diagnosisTimestamp',
      financial: 'billingDate'
    };
    return dateFields[entityType] || 'createdAt';
  }

  /**
   * Get period key for time-based grouping
   * @param {Date} date - Date to get period for
   * @param {string} periodType - 'daily', 'weekly', 'monthly', 'yearly'
   * @returns {string} Period key
   */
  getPeriodKey(date, periodType) {
    const d = new Date(date);
    switch (periodType) {
      case 'daily':
        return d.toISOString().split('T')[0]; // YYYY-MM-DD
      case 'weekly':
        const weekStart = new Date(d);
        weekStart.setDate(d.getDate() - d.getDay());
        return weekStart.toISOString().split('T')[0];
      case 'monthly':
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; // YYYY-MM
      case 'yearly':
        return String(d.getFullYear()); // YYYY
      default:
        return d.toISOString().split('T')[0];
    }
  }
}

module.exports = QueryService;

