import { Navigate, Route, Routes } from 'react-router-dom';
import ComingSoon from './components/ComingSoon';
import AuthLayout from './layouts/AuthLayout';
import MainLayout from './layouts/MainLayout';
import Home from './Pages/Home';
import Friends from './Pages/Friends';
import Pokes from './Pages/Pokes';
import GroupPokes from './Pages/GroupPokes';
import Together from './Pages/Together';
import Notifications from './Pages/Notifications';
import Chat from './Pages/Chat';
import Login from './Pages/Login';
import Profile from './Pages/Profile';
import SetupProfile from './Pages/SetupProfile';
import ProtectedRoute from './routes/ProtectedRoute';
import { navItems } from './routes/navItems';
import Routine from './Pages/Routine';
import FacultyAvailability from './Pages/FacultyAvailability';

import AdminLoginPage from './Pages/adminpages/AdminLoginPage';
import AdminLayout from './layouts/AdminLayout';
import AdminDashboardPage from './Pages/adminpages/AdminDashboardPage';
import AllUsersPage from './Pages/adminpages/AllUsersPage';
import ReportsPage from './Pages/adminpages/ReportsPage';
import AdminProfilePage from './Pages/adminpages/AdminProfilePage';
import AdminNoticesPage from './Pages/adminpages/AdminNoticesPage';
import AdminNotificationsPage from './Pages/adminpages/AdminNotificationsPage';
import AdminTasksPage from './Pages/adminpages/AdminTasksPage';
import AdminBadgesPage from './Pages/adminpages/AdminBadgesPage';
import AdminBlockReviewsPage from './Pages/adminpages/AdminBlockReviewsPage';
import Notices from './Pages/Notices';
import Privacy from './Pages/Privacy';
import RoutineSharing from './Pages/RoutineSharing';
import FriendRoutine from './Pages/FriendRoutine';
import Feed from './Pages/Feed';
import { AdminRoute } from './routes/AdminRoute';
import Sos from './Pages/Sos';
import SafetySettings from './Pages/SafetySettings';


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
