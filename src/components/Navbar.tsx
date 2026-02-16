import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import {
  HomeIcon,
  UserIcon,
  PhotoIcon,
  DocumentTextIcon,
  CurrencyDollarIcon,
  ArrowRightOnRectangleIcon,
  UserGroupIcon,
  ClipboardDocumentListIcon,
} from '@heroicons/react/24/outline';

const Navbar: React.FC = () => {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const getRoleBadgeColor = (role: string) => {
    switch (role) {
      case 'admin':
        return 'bg-red-100 text-red-800';
      case 'doctor':
        return 'bg-emerald-100 text-emerald-800';
      case 'radiologist':
        return 'bg-purple-100 text-purple-800';
      case 'patient':
        return 'bg-green-100 text-green-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  return (
    <nav className="bg-white shadow-lg">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between h-16">
          <div className="flex">
            <Link to="/dashboard" className="flex items-center">
              <span className="text-2xl font-bold text-emerald-600">ABC Healthcare IMS</span>
            </Link>
            <div className="hidden sm:ml-6 sm:flex sm:space-x-8">
              <Link
                to="/dashboard"
                className="inline-flex items-center px-1 pt-1 text-sm font-medium text-gray-900 hover:text-emerald-600"
              >
                <HomeIcon className="h-5 w-5 mr-1" />
                Dashboard
              </Link>
              {user && (
                <>
                  {['admin', 'doctor', 'radiologist'].includes(user.role) && (
                    <Link
                      to="/patients"
                      className="inline-flex items-center px-1 pt-1 text-sm font-medium text-gray-500 hover:text-primary-600"
                    >
                      <UserGroupIcon className="h-5 w-5 mr-1" />
                      Patients
                    </Link>
                  )}
                  <Link
                    to="/images"
                    className="inline-flex items-center px-1 pt-1 text-sm font-medium text-gray-500 hover:text-primary-600"
                  >
                    <PhotoIcon className="h-5 w-5 mr-1" />
                    Images
                  </Link>
                  <Link
                    to="/diagnostics"
                    className="inline-flex items-center px-1 pt-1 text-sm font-medium text-gray-500 hover:text-primary-600"
                  >
                    <DocumentTextIcon className="h-5 w-5 mr-1" />
                    Diagnostics
                  </Link>
                  {['admin', 'doctor', 'radiologist'].includes(user.role) && (
                    <Link
                      to="/workflow"
                      className="inline-flex items-center px-1 pt-1 text-sm font-medium text-gray-500 hover:text-primary-600"
                    >
                      <ClipboardDocumentListIcon className="h-5 w-5 mr-1" />
                      Workflow
                    </Link>
                  )}
                  {(user.role === 'patient' || user.role === 'admin') && (
                    <Link
                      to="/financial"
                      className="inline-flex items-center px-1 pt-1 text-sm font-medium text-gray-500 hover:text-primary-600"
                    >
                      <CurrencyDollarIcon className="h-5 w-5 mr-1" />
                      Financial
                    </Link>
                  )}
                  <Link
                    to="/profile"
                    className="inline-flex items-center px-1 pt-1 text-sm font-medium text-gray-500 hover:text-primary-600"
                  >
                    <UserIcon className="h-5 w-5 mr-1" />
                    Profile
                  </Link>
                </>
              )}
            </div>
          </div>
          <div className="flex items-center">
            {user && (
              <>
                <span className={`px-3 py-1 rounded-full text-xs font-semibold ${getRoleBadgeColor(user.role)}`}>
                  {user.role.toUpperCase()}
                </span>
                <span className="ml-4 text-sm text-gray-700">
                  {user.firstName} {user.lastName}
                </span>
                <button
                  onClick={handleLogout}
                  className="ml-4 inline-flex items-center px-4 py-2 border border-transparent text-sm font-medium rounded-md text-white bg-red-600 hover:bg-red-700"
                >
                  <ArrowRightOnRectangleIcon className="h-5 w-5 mr-1" />
                  Logout
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </nav>
  );
};

export default Navbar;

