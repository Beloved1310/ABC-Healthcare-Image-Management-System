import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../utils/api';
import FormInput from '../components/FormInput';
import SearchBar from '../components/SearchBar';
import { PlusIcon, EyeIcon, DocumentTextIcon } from '@heroicons/react/24/outline';
import { diagnosisSchema, formatValidationErrors } from '../utils/validation';
import { z } from 'zod';
import { format } from 'date-fns';

interface Diagnosis {
  _id: string;
  diagnosticId: string;
  diagnosis: string;
  findings?: string;
  recommendations?: string;
  severity: string;
  status: string;
  diagnosisTimestamp: string;
  imageId: {
    imageId: string;
    fileName: string;
    imageType: string;
  };
  patientId: {
    userId: string;
    firstName: string;
    lastName: string;
  };
  reviewedBy: {
    userId: string;
    firstName: string;
    lastName: string;
  };
}

interface PaginationInfo {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

const Diagnostics: React.FC = () => {
  const { user } = useAuth();
  const [diagnostics, setDiagnostics] = useState<Diagnosis[]>([]);
  const [images, setImages] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingDiagnosis, setEditingDiagnosis] = useState<Diagnosis | null>(null);
  const [viewingDiagnosis, setViewingDiagnosis] = useState<Diagnosis | null>(null);
  const [formData, setFormData] = useState({
    imageId: '',
    diagnosis: '',
    findings: '',
    recommendations: '',
    severity: 'Medium',
  });
  const [editFormData, setEditFormData] = useState({
    diagnosis: '',
    findings: '',
    recommendations: '',
    severity: 'Medium',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [editing, setEditing] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [pagination, setPagination] = useState<PaginationInfo>({
    page: 1,
    limit: 12,
    total: 0,
    totalPages: 0,
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [currentFilters, setCurrentFilters] = useState<Record<string, any>>({});

  useEffect(() => {
    fetchDiagnostics(1);
    if (['doctor', 'radiologist', 'admin'].includes(user?.role || '')) {
      fetchAvailableImages();
    }
  }, [user]);

  const fetchDiagnostics = async (page: number = 1, filters: Record<string, any> = {}) => {
    setLoading(true);
    try {
      const params: any = {
        limit: pagination.limit,
        skip: (page - 1) * pagination.limit,
      };

      // Add filters from currentFilters or passed filters
      const activeFilters = { ...currentFilters, ...filters };
      if (activeFilters.severity) params.severity = activeFilters.severity;
      if (activeFilters.status) params.status = activeFilters.status;
      if (activeFilters.startDate) params.startDate = activeFilters.startDate;
      if (activeFilters.endDate) params.endDate = activeFilters.endDate;
      if (activeFilters.searchText) params.searchText = activeFilters.searchText;

      const response = await api.get('/diagnostics', { params });
      console.log('Diagnostics response:', response.data);
      // Backend returns: { success: true, data: { diagnostics: [...], pagination: {...} } }
      const diagnosticsData = response.data.data?.diagnostics || response.data.diagnostics || [];
      const paginationData = response.data.data?.pagination || response.data?.pagination;
      const total = paginationData?.total || diagnosticsData.length || 0;

      setDiagnostics(Array.isArray(diagnosticsData) ? diagnosticsData : []);
      setPagination({
        page,
        limit: pagination.limit,
        total,
        totalPages: Math.ceil(total / pagination.limit),
      });
      setCurrentFilters(activeFilters);
    } catch (error: any) {
      console.error('Error fetching diagnostics:', error);
      console.error('Error response:', error.response?.data);
      setDiagnostics([]);
      setPagination(prev => ({ ...prev, total: 0, totalPages: 0, page: 1 }));
    } finally {
      setLoading(false);
    }
  };

  const fetchAvailableImages = async () => {
    try {
      // Fetch all images that can be used for diagnostics (uploaded, under_review, or diagnosed)
      // Exclude confirmed and archived images
      const response = await api.get('/images');
      // Handle both response structures: response.data.data.images or response.data.images
      const allImages = response.data.data?.images || response.data.images || [];
      
      // Filter to show images that haven't been confirmed/archived yet
      // These are images that can still have diagnostics created
      const availableImages = allImages.filter((img: any) => 
        img.status === 'uploaded' || 
        img.status === 'under_review' || 
        img.status === 'diagnosed'
      );
      
      console.log('Available images for diagnostics:', availableImages.length);
      setImages(availableImages);
      
      if (availableImages.length === 0) {
        console.warn('No available images found for creating diagnostics');
      }
    } catch (error: any) {
      console.error('Error fetching images:', error);
      console.error('Error response:', error.response?.data);
      setImages([]);
    }
  };

  const handleSearch = async (query: string, filters: Record<string, any>, page: number = 1) => {
    setSearchQuery(query);
    setCurrentFilters(filters);
    
    // If query is provided, use it as searchText (searches in diagnosis, findings, recommendations)
    const searchFilters = { ...filters };
    if (query.trim()) {
      searchFilters.searchText = query.trim();
    }

    setLoading(true);
    try {
      const pageLimit = pagination.limit || 12;
      const params: any = {
        limit: pageLimit,
        skip: (page - 1) * pageLimit,
      };

      // Add filters
      if (searchFilters.searchText) params.searchText = searchFilters.searchText;
      if (searchFilters.severity) params.severity = searchFilters.severity;
      if (searchFilters.status) params.status = searchFilters.status;
      if (searchFilters.startDate) params.startDate = searchFilters.startDate;
      if (searchFilters.endDate) params.endDate = searchFilters.endDate;
      
      const response = await api.get('/diagnostics', { params });
      console.log('Diagnostics search response:', response.data);
      // Backend returns: { success: true, data: { diagnostics: [...], pagination: {...} } }
      const diagnosticsData = response.data.data?.diagnostics || response.data.diagnostics || [];
      const paginationData = response.data.data?.pagination || response.data?.pagination;
      const total = paginationData?.total || diagnosticsData.length || 0;

      setDiagnostics(Array.isArray(diagnosticsData) ? diagnosticsData : []);
      setPagination({
        page,
        limit: pageLimit,
        total,
        totalPages: Math.ceil(total / pageLimit) || 1,
      });
    } catch (error: any) {
      console.error('Error searching diagnostics:', error);
      console.error('Error response:', error.response?.data);
      setDiagnostics([]);
      setPagination(prev => ({ ...prev, total: 0, totalPages: 0, page: 1 }));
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
      diagnosisSchema.parse(formData);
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
      const response = await api.post('/diagnostics', formData);
      console.log('Create diagnostic response:', response.data);
      setShowModal(false);
      resetForm();
      // Refresh diagnostics list and available images
      await Promise.all([
        fetchDiagnostics(pagination.page, currentFilters),
        fetchAvailableImages()
      ]);
    } catch (error: any) {
      console.error('Error creating diagnostic:', error);
      console.error('Error response:', error.response?.data);
      const errorMessage = error.response?.data?.message || 'Failed to create diagnosis';
      setErrors({ submit: errorMessage });
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    setFormData({
      imageId: '',
      diagnosis: '',
      findings: '',
      recommendations: '',
      severity: 'Medium',
    });
    setErrors({});
  };

  const handleEdit = (diagnosis: Diagnosis) => {
    // Prevent editing confirmed/finalized diagnoses
    if (diagnosis.status === 'diagnosed' || diagnosis.status === 'confirmed') {
      alert('Cannot edit a confirmed or finalized diagnosis. Only draft (reviewed) diagnoses can be edited.');
      return;
    }

    // Only allow editing if status is 'reviewed' (draft)
    if (diagnosis.status !== 'reviewed') {
      alert(`Cannot edit diagnosis with status '${diagnosis.status}'. Only 'reviewed' (draft) diagnoses can be edited.`);
      return;
    }

    setEditingDiagnosis(diagnosis);
    setEditFormData({
      diagnosis: diagnosis.diagnosis || '',
      findings: diagnosis.findings || '',
      recommendations: diagnosis.recommendations || '',
      severity: diagnosis.severity || 'Medium',
    });
    setEditErrors({});
    setShowEditModal(true);
  };

  const handleEditInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setEditFormData((prev) => ({ ...prev, [name]: value }));
    if (editErrors[name]) {
      setEditErrors((prev) => ({ ...prev, [name]: '' }));
    }
  };

  const validateEditForm = (): boolean => {
    try {
      // Use the diagnosis schema directly (it doesn't include imageId)
      diagnosisSchema.parse(editFormData);
      setEditErrors({});
      return true;
    } catch (error) {
      if (error instanceof z.ZodError) {
        setEditErrors(formatValidationErrors(error));
      }
      return false;
    }
  };

  const handleUpdateDiagnostic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateEditForm() || !editingDiagnosis) return;

    setEditing(true);
    try {
      await api.put(`/diagnostics/${editingDiagnosis._id}`, editFormData);
      alert('Diagnostic updated successfully');
      setShowEditModal(false);
      setEditingDiagnosis(null);
      await fetchDiagnostics(pagination.page, currentFilters);
    } catch (error: any) {
      console.error('Error updating diagnostic:', error);
      const errorMessage = error.response?.data?.message || error.response?.data?.error?.message || 'Failed to update diagnosis';
      setEditErrors({ submit: errorMessage });
    } finally {
      setEditing(false);
    }
  };

  const handleFinalize = async (diagnosticId: string) => {
    if (!window.confirm('Are you sure you want to finalize this diagnosis? This action cannot be undone.')) {
      return;
    }

    setActionLoading(diagnosticId);
    try {
      await api.put(`/diagnostics/${diagnosticId}/diagnose`, {});
      alert('Diagnosis finalized successfully');
      await fetchDiagnostics(pagination.page, currentFilters);
      setViewingDiagnosis(null);
    } catch (error: any) {
      console.error('Error finalizing diagnosis:', error);
      const errorMessage = error.response?.data?.message || 'Failed to finalize diagnosis';
      alert(errorMessage);
    } finally {
      setActionLoading(null);
    }
  };

  const getSeverityColor = (severity: string) => {
    switch (severity) {
      case 'Critical':
        return 'bg-red-100 text-red-800';
      case 'High':
        return 'bg-orange-100 text-orange-800';
      case 'Medium':
        return 'bg-yellow-100 text-yellow-800';
      case 'Low':
        return 'bg-green-100 text-green-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Diagnostic Reports</h1>
          <p className="mt-2 text-gray-600">Create and view diagnostic reports</p>
        </div>
        {['doctor', 'radiologist', 'admin'].includes(user?.role || '') && (
          <button
            onClick={async () => {
              resetForm();
              // Refresh available images when opening modal
              await fetchAvailableImages();
              setShowModal(true);
            }}
            className="inline-flex items-center px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700"
          >
            <PlusIcon className="h-5 w-5 mr-2" />
            Create Diagnosis
          </button>
        )}
      </div>

      <SearchBar
        onSearch={handleSearch}
        placeholder="Search diagnostics by diagnosis, findings, or recommendations..."
        filters={[
          {
            name: 'severity',
            label: 'Severity',
            type: 'select',
            options: [
              { value: 'Low', label: 'Low' },
              { value: 'Medium', label: 'Medium' },
              { value: 'High', label: 'High' },
              { value: 'Critical', label: 'Critical' },
            ],
          },
          {
            name: 'status',
            label: 'Status',
            type: 'select',
            options: [
              { value: 'pending', label: 'Pending' },
              { value: 'reviewed', label: 'Reviewed' },
              { value: 'diagnosed', label: 'Diagnosed' },
              { value: 'confirmed', label: 'Confirmed' },
            ],
          },
          { name: 'startDate', label: 'Date From', type: 'date' },
          { name: 'endDate', label: 'Date To', type: 'date' },
        ]}
        loading={loading}
      />

      <div className="grid grid-cols-1 gap-6">
        {loading && !diagnostics.length ? (
          <div className="text-center py-12">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-600 mx-auto"></div>
          </div>
        ) : diagnostics.length === 0 ? (
          <div className="text-center py-12">
            <p className="text-gray-500">No diagnostic reports found</p>
          </div>
        ) : (
          diagnostics.map((diagnosis) => (
            <div key={diagnosis._id} className="bg-white rounded-lg shadow-md p-6">
              <div className="flex justify-between items-start mb-4">
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <DocumentTextIcon className="h-5 w-5 text-emerald-600" />
                    <h3 className="text-lg font-semibold text-gray-900">{diagnosis.diagnosticId}</h3>
                    <span className={`px-2 py-1 text-xs font-semibold rounded-full ${getSeverityColor(diagnosis.severity)}`}>
                      {diagnosis.severity}
                    </span>
                    <span className={`px-2 py-1 text-xs font-semibold rounded-full ${
                      diagnosis.status === 'diagnosed' ? 'bg-green-100 text-green-800' :
                      diagnosis.status === 'reviewed' ? 'bg-yellow-100 text-yellow-800' :
                      diagnosis.status === 'pending' ? 'bg-gray-100 text-gray-800' :
                      'bg-purple-100 text-purple-800'
                    }`}>
                      {diagnosis.status === 'diagnosed' ? 'Finalized' :
                       diagnosis.status === 'reviewed' ? 'Reviewed' :
                       diagnosis.status === 'pending' ? 'Pending' :
                       'Confirmed'}
                    </span>
                  </div>
                  <p className="text-sm text-gray-500">
                    Patient: {diagnosis.patientId.firstName} {diagnosis.patientId.lastName} ({diagnosis.patientId.userId})
                  </p>
                  <p className="text-sm text-gray-500">
                    Image: {diagnosis.imageId.imageId} - {diagnosis.imageId.imageType}
                  </p>
                  <p className="text-sm text-gray-500">
                    Reviewed by: {diagnosis.reviewedBy.firstName} {diagnosis.reviewedBy.lastName}
                  </p>
                </div>
                <div className="flex gap-2">
                  {['doctor', 'radiologist', 'admin'].includes(user?.role || '') && diagnosis.status === 'reviewed' && (
                    <button
                      onClick={() => handleEdit(diagnosis)}
                      className="inline-flex items-center px-3 py-2 border border-transparent rounded-md text-sm font-medium text-white bg-blue-600 hover:bg-blue-700"
                    >
                      Edit
                    </button>
                  )}
                  {(user?.role === 'radiologist' || user?.role === 'admin') && diagnosis.status === 'reviewed' && (
                    <button
                      onClick={() => handleFinalize(diagnosis._id)}
                      disabled={actionLoading === diagnosis._id}
                      className="inline-flex items-center px-3 py-2 border border-transparent rounded-md text-sm font-medium text-white bg-purple-600 hover:bg-purple-700 disabled:opacity-50"
                    >
                      {actionLoading === diagnosis._id ? 'Finalizing...' : 'Finalize Diagnosis'}
                    </button>
                  )}
                <button
                  onClick={() => setViewingDiagnosis(diagnosis)}
                  className="inline-flex items-center px-3 py-2 border border-gray-300 rounded-md text-sm font-medium text-gray-700 bg-white hover:bg-gray-50"
                >
                  <EyeIcon className="h-4 w-4 mr-1" />
                  View Details
                </button>
                </div>
              </div>
              <div className="border-t pt-4">
                <h4 className="font-medium text-gray-900 mb-2">Diagnosis</h4>
                <p className="text-gray-700">{diagnosis.diagnosis}</p>
                {diagnosis.findings && (
                  <>
                    <h4 className="font-medium text-gray-900 mt-4 mb-2">Findings</h4>
                    <p className="text-gray-700">{diagnosis.findings}</p>
                  </>
                )}
                {diagnosis.recommendations && (
                  <>
                    <h4 className="font-medium text-gray-900 mt-4 mb-2">Recommendations</h4>
                    <p className="text-gray-700">{diagnosis.recommendations}</p>
                  </>
                )}
                <p className="text-xs text-gray-500 mt-4">
                  {format(new Date(diagnosis.diagnosisTimestamp), 'MMM dd, yyyy HH:mm')}
                </p>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Pagination Controls */}
      {pagination.totalPages > 1 && (
        <div className="mt-6 flex items-center justify-between border-t border-gray-200 bg-white px-4 py-3 sm:px-6">
          <div className="flex flex-1 justify-between sm:hidden">
            <button
              onClick={() => {
                const newPage = Math.max(1, pagination.page - 1);
                if (searchQuery || Object.keys(currentFilters).some(key => currentFilters[key])) {
                  handleSearch(searchQuery, currentFilters, newPage);
                } else {
                  fetchDiagnostics(newPage, currentFilters);
                }
              }}
              disabled={pagination.page === 1 || loading}
              className="relative inline-flex items-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Previous
            </button>
            <button
              onClick={() => {
                const newPage = Math.min(pagination.totalPages, pagination.page + 1);
                if (searchQuery || Object.keys(currentFilters).some(key => currentFilters[key])) {
                  handleSearch(searchQuery, currentFilters, newPage);
                } else {
                  fetchDiagnostics(newPage, currentFilters);
                }
              }}
              disabled={pagination.page === pagination.totalPages || loading}
              className="relative ml-3 inline-flex items-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Next
            </button>
          </div>
          <div className="hidden sm:flex sm:flex-1 sm:items-center sm:justify-between">
            <div>
              <p className="text-sm text-gray-700">
                Showing <span className="font-medium">{pagination.total > 0 ? (pagination.page - 1) * pagination.limit + 1 : 0}</span> to{' '}
                <span className="font-medium">
                  {Math.min(pagination.page * pagination.limit, pagination.total)}
                </span>{' '}
                of <span className="font-medium">{pagination.total}</span> results
              </p>
            </div>
            <div>
              <nav className="isolate inline-flex -space-x-px rounded-md shadow-sm" aria-label="Pagination">
                <button
                  onClick={() => {
                    const newPage = Math.max(1, pagination.page - 1);
                    if (searchQuery || Object.keys(currentFilters).some(key => currentFilters[key])) {
                      handleSearch(searchQuery, currentFilters, newPage);
                    } else {
                      fetchDiagnostics(newPage, currentFilters);
                    }
                  }}
                  disabled={pagination.page === 1 || loading}
                  className="relative inline-flex items-center rounded-l-md px-2 py-2 text-gray-400 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 focus:z-20 focus:outline-offset-0 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <span className="sr-only">Previous</span>
                  <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                    <path fillRule="evenodd" d="M12.79 5.23a.75.75 0 01-.02 1.06L8.832 10l3.938 3.71a.75.75 0 11-1.04 1.08l-4.5-4.25a.75.75 0 010-1.08l4.5-4.25a.75.75 0 011.06.02z" clipRule="evenodd" />
                  </svg>
                </button>
                {Array.from({ length: Math.min(5, pagination.totalPages) }, (_, i) => {
                  let pageNum: number;
                  if (pagination.totalPages <= 5) {
                    pageNum = i + 1;
                  } else if (pagination.page <= 3) {
                    pageNum = i + 1;
                  } else if (pagination.page >= pagination.totalPages - 2) {
                    pageNum = pagination.totalPages - 4 + i;
                  } else {
                    pageNum = pagination.page - 2 + i;
                  }
                  
                  return (
                    <button
                      key={pageNum}
                      onClick={() => {
                        if (searchQuery || Object.keys(currentFilters).some(key => currentFilters[key])) {
                          handleSearch(searchQuery, currentFilters, pageNum);
                        } else {
                          fetchDiagnostics(pageNum, currentFilters);
                        }
                      }}
                      disabled={loading}
                      className={`relative inline-flex items-center px-4 py-2 text-sm font-semibold ${
                        pagination.page === pageNum
                          ? 'z-10 bg-emerald-600 text-white focus:z-20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600'
                          : 'text-gray-900 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 focus:z-20 focus:outline-offset-0'
                      } ${loading ? 'opacity-50 cursor-not-allowed' : ''}`}
                    >
                      {pageNum}
                    </button>
                  );
                })}
                <button
                  onClick={() => {
                    const newPage = Math.min(pagination.totalPages, pagination.page + 1);
                    if (searchQuery || Object.keys(currentFilters).some(key => currentFilters[key])) {
                      handleSearch(searchQuery, currentFilters, newPage);
                    } else {
                      fetchDiagnostics(newPage, currentFilters);
                    }
                  }}
                  disabled={pagination.page === pagination.totalPages || loading}
                  className="relative inline-flex items-center rounded-r-md px-2 py-2 text-gray-400 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 focus:z-20 focus:outline-offset-0 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <span className="sr-only">Next</span>
                  <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                    <path fillRule="evenodd" d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z" clipRule="evenodd" />
                  </svg>
                </button>
              </nav>
            </div>
          </div>
        </div>
      )}

      {/* Create Diagnosis Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
          <div className="relative top-20 mx-auto p-5 border w-full max-w-2xl shadow-lg rounded-md bg-white">
            <div className="mt-3">
              <h3 className="text-lg font-medium text-gray-900 mb-4">Create Diagnostic Report</h3>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="mb-4">
                  <label htmlFor="imageId" className="block text-sm font-medium text-gray-700 mb-1">
                    Select Image <span className="text-red-500">*</span>
                  </label>
                  <select
                    id="imageId"
                    name="imageId"
                    value={formData.imageId}
                    onChange={handleInputChange}
                    required
                    className={`w-full px-3 py-2 border rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 ${
                      errors.imageId ? 'border-red-500' : 'border-gray-300'
                    }`}
                  >
                    <option value="">Select an image...</option>
                    {images.length === 0 ? (
                      <option value="" disabled>No available images found</option>
                    ) : (
                      images.map((img) => (
                        <option key={img._id} value={img._id}>
                          {img.imageId} - {img.imageType} ({img.bodyPart}) - {img.patientId?.firstName} {img.patientId?.lastName}
                        </option>
                      ))
                    )}
                  </select>
                  {errors.imageId && <p className="mt-1 text-sm text-red-600">{errors.imageId}</p>}
                  {images.length === 0 && !errors.imageId && (
                    <p className="mt-1 text-sm text-yellow-600">
                      No available images. Upload images first or check image status.
                    </p>
                  )}
                </div>
                <FormInput
                  label="Diagnosis"
                  name="diagnosis"
                  value={formData.diagnosis}
                  onChange={handleInputChange}
                  error={errors.diagnosis}
                  required
                  textarea
                  rows={3}
                  placeholder="Enter the diagnosis..."
                />
                <FormInput
                  label="Findings"
                  name="findings"
                  value={formData.findings}
                  onChange={handleInputChange}
                  error={errors.findings}
                  textarea
                  rows={4}
                  placeholder="Describe the findings..."
                />
                <FormInput
                  label="Recommendations"
                  name="recommendations"
                  value={formData.recommendations}
                  onChange={handleInputChange}
                  error={errors.recommendations}
                  textarea
                  rows={3}
                  placeholder="Provide recommendations..."
                />
                <FormInput
                  label="Severity"
                  name="severity"
                  value={formData.severity}
                  onChange={handleInputChange}
                  error={errors.severity}
                  options={[
                    { value: 'Low', label: 'Low' },
                    { value: 'Medium', label: 'Medium' },
                    { value: 'High', label: 'High' },
                    { value: 'Critical', label: 'Critical' },
                  ]}
                />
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
                    {submitting ? 'Creating...' : 'Create Diagnosis'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Edit Diagnosis Modal */}
      {showEditModal && editingDiagnosis && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
          <div className="relative top-20 mx-auto p-5 border w-full max-w-2xl shadow-lg rounded-md bg-white">
            <div className="mt-3">
              <h3 className="text-lg font-medium text-gray-900 mb-4">Edit Diagnostic Report - {editingDiagnosis.diagnosticId}</h3>
              <form onSubmit={handleUpdateDiagnostic} className="space-y-4">
                <FormInput
                  label="Diagnosis"
                  name="diagnosis"
                  value={editFormData.diagnosis}
                  onChange={handleEditInputChange}
                  error={editErrors.diagnosis}
                  required
                  textarea
                  rows={3}
                  placeholder="Enter the diagnosis..."
                />
                <FormInput
                  label="Findings"
                  name="findings"
                  value={editFormData.findings}
                  onChange={handleEditInputChange}
                  error={editErrors.findings}
                  textarea
                  rows={4}
                  placeholder="Describe the findings..."
                />
                <FormInput
                  label="Recommendations"
                  name="recommendations"
                  value={editFormData.recommendations}
                  onChange={handleEditInputChange}
                  error={editErrors.recommendations}
                  textarea
                  rows={3}
                  placeholder="Provide recommendations..."
                />
                <FormInput
                  label="Severity"
                  name="severity"
                  value={editFormData.severity}
                  onChange={handleEditInputChange}
                  error={editErrors.severity}
                  options={[
                    { value: 'Low', label: 'Low' },
                    { value: 'Medium', label: 'Medium' },
                    { value: 'High', label: 'High' },
                    { value: 'Critical', label: 'Critical' },
                  ]}
                />
                {editErrors.submit && (
                  <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">
                    {editErrors.submit}
                  </div>
                )}
                <div className="flex justify-end gap-2 pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      setShowEditModal(false);
                      setEditingDiagnosis(null);
                      setEditFormData({
                        diagnosis: '',
                        findings: '',
                        recommendations: '',
                        severity: 'Medium',
                      });
                      setEditErrors({});
                    }}
                    className="px-4 py-2 border border-gray-300 rounded-md text-sm font-medium text-gray-700 bg-white hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={editing}
                    className="px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50"
                  >
                    {editing ? 'Updating...' : 'Update Diagnosis'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* View Diagnosis Modal */}
      {viewingDiagnosis && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
          <div className="relative top-20 mx-auto p-5 border w-full max-w-3xl shadow-lg rounded-md bg-white">
            <div className="mt-3">
              <div className="flex justify-between items-start mb-4">
                <h3 className="text-lg font-medium text-gray-900">Diagnostic Report - {viewingDiagnosis.diagnosticId}</h3>
                <button
                  onClick={() => setViewingDiagnosis(null)}
                  className="text-gray-400 hover:text-gray-600"
                >
                  ✕
                </button>
              </div>
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-sm font-medium text-gray-500">Patient</p>
                    <p className="text-gray-900">
                      {viewingDiagnosis.patientId.firstName} {viewingDiagnosis.patientId.lastName} ({viewingDiagnosis.patientId.userId})
                    </p>
                  </div>
                  <div>
                    <p className="text-sm font-medium text-gray-500">Image</p>
                    <p className="text-gray-900">
                      {viewingDiagnosis.imageId.imageId} - {viewingDiagnosis.imageId.imageType}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm font-medium text-gray-500">Reviewed By</p>
                    <p className="text-gray-900">
                      {viewingDiagnosis.reviewedBy.firstName} {viewingDiagnosis.reviewedBy.lastName}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm font-medium text-gray-500">Severity</p>
                    <span className={`inline-block px-3 py-1 text-sm font-semibold rounded-full ${getSeverityColor(viewingDiagnosis.severity)}`}>
                      {viewingDiagnosis.severity}
                    </span>
                  </div>
                  <div>
                    <p className="text-sm font-medium text-gray-500">Status</p>
                    <span className={`inline-block px-3 py-1 text-sm font-semibold rounded-full ${
                      viewingDiagnosis.status === 'diagnosed' ? 'bg-green-100 text-green-800' :
                      viewingDiagnosis.status === 'reviewed' ? 'bg-yellow-100 text-yellow-800' :
                      viewingDiagnosis.status === 'pending' ? 'bg-gray-100 text-gray-800' :
                      'bg-purple-100 text-purple-800'
                    }`}>
                      {viewingDiagnosis.status === 'diagnosed' ? 'Finalized' :
                       viewingDiagnosis.status === 'reviewed' ? 'Reviewed' :
                       viewingDiagnosis.status === 'pending' ? 'Pending' :
                       'Confirmed'}
                    </span>
                  </div>
                </div>
                {['doctor', 'radiologist', 'admin'].includes(user?.role || '') && viewingDiagnosis.status === 'reviewed' && (
                  <div className="border-t pt-4 pb-4 space-y-2">
                    <button
                      onClick={() => {
                        setViewingDiagnosis(null);
                        handleEdit(viewingDiagnosis);
                      }}
                      className="w-full inline-flex justify-center items-center px-4 py-2 border border-blue-600 rounded-md shadow-sm text-sm font-medium text-blue-600 bg-white hover:bg-blue-50"
                    >
                      Edit Diagnosis
                    </button>
                    {(user?.role === 'radiologist' || user?.role === 'admin') && (
                      <>
                        <button
                          onClick={() => handleFinalize(viewingDiagnosis._id)}
                          disabled={actionLoading === viewingDiagnosis._id}
                          className="w-full inline-flex justify-center items-center px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-purple-600 hover:bg-purple-700 disabled:opacity-50"
                        >
                          {actionLoading === viewingDiagnosis._id ? 'Finalizing...' : 'Finalize Diagnosis'}
                        </button>
                        <p className="text-xs text-gray-500 mt-2 text-center">
                          Only radiologists and admins can finalize diagnostic reports
                        </p>
                      </>
                    )}
                  </div>
                )}
                {(viewingDiagnosis.status === 'diagnosed' || viewingDiagnosis.status === 'confirmed') && (
                  <div className="border-t pt-4 pb-4">
                    <p className="text-sm text-gray-600 text-center italic">
                      This diagnosis has been finalized and cannot be edited.
                    </p>
                  </div>
                )}
                <div className="border-t pt-4">
                  <h4 className="font-medium text-gray-900 mb-2">Diagnosis</h4>
                  <p className="text-gray-700 whitespace-pre-wrap">{viewingDiagnosis.diagnosis}</p>
                </div>
                {viewingDiagnosis.findings && (
                  <div className="border-t pt-4">
                    <h4 className="font-medium text-gray-900 mb-2">Findings</h4>
                    <p className="text-gray-700 whitespace-pre-wrap">{viewingDiagnosis.findings}</p>
                  </div>
                )}
                {viewingDiagnosis.recommendations && (
                  <div className="border-t pt-4">
                    <h4 className="font-medium text-gray-900 mb-2">Recommendations</h4>
                    <p className="text-gray-700 whitespace-pre-wrap">{viewingDiagnosis.recommendations}</p>
                  </div>
                )}
                <div className="border-t pt-4">
                  <p className="text-sm text-gray-500">
                    Created: {format(new Date(viewingDiagnosis.diagnosisTimestamp), 'MMM dd, yyyy HH:mm')}
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Diagnostics;
