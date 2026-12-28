import { useEffect, useState } from 'react';
import { Outlet, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import { api } from './api/client';
import { Layout } from './components/Layout';
import { loginPathFor } from './lib/auth-redirect';
import { BackupPage } from './routes/BackupPage';
import { HomePage } from './routes/HomePage';
import { InboxPage } from './routes/InboxPage';
import { LoginPage } from './routes/LoginPage';
import { ScanPage } from './routes/ScanPage';
import { SearchPage } from './routes/SearchPage';
import { SettingsPage } from './routes/SettingsPage';
import { TrashPage } from './routes/TrashPage';

function AppShell() {
  const navigate = useNavigate();
  const location = useLocation();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .authStatus()
      .then((status) => {
        if (cancelled) {
          return;
        }
        if (status.requiresLogin && !status.authenticated) {
          navigate(loginPathFor(`${location.pathname}${location.search}`), { replace: true });
          return;
        }
        setReady(true);
      })
      .catch(() => {
        if (!cancelled) {
          setReady(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [location.pathname, location.search, navigate]);

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-paper px-4 text-lg font-semibold text-navy-dark">
        Opening grievance files…
      </div>
    );
  }

  return (
    <Layout>
      <Outlet />
    </Layout>
  );
}

export function App() {
  return (
    <Routes>
      <Route
        path="/login"
        element={
          <div className="flex min-h-screen items-center justify-center bg-paper px-4 py-8">
            <LoginPage />
          </div>
        }
      />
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
