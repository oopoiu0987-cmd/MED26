import AuthCallbackPage from './pages/AuthCallbackPage';
import { lazy, Suspense } from "react";
import { LoadingBlock } from "./components/admin/ui";
import { Route, Routes } from "react-router-dom";
import { OwnerGate, StaffGate } from "./components/admin/guards";
import AdminHome from "./pages/admin/AdminHome";
import BankEditor from "./pages/admin/BankEditor";
import BanksAdmin from "./pages/admin/BanksAdmin";
import LessonsAdmin from "./pages/admin/LessonsAdmin";
import SubjectsAdmin from "./pages/admin/SubjectsAdmin";
import TeamAdmin from './pages/admin/TeamAdmin';
import ChatAdmin from './pages/admin/ChatAdmin';
import FocusRoomsPage from './pages/FocusRoomsPage';
import Layout from "./components/Layout";
import EntryPage from "./pages/EntryPage";
import OnboardingPage from "./pages/OnboardingPage";
import ModulesPage from "./pages/ModulesPage";
import LessonPage from "./pages/LessonPage";
import NotFoundPage from "./pages/NotFoundPage";
import SubjectPage from "./pages/SubjectPage";
import SubjectsPage from "./pages/SubjectsPage";
import WelcomePage from "./pages/WelcomePage";
import BankPage from "./pages/quiz/BankPage";
import StudyPage from "./pages/quiz/StudyPage";
import ExamPage from "./pages/quiz/ExamPage";
import ReviewPage from "./pages/quiz/ReviewPage";
import DeepDivePage from "./pages/quiz/DeepDivePage";
import AiQuestionPage from "./pages/quiz/AiQuestionPage";

const DashboardPage = lazy(() => import("./pages/DashboardPage"));
const ReviewHub = lazy(() => import("./pages/ReviewHub"));
const FlashcardsPage = lazy(() => import("./pages/FlashcardsPage"));
const SimulatorPage = lazy(() => import("./pages/SimulatorPage"));
const PlatformAdmin = lazy(() => import("./pages/admin/PlatformAdmin"));

export default function App() {
  return (
    <Suspense fallback={<LoadingBlock />}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<WelcomePage />} />
          <Route path="auth/callback" element={<AuthCallbackPage/>} />
          <Route path="entry" element={<EntryPage />} />
          <Route path="onboarding" element={<OnboardingPage />} />
          <Route path="modules" element={<ModulesPage />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="focus" element={<FocusRoomsPage />} />
          <Route path="review" element={<ReviewHub />} />
          <Route path="flashcards" element={<FlashcardsPage />} />
          <Route path="simulator" element={<SimulatorPage />} />
          <Route path="subjects" element={<SubjectsPage />} />
          <Route path="subjects/:subjectId" element={<SubjectPage />} />
          <Route
            path="subjects/:subjectId/lessons/:lessonId"
            element={<LessonPage />}
          />
          <Route path="banks/:bankId" element={<BankPage />} />
          <Route path="banks/:bankId/study" element={<StudyPage />} />
          <Route path="banks/:bankId/exam" element={<ExamPage />} />
          <Route path="banks/:bankId/review" element={<ReviewPage />} />
          <Route path="banks/:bankId/deep-dive" element={<DeepDivePage />} />
          <Route path="ai/question/:questionId" element={<AiQuestionPage />} />
          <Route path="admin" element={<StaffGate />}>
            <Route index element={<AdminHome />} />
            <Route path="chat" element={<ChatAdmin />} />
            <Route path="platform" element={<PlatformAdmin />} />
            <Route path="subjects" element={<SubjectsAdmin />} />
            <Route path="subjects/:subjectId" element={<LessonsAdmin />} />
            <Route path="lessons/:lessonId" element={<BanksAdmin />} />
            <Route path="banks/:bankId" element={<BankEditor />} />
            <Route path="team" element={<OwnerGate />}>
              <Route index element={<TeamAdmin />} />
            </Route>
          </Route>
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </Suspense>
  );
}
