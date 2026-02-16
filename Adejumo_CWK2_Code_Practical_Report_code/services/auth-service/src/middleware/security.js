const rateLimit = require('express-rate-limit');

const generalLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  message: {
    message: 'Too many requests from this IP, please try again later',
    retryAfter: '15 minutes'
  },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    return req.ip || req.socket?.remoteAddress || req.connection?.remoteAddress || 'unknown';
  }
});

const isDevelopment = process.env.NODE_ENV === 'development' || !process.env.NODE_ENV;
const authMaxRequests = isDevelopment ? 1000 : 20;
const authWindowMs = isDevelopment ? 15 * 60 * 1000 : 15 * 60 * 1000;

const authLimiter = rateLimit({
  windowMs: authWindowMs,
  max: authMaxRequests,
  message: {
    message: 'Too many authentication attempts, please try again later',
    retryAfter: '15 minutes'
  },
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    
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

const securityHeaders = (req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-XSS-Protection', '1; mode=block');
  next();
};

module.exports = {
  generalLimiter,
  authLimiter,
  corsOptions,
  securityHeaders
};

