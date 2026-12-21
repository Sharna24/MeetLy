import { Navigate, Route, Routes } from 'react-router-dom';
import ComingSoon from '../../views/components/ComingSoon';
import AuthLayout from '../../views/layouts/AuthLayout';
import MainLayout from '../../views/layouts/MainLayout';
import Home from '../../views/pages/Home';
import Friends from '../../views/pages/Friends';
import Pokes from '../../views/pages/Pokes';
import GroupPokes from '../../views/pages/GroupPokes';
import Together from '../../views/pages/Together';
import Notifications from '../../views/pages/Notifications';
import Chat from '../../views/pages/Chat';
import Login from '../../views/pages/Login';
import Profile from '../../views/pages/Profile';
import SetupProfile from '../../views/pages/SetupProfile';
import ProtectedRoute from '../../controllers/client/routes/ProtectedRoute';
import { navItems } from '../../controllers/client/routes/navItems';
import Routine from '../../views/pages/Routine';
import FacultyAvailability from '../../views/pages/FacultyAvailability';

import AdminLoginPage from '../../views/pages/adminpages/AdminLoginPage';
import AdminLayout from '../../views/layouts/AdminLayout';
import AdminDashboardPage from '../../views/pages/adminpages/AdminDashboardPage';
import AllUsersPage from '../../views/pages/adminpages/AllUsersPage';
import ReportsPage from '../../views/pages/adminpages/ReportsPage';
import AdminProfilePage from '../../views/pages/adminpages/AdminProfilePage';
import AdminNoticesPage from '../../views/pages/adminpages/AdminNoticesPage';
import AdminNotificationsPage from '../../views/pages/adminpages/AdminNotificationsPage';
import AdminTasksPage from '../../views/pages/adminpages/AdminTasksPage';
import AdminBadgesPage from '../../views/pages/adminpages/AdminBadgesPage';
import AdminBlockReviewsPage from '../../views/pages/adminpages/AdminBlockReviewsPage';
import Notices from '../../views/pages/Notices';
import Privacy from '../../views/pages/Privacy';
import RoutineSharing from '../../views/pages/RoutineSharing';
import FriendRoutine from '../../views/pages/FriendRoutine';
import Feed from '../../views/pages/Feed';
import { AdminRoute } from '../../controllers/client/routes/AdminRoute';
import Sos from '../../views/pages/Sos';
import SafetySettings from '../../views/pages/SafetySettings';


export default function App() {
  return (
    <Routes>
      {/* Before the app: centered card, no menu */}
      <Route element={<AuthLayout />}>
        <Route path="/login" element={<Login />} />
        <Route
          path="/setup-profile"
          element={<ProtectedRoute allowIncomplete><SetupProfile /></ProtectedRoute>}
        />
      </Route>
      <Route path="/admin/login" element={<AdminLoginPage />} />
    {/* Admin area: admin role required, pink collapsible admin sidebar */}
      <Route
        path="/admin"
        element={
          <AdminRoute>
            <AdminLayout />
          </AdminRoute>
        }
      >
        <Route index element={<Navigate to="/admin/dashboard" replace />} />
        <Route path="dashboard" element={<AdminDashboardPage />} />
        <Route path="users" element={<AllUsersPage />} />
        <Route path="badges" element={<AdminBadgesPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="block-reviews" element={<AdminBlockReviewsPage />} />
        <Route path="tasks" element={<AdminTasksPage />} />
        <Route path="notifications" element={<AdminNotificationsPage />} />
        <Route path="profile" element={<AdminProfilePage />} />
        <Route path="notices" element={<AdminNoticesPage />} />
      </Route>
      {/* The app: login required, menu on the side */}
      <Route element={<ProtectedRoute><MainLayout /></ProtectedRoute>}>
        <Route index element={<Home />} />
        <Route path="friends" element={<Friends />} />
        <Route path="pokes" element={<Pokes />} />
        <Route path="group-pokes" element={<GroupPokes />} />
        <Route path="together" element={<Together />} />
        <Route path="notifications" element={<Notifications />} />
        <Route path="chat" element={<Chat />} />
        <Route path="profile" element={<Profile />} />
        <Route path="routine" element={<Routine />} />
        <Route path="faculty" element={<FacultyAvailability />} />
        <Route path="notices" element={<Notices />} />
        <Route path="privacy" element={<Privacy />} />
        <Route path="privacy/ghost-mode" element={<Privacy />} />
        <Route path="privacy/blocked-users" element={<Privacy />} />
        <Route path="privacy/routine-sharing" element={<RoutineSharing />} />
        <Route path="sos" element={<Sos />} />
        <Route path="privacy/safety" element={<SafetySettings />} />
        <Route path="friends/:id/routine" element={<FriendRoutine />} />
        <Route path="feed" element={<Feed />} />
        <Route path="profile" element={<Profile />} />

        {/* Pages not built yet get a "coming soon" page. Replace the element when you build one. */}
        {navItems
          .filter((item) => item.placeholder)
          .map((item) => (
            <Route key={item.path} path={item.path.slice(1)} element={<ComingSoon item={item} />} />
          ))}

        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
