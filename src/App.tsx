import { Route, Routes } from 'react-router-dom';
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
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
