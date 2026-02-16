/**
 * Cost Category Definitions
 * Categorizes financial costs into imaging, diagnosis, and treatment expenses
 */

const CostCategory = {
  IMAGING: 'imaging',
  DIAGNOSIS: 'diagnosis',
  TREATMENT: 'treatment',
  CONSULTATION: 'consultation',
  OTHER: 'other'
};

/**
 * Map service types to cost categories
 */
const SERVICE_TYPE_TO_CATEGORY = {
  'Image Upload': CostCategory.IMAGING,
  'Image Review': CostCategory.IMAGING,
  'Diagnostic Report': CostCategory.DIAGNOSIS,
  'Consultation': CostCategory.CONSULTATION
};

/**
 * Get cost category for service type
 * @param {string} serviceType - Service type
 * @returns {string} Cost category
 */
function getCategoryForServiceType(serviceType) {
  return SERVICE_TYPE_TO_CATEGORY[serviceType] || CostCategory.OTHER;
}

/**
 * Get all cost categories
 * @returns {Array<string>} Array of category names
 */
function getAllCategories() {
  return Object.values(CostCategory);
}

/**
 * Get display name for category
 * @param {string} category - Category code
 * @returns {string} Display name
 */
function getCategoryDisplayName(category) {
  const names = {
    [CostCategory.IMAGING]: 'Imaging Costs',
    [CostCategory.DIAGNOSIS]: 'Diagnosis Fees',
    [CostCategory.TREATMENT]: 'Treatment Expenses',
    [CostCategory.CONSULTATION]: 'Consultation Fees',
    [CostCategory.OTHER]: 'Other Expenses'
  };
  return names[category] || category;
}

/**
 * Categorize financial records
 * @param {Array} records - Financial records
 * @returns {Object} Records grouped by category
 */
function categorizeRecords(records) {
  const categorized = {};
  
  getAllCategories().forEach(category => {
    categorized[category] = {
      records: [],
      total: 0,
      paid: 0,
      pending: 0,
      count: 0
    };
  });

  records.forEach(record => {
    const category = getCategoryForServiceType(record.serviceType);
    categorized[category].records.push(record);
    categorized[category].total += record.amount || 0;
    categorized[category].count += 1;
    
    if (record.paymentStatus === 'paid') {
      categorized[category].paid += record.amount || 0;
    } else {
      categorized[category].pending += record.amount || 0;
    }
  });

  return categorized;
}

module.exports = {
  CostCategory,
  getCategoryForServiceType,
  getAllCategories,
  getCategoryDisplayName,
  categorizeRecords
};

