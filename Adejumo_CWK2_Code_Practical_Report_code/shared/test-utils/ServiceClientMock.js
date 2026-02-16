/**
 * ServiceClient Mock for Testing
 * Provides mock implementation of ServiceClient for unit tests
 */

class ServiceClientMock {
  constructor(serviceName) {
    this.serviceName = serviceName;
    this.requests = [];
    this.responses = new Map(); // Map of URL patterns to responses
    this.defaultResponse = { data: { success: true, data: {} } };
  }

  /**
   * Set a mock response for a specific URL pattern
   * @param {string} urlPattern - URL pattern to match (supports wildcards)
   * @param {Object} response - Mock response object
   * @param {string} method - HTTP method (get, post, put, delete)
   */
  mockResponse(urlPattern, response, method = 'get') {
    const key = `${method.toUpperCase()}:${urlPattern}`;
    this.responses.set(key, response);
    return this;
  }

  /**
   * Set default response for unmatched requests
   * @param {Object} response - Default response
   */
  setDefaultResponse(response) {
    this.defaultResponse = response;
    return this;
  }

  /**
   * Clear all mocked responses
   */
  clearMocks() {
    this.responses.clear();
    this.requests = [];
    this.defaultResponse = { data: { success: true, data: {} } };
  }

  /**
   * Get all requests made to this client
   */
  getRequests() {
    return this.requests;
  }

  /**
   * Find a request by URL pattern
   */
  findRequest(urlPattern, method = 'get') {
    return this.requests.find(req => 
      req.url.includes(urlPattern) && req.method.toLowerCase() === method.toLowerCase()
    );
  }

  /**
   * Mock HTTP methods
   */
  async get(url, config = {}) {
    return this._makeRequest('get', url, null, config);
  }

  async post(url, data, config = {}) {
    return this._makeRequest('post', url, data, config);
  }

  async put(url, data, config = {}) {
    return this._makeRequest('put', url, data, config);
  }

  async delete(url, config = {}) {
    return this._makeRequest('delete', url, null, config);
  }

  async patch(url, data, config = {}) {
    return this._makeRequest('patch', url, data, config);
  }

  /**
   * Internal method to handle requests
   */
  async _makeRequest(method, url, data, config) {
    // Record the request
    this.requests.push({
      method: method.toUpperCase(),
      url,
      data,
      headers: config.headers || {},
      timestamp: new Date()
    });

    // Find matching response
    const key = `${method.toUpperCase()}:${url}`;
    let response = this.responses.get(key);

    // Try to find by pattern match
    if (!response) {
      for (const [patternKey, patternResponse] of this.responses.entries()) {
        const [patternMethod, patternUrl] = patternKey.split(':');
        if (patternMethod === method.toUpperCase() && url.includes(patternUrl)) {
          response = patternResponse;
          break;
        }
      }
    }

    // Use default if no match
    if (!response) {
      response = this.defaultResponse;
    }

    // Handle error responses - convert to proper error types like real ServiceClient
    if (response.error) {
      const { NotFoundError, ValidationError, UnauthorizedError, ForbiddenError, AppError } = require('../errors');
      const status = response.error.status || 500;
      const errorMessage = response.error.message || 'Service error';
      const errorCode = response.error.errorCode || 'SERVICE_ERROR';
      
      // Map status codes to error types (matching ServiceClient.handleError behavior)
      if (status === 404 || errorCode === 'NOT_FOUND') {
        // Extract resource type from error message or use default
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
        throw new ValidationError(errorMessage, response.error.details);
      }
      
      // For other errors, create AppError
      const error = new AppError(errorMessage, status, errorCode);
      error.response = {
        status,
        data: response.error.data || {}
      };
      error.statusCode = status;
      throw error;
    }

    
    if (response && typeof response === 'object' && 'data' in response) {
      return response.data;
    }
    return response;
  }

  /**
   * Set authorization token (for compatibility)
   */
  setAuthToken(token) {
    this.authToken = token;
    return this;
  }
}

/**
 * Create a mock ServiceClient factory
 */
function createServiceClientMock(serviceName) {
  return new ServiceClientMock(serviceName);
}

/**
 * Create multiple ServiceClient mocks
 */
function createServiceClientMocks(services) {
  const mocks = {};
  services.forEach(serviceName => {
    mocks[serviceName] = createServiceClientMock(serviceName);
  });
  return mocks;
}

module.exports = {
  ServiceClientMock,
  createServiceClientMock,
  createServiceClientMocks
};

