import React, { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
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
  Bars3Icon,
  XMarkIcon,
  BuildingOfficeIcon,
} from '@heroicons/react/24/outline';

const Sidebar: React.FC = () => {
  const { user, logout } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const isActive = (path: string) => {
    return location.pathname === path;
  };

  const menuItems = [
    {
      path: '/dashboard',
      icon: HomeIcon,
      label: 'Dashboard',
      roles: ['admin', 'doctor', 'radiologist', 'patient'],
    },
    {
      path: '/patients',
      icon: UserGroupIcon,
      label: 'Patients',
      roles: ['admin', 'doctor', 'radiologist'],
    },
    {
      path: '/images',
      icon: PhotoIcon,
      label: 'Images',
      roles: ['admin', 'doctor', 'radiologist', 'patient'],
    },
    {
      path: '/diagnostics',
      icon: DocumentTextIcon,
      label: 'Diagnostics',
      roles: ['admin', 'doctor', 'radiologist', 'patient'],
    },
    {
      path: '/workflow',
      icon: ClipboardDocumentListIcon,
      label: 'Workflow',
      roles: ['admin', 'doctor', 'radiologist'],
    },
    {
      path: '/financial',
      icon: CurrencyDollarIcon,
      label: 'Financial',
      roles: ['admin', 'patient'],
    },
    {
      path: '/profile',
      icon: UserIcon,
      label: 'Profile',
      roles: ['admin', 'doctor', 'radiologist', 'patient'],
    },
  ].filter(item => item.roles.includes(user?.role || ''));

  const getRoleDisplayName = (role: string) => {
    const roleMap: { [key: string]: string } = {
      admin: 'Administrator',
      doctor: 'Doctor',
      radiologist: 'Radiologist',
      patient: 'Patient',
    };
    return roleMap[role] || role;
  };

  const SidebarContent = () => (
    <>
      {/* Logo and Brand */}
      <div className="flex items-center justify-between px-6 py-5 border-b border-emerald-100">
        <div className="flex items-center space-x-3">
          <div className="bg-emerald-600 p-2 rounded-lg">
            <BuildingOfficeIcon className="h-6 w-6 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-gray-900">ABC Healthcare</h1>
            <p className="text-xs text-gray-500">IMS System</p>
          </div>
        </div>
        <button
          onClick={() => setIsMobileMenuOpen(false)}
          className="lg:hidden text-gray-500 hover:text-gray-700"
        >
          <XMarkIcon className="h-6 w-6" />
        </button>
      </div>

      {/* User Info */}
      <div className="px-6 py-4 bg-emerald-50 border-b border-emerald-100">
        <div className="flex items-center space-x-3">
          <div className="bg-emerald-600 rounded-full p-2">
            <UserIcon className="h-5 w-5 text-white" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-sm font-semibold text-gray-900 truncate">
              {user?.firstName} {user?.lastName}
            </p>
            <p className="text-xs text-emerald-700">{getRoleDisplayName(user?.role || '')}</p>
          </div>
        </div>
      </div>

      {/* Navigation Menu */}
      <nav className="flex-1 px-4 py-4 space-y-1 overflow-y-auto">
        {menuItems.map((item) => {
          const Icon = item.icon;
          const active = isActive(item.path);
          return (
            <Link
              key={item.path}
              to={item.path}
              onClick={() => setIsMobileMenuOpen(false)}
              className={`flex items-center space-x-3 px-4 py-3 rounded-lg transition-all duration-200 ${
                active
                  ? 'bg-emerald-600 text-white shadow-md'
                  : 'text-gray-700 hover:bg-emerald-50 hover:text-emerald-700'
              }`}
            >
              <Icon className={`h-5 w-5 ${active ? 'text-white' : 'text-gray-500'}`} />
              <span className="font-medium">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* Logout Button */}
      <div className="px-4 py-4 border-t border-gray-200">
        <button
          onClick={handleLogout}
          className="flex items-center space-x-3 w-full px-4 py-3 rounded-lg text-gray-700 hover:bg-red-50 hover:text-red-700 transition-all duration-200"
        >
          <ArrowRightOnRectangleIcon className="h-5 w-5" />
          <span className="font-medium">Logout</span>
        </button>
      </div>
    </>
  );

  return (
    <>
      {/* Mobile Menu Button */}
      <button
        onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
        className="lg:hidden fixed top-4 left-4 z-50 p-2 bg-white rounded-lg shadow-md text-gray-700 hover:bg-emerald-50"
      >
        <Bars3Icon className="h-6 w-6" />
      </button>

      {/* Mobile Overlay */}
      {isMobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 bg-black bg-opacity-50 z-40"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed top-0 left-0 z-40 h-screen w-64 bg-white border-r border-gray-200 transform transition-transform duration-300 ease-in-out ${
          isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        } lg:translate-x-0 flex flex-col`}
      >
        <SidebarContent />
      </aside>
    </>
  );
};

export default Sidebar;

