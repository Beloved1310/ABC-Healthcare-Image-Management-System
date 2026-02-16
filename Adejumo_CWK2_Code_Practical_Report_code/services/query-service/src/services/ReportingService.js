const BaseService = require('./BaseService');

/**
 * Reporting Service
 * Aggregates data for queries and reports
 */
class ReportingService extends BaseService {
  constructor(patientClient, imageClient, diagnosticClient, financialClient) {
    super({});
    this.patientClient = patientClient;
    this.imageClient = imageClient;
    this.diagnosticClient = diagnosticClient;
    this.financialClient = financialClient;
  }

  /**
   * Generate patient summary report
   * @param {string} patientId - Patient ID
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Patient summary report
   */
  async generatePatientSummary(patientId, currentUser) {
    try {
      this.validateObjectId(patientId, 'Patient ID');

      // Business rule: Check access permissions
      const isOwnProfile = currentUser.role === 'patient' && 
        currentUser._id.toString() === patientId;
      const isMedicalStaff = ['admin', 'doctor', 'radiologist'].includes(currentUser.role);

      if (!isOwnProfile && !isMedicalStaff) {
        throw new Error('Access denied: Insufficient permissions');
      }

      // Get patient via patient-service
      const token = currentUser.token || '';
      let patient;
      try {
        const patientResponse = await this.patientClient.get(`/api/patients/${patientId}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        patient = patientResponse.data?.data?.user || patientResponse.data?.user || patientResponse.data;
      if (!patient || patient.role !== 'patient') {
        throw new Error('Patient not found');
      }
      } catch (error) {
        if (error.statusCode === 404) {
          throw new Error('Patient not found');
        }
        throw error;
      }

      // Aggregate data in parallel via service clients
      const [imagesResponse, diagnosticsResponse, financialResponse] = await Promise.all([
        this.imageClient.get(`/api/images?patientId=${patientId}`, {
          headers: { Authorization: `Bearer ${token}` }
        }).catch(() => ({ data: { data: [] } })),
        this.diagnosticClient.get(`/api/diagnostics?patientId=${patientId}`, {
          headers: { Authorization: `Bearer ${token}` }
        }).catch(() => ({ data: { data: [] } })),
        this.financialClient.get(`/api/financial/patient/${patientId}`, {
          headers: { Authorization: `Bearer ${token}` }
        }).catch(() => ({ data: { data: [] } }))
      ]);

      const images = imagesResponse.data?.data || imagesResponse.data || [];
      const diagnostics = diagnosticsResponse.data?.data || diagnosticsResponse.data || [];
      const financialRecords = financialResponse.data?.data || financialResponse.data || [];

      // Calculate statistics
      const imageStats = {
        total: images.length,
        byType: this.groupBy(images, 'imageType'),
        byStatus: this.groupBy(images, 'status'),
        byClassification: this.groupBy(images, 'diseaseClassification')
      };

      const diagnosticStats = {
        total: diagnostics.length,
        bySeverity: this.groupBy(diagnostics, 'severity'),
        byStatus: this.groupBy(diagnostics, 'status'),
        criticalCount: diagnostics.filter(d => d.severity === 'Critical').length
      };

      const financialStats = {
        totalCost: financialRecords.reduce((sum, r) => sum + r.amount, 0),
        paidCost: financialRecords
          .filter(r => r.paymentStatus === 'paid')
          .reduce((sum, r) => sum + r.amount, 0),
        pendingCost: financialRecords
          .filter(r => r.paymentStatus === 'pending')
          .reduce((sum, r) => sum + r.amount, 0),
        byServiceType: this.groupBy(financialRecords, 'serviceType')
      };

      return {
        patient: {
          userId: patient.userId,
          name: `${patient.firstName} ${patient.lastName}`,
          email: patient.email,
          age: patient.getAge ? patient.getAge() : null
        },
        statistics: {
          images: imageStats,
          diagnostics: diagnosticStats,
          financial: financialStats
        },
        generatedAt: new Date()
      };
    } catch (error) {
      this.handleError(error, 'GeneratePatientSummary');
      throw error;
    }
  }

  /**
   * Generate system-wide statistics report (admin only)
   * @param {Object} currentUser - Current user making request
   * @param {Object} dateRange - Optional date range filter
   * @returns {Promise<Object>} System statistics
   */
  async generateSystemStatistics(currentUser, dateRange = null) {
    try {
      // Business rule: Only admins can view system statistics
      if (currentUser.role !== 'admin') {
        throw new Error('Access denied: Only admins can view system statistics');
      }

      // Validate date range if provided
      if (dateRange) {
        this.validateDateRange(
          dateRange.startDate ? new Date(dateRange.startDate) : null,
          dateRange.endDate ? new Date(dateRange.endDate) : null
        );
      }

      // Build filters
      const imageFilters = dateRange ? {
        dateRange: {
          startDate: dateRange.startDate,
          endDate: dateRange.endDate
        }
      } : {};

      const diagnosticFilters = dateRange ? {
        dateRange: {
          startDate: dateRange.startDate,
          endDate: dateRange.endDate
        }
      } : {};

      // Aggregate data in parallel via service clients
      const token = currentUser.token || '';
      const queryParams = new URLSearchParams();
      if (dateRange?.startDate) queryParams.append('startDate', dateRange.startDate);
      if (dateRange?.endDate) queryParams.append('endDate', dateRange.endDate);

      const [patientsResponse, imagesResponse, diagnosticsResponse, financialResponse] = await Promise.all([
        this.patientClient.get(`/api/patients?${queryParams.toString()}`, {
          headers: { Authorization: `Bearer ${token}` }
        }).catch(() => ({ data: { data: [] } })),
        this.imageClient.get(`/api/images?${queryParams.toString()}`, {
          headers: { Authorization: `Bearer ${token}` }
        }).catch(() => ({ data: { data: [] } })),
        this.diagnosticClient.get(`/api/diagnostics?${queryParams.toString()}`, {
          headers: { Authorization: `Bearer ${token}` }
        }).catch(() => ({ data: { data: [] } })),
        this.financialClient.get(`/api/financial?${queryParams.toString()}`, {
          headers: { Authorization: `Bearer ${token}` }
        }).catch(() => ({ data: { data: [] } }))
      ]);

      const allPatients = patientsResponse.data?.data || patientsResponse.data || [];
      const totalPatients = allPatients.filter(p => p.role === 'patient').length;
      const totalStaff = allPatients.filter(p => ['doctor', 'radiologist', 'admin'].includes(p.role)).length;
      const images = imagesResponse.data?.data || imagesResponse.data || [];
      const diagnostics = diagnosticsResponse.data?.data || diagnosticsResponse.data || [];
      const financialRecords = financialResponse.data?.data || financialResponse.data || [];

      // Calculate statistics
      const imageStats = {
        total: images.length,
        byType: this.groupBy(images, 'imageType'),
        byStatus: this.groupBy(images, 'status'),
        byClassification: this.groupBy(images, 'diseaseClassification')
      };

      const diagnosticStats = {
        total: diagnostics.length,
        bySeverity: this.groupBy(diagnostics, 'severity'),
        byStatus: this.groupBy(diagnostics, 'status'),
        averagePerPatient: totalPatients > 0 ? (diagnostics.length / totalPatients).toFixed(2) : 0
      };

      const financialStats = {
        totalRevenue: financialRecords.reduce((sum, r) => sum + r.amount, 0),
        paidRevenue: financialRecords
          .filter(r => r.paymentStatus === 'paid')
          .reduce((sum, r) => sum + r.amount, 0),
        byServiceType: this.groupBy(financialRecords, 'serviceType'),
        byPaymentStatus: this.groupBy(financialRecords, 'paymentStatus')
      };

      return {
        users: {
          totalPatients,
          totalStaff,
          totalUsers: totalPatients + totalStaff
        },
        images: imageStats,
        diagnostics: diagnosticStats,
        financial: financialStats,
        generatedAt: new Date(),
        dateRange: dateRange || 'All time'
      };
    } catch (error) {
      this.handleError(error, 'GenerateSystemStatistics');
      throw error;
    }
  }

  /**
   * Generate diagnostic workflow report
   * @param {Object} filters - Filter criteria
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Workflow report
   */
  async generateWorkflowReport(filters = {}, currentUser) {
    try {
      // Business rule: Only medical staff can view workflow reports
      if (!['admin', 'doctor', 'radiologist'].includes(currentUser.role)) {
        throw new Error('Access denied: Only medical staff can view workflow reports');
      }

      // Validate date range if provided
      if (filters.dateRange) {
        this.validateDateRange(
          filters.dateRange.startDate ? new Date(filters.dateRange.startDate) : null,
          filters.dateRange.endDate ? new Date(filters.dateRange.endDate) : null
        );
      }

      // Get images and diagnostics via service clients
      const token = currentUser.token || '';
      const queryParams = new URLSearchParams();
      if (dateRange?.startDate) queryParams.append('startDate', dateRange.startDate);
      if (dateRange?.endDate) queryParams.append('endDate', dateRange.endDate);
      if (filters.imageType) queryParams.append('imageType', filters.imageType);
      if (filters.status) queryParams.append('status', filters.status);

      const [imagesResponse, diagnosticsResponse] = await Promise.all([
        this.imageClient.get(`/api/images?${queryParams.toString()}`, {
          headers: { Authorization: `Bearer ${token}` }
        }).catch(() => ({ data: { data: [] } })),
        this.diagnosticClient.get(`/api/diagnostics?${queryParams.toString()}`, {
          headers: { Authorization: `Bearer ${token}` }
        }).catch(() => ({ data: { data: [] } }))
      ]);

      const images = imagesResponse.data?.data || imagesResponse.data || [];
      const diagnostics = diagnosticsResponse.data?.data || diagnosticsResponse.data || [];

      // Analyze workflow stages
      const workflowAnalysis = {
        uploaded: images.filter(img => img.status === 'uploaded').length,
        underReview: images.filter(img => img.status === 'under_review').length,
        diagnosed: images.filter(img => img.status === 'diagnosed').length,
        archived: images.filter(img => img.status === 'archived').length
      };

      // Calculate average time in each stage (if timestamps available)
      const diagnosedImages = images.filter(img => img.status === 'diagnosed');
      let avgTimeToDiagnosis = 0;
      if (diagnosedImages.length > 0) {
        const times = diagnosedImages.map(img => {
          const diagnostic = diagnostics.find(d => 
            d.imageId && d.imageId._id && d.imageId._id.toString() === img._id.toString()
          );
          if (diagnostic && img.uploadTimestamp && diagnostic.diagnosisTimestamp) {
            return new Date(diagnostic.diagnosisTimestamp) - new Date(img.uploadTimestamp);
          }
          return 0;
        }).filter(t => t > 0);
        
        if (times.length > 0) {
          avgTimeToDiagnosis = times.reduce((sum, t) => sum + t, 0) / times.length;
          avgTimeToDiagnosis = Math.round(avgTimeToDiagnosis / (1000 * 60 * 60 * 24)); // Convert to days
        }
      }

      return {
        workflowAnalysis,
        averageTimeToDiagnosis: avgTimeToDiagnosis,
        totalImages: images.length,
        generatedAt: new Date()
      };
    } catch (error) {
      this.handleError(error, 'GenerateWorkflowReport');
      throw error;
    }
  }

  /**
   * Generate financial summary report
   * @param {Object} filters - Filter criteria
   * @param {Object} currentUser - Current user making request
   * @returns {Promise<Object>} Financial summary
   */
  async generateFinancialSummary(filters = {}, currentUser) {
    try {
      // Business rule: Only admins and patients can view financial summaries
      if (!['admin', 'patient'].includes(currentUser.role)) {
        throw new Error('Access denied: Insufficient permissions');
      }

      // Business rule: Patients can only view their own financial data
      if (currentUser.role === 'patient') {
        filters.patientId = currentUser._id;
      }

      // Get financial records via financial-service
      const token = currentUser.token || '';
      const queryParams = new URLSearchParams();
      if (filters.startDate) queryParams.append('startDate', filters.startDate);
      if (filters.endDate) queryParams.append('endDate', filters.endDate);
      if (filters.serviceType) queryParams.append('serviceType', filters.serviceType);
      if (filters.paymentStatus) queryParams.append('paymentStatus', filters.paymentStatus);

      const financialResponse = await this.financialClient.get(`/api/financial?${queryParams.toString()}`, {
        headers: { Authorization: `Bearer ${token}` }
      }).catch(() => ({ data: { data: [] } }));

      const records = financialResponse.data?.data || financialResponse.data || [];

      // Calculate summary
      const summary = {
        totalRevenue: records.reduce((sum, r) => sum + r.amount, 0),
        paidRevenue: records
          .filter(r => r.paymentStatus === 'paid')
          .reduce((sum, r) => sum + r.amount, 0),
        pendingRevenue: records
          .filter(r => r.paymentStatus === 'pending')
          .reduce((sum, r) => sum + r.amount, 0),
        byServiceType: this.groupBy(records, 'serviceType'),
        byPaymentStatus: this.groupBy(records, 'paymentStatus'),
        recordCount: records.length
      };

      return {
        summary,
        generatedAt: new Date()
      };
    } catch (error) {
      this.handleError(error, 'GenerateFinancialSummary');
      throw error;
    }
  }

  /**
   * Group array by field
   * @param {Array} array - Array to group
   * @param {string} field - Field to group by
   * @returns {Object} Grouped data
   */
  groupBy(array, field) {
    return array.reduce((groups, item) => {
      const key = item[field] || 'Unknown';
      if (!groups[key]) {
        groups[key] = [];
      }
      groups[key].push(item);
      return groups;
    }, {});
  }
}

module.exports = ReportingService;

