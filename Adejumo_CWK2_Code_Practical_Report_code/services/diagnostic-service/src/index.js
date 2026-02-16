/**
 * diagnostic service Service
 * Standalone microservice
 */
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const mongoose = require('mongoose');
const { generalLimiter, corsOptions, securityHeaders } = require('./middleware/security');
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 5004;

// Trust proxy - Required when behind a reverse proxy/gateway
// This allows Express to correctly identify client IPs from X-Forwarded-For headers
app.set('trust proxy', true);

// Security middleware
app.use(helmet());
app.use(securityHeaders);
app.use(cors(corsOptions));

// Rate limiting
app.use('/api/', generalLimiter);

// Body parsing
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// MongoDB connection (if needed)
const mongoUri = process.env.MONGODB_URI;
if (mongoUri) {
  mongoose.connect(mongoUri, {
    maxPoolSize: parseInt(process.env.DB_POOL_SIZE) || 10,
    minPoolSize: parseInt(process.env.DB_MIN_POOL_SIZE) || 2
  }).then(() => {
    console.log('diagnostic-service: Connected to MongoDB');
  }).catch(err => {
    console.error('diagnostic-service: Failed to connect to MongoDB:', err);
    process.exit(1);
  });
}

const diagnosticRoutes = require("./routes/diagnostics");
app.use("/api/diagnostics", diagnosticRoutes);
// TODO: Add routes here

// Health check
app.get('/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    service: 'diagnostic-service',
    timestamp: new Date().toISOString()
  });
});

// Error handling
app.use(notFoundHandler);
app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`diagnostic-service running on port ${PORT}`);
});
