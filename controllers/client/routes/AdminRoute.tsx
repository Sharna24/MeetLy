import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export function AdminRoute({ children }: { children: JSX.Element }) {
  const { user, loading } = useAuth();
  if (loading) return <div>Loading...</div>;
  if (!user) return <Navigate to="/admin/login" replace />;
  if (user.role !== 'admin' || !user.adminVerified) return <Navigate to="/admin/login" replace />; // the emailed code is needed too
  return children;
}