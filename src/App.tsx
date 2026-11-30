import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FEATURES } from './config/features';
import { AppProvider } from './context/AppContext';
import { DomTranslator, LanguageToggle } from './i18n/LanguageToggle';
import { TooltipProvider } from './design/ui/Tooltip';
import { LandingPage } from './pages/LandingPage';
import { ProfessorPortalPage } from './pages/ProfessorPortalPage';
import { StudentPortalPage } from './pages/StudentPortalPage';
import { TeacherDashboardPage } from './pages/TeacherDashboardPage';
import { StudentJoinPage } from './pages/StudentJoinPage';
import { StudentClassroomPage } from './pages/StudentClassroomPage';
import { PresentationPage } from './pages/PresentationPage';
import { CareerLandingPage } from './pages/CareerLandingPage';
import { CareerAssessmentPage } from './pages/CareerAssessmentPage';
import { CareerResultsPage } from './pages/CareerResultsPage';
import { CareerExplorePage } from './pages/CareerExplorePage';
import { CareerAboutPage } from './pages/CareerAboutPage';

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <TooltipProvider>
        <BrowserRouter>
          <Routes>
            <Route path="/" element={<LandingPage />} />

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

            {/* Paused Career Orientation Module — preserved cleanly behind feature flag */}
            {FEATURES.careerOrientation ? (
              <>
                <Route path="/careers" element={<CareerLandingPage />} />
                <Route path="/careers/assessment" element={<CareerAssessmentPage />} />
                <Route path="/careers/results" element={<CareerResultsPage />} />
                <Route path="/careers/explore" element={<CareerExplorePage />} />
                <Route path="/careers/explore/:code" element={<CareerExplorePage />} />
                <Route path="/careers/about" element={<CareerAboutPage />} />
              </>
            ) : (
              <Route path="/careers/*" element={<Navigate to="/" replace />} />
            )}

            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <LanguageToggle />
          <DomTranslator />
        </BrowserRouter>
        </TooltipProvider>
      </AppProvider>
    </ErrorBoundary>
  );
}
