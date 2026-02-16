/**
 * Authentication Service
 * Standalone microservice for authentication and authorization
 */
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const mongoose = require('mongoose');
const { generalLimiter, authLimiter, corsOptions, securityHeaders } = require('./middleware/security');
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler');
const authRoutes = require('./routes/auth');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5001;

// Trust proxy - Required when behind a reverse proxy/gateway
// This allows Express to correctly identify client IPs from X-Forwarded-For headers
app.set('trust proxy', true);

// Security middleware
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      scriptSrc: ["'self'"],
      imgSrc: ["'self'", "data:", "https:"],
    },
  },
  crossOriginEmbedderPolicy: false
}));
app.use(securityHeaders);
app.use(cors(corsOptions));

// Rate limiting
app.use('/api/', generalLimiter);
app.use('/api/auth/', authLimiter);

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// MongoDB connection
const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27018/ims_auth';
const mongooseOptions = {
  maxPoolSize: parseInt(process.env.DB_POOL_SIZE) || 10,
  minPoolSize: parseInt(process.env.DB_MIN_POOL_SIZE) || 2,
  serverSelectionTimeoutMS: 5000, // Timeout after 5s instead of 30s
  socketTimeoutMS: 45000,
  connectTimeoutMS: 10000
};

// Connect to MongoDB with retry logic
const connectWithRetry = () => {
  mongoose.connect(mongoUri, mongooseOptions)
    .then(() => {
      console.log(`Auth Service: Connected to MongoDB at ${mongoUri}`);
    })
    .catch(err => {
      console.error('Auth Service: Failed to connect to MongoDB:', err.message);
      console.error(`Auth Service: Attempting to connect to: ${mongoUri}`);
      console.error('Auth Service: Make sure MongoDB is running. For Docker: ./start-mongodb-only.sh');
      console.error('Auth Service: Retrying connection in 5 seconds...');
      setTimeout(connectWithRetry, 5000);
    });
};

// Handle MongoDB connection events
mongoose.connection.on('disconnected', () => {
  console.warn('Auth Service: MongoDB disconnected. Attempting to reconnect...');
});

mongoose.connection.on('error', (err) => {
  console.error('Auth Service: MongoDB connection error:', err.message);
});

// Start connection
connectWithRetry();

// Routes
app.use('/api/auth', authRoutes);

// Health check
app.get('/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    service: 'auth-service',
    timestamp: new Date().toISOString()
  });
});

// Error handling
app.use(notFoundHandler);
app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`Auth Service running on port ${PORT}`);
});

