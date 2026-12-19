import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { ComposerPage } from './pages/ComposerPage';
import { ScheduledPostsPage } from './pages/ScheduledPostsPage';
import { CalendarPage } from './pages/CalendarPage';
import { PostsListPage } from './pages/PostsListPage';
import { MediaLibraryPage } from './pages/MediaLibraryPage';
import { AnalyticsPage } from './pages/AnalyticsPage';
import { AccountsPage } from './pages/AccountsPage';
import { SettingsPage } from './pages/SettingsPage';
import { AiStudioPage } from './pages/AiStudioPage';
import { AutomationCenterPage } from './pages/AutomationCenterPage';
import { AiAgentsPage } from './pages/AiAgentsPage';
import { BulkImporterPage } from './pages/BulkImporterPage';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-xs text-slate-500">
        Loading LINKFLOW...
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route path="bulk-import" element={<BulkImporterPage />} />
            <Route path="ai-studio" element={<AiStudioPage />} />
            <Route path="compose" element={<ComposerPage />} />
            <Route path="scheduled" element={<ScheduledPostsPage />} />
            <Route path="calendar" element={<CalendarPage />} />
            <Route path="automations" element={<AutomationCenterPage />} />
            <Route path="agents" element={<AiAgentsPage />} />
            <Route
              path="drafts"
              element={
                <PostsListPage
                  status="draft"
                  title="Drafts"
                  subtitle="Saved post drafts ready for editing or scheduling."
                />
              }
            />
            <Route
              path="published"
              element={
                <PostsListPage
                  status="published"
                  title="Published Posts"
                  subtitle="History of posts published to LinkedIn."
                />
              }
            />
            <Route path="media" element={<MediaLibraryPage />} />
            <Route path="analytics" element={<AnalyticsPage />} />
            <Route path="accounts" element={<AccountsPage />} />
            <Route path="settings" element={<SettingsPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
