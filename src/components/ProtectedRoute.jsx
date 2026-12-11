import { Navigate } from 'react-router-dom';
import { useAuthStore } from '../store/authStore';

const ProtectedRoute = ({ children, allowedRoles }) => {
  const { user } = useAuthStore();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  const normalizedAllowed = allowedRoles?.map((r) => String(r).toUpperCase());
  const userRole = String(user.role || '').toUpperCase();

  if (normalizedAllowed && !normalizedAllowed.includes(userRole)) {
    return <Navigate to="/create-indent" replace />;
  }

  return <>{children}</>;
};

export default ProtectedRoute;
