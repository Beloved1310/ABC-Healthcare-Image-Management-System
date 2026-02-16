/**
 * API Gateway
 * Routes requests to appropriate microservices
 */
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { createProxyMiddleware } = require('http-proxy-middleware');
const serviceRegistry = require('./serviceRegistry');
const logger = require('@ims/shared').utils.logger;
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 4000;

// Security middleware
app.use(helmet());
app.use(cors({
  origin: process.env.CLIENT_URL || 'http://localhost:3000',
  credentials: true
}));

// Body parsing 
// - Note: Don't parse body for proxied routes
// http-proxy-middleware needs the raw stream to forward the body
// Only parse for non-proxy routes like /health, /api/services
app.use((req, res, next) => {
  // Skip body parsing for routes that will be proxied
  // The proxy middleware will handle forwarding the raw body
  if (req.path.startsWith('/api/auth') || 
      req.path.startsWith('/api/patients') ||
      req.path.startsWith('/api/images') ||
      req.path.startsWith('/api/diagnostics') ||
      req.path.startsWith('/api/financial') ||
      req.path.startsWith('/api/workflow') ||
      req.path.startsWith('/api/query') ||
      req.path.startsWith('/api/reports') ||
      req.path.startsWith('/api/audit')) {
    return next(); // Skip body parsing, let proxy handle it
  }
  // Parse body for non-proxy routes
  express.json({ limit: '10mb' })(req, res, next);
});

// Request logging
app.use((req, res, next) => {
  logger.info(`${req.method} ${req.path}`, {
    ip: req.ip,
    userAgent: req.get('user-agent')
  });
  next();
});

// Health check
app.get('/health', (req, res) => {
  const services = serviceRegistry.getAllServices();
  res.json({
    status: 'OK',
    gateway: 'operational',
    services: services.map(s => ({
      name: s.name,
      status: s.status,
      lastChecked: s.lastChecked
    }))
  });
});

// Service discovery endpoint
app.get('/api/services', (req, res) => {
  res.json({
    services: serviceRegistry.getAllServices()
  });
});

// Proxy middleware factory
const createServiceProxy = (serviceName, pathRewrite = {}) => {
  // Get service URL first to validate it exists
  let serviceURL;
  try {
    serviceURL = serviceRegistry.getServiceURL(serviceName);
    if (!serviceURL) {
      logger.warn(`Service ${serviceName} not found in registry, using default URL`);
      serviceURL = `http://localhost:${serviceRegistry.getDefaultPort(serviceName) || 5000}`;
    }
  } catch (err) {
    // Create proper Error object for logger
    const urlError = new Error(`Failed to get service URL for ${serviceName}`);
    urlError.name = 'ServiceURLError';
    urlError.code = err.code;
    if (err.stack) urlError.stack = err.stack;
    else Error.captureStackTrace(urlError);
    logger.error(urlError, { service: serviceName, originalError: err.message });
    serviceURL = `http://localhost:${serviceRegistry.getDefaultPort(serviceName) || 5000}`;
  }

  // Create a logProvider that properly binds logger methods
  const createLogProvider = () => {
    return {
      log: (...args) => logger.debug(...args),
      debug: (...args) => logger.debug(...args),
      info: (message, ...args) => {
        // logger.info expects (message, metadata), but http-proxy-middleware may call it differently
        if (typeof message === 'string') {
          logger.info(message, args[0] || {});
        } else {
          logger.info('Proxy log', { data: message, ...args });
        }
      },
      warn: (message, ...args) => {
        if (typeof message === 'string') {
          logger.warn(message, args[0] || {});
        } else {
          logger.warn('Proxy warning', { data: message, ...args });
        }
      },
      error: (message, ...args) => {
        try {
          let error;
          if (message instanceof Error) {
            error = message;
          } else if (typeof message === 'string') {
            error = new Error(message);
          } else if (message && typeof message === 'object') {
            error = new Error(message.message || message.toString() || 'Proxy error');
            if (message.code) error.code = message.code;
            if (message.stack) error.stack = message.stack;
          } else if (message === null || message === undefined) {
            error = new Error('Proxy error: null or undefined');
          } else {
            error = new Error(String(message) || 'Proxy error');
          }
          
          // Ensure error has required properties for logger
          if (!error.message) error.message = 'Unknown proxy error';
          if (!error.name) error.name = error.constructor.name || 'Error';
          if (!error.stack) {
            Error.captureStackTrace(error);
          }
          
          // Extract context from args
          const context = args[0] || {};
          
          logger.error(error, context);
        } catch (logError) {
          // Fallback if error logging itself fails
          console.error('[CRITICAL] Failed to log proxy error:', logError);
          console.error('[CRITICAL] Original error:', message);
        }
      }
    };
  };

  try {
    return createProxyMiddleware({
      target: serviceURL,
      changeOrigin: true,
      pathRewrite: pathRewrite,
      timeout: 30000, // 30 second timeout
      proxyTimeout: 30000, // 30 second proxy timeout
      logLevel: process.env.NODE_ENV === 'development' ? 'debug' : 'warn',
      logProvider: createLogProvider,
    onProxyReq: (proxyReq, req, res) => {
      logger.debug(`Proxying to ${serviceName}: ${req.method} ${req.path}`, {
        target: serviceURL,
        originalUrl: req.originalUrl
      });
      
      // Forward original headers - CRITICAL: Forward Authorization header
      if (req.headers.authorization) {
        proxyReq.setHeader('Authorization', req.headers.authorization);
      }
      proxyReq.setHeader('X-Forwarded-For', req.ip);
      proxyReq.setHeader('X-Forwarded-Proto', req.protocol);
      proxyReq.setHeader('X-Original-URL', req.originalUrl);
      
      // Set timeout on the proxy request
      proxyReq.setTimeout(30000, () => {
        if (!res.headersSent) {
          logger.warn(`Proxy request timeout for ${serviceName}`, {
            service: serviceName,
            path: req.path,
            method: req.method
          });
          res.status(504).json({
            success: false,
            error: {
              message: `Service ${serviceName} request timeout`,
              service: serviceName,
              code: 'GATEWAY_TIMEOUT'
            }
          });
        }
      });
    },
    onProxyRes: (proxyRes, req, res) => {
      logger.debug(`Proxy response from ${serviceName}: ${proxyRes.statusCode} ${req.path}`);
    },
    onProxyReqError: (err, req, res) => {
      // Normalize error to ensure it's a proper Error instance
      let error;
      if (err instanceof Error) {
        error = err;
      } else if (err && typeof err === 'object') {
        error = new Error(err.message || err.toString() || 'Unknown proxy request error');
        if (err.code) error.code = err.code;
      } else {
        error = new Error(String(err) || 'Unknown proxy request error');
      }

      logger.error(error, {
        service: serviceName,
        path: req.path,
        code: error.code
      });
      
      if (!res.headersSent) {
        res.status(502).json({
          success: false,
          error: {
            message: `Bad gateway: Failed to forward request to ${serviceName}`,
            service: serviceName,
            code: 'BAD_GATEWAY'
          }
        });
      }
    },
    onError: (err, req, res) => {
      // Normalize error to ensure it's a proper Error instance
      let error;
      if (err instanceof Error) {
        error = err;
      } else if (err && typeof err === 'object') {
        error = new Error(err.message || err.toString() || 'Unknown proxy error');
        if (err.code) error.code = err.code;
        if (err.stack) error.stack = err.stack;
      } else {
        error = new Error(String(err) || 'Unknown proxy error');
      }

      // Check if this is a connection error (client disconnected or service unavailable)
      const isConnectionError = error.code === 'ECONNRESET' || 
                                error.code === 'ECONNREFUSED' ||
                                error.code === 'ETIMEDOUT' ||
                                error.message === 'socket hang up' ||
                                error.message?.includes('ECONNRESET');

      // If connection error and response already started, just end it
      if (isConnectionError && res.headersSent) {
        return res.end();
      }

      // If connection error and response not started, send appropriate error
      if (isConnectionError) {
        // Log connection errors at warn level (service might be down or client disconnected)
        logger.warn(`Service ${serviceName} connection error`, {
          service: serviceName,
          path: req.path,
          code: error.code,
          message: error.message
        });
        
        if (!res.headersSent) {
          res.status(503).json({
            success: false,
            error: {
              message: `Service ${serviceName} is unavailable or connection was reset`,
              service: serviceName,
              code: 'SERVICE_UNAVAILABLE'
            }
          });
        }
        return;
      }

      // For other errors, log as error with proper error object
      logger.error(error, { service: serviceName, path: req.path });
      
      if (!res.headersSent) {
        res.status(503).json({
          success: false,
          error: {
            message: `Service ${serviceName} is unavailable`,
            service: serviceName
          }
        });
      }
    }
  });
  } catch (proxyError) {
    // If proxy creation fails, return a middleware that handles errors gracefully
    logger.error(`Failed to create proxy for ${serviceName}`, {
      service: serviceName,
      error: proxyError.message,
      stack: proxyError.stack
    });
    
    return (req, res, next) => {
      logger.warn(`Proxy for ${serviceName} is not available`, {
        service: serviceName,
        path: req.path
      });
      res.status(503).json({
        success: false,
        error: {
          message: `Service ${serviceName} proxy is not available`,
          service: serviceName,
          code: 'PROXY_UNAVAILABLE'
        }
      });
    };
  }
};

// Route definitions
app.use('/api/auth', createServiceProxy('auth', { '^/api/auth': '/api/auth' }));
app.use('/api/patients', createServiceProxy('patient', { '^/api/patients': '/api/patients' }));
app.use('/api/images', createServiceProxy('image', { '^/api/images': '/api/images' }));
app.use('/api/diagnostics', createServiceProxy('diagnostic', { '^/api/diagnostics': '/api/diagnostics' }));
app.use('/api/financial', createServiceProxy('financial', { '^/api/financial': '/api/financial' }));
app.use('/api/workflow', createServiceProxy('workflow', { '^/api/workflow': '/api/workflow' }));
app.use('/api/query', createServiceProxy('query', { '^/api/query': '/api/query' }));
app.use('/api/reports', createServiceProxy('query', { '^/api/reports': '/api/reports' }));
app.use('/api/audit', createServiceProxy('audit', { '^/api/audit': '/api/audit' }));

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: {
      message: `Route ${req.method} ${req.path} not found`,
      path: req.path
    }
  });
});

// Error handler
app.use((err, req, res, next) => {
  // Normalize error to ensure it's a proper Error instance with all required properties
  let error;
  if (err instanceof Error) {
    error = err;
  } else if (err && typeof err === 'object') {
    error = new Error(err.message || err.toString() || 'Unknown error');
    if (err.statusCode) error.statusCode = err.statusCode;
    if (err.code) error.code = err.code;
    if (err.stack) error.stack = err.stack;
  } else {
    error = new Error(String(err) || 'Unknown error');
  }

  // Ensure error has required properties for logger
  if (!error.message) error.message = 'Unknown error';
  if (!error.name) error.name = error.constructor.name || 'Error';
  if (!error.stack) {
    Error.captureStackTrace(error);
  }

  logger.error(error, { path: req.path, method: req.method });
  
  const statusCode = err?.statusCode || error.statusCode || 500;
  res.status(statusCode).json({
    success: false,
    error: {
      message: error.message || 'Internal server error',
      ...(process.env.NODE_ENV === 'development' && { stack: error.stack })
    }
  });
});

const server = app.listen(PORT, () => {
  logger.info(`API Gateway running on port ${PORT}`);
  logger.info('Registered services:', serviceRegistry.getAllServices().map(s => s.name));
});

server.on('error', (err) => {
  // Normalize error
  let error = err instanceof Error ? err : new Error(String(err) || 'Unknown server error');
  if (!error.name) error.name = 'ServerError';
  if (!error.stack) Error.captureStackTrace(error);

  if (err.code === 'EADDRINUSE') {
    // Create proper Error objects for logger
    const portError = new Error(`Port ${PORT} is already in use. Please stop the process using this port or use a different port.`);
    portError.name = 'PortInUseError';
    portError.code = 'EADDRINUSE';
    Error.captureStackTrace(portError);
    logger.error(portError, { port: PORT });
    
    const killCommandError = new Error(`To find and kill the process: lsof -ti:${PORT} | xargs kill -9`);
    killCommandError.name = 'KillCommandInfo';
    logger.error(killCommandError, { port: PORT, command: `lsof -ti:${PORT} | xargs kill -9` });
    
    process.exit(1);
  } else {
    logger.error(error, { context: 'server_error', code: err.code });
    process.exit(1);
  }
});

// Handle unhandled promise rejections
process.on('unhandledRejection', (reason, promise) => {
  // Normalize error
  let error;
  if (reason instanceof Error) {
    error = reason;
  } else if (reason && typeof reason === 'object') {
    error = new Error(reason.message || reason.toString() || 'Unhandled promise rejection');
    if (reason.code) error.code = reason.code;
    if (reason.stack) error.stack = reason.stack;
  } else {
    error = new Error(String(reason) || 'Unhandled promise rejection');
  }
  
  if (!error.name) error.name = 'UnhandledRejection';
  if (!error.stack) Error.captureStackTrace(error);
  
  logger.error(error, { 
    context: 'unhandled_rejection',
    promise: promise?.toString?.() || 'unknown'
  });
  
  if (process.env.NODE_ENV === 'development') {
    console.error('Unhandled Rejection at:', promise);
  }
});

// Handle uncaught exceptions
process.on('uncaughtException', (err) => {
  // Normalize error
  let error = err instanceof Error ? err : new Error(String(err) || 'Uncaught exception');
  if (!error.name) error.name = 'UncaughtException';
  if (!error.stack) Error.captureStackTrace(error);
  
  logger.error(error, { context: 'uncaught_exception' });
  
  // For uncaught exceptions, we should exit gracefully
  // Give time for logs to be written
  setTimeout(() => {
    process.exit(1);
  }, 1000);
});

