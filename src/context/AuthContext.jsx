import React, { createContext, useContext, useState, useEffect, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';
import {
  resolveUserRecord,
  normalizePagePermissions,
  getPageKeyFromPath,
} from '../utils/permissions';

const AuthContext = createContext({
  user: null,
  role: 'admin',
  loading: false,
  pagePermissions: {},
  imsPermissions: { viewDashboard: true, canEdit: true, canWrite: true, canDelete: true, canRead: true },
  hasPagePermission: () => true,
  signOut: async () => {},
});

export const AuthProvider = ({ children }) => {
  const { user: storeUser, logout } = useAuthStore();
  const location = useLocation();
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const refresh = () => setVersion((v) => v + 1);
    window.addEventListener('ims-permissions-updated', refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener('ims-permissions-updated', refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  const resolvedUser = useMemo(() => resolveUserRecord(storeUser), [storeUser, version]);

  const pagePermissions = useMemo(
    () => normalizePagePermissions(resolvedUser?.pagePermissions, resolvedUser?.role || 'admin'),
    [resolvedUser]
  );

  const activePageKey = getPageKeyFromPath(location.pathname);

  const imsPermissions = useMemo(() => {
    const currentPagePerms = activePageKey ? pagePermissions[activePageKey] : null;
    const isAdmin = String(resolvedUser?.role || '').toUpperCase() === 'ADMIN';
    return {
      viewDashboard: pagePermissions.dashboard?.read !== false,
      canRead: currentPagePerms ? currentPagePerms.read !== false : true,
      canWrite: currentPagePerms ? currentPagePerms.write !== false : isAdmin,
      canEdit: currentPagePerms ? currentPagePerms.edit !== false : isAdmin,
      canDelete: currentPagePerms ? currentPagePerms.delete !== false : isAdmin,
    };
  }, [pagePermissions, activePageKey, resolvedUser]);

  const hasPagePermission = (pageKey, action = 'read') => {
    const perms = pagePermissions[pageKey];
    if (!perms) return true;
    return perms[action] !== false;
  };

  const value = useMemo(
    () => ({
      user: resolvedUser,
      role: resolvedUser?.role || 'admin',
      loading: false,
      pagePermissions,
      imsPermissions,
      hasPagePermission,
      signOut: async () => {
        logout();
      },
    }),
    [resolvedUser, pagePermissions, imsPermissions, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => useContext(AuthContext);

export default AuthContext;
