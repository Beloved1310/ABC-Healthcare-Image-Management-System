import { z } from 'zod';

// Validation schemas using Zod
export const loginSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
});

export const registerSchema = z.object({
  email: z.string().email('Invalid email address'),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  firstName: z.string().min(1, 'First name is required'),
  lastName: z.string().min(1, 'Last name is required'),
  role: z.enum(['patient', 'doctor', 'radiologist', 'admin']),
  phoneNumber: z.string().optional(),
  dateOfBirth: z.string().optional(),
  ssn: z.string().optional(),
});

export const patientSchema = z.object({
  firstName: z.string().min(1, 'First name is required'),
  lastName: z.string().min(1, 'Last name is required'),
  email: z.string().email('Invalid email address'),
  phoneNumber: z.string().optional(),
  dateOfBirth: z.string().min(1, 'Date of birth is required'),
  ssn: z.string().min(1, 'SSN is required'),
  address: z.object({
    street: z.string().optional(),
    city: z.string().optional(),
    state: z.string().optional(),
    zipCode: z.string().optional(),
    country: z.string().optional(),
  }).optional(),
  insuranceInfo: z.object({
    provider: z.string().optional(),
    policyNumber: z.string().optional(),
  }).optional(),
});

export const imageUploadSchema = z.object({
  imageType: z.enum(['X-Ray', 'CT Scan', 'MRI', 'Ultrasound', 'Mammography', 'Other']),
  bodyPart: z.string().min(1, 'Body part is required'),
  description: z.string().optional(),
  patientId: z.string().optional(),
});

export const diagnosisSchema = z.object({
  diagnosis: z.string().min(1, 'Diagnosis is required'),
  findings: z.string().optional(),
  recommendations: z.string().optional(),
  severity: z.enum(['Low', 'Medium', 'High', 'Critical']).optional(),
});

export const searchSchema = z.object({
  query: z.string().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  status: z.string().optional(),
  imageType: z.string().optional(),
});

// Helper function to format validation errors
export const formatValidationErrors = (error: z.ZodError): Record<string, string> => {
  const errors: Record<string, string> = {};
  error.errors.forEach((err) => {
    const path = err.path.join('.');
    errors[path] = err.message;
  });
  return errors;
};

