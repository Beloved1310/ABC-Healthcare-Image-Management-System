const { validationResult } = require('express-validator');
const { authenticationService } = require("../services");
const { asyncHandler } = require("../middleware/errorHandler");
const { handleValidationErrors } = require('../middleware/validation');

class AuthController {
  /**
   * Register a new user
   */
  register = asyncHandler(async (req, res) => {
    const requestInfo = {
      ip: req.ip,
      userAgent: req.get('user-agent')
    };

    const result = await authenticationService.register(req.body, requestInfo);
    res.status(201).json({
      success: true,
      data: result
    });
  })

  /**
   * Login user
   */
  login = asyncHandler(async (req, res) => {
    const { email, password } = req.body;
    const requestInfo = {
      ip: req.ip,
      userAgent: req.get('user-agent')
    };

    const result = await authenticationService.login(email, password, requestInfo);
    res.json({
      success: true,
      data: result
    });
  })

  /**
   * Get current user
   */
  getCurrentUser = asyncHandler(async (req, res) => {
    const user = await authenticationService.getCurrentUser(req.user);
    res.json({
      success: true,
      data: { user }
    });
  })

  /**
   * Get user by ID (for inter-service queries)
   * @access  Private (Service-to-Service or Admin or Own Profile)
   */
  getUserById = asyncHandler(async (req, res) => {
    const user = await authenticationService.getUserById(req.params.id, req.user);
    res.json({
      success: true,
      data: { user }
    });
  })

  /**
   * Get users by role (for inter-service queries)
   * @access  Private (Service-to-Service or Admin)
   */
  getUsersByRole = asyncHandler(async (req, res) => {
    const { role } = req.params;
    
    // Handle isActive - can be string 'true'/'false' or boolean from query params
    let isActive = undefined;
    if (req.query.isActive !== undefined) {
      const isActiveValue = req.query.isActive;
      if (typeof isActiveValue === 'string') {
        isActive = isActiveValue === 'true' || isActiveValue === '1';
      } else {
        isActive = Boolean(isActiveValue);
      }
    }
    
    const filters = {
      isActive: isActive,
      search: req.query.search
    };
    
    // Parse sort parameter - it comes as a string from query params
    // Format: "-createdAt" (descending) or "createdAt" (ascending)
    let sort = { createdAt: -1 }; // Default sort
    if (req.query.sort) {
      const sortStr = req.query.sort.toString();
      if (sortStr.startsWith('-')) {
        // Descending order
        const field = sortStr.substring(1);
        sort = { [field]: -1 };
      } else {
        // Ascending order
        sort = { [sortStr]: 1 };
      }
    }
    
    const options = {
      limit: parseInt(req.query.limit) || 10,
      skip: parseInt(req.query.skip) || 0,
      page: parseInt(req.query.page) || 1,
      sort: sort
    };

    console.log(`[AuthController] getUsersByRole - role: ${role}, filters:`, filters, 'options:', options);
    const result = await authenticationService.getUsersByRole(role, filters, options);
    console.log(`[AuthController] getUsersByRole - found ${result.users?.length || 0} users for role ${role}`);
    res.json({
      success: true,
      data: result
    });
  })
}

module.exports = new AuthController();

