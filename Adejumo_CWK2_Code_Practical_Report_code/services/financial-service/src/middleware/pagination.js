/**
 * Pagination Middleware
 * Extracts pagination parameters from query string and adds to request
 */
const pagination = (req, res, next) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 10;
  const skip = (page - 1) * limit;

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

