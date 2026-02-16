/**
 * Service Registry for Service Discovery
 * Maintains a registry of available microservices
 */
const logger = require('@ims/shared').utils.logger;

class ServiceRegistry {
  constructor() {
    this.services = new Map();
    this.healthChecks = new Map();
  }

  /**
   * Register a service
   */
  register(serviceName, baseURL, healthCheckPath = '/health') {
    this.services.set(serviceName, {
      baseURL,
      healthCheckPath,
      status: 'unknown',
      lastChecked: null
    });
    logger.info(`Service registered: ${serviceName} at ${baseURL}`);
  }

  /**
   * Get service URL
   */
  getServiceURL(serviceName) {
    const service = this.services.get(serviceName);
    if (!service) {
      throw new Error(`Service ${serviceName} not found in registry`);
    }
    return service.baseURL;
  }

  /**
   * Get default port for a service (used as fallback)
   */
  getDefaultPort(serviceName) {
    const ports = {
      auth: 5001,
      patient: 5002,
      image: 5003,
      diagnostic: 5004,
      financial: 5005,
      workflow: 5006,
      query: 5007,
      audit: 5008
    };
    return ports[serviceName] || 5000;
  }

  /**
   * Get all registered services
   */
  getAllServices() {
    return Array.from(this.services.entries()).map(([name, config]) => ({
      name,
      ...config
    }));
  }

  /**
   * Update service status
   */
  updateServiceStatus(serviceName, status) {
    const service = this.services.get(serviceName);
    if (service) {
      service.status = status;
      service.lastChecked = new Date();
    }
  }

  /**
   * Check if service is available
   */
  isServiceAvailable(serviceName) {
    const service = this.services.get(serviceName);
    return service && service.status === 'healthy';
  }
}

// Singleton instance
const serviceRegistry = new ServiceRegistry();

// Determine service hostname based on environment
// If running in Docker, use service names; otherwise use localhost
const getServiceHost = (serviceName) => {
  // Check if we're running in Docker (Docker sets HOSTNAME env var)
  const isDocker = process.env.DOCKER_ENV === 'true' || process.env.HOSTNAME?.includes('gateway');
  
  // Check for explicit service URL override
  const envVar = `${serviceName.toUpperCase().replace(/-/g, '_')}_SERVICE_URL`;
  if (process.env[envVar]) {
    return process.env[envVar];
  }
  
  // Use localhost for local development, service name for Docker
  const host = isDocker ? serviceName : 'localhost';
  const port = getServicePort(serviceName);
  return `http://${host}:${port}`;
};

// Get service port by name
const getServicePort = (serviceName) => {
  const ports = {
    auth: 5001,
    patient: 5002,
    image: 5003,
    diagnostic: 5004,
    financial: 5005,
    workflow: 5006,
    query: 5007,
    audit: 5008
  };
  return ports[serviceName] || 5000;
};

// Initialize with default services
const services = {
  auth: getServiceHost('auth'),
  patient: getServiceHost('patient'),
  image: getServiceHost('image'),
  diagnostic: getServiceHost('diagnostic'),
  financial: getServiceHost('financial'),
  workflow: getServiceHost('workflow'),
  query: getServiceHost('query'),
  audit: getServiceHost('audit')
};

Object.entries(services).forEach(([name, url]) => {
  serviceRegistry.register(name, url);
});

module.exports = serviceRegistry;

