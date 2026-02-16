import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../utils/api';
import { ClockIcon, CheckCircleIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';
import { format } from 'date-fns';

interface WorkflowTask {
  _id?: string;
  imageId: string;
  fileName: string;
  imageType: string;
  bodyPart: string;
  status: string;
  patientId: {
    userId: string;
    firstName: string;
    lastName: string;
  };
  uploadTimestamp: string;
  assignedTo?: {
    userId: string;
    firstName: string;
    lastName: string;
  };
}

interface WorkflowStats {
  assigned: { count: number; images: WorkflowTask[] };
  unassignedReview: { count: number; images: WorkflowTask[] };
  uploaded: { count: number; images: WorkflowTask[] };
  awaitingConfirmation: { count: number; images: WorkflowTask[] };
  summary: {
    totalPending: number;
    assignedCount: number;
    unassignedCount: number;
  };
}

interface StaffMember {
  _id: string;
  userId: string;
  firstName: string;
  lastName: string;
  role: string;
  specialization?: string;
}

const Workflow: React.FC = () => {
  const { user } = useAuth();
  const [stats, setStats] = useState<WorkflowStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedTask, setSelectedTask] = useState<WorkflowTask | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [workflowHistory, setWorkflowHistory] = useState<any>(null);
  const [showHistoryModal, setShowHistoryModal] = useState(false);
  const [staffList, setStaffList] = useState<StaffMember[]>([]);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');

  useEffect(() => {
    if (user && ['admin', 'doctor', 'radiologist'].includes(user.role)) {
      fetchWorkflowTasks();
      fetchStaffList();
    }
  }, [user]);

  const fetchWorkflowTasks = async () => {
    setLoading(true);
    try {
      const response = await api.get('/workflow/pending-tasks');
      console.log('Workflow response:', response.data);
      // Backend returns: { success: true, data: { assigned: {...}, unassignedReview: {...}, ... } }
      const workflowData = response.data.data || response.data;
      
      // Ensure all required properties exist with defaults
      const statsData: WorkflowStats = {
        assigned: workflowData.assigned || { count: 0, images: [] },
        unassignedReview: workflowData.unassignedReview || { count: 0, images: [] },
        uploaded: workflowData.uploaded || { count: 0, images: [] },
        awaitingConfirmation: workflowData.awaitingConfirmation || { count: 0, images: [] },
        summary: workflowData.summary || {
          totalPending: 0,
          assignedCount: 0,
          unassignedCount: 0
        }
      };
      
      setStats(statsData);
    } catch (error: any) {
      console.error('Error fetching workflow tasks:', error);
      console.error('Error response:', error.response?.data);
      // Set default empty stats on error
      setStats({
        assigned: { count: 0, images: [] },
        unassignedReview: { count: 0, images: [] },
        uploaded: { count: 0, images: [] },
        awaitingConfirmation: { count: 0, images: [] },
        summary: {
          totalPending: 0,
          assignedCount: 0,
          unassignedCount: 0
        }
      });
    } finally {
      setLoading(false);
    }
  };

  const fetchStaffList = async () => {
    try {
      const response = await api.get('/workflow/staff');
      console.log('Staff list response:', response.data);
      // Extract staff array from response: { success: true, data: { staff: [...] } }
      const staffData = response.data?.data?.staff || response.data?.staff || [];
      // Ensure staffData is an array
      const staffArray = Array.isArray(staffData) ? staffData : [];
      console.log('Parsed staff list:', staffArray);
      setStaffList(staffArray);
    } catch (error: any) {
      console.error('Error fetching staff list:', error);
      console.error('Error response:', error.response?.data);
      setStaffList([]);
    }
  };

  const handleTransition = async (imageId: string, newState: string) => {
    setActionLoading(imageId);
    try {
      // Use _id if available, otherwise use imageId
      const idToUse = selectedTask?._id || imageId;
      await api.put(`/workflow/${idToUse}/transition`, { newState });
      fetchWorkflowTasks();
      setSelectedTask(null);
    } catch (error: any) {
      alert(error.response?.data?.message || 'Failed to transition state');
    } finally {
      setActionLoading(null);
    }
  };

  const handleAssign = async () => {
    if (!selectedTask || !selectedStaffId) {
      alert('Please select a staff member');
      return;
    }

    setActionLoading(selectedTask._id || selectedTask.imageId);
    try {
      const idToUse = selectedTask._id || selectedTask.imageId;
      await api.put(`/workflow/images/${idToUse}/assign`, { staffId: selectedStaffId });
      alert('Image assigned successfully');
      setShowAssignModal(false);
      setSelectedStaffId('');
      fetchWorkflowTasks();
      setSelectedTask(null);
    } catch (error: any) {
      alert(error.response?.data?.message || 'Failed to assign image');
    } finally {
      setActionLoading(null);
    }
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


  if (user?.role === 'patient') {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="text-center">
          <p className="text-gray-600">Patients cannot access workflow management.</p>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-600"></div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="mb-8">
        <h1 className="text-3xl font-bold text-gray-900">Workflow Dashboard</h1>
        <p className="mt-2 text-gray-600">Manage pending tasks and image workflow</p>
      </div>

      {stats && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
            <div className="bg-white rounded-lg shadow p-6">
              <div className="flex items-center">
                <div className="flex-shrink-0 bg-emerald-100 rounded-md p-3">
                  <ClockIcon className="h-6 w-6 text-emerald-600" />
                </div>
                <div className="ml-4">
                  <p className="text-sm font-medium text-gray-500">Assigned Tasks</p>
                  <p className="text-2xl font-semibold text-gray-900">{stats.assigned?.count || 0}</p>
                </div>
              </div>
            </div>
            <div className="bg-white rounded-lg shadow p-6">
              <div className="flex items-center">
                <div className="flex-shrink-0 bg-yellow-100 rounded-md p-3">
                  <ExclamationTriangleIcon className="h-6 w-6 text-yellow-600" />
                </div>
                <div className="ml-4">
                  <p className="text-sm font-medium text-gray-500">Unassigned Review</p>
                  <p className="text-2xl font-semibold text-gray-900">{stats.unassignedReview?.count || 0}</p>
                </div>
              </div>
            </div>
            <div className="bg-white rounded-lg shadow p-6">
              <div className="flex items-center">
                <div className="flex-shrink-0 bg-green-100 rounded-md p-3">
                  <ClockIcon className="h-6 w-6 text-green-600" />
                </div>
                <div className="ml-4">
                  <p className="text-sm font-medium text-gray-500">Uploaded</p>
                  <p className="text-2xl font-semibold text-gray-900">{stats.uploaded?.count || 0}</p>
                </div>
              </div>
            </div>
            <div className="bg-white rounded-lg shadow p-6">
              <div className="flex items-center">
                <div className="flex-shrink-0 bg-purple-100 rounded-md p-3">
                  <CheckCircleIcon className="h-6 w-6 text-purple-600" />
                </div>
                <div className="ml-4">
                  <p className="text-sm font-medium text-gray-500">Awaiting Confirmation</p>
                  <p className="text-2xl font-semibold text-gray-900">{stats.awaitingConfirmation?.count || 0}</p>
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Assigned Tasks */}
            <div className="bg-white rounded-lg shadow">
              <div className="px-6 py-4 border-b border-gray-200">
                <h2 className="text-lg font-semibold text-gray-900">Assigned to Me</h2>
              </div>
              <div className="p-6">
                {!stats.assigned?.images || stats.assigned.images.length === 0 ? (
                  <p className="text-gray-500 text-center py-4">No assigned tasks</p>
                ) : (
                  <div className="space-y-4">
                    {stats.assigned.images.map((task) => (
                      <div
                        key={task._id || task.imageId}
                        className="border border-gray-200 rounded-lg p-4 hover:shadow-md transition-shadow cursor-pointer"
                        onClick={() => setSelectedTask(task)}
                      >
                        <div className="flex justify-between items-start">
                          <div className="flex-1">
                            <h3 className="font-medium text-gray-900">{task.imageId}</h3>
                            <p className="text-sm text-gray-500">{task.fileName}</p>
                            {task.patientId && (
                              <p className="text-sm text-gray-600 mt-1">
                                Patient: {task.patientId.firstName} {task.patientId.lastName}
                              </p>
                            )}
                            <div className="mt-2 flex items-center gap-2">
                              <span className={`px-2 py-1 text-xs font-semibold rounded-full ${getStatusColor(task.status)}`}>
                                {task.status.replace('_', ' ')}
                              </span>
                              <span className="text-xs text-gray-500">
                                {format(new Date(task.uploadTimestamp), 'MMM dd, yyyy')}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Unassigned Tasks */}
            <div className="bg-white rounded-lg shadow">
              <div className="px-6 py-4 border-b border-gray-200">
                <h2 className="text-lg font-semibold text-gray-900">Unassigned Tasks</h2>
              </div>
              <div className="p-6">
                {(!stats.unassignedReview?.images || stats.unassignedReview.images.length === 0) && 
                 (!stats.uploaded?.images || stats.uploaded.images.length === 0) ? (
                  <p className="text-gray-500 text-center py-4">No unassigned tasks</p>
                ) : (
                  <div className="space-y-4">
                    {[...(stats.unassignedReview?.images || []), ...(stats.uploaded?.images || [])].map((task) => (
                      <div
                        key={task._id || task.imageId}
                        className="border border-gray-200 rounded-lg p-4 hover:shadow-md transition-shadow cursor-pointer"
                        onClick={() => setSelectedTask(task)}
                      >
                        <div className="flex justify-between items-start">
                          <div className="flex-1">
                            <h3 className="font-medium text-gray-900">{task.imageId}</h3>
                            <p className="text-sm text-gray-500">{task.fileName}</p>
                            {task.patientId && (
                              <p className="text-sm text-gray-600 mt-1">
                                Patient: {task.patientId.firstName} {task.patientId.lastName}
                              </p>
                            )}
                            <div className="mt-2 flex items-center gap-2">
                              <span className={`px-2 py-1 text-xs font-semibold rounded-full ${getStatusColor(task.status)}`}>
                                {task.status.replace('_', ' ')}
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Task Detail Modal */}
      {selectedTask && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
          <div className="relative top-20 mx-auto p-5 border w-full max-w-2xl shadow-lg rounded-md bg-white">
            <div className="mt-3">
              <div className="flex justify-between items-start mb-4">
                <h3 className="text-lg font-medium text-gray-900">Task Details</h3>
                <button
                  onClick={() => setSelectedTask(null)}
                  className="text-gray-400 hover:text-gray-600"
                >
                  ✕
                </button>
              </div>
              <div className="space-y-4">
                <div>
                  <p className="text-sm font-medium text-gray-500">Image ID</p>
                  <p className="text-gray-900">{selectedTask.imageId}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-gray-500">File Name</p>
                  <p className="text-gray-900">{selectedTask.fileName}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-gray-500">Patient</p>
                  <p className="text-gray-900">
                    {selectedTask.patientId.firstName} {selectedTask.patientId.lastName} ({selectedTask.patientId.userId})
                  </p>
                </div>
                <div>
                  <p className="text-sm font-medium text-gray-500">Image Type</p>
                  <p className="text-gray-900">{selectedTask.imageType}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-gray-500">Body Part</p>
                  <p className="text-gray-900">{selectedTask.bodyPart}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-gray-500">Status</p>
                  <span className={`inline-block px-3 py-1 text-sm font-semibold rounded-full ${getStatusColor(selectedTask.status)}`}>
                    {selectedTask.status.replace('_', ' ')}
                  </span>
                </div>
                {selectedTask.assignedTo && (
                  <div>
                    <p className="text-sm font-medium text-gray-500">Assigned To</p>
                    <p className="text-gray-900">
                      {selectedTask.assignedTo.firstName && selectedTask.assignedTo.lastName
                        ? `${selectedTask.assignedTo.firstName} ${selectedTask.assignedTo.lastName}${selectedTask.assignedTo.userId ? ` (${selectedTask.assignedTo.userId})` : ''}`
                        : selectedTask.assignedTo.userId || 'Unknown'}
                    </p>
                  </div>
                )}
                <div className="pt-4 border-t">
                  <p className="text-sm font-medium text-gray-900 mb-2">Actions</p>
                  <div className="flex gap-2 flex-wrap">
                    {(!selectedTask.assignedTo && (selectedTask.status === 'uploaded' || selectedTask.status === 'under_review')) && (
                      <button
                        onClick={() => {
                          setShowAssignModal(true);
                          setSelectedStaffId('');
                        }}
                        disabled={actionLoading === (selectedTask._id || selectedTask.imageId)}
                        className="px-4 py-2 bg-blue-600 text-white rounded-md hover:bg-blue-700 disabled:opacity-50"
                      >
                        Assign to Staff
                      </button>
                    )}
                    {selectedTask.status === 'uploaded' && (
                      <button
                        onClick={() => handleTransition(selectedTask._id || selectedTask.imageId, 'under_review')}
                        disabled={actionLoading === (selectedTask._id || selectedTask.imageId)}
                        className="px-4 py-2 bg-yellow-600 text-white rounded-md hover:bg-yellow-700 disabled:opacity-50"
                      >
                        Start Review
                      </button>
                    )}
                    {selectedTask.status === 'under_review' && (
                      <button
                        onClick={() => handleTransition(selectedTask._id || selectedTask.imageId, 'diagnosed')}
                        disabled={actionLoading === (selectedTask._id || selectedTask.imageId)}
                        className="px-4 py-2 bg-green-600 text-white rounded-md hover:bg-green-700 disabled:opacity-50"
                      >
                        Mark Diagnosed
                      </button>
                    )}
                    {selectedTask.status === 'diagnosed' && (
                      <button
                        onClick={() => handleTransition(selectedTask._id || selectedTask.imageId, 'confirmed')}
                        disabled={actionLoading === (selectedTask._id || selectedTask.imageId)}
                        className="px-4 py-2 bg-purple-600 text-white rounded-md hover:bg-purple-700 disabled:opacity-50"
                      >
                        Confirm
                      </button>
                    )}
                    <button
                      onClick={async () => {
                        try {
                          const historyResponse = await api.get(`/workflow/images/${selectedTask._id || selectedTask.imageId}/history`);
                          console.log('Workflow history response:', historyResponse.data);
                          // Backend returns: { success: true, data: { image: {...}, history: [...], timeline: [...] } }
                          const history = historyResponse.data.data || historyResponse.data;
                          console.log('Workflow history extracted:', history);
                          console.log('History array:', history?.history);
                          console.log('History length:', history?.history?.length);
                          setWorkflowHistory(history);
                          setShowHistoryModal(true);
                        } catch (error: any) {
                          console.error('Error fetching workflow history:', error);
                          console.error('Error response:', error.response?.data);
                          alert(error.response?.data?.message || 'Failed to fetch workflow history');
                        }
                      }}
                      className="px-4 py-2 bg-gray-600 text-white rounded-md hover:bg-gray-700"
                    >
                      View History
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Workflow History Modal */}
      {showHistoryModal && workflowHistory && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
          <div className="relative top-20 mx-auto p-5 border w-full max-w-3xl shadow-lg rounded-md bg-white">
            <div className="mt-3">
              <div className="flex justify-between items-start mb-4">
                <h3 className="text-lg font-medium text-gray-900">Workflow History</h3>
                <button
                  onClick={() => {
                    setShowHistoryModal(false);
                    setWorkflowHistory(null);
                  }}
                  className="text-gray-400 hover:text-gray-600"
                >
                  ✕
                </button>
              </div>
              <div className="space-y-4">
                <div>
                  <p className="text-sm font-medium text-gray-500">Image ID</p>
                  <p className="text-gray-900">{workflowHistory.image?.imageId}</p>
                </div>
                <div>
                  <p className="text-sm font-medium text-gray-500">Current Status</p>
                  <span className={`inline-block px-3 py-1 text-sm font-semibold rounded-full ${getStatusColor(workflowHistory.image?.currentState || '')}`}>
                    {workflowHistory.image?.currentStateDisplay || workflowHistory.image?.currentState}
                  </span>
                </div>
                <div className="pt-4 border-t">
                  <p className="text-sm font-medium text-gray-900 mb-3">Transition History</p>
                  <div className="space-y-3">
                    {workflowHistory.history && workflowHistory.history.length > 0 ? (
                      workflowHistory.history.map((transition: any, index: number) => (
                        <div key={index} className="border-l-4 border-emerald-500 pl-4 py-2">
                          <div className="flex justify-between items-start">
                            <div>
                              <p className="font-medium text-gray-900">
                                {transition.fromStateDisplay} → {transition.toStateDisplay}
                              </p>
                              {transition.transitionedBy && (
                                <p className="text-sm text-gray-600">
                                  By: {transition.transitionedBy.name} ({transition.transitionedBy.role})
                                </p>
                              )}
                              {transition.reason && (
                                <p className="text-sm text-gray-500 mt-1">Reason: {transition.reason}</p>
                              )}
                              {transition.notes && (
                                <p className="text-sm text-gray-500 mt-1">Notes: {transition.notes}</p>
                              )}
                            </div>
                            <span className="text-xs text-gray-500">
                              {format(new Date(transition.transitionedAt), 'MMM dd, yyyy HH:mm')}
                            </span>
                          </div>
                        </div>
                      ))
                    ) : (
                      <p className="text-gray-500 text-sm">No transition history available</p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Assign to Staff Modal */}
      {showAssignModal && selectedTask && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 overflow-y-auto h-full w-full z-50">
          <div className="relative top-20 mx-auto p-5 border w-full max-w-md shadow-lg rounded-md bg-white">
            <div className="mt-3">
              <div className="flex justify-between items-start mb-4">
                <h3 className="text-lg font-medium text-gray-900">Assign Image to Staff</h3>
                <button
                  onClick={() => {
                    setShowAssignModal(false);
                    setSelectedStaffId('');
                  }}
                  className="text-gray-400 hover:text-gray-600"
                >
                  ✕
                </button>
              </div>
              <div className="space-y-4">
                <div>
                  <p className="text-sm font-medium text-gray-500 mb-2">Image</p>
                  <p className="text-gray-900">{selectedTask.imageId} - {selectedTask.fileName}</p>
                </div>
                <div>
                  <label htmlFor="staffSelect" className="block text-sm font-medium text-gray-700 mb-2">
                    Select Staff Member <span className="text-red-500">*</span>
                  </label>
                  <select
                    id="staffSelect"
                    value={selectedStaffId}
                    onChange={(e) => setSelectedStaffId(e.target.value)}
                    className="w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                  >
                    <option value="">Select a staff member...</option>
                    {staffList.map((staff) => (
                      <option key={staff._id} value={staff._id}>
                        {staff.firstName} {staff.lastName} ({staff.userId}) - {staff.role}
                        {staff.specialization && ` - ${staff.specialization}`}
                      </option>
                    ))}
                  </select>
                  {staffList.length === 0 && (
                    <p className="mt-1 text-sm text-yellow-600">No staff members available</p>
                  )}
                </div>
                <div className="flex justify-end gap-2 pt-4 border-t">
                  <button
                    onClick={() => {
                      setShowAssignModal(false);
                      setSelectedStaffId('');
                    }}
                    className="px-4 py-2 border border-gray-300 rounded-md text-sm font-medium text-gray-700 bg-white hover:bg-gray-50"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleAssign}
                    disabled={!selectedStaffId || actionLoading === (selectedTask._id || selectedTask.imageId)}
                    className="px-4 py-2 border border-transparent rounded-md shadow-sm text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50"
                  >
                    {actionLoading === (selectedTask._id || selectedTask.imageId) ? 'Assigning...' : 'Assign'}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Workflow;

