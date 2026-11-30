import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import AppLayout from "../components/layout/AppLayout";
import AITutor from "../pages/AITutor";
import Analytics from "../pages/Analytics";
import Dashboard from "../pages/Dashboard";
import Flashcards from "../pages/Flashcards";
import Library from "../pages/Library";
import Login from "../pages/Login";
import Notes from "../pages/Notes";
import Podcasts from "../pages/Podcasts";
import Quizzes from "../pages/Quizzes";
import Settings from "../pages/Settings";
import Signup from "../pages/Signup";
import Upload from "../pages/Upload";

export function AppRoutes() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route path="/" element={<Dashboard />} />
          <Route path="/library" element={<Library />} />
          <Route path="/upload" element={<Upload />} />
          <Route path="/tutor" element={<AITutor />} />
          <Route path="/flashcards" element={<Flashcards />} />
          <Route path="/quizzes" element={<Quizzes />} />
          <Route path="/notes" element={<Notes />} />
          <Route path="/podcasts" element={<Podcasts />} />
          <Route path="/analytics" element={<Analytics />} />
          <Route path="/settings" element={<Settings />} />
        </Route>
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
