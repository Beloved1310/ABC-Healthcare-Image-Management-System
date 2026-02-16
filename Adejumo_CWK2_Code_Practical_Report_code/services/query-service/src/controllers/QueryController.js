const { queryService } = require("../services");
const { asyncHandler } = require("../middleware/errorHandler");
const { BadRequestError } = require("@ims/shared").errors;

/**
 * Query Controller
 * Handles query and search requests
 */
class QueryController {
  /**
   * Search patients with flexible parameters
   */
  searchPatients = asyncHandler(async (req, res) => {
    const searchParams = {
      name: req.query.name,
      email: req.query.email,
      userId: req.query.userId,
      dateOfBirthFrom: req.query.dateOfBirthFrom,
      dateOfBirthTo: req.query.dateOfBirthTo,
      isActive: req.query.isActive,
      createdFrom: req.query.createdFrom,
      createdTo: req.query.createdTo,
      medicalHistory: req.query.medicalHistory,
      currentCondition: req.query.currentCondition,
      allergy: req.query.allergy,
      disease: req.query.disease,
      limit: req.query.limit || 50,
      skip: req.query.skip || 0,
      sort: req.query.sort || { createdAt: -1 }
    };

    const result = await queryService.searchPatients(searchParams, req.user);
    res.json({
      success: true,
      data: result
    });
  });

  /**
   * Search images by type
   */
  searchImagesByType = asyncHandler(async (req, res) => {
    const searchParams = {
      imageType: req.query.imageType,
      patientId: req.query.patientId,
      startDate: req.query.startDate,
      endDate: req.query.endDate,
      status: req.query.status,
      classification: req.query.classification,
      bodyPart: req.query.bodyPart,
      limit: req.query.limit || 50,
      skip: req.query.skip || 0,
      sort: req.query.sort || { uploadTimestamp: -1 }
    };

    const result = await queryService.searchImagesByType(searchParams, req.user);
    res.json({
      success: true,
      data: result
    });
  });

  /**
   * Search patients by disease
   */
  searchPatientsByDisease = asyncHandler(async (req, res) => {
    const searchParams = {
      disease: req.query.disease,
      conditionStatus: req.query.conditionStatus,
      severity: req.query.severity,
      diagnosedFrom: req.query.diagnosedFrom,
      diagnosedTo: req.query.diagnosedTo,
      limit: req.query.limit || 50,
      skip: req.query.skip || 0,
      sort: req.query.sort || { createdAt: -1 }
    };

    const result = await queryService.searchPatientsByDisease(searchParams, req.user);
    res.json({
      success: true,
      data: result
    });
  });

  /**
   * Query by date range
   */
  queryByDateRange = asyncHandler(async (req, res) => {
    const entityType = req.params.entityType || req.query.entityType || 'patients';
    const searchParams = {
      startDate: req.query.startDate,
      endDate: req.query.endDate,
      limit: req.query.limit || 100,
      skip: req.query.skip || 0,
      sort: req.query.sort
    };

    const result = await queryService.queryByDateRange(searchParams, entityType, req.user);
    res.json({
      success: true,
      data: result
    });
  });

  /**
   * Get patient counts by condition
   */
  getPatientCountsByCondition = asyncHandler(async (req, res) => {
    const searchParams = {
      startDate: req.query.startDate,
      endDate: req.query.endDate
    };

    const result = await queryService.getPatientCountsByCondition(searchParams, req.user);
    res.json({
      success: true,
      data: result
    });
  });

  /**
   * Get patient counts by time period
   */
  getPatientCountsByTimePeriod = asyncHandler(async (req, res) => {
    const periodType = req.query.periodType || 'monthly';
    const searchParams = {
      startDate: req.query.startDate,
      endDate: req.query.endDate
    };

    const result = await queryService.getPatientCountsByTimePeriod(
      searchParams, 
      periodType, 
      req.user
    );
    res.json({
      success: true,
      data: result
    });
  });

  /**
   * Export query results as CSV
   */
  exportQueryResults = asyncHandler(async (req, res) => {
    const queryType = req.query.queryType;
    const format = req.query.format || 'csv';

    if (!queryType) {
      throw new BadRequestError('Query type is required');
    }

      let data;
      let filename;

      switch (queryType) {
        case 'patients':
          const patientParams = {
            name: req.query.name,
            email: req.query.email,
            disease: req.query.disease,
            limit: 10000 // Large limit for export
          };
          const patientResult = await queryService.searchPatients(patientParams, req.user);
          data = patientResult.patients.map(p => ({
            'Patient ID': p.userId,
            'Name': `${p.firstName} ${p.lastName}`,
            'Email': p.email,
            'Date of Birth': p.dateOfBirth,
            'Created At': p.createdAt
          }));
          filename = `patients-query-${Date.now()}.csv`;
          break;

        case 'images':
          const imageParams = {
            imageType: req.query.imageType,
            startDate: req.query.startDate,
            endDate: req.query.endDate,
            limit: 10000
          };
          const imageResult = await queryService.searchImagesByType(imageParams, req.user);
          data = imageResult.images.map(img => ({
            'Image ID': img.imageId,
            'Patient ID': img.patientId?.userId || img.patientId,
            'Image Type': img.imageType,
            'Body Part': img.bodyPart,
            'Status': img.status,
            'Upload Date': img.uploadTimestamp
          }));
          filename = `images-query-${Date.now()}.csv`;
          break;

        case 'condition-stats':
          const conditionResult = await queryService.getPatientCountsByCondition(
            { startDate: req.query.startDate, endDate: req.query.endDate },
            req.user
          );
          data = conditionResult.statistics.map(stat => ({
            'Condition': stat.condition,
            'Patient Count': stat.patientCount,
            'Total Occurrences': stat.totalOccurrences
          }));
          filename = `condition-statistics-${Date.now()}.csv`;
          break;

        case 'time-period-stats':
          const periodResult = await queryService.getPatientCountsByTimePeriod(
            { startDate: req.query.startDate, endDate: req.query.endDate },
            req.query.periodType || 'monthly',
            req.user
          );
          data = periodResult.statistics.map(stat => ({
            'Period': stat.period,
            'Patient Count': stat.patientCount
          }));
          filename = `time-period-statistics-${Date.now()}.csv`;
          break;

        default:
          throw new BadRequestError('Invalid query type');
      }

      // Convert to CSV
      const csv = this.arrayToCSV(data);
      
      res.setHeader('Content-Type', 'text/csv');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.send(csv);
  });

  /**
   * Convert array of objects to CSV
   */
  arrayToCSV(data) {
    if (!data || data.length === 0) {
      return '';
    }

    const headers = Object.keys(data[0]);
    const escapeCSV = (value) => {
      if (value === null || value === undefined) {
        return '';
      }
      const stringValue = String(value);
      if (stringValue.includes(',') || stringValue.includes('"') || stringValue.includes('\n')) {
        return `"${stringValue.replace(/"/g, '""')}"`;
      }
      return stringValue;
    };

    const rows = [];
    rows.push(headers.map(h => escapeCSV(h)).join(','));
    
    data.forEach(item => {
      const row = headers.map(header => escapeCSV(item[header]));
      rows.push(row.join(','));
    });

    return rows.join('\n');
  }
}

module.exports = new QueryController();

