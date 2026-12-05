import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AppProvider } from './context/AppContext';
import { LanguageToggle } from './i18n/LanguageToggle';
import { LandingPage } from './pages/LandingPage';
import { AdminConsolePage } from './pages/AdminConsolePage';
import { ProfessorPortalPage } from './pages/ProfessorPortalPage';
import { StudentPortalPage } from './pages/StudentPortalPage';
import { TeacherDashboardPage } from './pages/TeacherDashboardPage';
import { StudentJoinPage } from './pages/StudentJoinPage';
import { StudentClassroomPage } from './pages/StudentClassroomPage';
import { PresentationPage } from './pages/PresentationPage';

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />

            {/* Restricted Institution IT & Platform Administration Console */}
            <Route path="/admin" element={<AdminConsolePage />} />

            {/* Course-Centric Academic Intelligence Portals */}
            <Route path="/professor" element={<ProfessorPortalPage />} />
            <Route path="/student" element={<StudentPortalPage />} />

            {/* Redirect legacy /teacher bookmark to Professor Portal */}
            <Route path="/teacher" element={<Navigate to="/professor" replace />} />

            {/* Preserved Real-Time Formative Live Diagnostic Quiz Routes */}
            <Route path="/live-studio" element={<TeacherDashboardPage />} />
            <Route path="/join" element={<StudentJoinPage />} />
            <Route path="/join/:code" element={<StudentJoinPage />} />
            <Route path="/classroom/:sessionId" element={<StudentClassroomPage />} />
            <Route path="/present/:sessionId" element={<PresentationPage />} />

            {/* Redirect legacy /careers/* bookmarks cleanly to home */}
            <Route path="/careers/*" element={<Navigate to="/" replace />} />

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <LanguageToggle />
        </BrowserRouter>
      </AppProvider>
    </ErrorBoundary>
  );
}
