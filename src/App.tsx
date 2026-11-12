import { Route, Routes } from 'react-router-dom';
import { OwnerGate, StaffGate } from './components/admin/guards';
import AdminHome from './pages/admin/AdminHome';
import BankEditor from './pages/admin/BankEditor';
import BanksAdmin from './pages/admin/BanksAdmin';
import LessonsAdmin from './pages/admin/LessonsAdmin';
import SubjectsAdmin from './pages/admin/SubjectsAdmin';
import TeamAdmin from './pages/admin/TeamAdmin';
import Layout from './components/Layout';
import EntryPage from './pages/EntryPage';
import LessonPage from './pages/LessonPage';
import NotFoundPage from './pages/NotFoundPage';
import SubjectPage from './pages/SubjectPage';
import SubjectsPage from './pages/SubjectsPage';
import WelcomePage from './pages/WelcomePage';
import BankPage from './pages/quiz/BankPage';
import StudyPage from './pages/quiz/StudyPage';
import ExamPage from './pages/quiz/ExamPage';
import ReviewPage from './pages/quiz/ReviewPage';
import DeepDivePage from './pages/quiz/DeepDivePage';

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<WelcomePage />} />
        <Route path="entry" element={<EntryPage />} />
        <Route path="subjects" element={<SubjectsPage />} />
        <Route path="subjects/:subjectId" element={<SubjectPage />} />
        <Route path="subjects/:subjectId/lessons/:lessonId" element={<LessonPage />} />
        <Route path="banks/:bankId" element={<BankPage />} />
        <Route path="banks/:bankId/study" element={<StudyPage />} />
        <Route path="banks/:bankId/exam" element={<ExamPage />} />
        <Route path="banks/:bankId/review" element={<ReviewPage />} />
        <Route path="banks/:bankId/deep-dive" element={<DeepDivePage />} />
        <Route path="admin" element={<StaffGate />}>
          <Route index element={<AdminHome />} />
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
  );
}
