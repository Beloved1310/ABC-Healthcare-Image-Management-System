const mongoose = require('mongoose');

const auditLogSchema = new mongoose.Schema({
  auditId: {
    type: String,
    required: true,
    unique: true
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true
  },
  action: {
    type: String,
    required: true,
    enum: [
      'CREATE', 'READ', 'UPDATE', 'DELETE',
      'LOGIN', 'LOGOUT', 'UPLOAD', 'DOWNLOAD',
      'VIEW', 'MODIFY', 'EXPORT'
    ]
  },
  resourceType: {
    type: String,
    required: true,
    enum: ['User', 'MedicalImage', 'Diagnostic', 'FinancialRecord', 'System']
  },
  resourceId: {
    type: String,
    required: true
  },
  details: {
    type: String,
    trim: true
  },
  ipAddress: {
    type: String
  },
  userAgent: {
    type: String
  },
  timestamp: {
    type: Date,
    default: Date.now,
    required: true,
    index: true
  },
  status: {
    type: String,
    enum: ['success', 'failure', 'unauthorized'],
    default: 'success'
  }
}, {
  timestamps: false
});

// Generate unique audit ID before saving
auditLogSchema.pre('save', async function(next) {
  if (!this.auditId) {
    const crypto = require('crypto');
    this.auditId = 'AUD-' + crypto.randomBytes(6).toString('hex').toUpperCase();
  }
  next();
});

// Indexes for efficient querying
// Note: auditId index is automatically created by unique: true in field definition
auditLogSchema.index({ userId: 1, timestamp: -1 });
auditLogSchema.index({ resourceType: 1, resourceId: 1 });
auditLogSchema.index({ timestamp: -1 });
auditLogSchema.index({ action: 1, timestamp: -1 });
auditLogSchema.index({ status: 1, timestamp: -1 });
auditLogSchema.index({ userId: 1, action: 1, timestamp: -1 }); // Compound index for user activity queries

module.exports = mongoose.model('AuditLog', auditLogSchema);

