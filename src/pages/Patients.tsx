import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../utils/api';
import FormInput from '../components/FormInput';
import SearchBar from '../components/SearchBar';
import { PlusIcon, PencilIcon, TrashIcon } from '@heroicons/react/24/outline';
import { patientSchema, formatValidationErrors } from '../utils/validation';
import { z } from 'zod';

interface Patient {
  _id: string;
  userId: string;
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber?: string;
  dateOfBirth?: string;
  address?: {
    street?: string;
    city?: string;
    state?: string;
    zipCode?: string;
    country?: string;
  };
}

const Patients: React.FC = () => {
  const { user } = useAuth();
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editingPatient, setEditingPatient] = useState<Patient | null>(null);
  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phoneNumber: '',
    dateOfBirth: '',
    ssn: '',
    street: '',
    city: '',
    state: '',
    zipCode: '',
    country: '',
    insuranceProvider: '',
    insurancePolicyNumber: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    fetchPatients();
  }, []);

  const fetchPatients = async () => {
    setLoading(true);
    try {
      const response = await api.get('/patients');
  
      const patientsData = response.data.data?.patients || response.data.patients || [];
      console.log('Extracted patients:', patientsData.length, patientsData);
      // Ensure it's always an array
      setPatients(Array.isArray(patientsData) ? patientsData : []);
      if (patientsData.length === 0) {
        console.warn('No patients found in response');
      }
    } catch (error: any) {
      console.error('Error fetching patients:', error);
      console.error('Error response:', error.response?.data);
      // Show user-friendly error message
      if (error.response?.status === 403) {
        alert('You do not have permission to view patients');
      } else {
        alert('Error loading patients: ' + (error.response?.data?.message || error.message));
      }
      
      setPatients([]);
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = async (query: string, filters: Record<string, any>) => {
    setLoading(true);
    try {
      const params: any = {};
      if (query) params.name = query;
      if (filters.startDate) params.createdFrom = filters.startDate;
      if (filters.endDate) params.createdTo = filters.endDate;
      
      const response = await api.get('/query/patients', { params });
      const patientsData = response.data.data?.patients || response.data.patients || [];
      
      setPatients(Array.isArray(patientsData) ? patientsData : []);
    } catch (error: any) {
      console.error('Error searching patients:', error);
      // Set empty array on error to prevent map error
      setPatients([]);
    } finally {
      setLoading(false);
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }));
    }
  };

  const validateForm = (): boolean => {
    try {
      patientSchema.parse({
        firstName: formData.firstName,
        lastName: formData.lastName,
        email: formData.email,
        phoneNumber: formData.phoneNumber,
        dateOfBirth: formData.dateOfBirth,
        ssn: formData.ssn,
        address: {
          street: formData.street,
          city: formData.city,
          state: formData.state,
          zipCode: formData.zipCode,
          country: formData.country,
        },
        insuranceInfo: {
          provider: formData.insuranceProvider,
          policyNumber: formData.insurancePolicyNumber,
        },
      });
      setErrors({});
      return true;
    } catch (error) {
      if (error instanceof z.ZodError) {
        setErrors(formatValidationErrors(error));
      }
      return false;
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;

    setSubmitting(true);
    try {
      
      const userData = {
        firstName: formData.firstName,
        lastName: formData.lastName,
        email: formData.email,
        phoneNumber: formData.phoneNumber,
        role: 'patient',
        dateOfBirth: formData.dateOfBirth,
        ssn: formData.ssn,
        address: {
          street: formData.street,
          city: formData.city,
          state: formData.state,
          zipCode: formData.zipCode,
          country: formData.country,
        },
      };

      const medicalData = {
        ssn: formData.ssn, // Also stored in patient-service medical record
        insuranceInfo: {
          provider: formData.insuranceProvider,
          policyNumber: formData.insurancePolicyNumber,
        },
      };

      if (editingPatient) {
        if (formData.ssn || formData.insuranceProvider || formData.insurancePolicyNumber) {
          try {
            await api.post(`/patients/${editingPatient._id}/medical-record`, medicalData);
          } catch (medicalError: any) {
            // If medical record doesn't exist, create it
            if (medicalError.response?.status === 404) {
              await api.post(`/patients/${editingPatient._id}/medical-record`, medicalData);
            } else {
              throw medicalError;
            }
          }
        } else {
          // Show info message that user data updates need to be done through auth-service
          setErrors({ submit: 'User data updates (name, email, etc.) should be done through the user profile. Only medical data can be updated here.' });
          return;
        }
      } else {
        // Create patient in auth-service (registration)
        const password = `Temp${Math.random().toString(36).slice(-8)}!`; // Generate temp password
        const registerData = {
          ...userData,
          password, // Required for registration
        };
        
        const registerResponse = await api.post('/auth/register', registerData);
        const newPatientId = registerResponse.data.data?.user?._id || registerResponse.data.data?._id;
        
        // Create medical record in patient-service (if medical data provided)
        if (formData.ssn || formData.insuranceProvider || formData.insurancePolicyNumber) {
          try {
            await api.post(`/patients/${newPatientId}/medical-record`, medicalData);
          } catch (medicalError: any) {
            // Log but don't fail - medical record can be added later
            console.warn('Failed to create medical record:', medicalError);
          }
        }
      }

      setShowModal(false);
      resetForm();
      fetchPatients();
    } catch (error: any) {
      const errorMessage = error.response?.data?.message || error.response?.data?.error?.message || 'Failed to save patient';
      setErrors({ submit: errorMessage });
    } finally {
      setSubmitting(false);
    }
  };

  const handleEdit = (patient: Patient) => {
    setEditingPatient(patient);
    setFormData({
      firstName: patient.firstName,
      lastName: patient.lastName,
      email: patient.email,
      phoneNumber: patient.phoneNumber || '',
      dateOfBirth: patient.dateOfBirth || '',
      ssn: '',
      street: patient.address?.street || '',
      city: patient.address?.city || '',
      state: patient.address?.state || '',
      zipCode: patient.address?.zipCode || '',
      country: patient.address?.country || '',
      insuranceProvider: '',
      insurancePolicyNumber: '',
    });
    setShowModal(true);
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Are you sure you want to delete this patient?')) return;

    try {
      await api.delete(`/patients/${id}`);
      fetchPatients();
    } catch (error) {
      console.error('Error deleting patient:', error);
    }
  };

  const resetForm = () => {
    setFormData({
      firstName: '',
      lastName: '',
      email: '',
      phoneNumber: '',
      dateOfBirth: '',
      ssn: '',
      street: '',
      city: '',
      state: '',
      zipCode: '',
      country: '',
      insuranceProvider: '',
      insurancePolicyNumber: '',
    });
    setEditingPatient(null);
    setErrors({});
  };

  if (user?.role === 'patient') {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="text-center">
          <p className="text-gray-600">Patients cannot access this page.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Patient Management</h1>
          <p className="mt-2 text-gray-600">Manage patient records and information</p>
        </div>
        {user?.role === 'admin' && (
          <button
            onClick={() => {
              resetForm();
              setShowModal(true);
            }}
            className="inline-flex items-center px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700"
          >
            <PlusIcon className="h-5 w-5 mr-2" />
            Add Patient
          </button>
        )}
      </div>

      <SearchBar
        onSearch={handleSearch}
        placeholder="Search patients by name, email, or ID..."
        filters={[
          { name: 'startDate', label: 'Created From', type: 'date' },
          { name: 'endDate', label: 'Created To', type: 'date' },
        ]}
        loading={loading}
      />

      <div className="bg-white shadow overflow-hidden sm:rounded-md">
        {loading && !patients.length ? (
          <div className="text-center py-12">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-600 mx-auto"></div>
          </div>
        ) : patients.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-gray-500">No patients found</p>
          </div>
        ) : (
          <ul className="divide-y divide-gray-200">
            {patients.map((patient) => (
              <li key={patient._id} className="px-6 py-4 hover:bg-gray-50">
                <div className="flex items-center justify-between">
                  <div className="flex-1">
                    <div className="flex items-center">
                      <h3 className="text-lg font-medium text-gray-900">
                        {patient.firstName} {patient.lastName}
                      </h3>
                      <span className="ml-3 text-sm text-gray-500">({patient.userId})</span>
                    </div>
                    <div className="mt-1 text-sm text-gray-500">
                      <span>{patient.email}</span>
                      {patient.phoneNumber && <span className="ml-4">{patient.phoneNumber}</span>}
                    </div>
                  </div>
                  {user?.role === 'admin' && (
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleEdit(patient)}
                        className="text-emerald-600 hover:text-emerald-900"
                      >
                        <PencilIcon className="h-5 w-5" />
                      </button>
                      <button
                        onClick={() => handleDelete(patient._id)}
                        className="text-red-600 hover:text-red-900"
                      >
                        <TrashIcon className="h-5 w-5" />
                      </button>
                    </div>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
          <div className="relative top-20 mx-auto p-5 border w-96 shadow-lg rounded-md bg-white">
            <div className="mt-3">
              <h3 className="text-lg font-medium text-gray-900 mb-4">
                {editingPatient ? 'Edit Patient' : 'Add New Patient'}
              </h3>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <FormInput
                    label="First Name"
                    name="firstName"
                    value={formData.firstName}
                    onChange={handleInputChange}
                    error={errors.firstName}
                    required
                  />
                  <FormInput
                    label="Last Name"
                    name="lastName"
                    value={formData.lastName}
                    onChange={handleInputChange}
                    error={errors.lastName}
                    required
                  />
                </div>
                <FormInput
                  label="Email"
                  name="email"
                  type="email"
                  value={formData.email}
                  onChange={handleInputChange}
                  error={errors.email}
                  required
                />
                <FormInput
                  label="Phone Number"
                  name="phoneNumber"
                  type="tel"
                  value={formData.phoneNumber}
                  onChange={handleInputChange}
                  error={errors.phoneNumber}
                />
                <FormInput
                  label="Date of Birth"
                  name="dateOfBirth"
                  type="date"
                  value={formData.dateOfBirth}
                  onChange={handleInputChange}
                  error={errors.dateOfBirth}
                  required
                />
                <FormInput
                  label="SSN"
                  name="ssn"
                  value={formData.ssn}
                  onChange={handleInputChange}
                  error={errors.ssn}
                  required
                />
                <div className="border-t pt-4">
                  <h4 className="font-medium text-gray-900 mb-2">Address</h4>
                  <FormInput
                    label="Street"
                    name="street"
                    value={formData.street}
                    onChange={handleInputChange}
                  />
                  <div className="grid grid-cols-2 gap-4">
                    <FormInput
                      label="City"
                      name="city"
                      value={formData.city}
                      onChange={handleInputChange}
                    />
                    <FormInput
                      label="State"
                      name="state"
                      value={formData.state}
                      onChange={handleInputChange}
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <FormInput
                      label="Zip Code"
                      name="zipCode"
                      value={formData.zipCode}
                      onChange={handleInputChange}
                    />
                    <FormInput
                      label="Country"
                      name="country"
                      value={formData.country}
                      onChange={handleInputChange}
                    />
                  </div>
                </div>
                <div className="border-t pt-4">
                  <h4 className="font-medium text-gray-900 mb-2">Insurance Information</h4>
                  <FormInput
                    label="Provider"
                    name="insuranceProvider"
                    value={formData.insuranceProvider}
                    onChange={handleInputChange}
                  />
                  <FormInput
                    label="Policy Number"
                    name="insurancePolicyNumber"
                    value={formData.insurancePolicyNumber}
                    onChange={handleInputChange}
                  />
                </div>
                {errors.submit && (
                  <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">
                    {errors.submit}
                  </div>
                )}
                <div className="flex justify-end gap-2 pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      setShowModal(false);
                      resetForm();
                    }}
                    className="px-4 py-2 border border-gray-300 rounded-md text-sm font-medium text-gray-700 bg-white hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {submitting ? 'Saving...' : editingPatient ? 'Update' : 'Create'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Patients;

