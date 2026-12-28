import { NavLink, Route, Routes } from 'react-router-dom';
import { BackupPage } from './routes/BackupPage';
import { HomePage } from './routes/HomePage';
import { InboxPage } from './routes/InboxPage';
import { LoginPage } from './routes/LoginPage';
import { ScanPage } from './routes/ScanPage';
import { SearchPage } from './routes/SearchPage';
import { SettingsPage } from './routes/SettingsPage';
import { TrashPage } from './routes/TrashPage';

const links = [
  { to: '/', label: 'Cabinets' },
  { to: '/search', label: 'Search' },
  { to: '/inbox', label: 'Inbox' },
  { to: '/scan', label: 'Scan' },
  { to: '/trash', label: 'Trash' },
  { to: '/backup', label: 'Backup' },
  { to: '/settings', label: 'Settings' },
];

export function App() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-300 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-4">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">USW Local 65B</p>
            <p className="text-2xl font-bold">Grievance Files</p>
          </div>
          <nav className="flex flex-wrap gap-2">
            {links.map((link) => (
              <NavLink
                key={link.to}
                to={link.to}
                className={({ isActive }) =>
                  `rounded-lg px-3 py-2 text-base font-semibold ${
                    isActive ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-800'
                  }`
                }
                end={link.to === '/'}
              >
                {link.label}
              </NavLink>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/search" element={<SearchPage />} />
          <Route path="/inbox" element={<InboxPage />} />
          <Route path="/scan" element={<ScanPage />} />
          <Route path="/trash" element={<TrashPage />} />
          <Route path="/backup" element={<BackupPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/login" element={<LoginPage />} />
        </Routes>
      </main>
    </div>
  );
}
