/**
 * Service Client for Inter-Service Communication
 * Handles HTTP communication between microservices
 */
const axios = require('axios');
const logger = require('../utils/logger');
const { AppError } = require('../errors');
//  avoid circular dependency
const NotFoundError = require('../errors/NotFoundError');
const ValidationError = require('../errors/ValidationError');
const UnauthorizedError = require('../errors/UnauthorizedError');
const ForbiddenError = require('../errors/ForbiddenError');

class ServiceClient {
  constructor(serviceName, baseURL, timeout = 5000) {
    this.serviceName = serviceName;
    this.baseURL = baseURL;
    
    // Get service token for inter-service authentication
    const serviceToken = process.env.SERVICE_TOKEN || 'ims-service-token-secret-change-in-production';
    
    this.client = axios.create({
      baseURL,
      timeout,
      headers: {
        'Content-Type': 'application/json',
        // Add service token for inter-service authentication
        'X-Service-Token': serviceToken
      }
    });

    // Request interceptor
    this.client.interceptors.request.use(
      (config) => {
        logger.debug(`[${serviceName}] Request: ${config.method.toUpperCase()} ${config.url}`);
        return config;
      },
      (error) => {
        logger.error(error, { service: serviceName, operation: 'request' });
        return Promise.reject(error);
      }
    );

    // Response interceptor
    this.client.interceptors.response.use(
      (response) => {
        logger.debug(`[${serviceName}] Response: ${response.status} ${response.config.url}`);
        return response;
      },
      (error) => {
        if (error.response) {
          // Service responded with error
          logger.warn(`[${serviceName}] Error response: ${error.response.status} ${error.config.url}`, {
            status: error.response.status,
            data: error.response.data
          });
        } else if (error.request) {
          // Request made but no response - service unavailable
          // Log at warn level (not error) since service unavailability is often expected
          // Some services like audit are non-critical and their unavailability shouldn't be logged as errors
          logger.warn(`Service ${serviceName} unavailable`, {
            service: serviceName,
            url: error.config?.url,
            operation: 'request'
          });
          throw new AppError(
            `Service ${serviceName} is unavailable`,
            503,
            'SERVICE_UNAVAILABLE'
          );
        } else {
          // Error setting up request
          logger.error(error, { service: serviceName, operation: 'setup' });
        }
        return Promise.reject(error);
      }
    );
  }

  /**
   * Set authorization token for requests
   */
  setAuthToken(token) {
    this.client.defaults.headers.common['Authorization'] = `Bearer ${token}`;
  }

  /**
   * Make GET request
   */
  async get(url, config = {}) {
    try {
      // Merge headers properly - axios config.headers takes precedence over default headers
      const requestConfig = {
        ...config,
        headers: {
          ...this.client.defaults.headers.common,
          ...this.client.defaults.headers,
          ...(config.headers || {})
        }
      };
      
      const response = await this.client.get(url, requestConfig);
      return response.data;
    } catch (error) {
      this.handleError(error);
    }
  }

  /**
   * Make POST request
   */
  async post(url, data, config = {}) {
    try {
      // Merge headers, axios config.headers takes precedence over default headers
      const requestConfig = {
        ...config,
        headers: {
          ...this.client.defaults.headers.common,
          ...this.client.defaults.headers,
          ...(config.headers || {})
        }
      };
      
      const response = await this.client.post(url, data, requestConfig);
      return response.data;
    } catch (error) {
      this.handleError(error);
    }
  }

  /**
   * Make PUT request
   */
  async put(url, data, config = {}) {
    try {
      const response = await this.client.put(url, data, config);
      return response.data;
    } catch (error) {
      this.handleError(error);
    }
  }

  /**
   * Make PATCH request
   */
  async patch(url, data, config = {}) {
    try {
      const response = await this.client.patch(url, data, config);
      return response.data;
    } catch (error) {
      this.handleError(error);
    }
  }

  /**
   * Make DELETE request
   */
  async delete(url, config = {}) {
    try {
      const response = await this.client.delete(url, config);
      return response.data;
    } catch (error) {
      this.handleError(error);
    }
  }

  /**
   * Handle service errors
   */
  handleError(error) {
    if (error.response) {
      const { status, data } = error.response;
      const errorData = data?.error || data;
      const errorMessage = errorData?.message || data?.message || `Service ${this.serviceName} error`;
      const errorCode = errorData?.errorCode || data?.errorCode || 'SERVICE_ERROR';
      
      // Status codes and error codes to appropriate error types
      if (status === 404 || errorCode === 'NOT_FOUND') {
        const resourceMatch = errorMessage.match(/^(\w+)\s+(?:with identifier\s+)?['"]?([^'"]+)['"]?\s+not found/i);
        const resource = resourceMatch ? resourceMatch[1] : 'Resource';
        const identifier = resourceMatch ? resourceMatch[2] : 
                          errorMessage.match(/['"]([^'"]+)['"]/)?.[1] || 
                          'unknown';
        throw new NotFoundError(resource, identifier);
      }
      if (status === 401 || errorCode === 'UNAUTHORIZED') {
        throw new UnauthorizedError(errorMessage);
      }
      if (status === 403 || errorCode === 'FORBIDDEN') {
        throw new ForbiddenError(errorMessage);
      }
      if (status === 400 || errorCode === 'VALIDATION_ERROR') {
        throw new ValidationError(errorMessage, errorData?.details);
      }
      
      // For other errors, create AppError with proper status code
      const appError = new AppError(errorMessage, status, errorCode, true);
      throw appError;
    }
    throw error;
  }
}

module.exports = ServiceClient;

