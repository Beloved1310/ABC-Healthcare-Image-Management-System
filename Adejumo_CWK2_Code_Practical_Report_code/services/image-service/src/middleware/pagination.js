/**
 * Pagination Middleware
 * Extracts pagination parameters from query string and adds to request
 * Supports both 'page' and 'skip' parameters for SOA compatibility
 */
const pagination = (req, res, next) => {
  const limit = parseInt(req.query.limit) || 10;
  let page, skip;

  // Support both 'page' (for direct API calls) and 'skip' (for service-to-service calls)
  if (req.query.skip !== undefined) {
    // If skip is provided, calculate page from skip and limit
    skip = parseInt(req.query.skip) || 0;
    page = Math.floor(skip / limit) + 1;
  } else if (req.query.page !== undefined) {
    // If page is provided, calculate skip from page and limit
    page = parseInt(req.query.page) || 1;
    skip = (page - 1) * limit;
  } else {
    // Default to page 1
    page = 1;
    skip = 0;
  }

  // Validate pagination parameters
  if (page < 1) {
    return res.status(400).json({ 
      message: 'Page number must be greater than 0',
      errors: [{ field: 'page', message: 'Page number must be greater than 0' }]
    });
  }

  if (limit < 1 || limit > 100) {
    return res.status(400).json({ 
      message: 'Limit must be between 1 and 100',
      errors: [{ field: 'limit', message: 'Limit must be between 1 and 100' }]
    });
  }

  if (skip < 0) {
    return res.status(400).json({ 
      message: 'Skip must be greater than or equal to 0',
      errors: [{ field: 'skip', message: 'Skip must be greater than or equal to 0' }]
    });
  }

  req.pagination = {
    page,
    limit,
    skip
  };

  next();
};

/**
 * Format paginated response
 * @param {Object} data - Response data
 * @param {Object} pagination - Pagination info
 * @returns {Object} Formatted response
 */
const formatPaginatedResponse = (data, pagination, total) => {
  const totalPages = Math.ceil(total / pagination.limit);
  
  return {
    data,
    pagination: {
      page: pagination.page,
      limit: pagination.limit,
      total,
      totalPages,
      hasNextPage: pagination.page < totalPages,
      hasPrevPage: pagination.page > 1
    }
  };
};

module.exports = {
  pagination,
  formatPaginatedResponse
};

