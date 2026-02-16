import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../utils/api';
import ImageUpload from '../components/ImageUpload';
import FormInput from '../components/FormInput';
import SearchBar from '../components/SearchBar';
import { PlusIcon, EyeIcon, ArrowDownTrayIcon } from '@heroicons/react/24/outline';
import { imageUploadSchema, formatValidationErrors } from '../utils/validation';
import { z } from 'zod';

interface MedicalImage {
  _id: string;
  imageId: string;
  fileName: string;
  imageType: string;
  bodyPart: string;
  status: string;
  diseaseClassification: string;
  uploadTimestamp: string;
  patientId: {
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

const Images: React.FC = () => {
  const { user } = useAuth();
  const [images, setImages] = useState<MedicalImage[]>([]);
  const [loading, setLoading] = useState(false);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    imageType: '',
    bodyPart: '',
    description: '',
    patientId: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState(false);
  const [pagination, setPagination] = useState<PaginationInfo>({
    page: 1,
    limit: 12,
    total: 0,
    totalPages: 0,
  });
  const [searchQuery, setSearchQuery] = useState('');
  const [currentFilters, setCurrentFilters] = useState<Record<string, any>>({});

  useEffect(() => {
    fetchImages(1);
  }, []);

  const fetchImages = async (page: number = 1, filters: Record<string, any> = {}) => {
    setLoading(true);
    try {
      const pageLimit = pagination.limit || 12;
      const params: any = {
        limit: pageLimit,
        skip: (page - 1) * pageLimit,
      };

      // Add filters from currentFilters or passed filters
      const activeFilters = { ...currentFilters, ...filters };
      if (activeFilters.imageType) params.imageType = activeFilters.imageType;
      if (activeFilters.bodyPart) params.bodyPart = activeFilters.bodyPart;
      if (activeFilters.startDate) params.startDate = activeFilters.startDate;
      if (activeFilters.endDate) params.endDate = activeFilters.endDate;
      if (activeFilters.status) params.status = activeFilters.status;
      if (activeFilters.classification) params.classification = activeFilters.classification;

      const response = await api.get('/images', { params });
      // Handle response structure: { success: true, data: { images: [...], pagination: {...} } }
      const imagesData = response.data?.data?.images || response.data?.images || [];
      const paginationData = response.data?.data?.pagination || response.data?.pagination;
      const total = paginationData?.total || imagesData.length || 0;

      setImages(Array.isArray(imagesData) ? imagesData : []);
      setPagination({
        page,
        limit: pageLimit,
        total,
        totalPages: Math.ceil(total / pageLimit),
      });
      setCurrentFilters(activeFilters);
    } catch (error) {
      console.error('Error fetching images:', error);
      setImages([]);
      setPagination(prev => ({ ...prev, total: 0, totalPages: 0, page: 1 }));
    } finally {
      setLoading(false);
    }
  };

  const handleSearch = async (query: string, filters: Record<string, any>, page: number = 1) => {
    setSearchQuery(query);
    setCurrentFilters(filters);
    
    // If query is provided, treat it as bodyPart search (or could be enhanced for multi-field search)
    // If bodyPart is also in filters, use the filter value instead
    const searchFilters = { ...filters };
    if (query.trim() && !searchFilters.bodyPart) {
      searchFilters.bodyPart = query.trim();
    }

    setLoading(true);
    try {
      const pageLimit = pagination.limit || 12;
      const params: any = {
        limit: pageLimit,
        skip: (page - 1) * pageLimit,
      };

      // Add filters
      if (searchFilters.imageType) params.imageType = searchFilters.imageType;
      if (searchFilters.bodyPart) params.bodyPart = searchFilters.bodyPart;
      if (searchFilters.startDate) params.startDate = searchFilters.startDate;
      if (searchFilters.endDate) params.endDate = searchFilters.endDate;
      if (searchFilters.status) params.status = searchFilters.status;
      if (searchFilters.classification) params.classification = searchFilters.classification;
      
      const response = await api.get('/query/images/by-type', { params });
      // Handle response structure: { success: true, data: { images: [...], count, total, ... } }
      const imagesData = response.data?.data?.images || response.data?.images || [];
      const total = response.data?.data?.total || imagesData.length || 0;

      setImages(Array.isArray(imagesData) ? imagesData : []);
      setPagination({
        page,
        limit: pageLimit,
        total,
        totalPages: Math.ceil(total / pageLimit) || 1,
      });
    } catch (error) {
      console.error('Error searching images:', error);
      setImages([]);
      setPagination(prev => ({ ...prev, total: 0, totalPages: 0, page: 1 }));
    } finally {
      setLoading(false);
    }
  };

  const handleFileSelect = (file: File) => {
    setSelectedFile(file);
    const reader = new FileReader();
    reader.onloadend = () => {
      setPreview(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveFile = () => {
    setSelectedFile(null);
    setPreview(null);
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors((prev) => ({ ...prev, [name]: '' }));
    }
  };

  const validateForm = (): boolean => {
    try {
      imageUploadSchema.parse(formData);
      setErrors({});
      return true;
    } catch (error) {
      if (error instanceof z.ZodError) {
        setErrors(formatValidationErrors(error));
      }
      return false;
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile || !validateForm()) return;

    setUploading(true);
    try {
      const uploadFormData = new FormData();
      uploadFormData.append('image', selectedFile);
      uploadFormData.append('imageType', formData.imageType);
      uploadFormData.append('bodyPart', formData.bodyPart);
      if (formData.description) uploadFormData.append('description', formData.description);
      if (formData.patientId && user?.role !== 'patient') {
        uploadFormData.append('patientId', formData.patientId);
      }

      await api.post('/images/upload', uploadFormData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      setShowUploadModal(false);
      resetForm();
      fetchImages(pagination.page, currentFilters);
    } catch (error: any) {
      const errorMessage = error.response?.data?.message || 'Failed to upload image';
      setErrors({ submit: errorMessage });
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (imageId: string) => {
    try {
      const response = await api.get(`/images/${imageId}/file`, {
        responseType: 'blob',
      });
      const url = window.URL.createObjectURL(new Blob([response.data]));
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `image-${imageId}.jpg`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error('Error downloading image:', error);
    }
  };

  const handleView = async (imageId: string) => {
    try {
      // Fetch the image as blob and open in new tab
      // This way we can include authentication headers
      const response = await api.get(`/images/${imageId}/view`, {
        responseType: 'blob',
      });
      
      // response.data is already a Blob when responseType: 'blob' is used
      // Get the MIME type from response headers
      const contentType = response.headers['content-type'] || 'image/jpeg';
      
      // Ensure the blob has the correct MIME type from the server
      const blob = response.data instanceof Blob && response.data.type === contentType
        ? response.data
        : new Blob([response.data], { type: contentType });
      
      const url = window.URL.createObjectURL(blob);
      const newWindow = window.open(url, '_blank');
      
      if (newWindow) {
        // Clean up the URL after a delay (browser will handle cleanup when tab closes)
        setTimeout(() => {
          // Don't revoke immediately - let the browser handle it
        }, 1000);
      } else {
        window.URL.revokeObjectURL(url);
        alert('Please allow pop-ups to view images');
      }
    } catch (error: any) {
      console.error('Error viewing image:', error);
      alert(error.response?.data?.message || 'Error viewing image');
    }
  };

  const resetForm = () => {
    setFormData({
      imageType: '',
      bodyPart: '',
      description: '',
      patientId: '',
    });
    setSelectedFile(null);
    setPreview(null);
    setErrors({});
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'uploaded':
        return 'bg-emerald-100 text-emerald-800';
      case 'under_review':
        return 'bg-yellow-100 text-yellow-800';
      case 'diagnosed':
        return 'bg-green-100 text-green-800';
      case 'confirmed':
        return 'bg-purple-100 text-purple-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="flex justify-between items-center mb-6">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Medical Images</h1>
          <p className="mt-2 text-gray-600">Upload and manage medical imaging files</p>
        </div>
        <button
          onClick={() => {
            resetForm();
            setShowUploadModal(true);
          }}
          className="inline-flex items-center px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700"
        >
          <PlusIcon className="h-5 w-5 mr-2" />
          Upload Image
        </button>
      </div>

      <SearchBar
        onSearch={handleSearch}
        placeholder="Search by body part (e.g., Leg, Chest, Head)..."
        filters={[
          {
            name: 'bodyPart',
            label: 'Body Part',
            type: 'text',
            placeholder: 'e.g., Leg, Chest, Head',
          },
          {
            name: 'imageType',
            label: 'Image Type',
            type: 'select',
            options: [
              { value: 'X-Ray', label: 'X-Ray' },
              { value: 'CT Scan', label: 'CT Scan' },
              { value: 'MRI', label: 'MRI' },
              { value: 'Ultrasound', label: 'Ultrasound' },
              { value: 'Mammography', label: 'Mammography' },
            ],
          },
          {
            name: 'status',
            label: 'Status',
            type: 'select',
            options: [
              { value: 'uploaded', label: 'Uploaded' },
              { value: 'under_review', label: 'Under Review' },
              { value: 'diagnosed', label: 'Diagnosed' },
              { value: 'confirmed', label: 'Confirmed' },
            ],
          },
          { name: 'startDate', label: 'Upload From', type: 'date' },
          { name: 'endDate', label: 'Upload To', type: 'date' },
        ]}
        loading={loading}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {loading && !images.length ? (
          <div className="col-span-full text-center py-12">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-600 mx-auto"></div>
          </div>
        ) : images.length === 0 ? (
          <div className="col-span-full text-center py-12">
            <p className="text-gray-500">No images found</p>
          </div>
        ) : (
          images.map((image) => (
            <div key={image._id} className="bg-white rounded-lg shadow-md overflow-hidden">
              <div className="p-4">
                <div className="flex justify-between items-start mb-2">
                  <div>
                    <h3 className="text-lg font-semibold text-gray-900">{image.imageId}</h3>
                    <p className="text-sm text-gray-500">{image.fileName}</p>
                  </div>
                  <span className={`px-2 py-1 text-xs font-semibold rounded-full ${getStatusColor(image.status)}`}>
                    {image.status.replace('_', ' ')}
                  </span>
                </div>
                <div className="mt-2 space-y-1 text-sm">
                  <p><span className="font-medium">Type:</span> {image.imageType}</p>
                  <p><span className="font-medium">Body Part:</span> {image.bodyPart}</p>
                  {image.patientId && (
                    <p><span className="font-medium">Patient:</span> {image.patientId.firstName} {image.patientId.lastName}</p>
                  )}
                  <p><span className="font-medium">Classification:</span> {image.diseaseClassification}</p>
                  <p className="text-gray-500 text-xs">
                    {new Date(image.uploadTimestamp).toLocaleDateString()}
                  </p>
                </div>
                <div className="mt-4 flex gap-2">
                  <button
                    onClick={() => handleView(image._id)}
                    className="flex-1 inline-flex justify-center items-center px-3 py-2 border border-gray-300 rounded-md text-sm font-medium text-gray-700 bg-white hover:bg-gray-50"
                  >
                    <EyeIcon className="h-4 w-4 mr-1" />
                    View
                  </button>
                  <button
                    onClick={() => handleDownload(image._id)}
                    className="flex-1 inline-flex justify-center items-center px-3 py-2 border border-gray-300 rounded-md text-sm font-medium text-gray-700 bg-white hover:bg-gray-50"
                  >
                    <ArrowDownTrayIcon className="h-4 w-4 mr-1" />
                    Download
                  </button>
                </div>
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
                  fetchImages(newPage, currentFilters);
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
                  fetchImages(newPage, currentFilters);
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
                      fetchImages(newPage, currentFilters);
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
                          fetchImages(pageNum, currentFilters);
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
                      fetchImages(newPage, currentFilters);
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

      {showUploadModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
          <div className="relative top-20 mx-auto p-5 border w-full max-w-2xl shadow-lg rounded-md bg-white">
            <div className="mt-3">
              <h3 className="text-lg font-medium text-gray-900 mb-4">Upload Medical Image</h3>
              <form onSubmit={handleUpload} className="space-y-4">
                <ImageUpload
                  onFileSelect={handleFileSelect}
                  preview={preview}
                  onRemove={handleRemoveFile}
                  maxSize={50}
                />
                <FormInput
                  label="Image Type"
                  name="imageType"
                  value={formData.imageType}
                  onChange={handleInputChange}
                  error={errors.imageType}
                  required
                  options={[
                    { value: 'X-Ray', label: 'X-Ray' },
                    { value: 'CT Scan', label: 'CT Scan' },
                    { value: 'MRI', label: 'MRI' },
                    { value: 'Ultrasound', label: 'Ultrasound' },
                    { value: 'Mammography', label: 'Mammography' },
                    { value: 'Other', label: 'Other' },
                  ]}
                />
                <FormInput
                  label="Body Part"
                  name="bodyPart"
                  value={formData.bodyPart}
                  onChange={handleInputChange}
                  error={errors.bodyPart}
                  required
                  placeholder="e.g., Chest, Head, Abdomen"
                />
                <FormInput
                  label="Description"
                  name="description"
                  value={formData.description}
                  onChange={handleInputChange}
                  error={errors.description}
                  textarea
                  rows={3}
                  placeholder="Additional notes or observations..."
                />
                {user?.role !== 'patient' && (
                  <FormInput
                    label="Patient ID (optional)"
                    name="patientId"
                    value={formData.patientId}
                    onChange={handleInputChange}
                    placeholder="Leave empty to use your own patient ID"
                  />
                )}
                {errors.submit && (
                  <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded">
                    {errors.submit}
                  </div>
                )}
                <div className="flex justify-end gap-2 pt-4">
                  <button
                    type="button"
                    onClick={() => {
                      setShowUploadModal(false);
                      resetForm();
                    }}
                    className="px-4 py-2 border border-gray-300 rounded-md text-sm font-medium text-gray-700 bg-white hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={uploading || !selectedFile}
                    className="px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {uploading ? 'Uploading...' : 'Upload Image'}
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

export default Images;
