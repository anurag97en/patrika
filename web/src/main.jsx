import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { AppProvider } from './lib/store.jsx';
import Shell from './components/Shell.jsx';
import Home from './pages/Home.jsx';
import { Quiz, Pyq, Challenge, Quizathon } from './pages/Practice.jsx';
import Play from './pages/Play.jsx';
import Upload from './pages/Upload.jsx';
import Telegram from './pages/Telegram.jsx';
import Desk from './pages/Desk.jsx';
import { PrelimsDesk, MainsDesk, WriteAnswer, AnswerView, AnswersList } from './pages/Exam.jsx';
import { Facts, Gs, GsTopic, Entities, Syllabus, SyllabusTag, Writers, Writer, Top, Search, GoToReport } from './pages/Library.jsx';
import { Notes, Saved, Account, Pricing, Updates, Ideas, About } from './pages/Me.jsx';
import './styles.css';

function App() {
  return (
    <Routes>
      <Route element={<Shell />}>
        <Route index element={<Home />} />
        <Route path="e/:date" element={<Home />} />
        <Route path="news/:date/:slug" element={<Home />} />
        <Route path="r/:slug" element={<GoToReport />} />
        <Route path="facts/:date?" element={<Facts />} />
        <Route path="quiz" element={<Quiz />} />
        <Route path="pyq" element={<Pyq />} />
        <Route path="play" element={<Play />} />
        <Route path="challenge/:id" element={<Challenge />} />
        <Route path="quizathon" element={<Quizathon />} />
        <Route path="gs" element={<Gs />} />
        <Route path="gs/:slug" element={<GsTopic />} />
        <Route path="case-law" element={<Entities kind="case_law" />} />
        <Route path="key-data" element={<Entities kind="key_data" />} />
        <Route path="committees" element={<Entities kind="committee" />} />
        <Route path="best-practices" element={<Entities kind="best_practice" />} />
        <Route path="syllabus" element={<Syllabus />} />
        <Route path="syllabus/:tag" element={<SyllabusTag />} />
        <Route path="writers" element={<Writers />} />
        <Route path="writers/:name" element={<Writer />} />
        <Route path="top/:kind" element={<Top />} />
        <Route path="search" element={<Search />} />
        <Route path="notes" element={<Notes />} />
        <Route path="saved" element={<Saved />} />
        <Route path="account" element={<Account />} />
        <Route path="pricing" element={<Pricing />} />
        <Route path="updates" element={<Updates />} />
        <Route path="ideas" element={<Ideas kind="idea" />} />
        <Route path="help" element={<Ideas kind="issue" />} />
        <Route path="about" element={<About />} />
        <Route path="desk" element={<Desk />} />
        <Route path="upload" element={<Upload />} />
        <Route path="upload/:id" element={<Upload />} />
        <Route path="telegram" element={<Telegram />} />
        <Route path="prelims" element={<PrelimsDesk />} />
        <Route path="prelims/day/:date" element={<PrelimsDesk />} />
        <Route path="mains" element={<MainsDesk />} />
        <Route path="mains/day/:date" element={<MainsDesk />} />
        <Route path="mains/write" element={<WriteAnswer />} />
        <Route path="mains/answers" element={<AnswersList />} />
        <Route path="mains/answers/:id" element={<AnswerView />} />
        <Route path="*" element={<div className="page"><h1 className="page-title">Not found</h1></div>} />
      </Route>
    </Routes>
  );
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <AppProvider><App /></AppProvider>
    </BrowserRouter>
  </React.StrictMode>,
);

if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register('/sw.js').catch(() => {});
