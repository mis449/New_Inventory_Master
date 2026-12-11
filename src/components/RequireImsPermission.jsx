import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

const RequireImsPermission = ({ permission, pageKey, children }) => {
  const { imsPermissions, pagePermissions, loading } = useAuth();

  if (loading) return null;

  if (pageKey && pagePermissions?.[pageKey]?.read === false) {
    return <Navigate to="/create-indent" replace />;
  }

  if (permission && !imsPermissions?.[permission]) {
    return <Navigate to="/create-indent" replace />;
  }

  return children;
};

export default RequireImsPermission;
