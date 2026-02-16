const { auditService } = require('../services');
const { asyncHandler } = require("../middleware/errorHandler");

class AuditController {
  /**
   * Get audit logs
   */
  getAuditLogs = asyncHandler(async (req, res) => {
    const filters = {};
    if (req.query.userId) filters.userId = req.query.userId;
    
    // Handle action filter - support comma-separated actions (e.g., "CREATE,UPDATE,DELETE")
    if (req.query.action) {
      const actions = String(req.query.action).split(',').map(a => a.trim().toUpperCase()).filter(a => a);
      if (actions.length > 1) {
        filters.action = { $in: actions };
      } else if (actions.length === 1) {
        filters.action = actions[0];
      }
    }
    
    // Handle resourceType filter
    if (req.query.resourceType) {
      const resourceType = String(req.query.resourceType).trim();
      if (resourceType !== 'System') {
        filters.resourceType = resourceType;
      } else {
        // If explicitly requesting System, allow it
        filters.resourceType = resourceType;
      }
    } else {
      // Exclude System resource type by default (unless explicitly requested)
      if (req.query.includeSystem !== 'true') {
        filters.resourceType = { $ne: 'System' };
      }
    }
    
    if (req.query.status) filters.status = req.query.status;
    
    if (req.query.startDate || req.query.endDate) {
      filters.timestamp = {};
      if (req.query.startDate) {
        filters.timestamp.$gte = new Date(req.query.startDate);
      }
      if (req.query.endDate) {
        filters.timestamp.$lte = new Date(req.query.endDate);
      }
    }

    const options = {
      limit: parseInt(req.query.limit) || 10,
      skip: parseInt(req.query.skip) || 0
    };

    // Get logs and total count in parallel
    const [logs, totalCount] = await Promise.all([
      auditService.getAuditLogs(filters, options),
      auditService.count(filters)
    ]);
    
    const page = Math.floor((options.skip || 0) / options.limit) + 1;
    const totalPages = Math.ceil((totalCount || 0) / options.limit);
    
    res.json({ 
      success: true,
      data: { 
        logs: logs || [], 
        count: logs?.length || 0,
        total: totalCount || 0,
        page,
        limit: options.limit,
        totalPages
      } 
    });
  });

  /**
   * Get user audit logs
   */
  getUserAuditLogs = asyncHandler(async (req, res) => {
    const options = {
      limit: parseInt(req.query.limit) || 10,
      skip: parseInt(req.query.skip) || 0
    };

    // Build filters for user logs - filter out system logs and routine READ operations
    const userId = req.params.userId;
    const filters = {};
    
    // Exclude System resource type by default
    filters.resourceType = { $ne: 'System' };
    
    if (req.query.action) {
      const actions = String(req.query.action).split(',').map(a => a.trim().toUpperCase()).filter(a => a);
      if (actions.length > 1) {
        filters.action = { $in: actions };
      } else if (actions.length === 1) {
        filters.action = actions[0];
      }
    } else {
      // exclude routine READ operations, only show meaningful actions
      filters.action = { $in: ['CREATE', 'UPDATE', 'DELETE', 'LOGIN', 'LOGOUT', 'UPLOAD', 'DOWNLOAD', 'MODIFY', 'EXPORT'] };
    }
    
    // Build complete filters with userId for counting
    const countFilters = { userId, ...filters };

    const [logs, totalCount] = await Promise.all([
      auditService.getUserAuditLogs(userId, req.user, { ...options, filters }),
      auditService.count(countFilters) // Count with userId and same filters
    ]);
    
    const page = Math.floor((options.skip || 0) / options.limit) + 1;
    const totalPages = Math.ceil((totalCount || 0) / options.limit);
    
    res.json({ 
      success: true,
      data: { 
        logs: logs || [], 
        count: logs?.length || 0,
        total: totalCount || 0,
        page,
        limit: options.limit,
        totalPages
      } 
    });
  });

  /**
   * Get resource audit logs
   */
  getResourceAuditLogs = asyncHandler(async (req, res) => {
    const logs = await auditService.getResourceAuditLogs(req.params.resourceType, req.params.resourceId);
    res.json({ 
      success: true,
      data: { logs, count: logs.length } 
    });
  });

  /**
   * Create audit log (internal service-to-service endpoint)
   */
  createAuditLog = asyncHandler(async (req, res) => {
    const auditData = req.body;
    const log = await auditService.createAuditLog(auditData);
    res.status(201).json({ 
      success: true,
      data: log 
    });
  });
}

module.exports = new AuditController();

