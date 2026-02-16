import React, { useState, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import api from '../utils/api';

interface ProfileData {
  _id: string;
  userId: string;
  email: string;
  firstName: string;
  lastName: string;
  phoneNumber?: string;
  role: string;
  dateOfBirth?: string;
  address?: {
    street?: string;
    city?: string;
    state?: string;
    zipCode?: string;
    country?: string;
  };
}

const Profile: React.FC = () => {
  const { user: authUser } = useAuth();
  const [profile, setProfile] = useState<ProfileData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchProfile();
  }, [authUser]);

  const fetchProfile = async () => {
    if (!authUser) {
      setLoading(false);
      return;
    }

    try {
      setLoading(true);
      // Fetch full profile data from /api/auth/me which returns complete user info
      const response = await api.get('/auth/me');
      const userData = response.data.data?.user || response.data.user;
      if (userData) {
        setProfile(userData);
      } else {
        // Fallback to auth context user
        setProfile(authUser as ProfileData);
      }
    } catch (error: any) {
      console.error('Error fetching profile:', error);
      // Fallback to auth context user if API call fails
      setProfile(authUser as ProfileData);
    } finally {
      setLoading(false);
    }
  };

  if (!authUser) {
    return null;
  }

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-white shadow rounded-lg p-8">
          <div className="text-center">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-emerald-600 mx-auto"></div>
            <p className="mt-4 text-gray-500">Loading profile...</p>
          </div>
        </div>
      </div>
    );
  }

  // Ensure displayProfile is always ProfileData type by merging authUser if profile is null
  const displayProfile: ProfileData = profile || {
    ...authUser!,
    phoneNumber: undefined,
    dateOfBirth: undefined,
    address: undefined
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="bg-white shadow rounded-lg">
        <div className="px-6 py-4 border-b border-gray-200">
          <h1 className="text-2xl font-bold text-gray-900">Profile Information</h1>
          <p className="mt-1 text-sm text-gray-500">View your profile details (read-only)</p>
        </div>

        <div className="px-6 py-6">
          <div className="space-y-6">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">User ID</label>
              <p className="text-gray-900">{displayProfile.userId || displayProfile._id}</p>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Role</label>
              <span className={`inline-block px-3 py-1 text-sm font-semibold rounded-full ${
                displayProfile.role === 'admin' ? 'bg-red-100 text-red-800' :
                displayProfile.role === 'doctor' ? 'bg-emerald-100 text-emerald-800' :
                displayProfile.role === 'radiologist' ? 'bg-purple-100 text-purple-800' :
                'bg-green-100 text-green-800'
              }`}>
                {displayProfile.role?.toUpperCase() || 'N/A'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">First Name</label>
                <p className="text-gray-900">{displayProfile.firstName || 'N/A'}</p>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Last Name</label>
                <p className="text-gray-900">{displayProfile.lastName || 'N/A'}</p>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Email</label>
              <p className="text-gray-900">{displayProfile.email || 'N/A'}</p>
            </div>

            {displayProfile.phoneNumber && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Phone Number</label>
                <p className="text-gray-900">{displayProfile.phoneNumber}</p>
              </div>
            )}

            {displayProfile.dateOfBirth && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Date of Birth</label>
                <p className="text-gray-900">{new Date(displayProfile.dateOfBirth).toLocaleDateString()}</p>
              </div>
            )}

            {displayProfile.address && (displayProfile.address.street || displayProfile.address.city || displayProfile.address.state) && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Address</label>
                <p className="text-gray-900">
                  {[
                    displayProfile.address.street,
                    displayProfile.address.city,
                    displayProfile.address.state,
                    displayProfile.address.zipCode,
                    displayProfile.address.country
                  ].filter(Boolean).join(', ') || 'N/A'}
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Profile;
