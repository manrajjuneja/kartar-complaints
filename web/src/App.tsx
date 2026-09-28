import type { ReactNode } from 'react';
import { Navigate, Route, BrowserRouter as Router, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './hooks/useAuth';
import { RefreshProvider } from './hooks/useRefresh';
import { ToastProvider } from './hooks/useToast';
import { AppShell } from './components/AppShell';
import { Spinner } from './components/Ui';

import { LoginPage } from './pages/LoginPage';
import { JoinPage } from './pages/JoinPage';
import { ChangePasswordPage } from './pages/ChangePasswordPage';
import { HomePage } from './pages/HomePage';
import { ComplaintsPage } from './pages/ComplaintsPage';
import { ComplaintDetailPage } from './pages/ComplaintDetailPage';
import { NewComplaintPage } from './pages/NewComplaintPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { ProfilePage } from './pages/ProfilePage';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { PeoplePage } from './pages/PeoplePage';
import { CatalogsPage } from './pages/CatalogsPage';
import { ReportsPage } from './pages/ReportsPage';

function Splash() {
  return (
    <div
      className="auth-screen"
      style={{ alignItems: 'center', justifyContent: 'center', display: 'flex' }}
    >
      <Spinner />
    </div>
  );
}

function CreatorOnly({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (!user?.canCreateComplaints) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function AdminOnly({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (!user?.isAdmin) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function SuperAdminOnly({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  if (!user?.isSuperAdmin) return <Navigate to="/" replace />;
  return <>{children}</>;
}

function AuthenticatedApp() {
  return (
    <AppShell>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/complaints" element={<ComplaintsPage />} />
        <Route
          path="/complaints/new"
          element={
            <CreatorOnly>
              <NewComplaintPage />
            </CreatorOnly>
          }
        />
        <Route path="/complaints/:id" element={<ComplaintDetailPage />} />
        <Route path="/notifications" element={<NotificationsPage />} />
        <Route path="/profile" element={<ProfilePage />} />
        <Route
          path="/admin"
          element={
            <AdminOnly>
              <AdminDashboardPage />
            </AdminOnly>
          }
        />
        <Route
          path="/admin/people"
          element={
            <SuperAdminOnly>
              <PeoplePage />
            </SuperAdminOnly>
          }
        />
        <Route
          path="/admin/catalogs"
          element={
            <AdminOnly>
              <CatalogsPage />
            </AdminOnly>
          }
        />
        <Route
          path="/admin/reports"
          element={
            <AdminOnly>
              <ReportsPage />
            </AdminOnly>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </AppShell>
  );
}

function Gate() {
  const { user, loading } = useAuth();

  if (loading) return <Splash />;
  if (!user) return <LoginPage />;
  if (user.mustChangePassword) return <ChangePasswordPage forced />;

  return <AuthenticatedApp />;
}

export function App() {
  return (
    <Router>
      <ToastProvider>
        <AuthProvider>
          <RefreshProvider>
            <Routes>
              <Route path="/join" element={<JoinPage />} />
              <Route path="/join/:token" element={<JoinPage />} />
              <Route path="*" element={<Gate />} />
            </Routes>
          </RefreshProvider>
        </AuthProvider>
      </ToastProvider>
    </Router>
  );
}
