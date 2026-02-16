import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../utils/api';
import {
  PhotoIcon,
  DocumentTextIcon,
  CurrencyDollarIcon,
  UserGroupIcon,
  ClockIcon,
  ClipboardDocumentListIcon,
} from '@heroicons/react/24/outline';
import { Link } from 'react-router-dom';
import { format } from 'date-fns';

interface DashboardStats {
  totalImages: number;
  totalDiagnostics: number;
  totalPatients?: number;
  totalRevenue?: number;
  pendingReviews: number;
}

const Dashboard: React.FC = () => {
  const { user } = useAuth();
  const [stats, setStats] = useState<DashboardStats>({
    totalImages: 0,
    totalDiagnostics: 0,
    pendingReviews: 0,
  });
  const [workflowTasks, setWorkflowTasks] = useState<any>(null);
  const [recentActivities, setRecentActivities] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [activitiesLoading, setActivitiesLoading] = useState(false);
  const [activitiesPagination, setActivitiesPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 0,
  });
  const [userNamesMap, setUserNamesMap] = useState<Record<string, string>>({});


  const formatActivityDetails = (activity: any, isPersonal: boolean = true): string => {
    // human-readable description based on action and resource type
    const action = String(activity.action || '').toUpperCase();
    const resourceType = activity.resourceType || '';
    const resourceId = activity.resourceId || 'N/A';
    const prefix = isPersonal ? 'You ' : '';
    
    
    if (action === 'CREATE') {
      if (resourceType === 'MedicalImage') {
        return `${prefix}uploaded medical image ${resourceId !== 'N/A' ? `(${resourceId})` : ''}`;
      } else if (resourceType === 'Diagnostic') {
        return `${prefix}created diagnostic report ${resourceId !== 'N/A' ? `(${resourceId})` : ''}`;
      } else if (resourceType === 'User') {
        return `${prefix}registered new user ${resourceId !== 'N/A' ? `(${resourceId})` : ''}`;
      } else if (resourceType === 'FinancialRecord') {
        return `${prefix}created financial record ${resourceId !== 'N/A' ? `(${resourceId})` : ''}`;
      }
      return `${prefix}created ${resourceType.toLowerCase()} ${resourceId !== 'N/A' ? `(${resourceId})` : ''}`;
    } else if (action === 'UPDATE') {
      if (resourceType === 'MedicalImage') {
        return `${prefix}updated medical image ${resourceId !== 'N/A' ? `(${resourceId})` : ''}`;
      } else if (resourceType === 'Diagnostic') {
        return `${prefix}updated diagnostic report ${resourceId !== 'N/A' ? `(${resourceId})` : ''}`;
      }
      return `${prefix}updated ${resourceType.toLowerCase()} ${resourceId !== 'N/A' ? `(${resourceId})` : ''}`;
    } else if (action === 'DELETE') {
      return `${prefix}deleted ${resourceType.toLowerCase()} ${resourceId !== 'N/A' ? `(${resourceId})` : ''}`;
    } else if (action === 'LOGIN') {
      return `${prefix}logged into the system`;
    } else if (action === 'LOGOUT') {
      return `${prefix}logged out of the system`;
    } else if (action === 'UPLOAD') {
      return `${prefix}uploaded file ${resourceId !== 'N/A' ? `(${resourceId})` : ''}`;
    } else if (action === 'DOWNLOAD') {
      return `${prefix}downloaded ${resourceType.toLowerCase()} ${resourceId !== 'N/A' ? `(${resourceId})` : ''}`;
    }
    
  
    if (activity.details) {
      try {
        const details = typeof activity.details === 'string' 
          ? (activity.details.trim().startsWith('{') || activity.details.trim().startsWith('[') 
              ? JSON.parse(activity.details) 
              : activity.details)
          : activity.details;
        
        //  JSON details
        if (typeof details === 'object' && details !== null) {
          //  workflow transitions
          if (details.workflowTransition) {
            const { from, to, imageId } = details.workflowTransition;
            return `Image workflow: ${imageId || 'Image'} changed from "${from}" to "${to}"`;
          }
          
          // assignments
          if (details.assignment) {
            return `${prefix}assigned image ${details.assignment.imageId || 'N/A'} to staff member`;
          }
          
          // file upload details
          if (details.fileName || details.imageType) {
            if (isPersonal) {
              return `${prefix}uploaded ${details.fileName || 'file'}${details.imageType ? ` (${details.imageType})` : ''}${details.bodyPart ? ` - ${details.bodyPart}` : ''}`;
            } else {
              const parts = [];
              if (details.fileName) parts.push(`File: ${details.fileName}`);
              if (details.imageType) parts.push(`Type: ${details.imageType}`);
              if (details.bodyPart) parts.push(`Body Part: ${details.bodyPart}`);
              return parts.join(', ') || 'File upload';
            }
          }
          
          // Fallback for other objects
          return `${prefix}${action.toLowerCase()} ${resourceType.toLowerCase()} ${resourceId !== 'N/A' ? `(${resourceId})` : ''}`;
        }
        
        // Handle string details
        if (typeof details === 'string' && details.length > 0) {
          return isPersonal ? `${prefix}${details.toLowerCase()}` : details;
        }
      } catch (error) {
        // If parsing fails, return simple description
        return `${prefix}${action.toLowerCase()} ${resourceType.toLowerCase()} ${resourceId !== 'N/A' ? `(${resourceId})` : ''}`;
      }
    }
    
    // Default fallback
    return `${prefix}${action.toLowerCase()} ${resourceType.toLowerCase()} ${resourceId !== 'N/A' ? `(${resourceId})` : ''}`;
  };

  // Get action display name
  const getActionDisplayName = (action: string): string => {
    const actionMap: { [key: string]: string } = {
      'CREATE': 'Created',
      'READ': 'Viewed',
      'UPDATE': 'Updated',
      'DELETE': 'Deleted',
      'LOGIN': 'Logged In',
      'LOGOUT': 'Logged Out',
      'UPLOAD': 'Uploaded',
      'DOWNLOAD': 'Downloaded',
      'MODIFY': 'Modified',
      'EXPORT': 'Exported',
    };
    return actionMap[action.toUpperCase()] || action;
  };

  useEffect(() => {
    const fetchStats = async () => {
      try {
        if (user?.role === 'patient') {
          const [imagesRes, diagnosticsRes] = await Promise.all([
            api.get('/images'),
            api.get('/diagnostics'),
          ]);
          
          // Extract images count - handle paginated response
          // Backend returns: { success: true, data: { images: [...], pagination: { total, ... } } }
          const imagesData = imagesRes.data.data?.images || imagesRes.data.images || [];
          const imagesCount = imagesRes.data.data?.pagination?.total || imagesRes.data.pagination?.total || imagesRes.data.count || imagesData.length || 0;
          console.log('Patient - Extracted images count:', imagesCount, 'from data:', imagesRes.data.data);
          
          // Extract diagnostics count - handle paginated response
          // Backend returns: { success: true, data: { diagnostics: [...], pagination: { total, ... } } }
          const diagnosticsData = diagnosticsRes.data.data?.diagnostics || diagnosticsRes.data.diagnostics || [];
          const diagnosticsCount = diagnosticsRes.data.data?.pagination?.total || diagnosticsRes.data.pagination?.total || diagnosticsRes.data.count || diagnosticsData.length || 0;
          console.log('Patient - Extracted diagnostics count:', diagnosticsCount, 'from data:', diagnosticsRes.data.data);
          
          setStats({
            totalImages: imagesCount,
            totalDiagnostics: diagnosticsCount,
            pendingReviews: diagnosticsData.filter((d: any) => d.status === 'pending').length,
          });
        } else {
          const [imagesRes, diagnosticsRes, patientsRes, financialRes, workflowRes] = await Promise.all([
            api.get('/images'),
            api.get('/diagnostics'),
            api.get('/patients'),
            user?.role === 'admin' ? api.get('/financial/totals').catch(() => null) : Promise.resolve(null),
            ['admin', 'doctor', 'radiologist'].includes(user?.role || '') 
              ? api.get('/workflow/pending-tasks').catch(() => null)
              : Promise.resolve(null),
          ]);
          
          // Debug logging
          console.log('Dashboard API Responses:', {
            images: imagesRes.data,
            diagnostics: diagnosticsRes.data,
            patients: patientsRes.data,
            financial: financialRes?.data,
            workflow: workflowRes?.data
          });
          
          // Extract images count - handle paginated response
          // Backend returns: { success: true, data: { images: [...], pagination: { total, ... } } }
          const imagesData = imagesRes.data.data?.images || imagesRes.data.images || [];
          const imagesCount = imagesRes.data.data?.pagination?.total || imagesRes.data.pagination?.total || imagesRes.data.count || imagesData.length || 0;
          console.log('Extracted images count:', imagesCount, 'from data:', imagesRes.data.data);
          
          // Extract diagnostics count - handle paginated response
          // Backend returns: { success: true, data: { diagnostics: [...], pagination: { total, ... } } }
          const diagnosticsData = diagnosticsRes.data.data?.diagnostics || diagnosticsRes.data.diagnostics || [];
          const diagnosticsCount = diagnosticsRes.data.data?.pagination?.total || diagnosticsRes.data.pagination?.total || diagnosticsRes.data.count || diagnosticsData.length || 0;
          
          // Extract patients count - handle paginated response
          // Backend returns: { success: true, data: { patients: [...], pagination: { total, ... } } }
          const patientsData = patientsRes.data.data?.patients || patientsRes.data.patients || [];
          const patientsCount = patientsRes.data.data?.pagination?.total || patientsRes.data.pagination?.total || patientsData.length || 0;
          
          // Extract revenue
          const revenue = financialRes?.data?.overall?.totalRevenue || financialRes?.data?.totalRevenue || 0;
          
          // Extract pending reviews
          const pendingReviews = diagnosticsData.filter((d: any) => d.status === 'pending').length;
          
          setStats({
            totalImages: imagesCount,
            totalDiagnostics: diagnosticsCount,
            totalPatients: patientsCount,
            totalRevenue: revenue,
            pendingReviews: pendingReviews,
          });
          
          if (workflowRes?.data) {
            setWorkflowTasks(workflowRes.data);
          }
        }
        
        // Fetch personal recent activities (all users see their own activities with pagination)
        fetchPersonalActivities(1);
      } catch (error: any) {
        console.error('Error fetching stats:', error);
        console.error('Error details:', {
          message: error.message,
          response: error.response?.data,
          status: error.response?.status
        });
        // Set error state or show notification to user
      } finally {
        setLoading(false);
      }
    };

    fetchStats();
  }, [user]);

  // Fetch personal activities with pagination (backend handles filtering and pagination)
  const fetchPersonalActivities = async (page: number = 1) => {
    if (!user?._id) {
      setRecentActivities([]);
      return;
    }

    setActivitiesLoading(true);
    try {
      const userId = user._id;
      const limit = activitiesPagination.limit || 10;
      const skip = (page - 1) * limit;

      let allLogs: any[] = [];
      let total = 0;
      let totalPages = 0;
      
      if (user?.role === 'admin') {
        // Admin users can see all audit logs with pagination and filtering
        // Filter out system logs and routine READ operations on backend
        const params: any = {
          limit,
          skip,
          // Exclude System resource type and routine endpoints - filter meaningful actions
          action: 'CREATE,UPDATE,DELETE,LOGIN,LOGOUT,UPLOAD,DOWNLOAD,MODIFY,EXPORT',
          includeSystem: 'false', // Exclude System resource type
        };
        const auditRes = await api.get('/audit', { params });
        // Handle response structure: { success: true, data: { logs: [...], total, page, limit, totalPages } }
        allLogs = auditRes.data?.data?.logs || auditRes.data?.logs || [];
        total = auditRes.data?.data?.total || auditRes.data?.data?.count || auditRes.data?.total || allLogs.length || 0;
        totalPages = auditRes.data?.data?.totalPages || Math.ceil(total / limit);
      } else {
        // Non-admin users see their own audit logs with pagination and filtering
        // Backend will filter out system logs and routine READ operations
        const params: any = {
          limit,
          skip,
          // Filter to only show meaningful actions (backend will handle)
          action: 'CREATE,UPDATE,DELETE,LOGIN,LOGOUT,UPLOAD,DOWNLOAD,MODIFY,EXPORT',
        };
        const auditRes = await api.get(`/audit/user/${userId}`, { 
          params 
        });
        // Handle response structure: { success: true, data: { logs: [...], total, page, limit, totalPages } }
        allLogs = auditRes.data?.data?.logs || auditRes.data?.logs || [];
        total = auditRes.data?.data?.total || auditRes.data?.data?.count || auditRes.data?.total || allLogs.length || 0;
        totalPages = auditRes.data?.data?.totalPages || Math.ceil(total / limit);
      }
      
      // Backend handles filtering for admin (meaningful actions only), 
      // For non-admin users, they only see their own logs, so filtering is less critical
      // Just ensure we have valid activities
      const meaningfulActivities = allLogs.filter((activity: any) => {
        // Skip invalid activities
        if (!activity || !activity.action) {
          return false;
        }
        // Backend already filters for admin, but we can do basic validation
        return true;
      });
      
      setRecentActivities(meaningfulActivities);
      setActivitiesPagination({
        page,
        limit,
        total,
        totalPages: totalPages || Math.ceil(total / limit) || 1,
      });

      // For admin users, fetch user names/RecordIDs for activities that have userIds
      if (user?.role === 'admin') {
        const uniqueUserIds = Array.from(new Set(
          meaningfulActivities
            .map((a: any) => a.userId)
            .filter((id: any) => id && id.toString && id.toString() !== user._id)
        ));
        
        if (uniqueUserIds.length > 0) {
          fetchUserNames(uniqueUserIds);
        }
      }
    } catch (error: any) {
      console.error('Error fetching personal audit logs:', error.response?.status, error.response?.data?.message);
      setRecentActivities([]);
      setActivitiesPagination(prev => ({ ...prev, total: 0, totalPages: 0 }));
    } finally {
      setActivitiesLoading(false);
    }
  };

  // Fetch user names/RecordIDs for admin display
  const fetchUserNames = async (userIds: any[]) => {
    const namesMap: Record<string, string> = {};
    
    await Promise.all(
      userIds.map(async (userId) => {
        try {
          const userIdStr = userId?.toString ? userId.toString() : String(userId);
          const userRes = await api.get(`/auth/users/${userIdStr}`);
          const userData = userRes.data?.data?.user || userRes.data?.user;
          if (userData) {
            // Use RecordID (userId field like PAT-xxx, DOC-xxx) instead of MongoDB ObjectId
            const displayName = userData.userId || 
              `${userData.firstName || ''} ${userData.lastName || ''}`.trim() || 
              userIdStr;
            namesMap[userIdStr] = displayName;
          }
        } catch (error) {
          // If user fetch fails, use userId as fallback
          const userIdStr = userId?.toString ? userId.toString() : String(userId);
          namesMap[userIdStr] = userIdStr;
        }
      })
    );
    
    setUserNamesMap(prev => ({ ...prev, ...namesMap }));
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-600"></div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-white to-teal-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
        {/* Header Section */}
        <div className="mb-8">
          <h1 className="text-3xl lg:text-4xl font-bold text-gray-900 mb-2">
            Welcome back, {user?.firstName}! 👋
          </h1>
          <p className="text-gray-600 text-lg">
            Here's an overview of your {user?.role === 'patient' ? 'medical records' : 'system'}
          </p>
        </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 mb-8">
        <div className="card overflow-hidden">
          <div className="p-6">
            <div className="flex items-center justify-between">
              <div className="flex-1">
                <p className="text-sm font-medium text-gray-600 mb-1">
                  Total Images
                </p>
                <p className="text-3xl font-bold text-gray-900">
                  {stats.totalImages}
                </p>
              </div>
              <div className="flex-shrink-0 bg-emerald-100 rounded-xl p-3">
                <PhotoIcon className="h-8 w-8 text-emerald-600" />
              </div>
            </div>
          </div>
        </div>

        <div className="card overflow-hidden">
          <div className="p-6">
            <div className="flex items-center justify-between">
              <div className="flex-1">
                <p className="text-sm font-medium text-gray-600 mb-1">
                  Diagnostics
                </p>
                <p className="text-3xl font-bold text-gray-900">
                  {stats.totalDiagnostics}
                </p>
              </div>
              <div className="flex-shrink-0 bg-teal-100 rounded-xl p-3">
                <DocumentTextIcon className="h-8 w-8 text-teal-600" />
              </div>
            </div>
          </div>
        </div>

        {user?.role !== 'patient' && stats.totalPatients !== undefined && (
          <div className="card overflow-hidden">
            <div className="p-6">
              <div className="flex items-center justify-between">
                <div className="flex-1">
                  <p className="text-sm font-medium text-gray-600 mb-1">
                    Total Patients
                  </p>
                  <p className="text-3xl font-bold text-gray-900">
                    {stats.totalPatients}
                  </p>
                </div>
                <div className="flex-shrink-0 bg-cyan-100 rounded-xl p-3">
                  <UserGroupIcon className="h-8 w-8 text-cyan-600" />
                </div>
              </div>
            </div>
          </div>
        )}

        {stats.pendingReviews > 0 && (
          <div className="card overflow-hidden">
            <div className="p-6">
              <div className="flex items-center justify-between">
                <div className="flex-1">
                  <p className="text-sm font-medium text-gray-600 mb-1">
                    Pending Reviews
                  </p>
                  <p className="text-3xl font-bold text-gray-900">
                    {stats.pendingReviews}
                  </p>
                </div>
                <div className="flex-shrink-0 bg-amber-100 rounded-xl p-3">
                  <ClockIcon className="h-8 w-8 text-amber-600" />
                </div>
              </div>
            </div>
          </div>
        )}

        {workflowTasks && workflowTasks.summary && (
          <Link to="/workflow" className="card overflow-hidden hover:shadow-lg transition-all duration-200 group">
            <div className="p-6">
              <div className="flex items-center justify-between">
                <div className="flex-1">
                  <p className="text-sm font-medium text-gray-600 mb-1">
                    Pending Tasks
                  </p>
                  <p className="text-3xl font-bold text-gray-900 group-hover:text-emerald-600 transition-colors">
                    {workflowTasks.summary.totalPending}
                  </p>
                </div>
                <div className="flex-shrink-0 bg-purple-100 rounded-xl p-3 group-hover:bg-purple-200 transition-colors">
                  <ClipboardDocumentListIcon className="h-8 w-8 text-purple-600" />
                </div>
              </div>
            </div>
          </Link>
        )}

        {user?.role === 'admin' && stats.totalRevenue !== undefined && (
          <div className="card overflow-hidden">
            <div className="p-6">
              <div className="flex items-center justify-between">
                <div className="flex-1">
                  <p className="text-sm font-medium text-gray-600 mb-1">
                    Total Revenue
                  </p>
                  <p className="text-3xl font-bold text-gray-900">
                    ${stats.totalRevenue.toFixed(2)}
                  </p>
                </div>
                <div className="flex-shrink-0 bg-emerald-100 rounded-xl p-3">
                  <CurrencyDollarIcon className="h-8 w-8 text-emerald-600" />
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Personal Recent Activities - All users see their own activities */}
      <div className="mt-8">
        <h2 className="text-2xl font-bold text-gray-900 mb-6">Personal Recent Activities</h2>
        {activitiesLoading && recentActivities.length === 0 ? (
          <div className="bg-white shadow rounded-lg p-6">
            <div className="text-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600 mx-auto"></div>
              <p className="mt-2 text-gray-500">Loading activities...</p>
            </div>
          </div>
        ) : recentActivities.length > 0 ? (
          <>
            <div className="card overflow-hidden">
              <ul className="divide-y divide-gray-200">
                {recentActivities.map((activity: any, index: number) => {
                  // Determine if this is personal (non-admin always personal, admin only if it's their own activity)
                  // For non-admin users, always use "You" format; for admin, use "You" only for their own activities
                  const isPersonal = user?.role !== 'admin' || (activity.userId?.toString() === user?._id?.toString());
                  const formattedDetails = formatActivityDetails(activity, isPersonal);
                  const actionName = getActionDisplayName(
                    typeof activity.action === 'string' ? activity.action : String(activity.action || 'UNKNOWN')
                  );
                  const timestamp = activity.timestamp 
                    ? format(new Date(activity.timestamp), 'MMM dd, yyyy HH:mm')
                    : 'Unknown time';
                  
                  // Safely extract resource type for display
                  const resourceType = typeof activity.resourceType === 'string' 
                    ? activity.resourceType 
                    : activity.resourceType?.name || activity.resourceType?.type || null;
                  
                  // For admin, show user name/RecordID if available, otherwise show RecordID
                  let userDisplay = null;
                  if (user?.role === 'admin' && activity.userId && !isPersonal) {
                    const userIdStr = activity.userId?.toString ? activity.userId.toString() : String(activity.userId);
                    userDisplay = userNamesMap[userIdStr] || userIdStr;
                  }
                  
                  return (
                    <li key={activity._id || activity.auditId || index} className="px-6 py-4 hover:bg-gray-50 transition-colors">
                      <div className="flex items-start justify-between">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                              activity.action === 'CREATE' || activity.action === 'UPLOAD' ? 'bg-green-100 text-green-800' :
                              activity.action === 'UPDATE' || activity.action === 'MODIFY' ? 'bg-blue-100 text-blue-800' :
                              activity.action === 'DELETE' ? 'bg-red-100 text-red-800' :
                              activity.action === 'LOGIN' || activity.action === 'LOGOUT' ? 'bg-purple-100 text-purple-800' :
                              'bg-emerald-100 text-emerald-800'
                            }`}>
                              {actionName}
                            </span>
                            {resourceType && (
                              <span className="text-xs text-gray-500 bg-gray-100 px-2 py-0.5 rounded">
                                {resourceType}
                              </span>
                            )}
                          </div>
                          <p className="mt-1 text-sm text-gray-700">
                            {formattedDetails}
                          </p>
                          {userDisplay && (
                            <p className="mt-1 text-xs text-gray-500">
                              User: {userDisplay}
                            </p>
                          )}
                        </div>
                        <div className="ml-4 flex-shrink-0">
                          <p className="text-xs text-gray-500 whitespace-nowrap">
                            {timestamp}
                          </p>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
            
            {/* Pagination Controls */}
            {activitiesPagination.totalPages > 1 && (
              <div className="mt-4 flex items-center justify-between border-t border-gray-200 bg-white px-4 py-3 sm:px-6 rounded-b-lg">
                <div className="flex flex-1 justify-between sm:hidden">
                  <button
                    onClick={() => fetchPersonalActivities(activitiesPagination.page - 1)}
                    disabled={activitiesPagination.page === 1 || activitiesLoading}
                    className="relative inline-flex items-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Previous
                  </button>
                  <button
                    onClick={() => fetchPersonalActivities(activitiesPagination.page + 1)}
                    disabled={activitiesPagination.page === activitiesPagination.totalPages || activitiesLoading}
                    className="relative ml-3 inline-flex items-center rounded-md border border-gray-300 bg-white px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Next
                  </button>
                </div>
                <div className="hidden sm:flex sm:flex-1 sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm text-gray-700">
                      Showing <span className="font-medium">{activitiesPagination.total > 0 ? (activitiesPagination.page - 1) * activitiesPagination.limit + 1 : 0}</span> to{' '}
                      <span className="font-medium">
                        {Math.min(activitiesPagination.page * activitiesPagination.limit, activitiesPagination.total)}
                      </span>{' '}
                      of <span className="font-medium">{activitiesPagination.total}</span> activities
                    </p>
                  </div>
                  <div>
                    <nav className="isolate inline-flex -space-x-px rounded-md shadow-sm" aria-label="Pagination">
                      <button
                        onClick={() => fetchPersonalActivities(activitiesPagination.page - 1)}
                        disabled={activitiesPagination.page === 1 || activitiesLoading}
                        className="relative inline-flex items-center rounded-l-md px-2 py-2 text-gray-400 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 focus:z-20 focus:outline-offset-0 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <span className="sr-only">Previous</span>
                        <svg className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                          <path fillRule="evenodd" d="M12.79 5.23a.75.75 0 01-.02 1.06L8.832 10l3.938 3.71a.75.75 0 11-1.04 1.08l-4.5-4.25a.75.75 0 010-1.08l4.5-4.25a.75.75 0 011.06.02z" clipRule="evenodd" />
                        </svg>
                      </button>
                      {Array.from({ length: Math.min(5, activitiesPagination.totalPages) }, (_, i) => {
                        let pageNum: number;
                        if (activitiesPagination.totalPages <= 5) {
                          pageNum = i + 1;
                        } else if (activitiesPagination.page <= 3) {
                          pageNum = i + 1;
                        } else if (activitiesPagination.page >= activitiesPagination.totalPages - 2) {
                          pageNum = activitiesPagination.totalPages - 4 + i;
                        } else {
                          pageNum = activitiesPagination.page - 2 + i;
                        }
                        
                        return (
                          <button
                            key={pageNum}
                            onClick={() => fetchPersonalActivities(pageNum)}
                            disabled={activitiesLoading}
                            className={`relative inline-flex items-center px-4 py-2 text-sm font-semibold ${
                              activitiesPagination.page === pageNum
                                ? 'z-10 bg-emerald-600 text-white focus:z-20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600'
                                : 'text-gray-900 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 focus:z-20 focus:outline-offset-0'
                            } ${activitiesLoading ? 'opacity-50 cursor-not-allowed' : ''}`}
                          >
                            {pageNum}
                          </button>
                        );
                      })}
                      <button
                        onClick={() => fetchPersonalActivities(activitiesPagination.page + 1)}
                        disabled={activitiesPagination.page === activitiesPagination.totalPages || activitiesLoading}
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
          </>
        ) : (
          <div className="bg-white shadow rounded-lg p-6">
            <p className="text-gray-500 text-center">
              No recent activities to display. Your activities will appear here as you use the system.
            </p>
          </div>
        )}
      </div>
      </div>
    </div>
  );
};

export default Dashboard;

