import { Outlet, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { BackupPage } from './routes/BackupPage';
import { HomePage } from './routes/HomePage';
import { InboxPage } from './routes/InboxPage';
import { LoginPage } from './routes/LoginPage';
import { ScanPage } from './routes/ScanPage';
import { SearchPage } from './routes/SearchPage';
import { SettingsPage } from './routes/SettingsPage';
import { TrashPage } from './routes/TrashPage';

function AppShell() {
  return (
    <Layout>
      <Outlet />
    </Layout>
  );
}

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<AppShell />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/cabinet/:cabinet" element={<HomePage />} />
        <Route path="/cabinet/:cabinet/drawer/:drawer" element={<HomePage />} />
        <Route path="/cabinet/:cabinet/drawer/:drawer/file/:file" element={<HomePage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/inbox" element={<InboxPage />} />
        <Route path="/scan" element={<ScanPage />} />
        <Route path="/trash" element={<TrashPage />} />
        <Route path="/backup" element={<BackupPage />} />
        <Route path="/settings" element={<SettingsPage />} />
      </Route>
    </Routes>
  );
}
