/**
 * Role-Based Access Control (RBAC) Enums and Utilities
 * Defines all user roles and their permissions
 */

/**
 * User Roles Enum
 */
const Role = {
  PATIENT: 'patient',
  DOCTOR: 'doctor',
  RADIOLOGIST: 'radiologist',
  ADMIN: 'admin'
};

/**
 * All valid roles
 */
const ALL_ROLES = Object.values(Role);

/**
 * Medical staff roles (non-patient roles)
 */
const MEDICAL_STAFF_ROLES = [Role.DOCTOR, Role.RADIOLOGIST, Role.ADMIN];

/**
 * Admin-only roles
 */
const ADMIN_ROLES = [Role.ADMIN];

/**
 * Check if role is valid
 * @param {string} role - Role to validate
 * @returns {boolean} True if valid
 */
function isValidRole(role) {
  return ALL_ROLES.includes(role);
}

/**
 * Check if user is medical staff
 * @param {string} role - User role
 * @returns {boolean} True if medical staff
 */
function isMedicalStaff(role) {
  return MEDICAL_STAFF_ROLES.includes(role);
}

/**
 * Check if user is admin
 * @param {string} role - User role
 * @returns {boolean} True if admin
 */
function isAdmin(role) {
  return role === Role.ADMIN;
}

/**
 * Check if user has permission to access patient data
 * @param {string} userRole - User's role
 * @param {string} patientId - Patient ID
 * @param {string} currentUserId - Current user's ID
 * @returns {boolean} True if has permission
 */
function canAccessPatientData(userRole, patientId, currentUserId) {
  // Admin can access all
  if (isAdmin(userRole)) return true;
  
  // Medical staff can access all patients
  if (isMedicalStaff(userRole)) return true;
  
  // Patients can only access their own data
  if (userRole === Role.PATIENT) {
    return patientId === currentUserId;
  }
  
  return false;
}

/**
 * Check if user can create diagnostics
 * @param {string} role - User role
 * @returns {boolean} True if can create
 */
function canCreateDiagnostics(role) {
  return isMedicalStaff(role);
}

/**
 * Check if user can manage staff
 * @param {string} role - User role
 * @returns {boolean} True if can manage
 */
function canManageStaff(role) {
  return isAdmin(role);
}

/**
 * Check if user can view audit logs
 * @param {string} role - User role
 * @returns {boolean} True if can view
 */
function canViewAuditLogs(role) {
  return isAdmin(role);
}

/**
 * Check if user can delete resources
 * @param {string} role - User role
 * @returns {boolean} True if can delete
 */
function canDeleteResources(role) {
  return isAdmin(role);
}

/**
 * Get role hierarchy level (higher number = more permissions)
 * @param {string} role - User role
 * @returns {number} Hierarchy level
 */
function getRoleLevel(role) {
  const levels = {
    [Role.PATIENT]: 1,
    [Role.DOCTOR]: 2,
    [Role.RADIOLOGIST]: 2,
    [Role.ADMIN]: 3
  };
  return levels[role] || 0;
}

/**
 * Check if role has sufficient level
 * @param {string} role - User role
 * @param {number} requiredLevel - Required hierarchy level
 * @returns {boolean} True if sufficient
 */
function hasRoleLevel(role, requiredLevel) {
  return getRoleLevel(role) >= requiredLevel;
}

module.exports = {
  Role,
  ALL_ROLES,
  MEDICAL_STAFF_ROLES,
  ADMIN_ROLES,
  isValidRole,
  isMedicalStaff,
  isAdmin,
  canAccessPatientData,
  canCreateDiagnostics,
  canManageStaff,
  canViewAuditLogs,
  canDeleteResources,
  getRoleLevel,
  hasRoleLevel
};

