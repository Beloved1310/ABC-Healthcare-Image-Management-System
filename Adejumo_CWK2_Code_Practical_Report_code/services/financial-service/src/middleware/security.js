const rateLimit = require('express-rate-limit');

// Rate limiter configuration
// IMPORTANT: app.set('trust proxy', true) MUST be set in index.js BEFORE these are used
// This allows express-rate-limit to correctly identify client IPs from X-Forwarded-For headers
// When behind a gateway/proxy, Express needs to trust the proxy to use X-Forwarded-For

const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  message: {
    message: 'Too many requests from this IP, please try again later',
    retryAfter: '15 minutes'
  },
  standardHeaders: true,
  legacyHeaders: false,
  // Custom keyGenerator - req.ip will be set correctly when trust proxy is enabled
  keyGenerator: (req) => {
    // When trust proxy is true, req.ip uses X-Forwarded-For
    // When false, req.ip uses req.connection.remoteAddress
    return req.ip || req.socket?.remoteAddress || req.connection?.remoteAddress || 'unknown';
  }
});

const corsOptions = {
  origin: function (origin, callback) {
    const allowedOrigins = process.env.ALLOWED_ORIGINS 
      ? process.env.ALLOWED_ORIGINS.split(',')
      : ['http://localhost:3000', 'http://localhost:80'];
    
    if (!origin || allowedOrigins.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true
};

const sensitiveLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 50,
  message: {
    message: 'Too many sensitive requests from this IP, please try again later',
    retryAfter: '15 minutes'
  },
  standardHeaders: true,
  legacyHeaders: false,
  // Custom keyGenerator - req.ip will be set correctly when trust proxy is enabled
  keyGenerator: (req) => {
    // When trust proxy is true, req.ip uses X-Forwarded-For
    // When false, req.ip uses req.connection.remoteAddress
    return req.ip || req.socket?.remoteAddress || req.connection?.remoteAddress || 'unknown';
  }
});

const securityHeaders = (req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  next();
};

module.exports = {
  generalLimiter,
  sensitiveLimiter,
  corsOptions,
  securityHeaders
};
