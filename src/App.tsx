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

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<WelcomePage />} />
        <Route path="entry" element={<EntryPage />} />
        <Route path="subjects" element={<SubjectsPage />} />
        <Route path="subjects/:subjectId" element={<SubjectPage />} />
        <Route path="subjects/:subjectId/lessons/:lessonId" element={<LessonPage />} />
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
