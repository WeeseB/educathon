import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppProvider } from './context/AppContext';
import { LanguageToggle } from './i18n/LanguageToggle';
import { LandingPage } from './pages/LandingPage';

const AdminConsolePage = lazy(() =>
  import('./pages/AdminConsolePage').then((m) => ({ default: m.AdminConsolePage }))
);
const ProfessorPortalPage = lazy(() =>
  import('./pages/ProfessorPortalPage').then((m) => ({ default: m.ProfessorPortalPage }))
);
const StudentPortalPage = lazy(() =>
  import('./pages/StudentPortalPage').then((m) => ({ default: m.StudentPortalPage }))
);
const ParentPortalPage = lazy(() =>
  import('./pages/ParentPortalPage').then((m) => ({ default: m.ParentPortalPage }))
);
const TeacherDashboardPage = lazy(() =>
  import('./pages/TeacherDashboardPage').then((m) => ({ default: m.TeacherDashboardPage }))
);
const StudentJoinPage = lazy(() =>
  import('./pages/StudentJoinPage').then((m) => ({ default: m.StudentJoinPage }))
);
const StudentClassroomPage = lazy(() =>
  import('./pages/StudentClassroomPage').then((m) => ({ default: m.StudentClassroomPage }))
);
const PresentationPage = lazy(() =>
  import('./pages/PresentationPage').then((m) => ({ default: m.PresentationPage }))
);

const PortalSuspenseFallback: React.FC = () => (
  <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] dark:bg-[#0B1120] text-slate-500 dark:text-slate-400 text-sm">
    Loading workspace…
  </div>
);

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <BrowserRouter>
          <Suspense fallback={<PortalSuspenseFallback />}>
            <Routes>
              <Route path="/" element={<LandingPage />} />

              {/* Institution Leadership, Outcomes Compliance & IT Administration Console */}
              <Route path="/admin" element={<AdminConsolePage />} />

              {/* Academic & Classroom Intelligence Portals (Universities & K-12 Schools) */}
              <Route path="/professor" element={<ProfessorPortalPage />} />
              <Route path="/student" element={<StudentPortalPage />} />
              <Route path="/s/:shortCode" element={<StudentPortalPage />} />
              <Route path="/parent" element={<ParentPortalPage />} />

              {/* Redirect legacy /teacher bookmark to Educator Portal */}
              <Route path="/teacher" element={<Navigate to="/professor" replace />} />

              {/* Real-Time Formative Live Diagnostic Quiz Routes */}
              <Route path="/live-studio" element={<TeacherDashboardPage />} />
              <Route path="/join" element={<StudentJoinPage />} />
              <Route path="/join/:code" element={<StudentJoinPage />} />
              <Route path="/classroom/:sessionId" element={<StudentClassroomPage />} />
              <Route path="/present/:sessionId" element={<PresentationPage />} />

              {/* Redirect legacy /careers/* bookmarks cleanly to home */}
              <Route path="/careers/*" element={<Navigate to="/" replace />} />

              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
          <LanguageToggle />
        </BrowserRouter>
      </AppProvider>
    </ErrorBoundary>
  );
}
