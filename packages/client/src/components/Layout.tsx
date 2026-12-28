import { useState, type FormEvent, type ReactNode } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { backupHealth, backupHealthLabel, pendingBackupCount, shouldShowBackupBanner } from '../lib/backup';
import { useIsMobile } from '../lib/hooks';
import { HallStatusProvider, useHallStatus } from './HallStatus';
import { SetupWizard } from './SetupWizard';
import { Button, TextInput } from './ui';

const links = [
  { to: '/', label: 'Filing Cabinets' },
  { to: '/search', label: 'Search' },
  { to: '/scan', label: 'Scan' },
  { to: '/inbox', label: 'Inbox' },
  { to: '/trash', label: 'Safe Trash' },
  { to: '/backup', label: 'Backups' },
  { to: '/settings', label: 'Settings' },
];

function BackupPill() {
  const { backup, backupUnavailable } = useHallStatus();
  if (backupUnavailable) {
    return (
      <NavLink to="/backup" className="rounded-full bg-slate-200 px-3 py-1 text-sm font-bold text-slate-800">
        Backup not connected
      </NavLink>
    );
  }
  const health = backupHealth(backup);
  const tone =
    health === 'synced'
      ? 'bg-ok text-white'
      : health === 'syncing'
        ? 'bg-steel text-white'
        : 'bg-amber-400 text-amber-950';
  return (
    <NavLink to="/backup" className={`rounded-full px-3 py-1 text-sm font-bold ${tone}`}>
      {backupHealthLabel(health)}
    </NavLink>
  );
}

function Shell({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { inboxCount, backup, settingsError } = useHallStatus();
  const [query, setQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const pending = pendingBackupCount(backup);
  const showBanner = shouldShowBackupBanner(backup);
  const isMobile = useIsMobile();

  const onSearch = (event: FormEvent) => {
    event.preventDefault();
    const q = query.trim();
    if (!q) {
      navigate('/search');
      return;
    }
    navigate(`/search?q=${encodeURIComponent(q)}`);
  };

  return (
    <div className="min-h-screen bg-paper text-ink">
      <header className="border-b-4 border-manila-dark bg-navy text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-manila">USW Local 65B</p>
            <p className="text-2xl font-bold">Grievance Files</p>
          </div>
          <div className="flex items-center gap-3">
            <BackupPill />
            <button
              type="button"
              className="min-h-12 rounded-xl bg-white px-4 py-2 text-base font-bold text-navy lg:hidden"
              onClick={() => setMenuOpen((open) => !open)}
            >
              {menuOpen ? 'Close menu' : 'Menu'}
            </button>
          </div>
        </div>
        <form onSubmit={onSearch} className="mx-auto flex max-w-7xl flex-col gap-2 px-4 pb-4 sm:flex-row">
          <label className="sr-only" htmlFor="quick-search">
            Search
          </label>
          <TextInput
            id="quick-search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={isMobile ? 'Search name, grievance #, or word' : 'Search member name, grievance #, or any scanned word...'}
            className="flex-1"
          />
          <Button type="submit" tone="secondary" className="bg-manila text-navy-dark hover:bg-manila-dark">
            Search
          </Button>
        </form>
      </header>

      {showBanner ? (
        <div className="border-b-2 border-amber-600 bg-amber-200 px-4 py-3 text-center text-base font-bold text-amber-950">
          Backup USB drive not plugged in - {pending} files waiting. Plug it in anytime to sync.
        </div>
      ) : null}

      <div className="mx-auto flex max-w-7xl flex-col gap-5 px-4 py-5 lg:flex-row">
        <nav
          className={`${menuOpen ? 'block' : 'hidden'} w-full shrink-0 rounded-2xl border border-slate-300 bg-white p-3 lg:block lg:w-64`}
        >
          <ul className="grid gap-2">
            {links.map((link) => (
              <li key={link.to}>
                <NavLink
                  to={link.to}
                  end={link.to === '/'}
                  onClick={() => setMenuOpen(false)}
                  className={({ isActive }) => {
                    const cabinetsActive = link.to === '/' && location.pathname.startsWith('/cabinet');
                    const active = isActive || cabinetsActive;
                    return `flex min-h-12 items-center justify-between rounded-xl px-3 py-2 text-base font-bold ${
                      active ? 'bg-navy text-white' : 'bg-steel-soft text-navy-dark'
                    }`;
                  }}
                >
                  <span>{link.label}</span>
                  {link.to === '/inbox' && inboxCount !== null ? (
                    <span className="rounded-full bg-manila px-2 py-0.5 text-sm font-bold text-navy-dark">{inboxCount}</span>
                  ) : null}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <main className="min-w-0 flex-1">
          {settingsError ? (
            <p className="mb-4 rounded-xl border-2 border-red-700 bg-red-50 px-4 py-3 text-base font-medium text-red-950">
              {settingsError}
            </p>
          ) : null}
          <SetupWizard />
          {children}
        </main>
      </div>
    </div>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  return (
    <HallStatusProvider>
      <Shell>{children}</Shell>
    </HallStatusProvider>
  );
}
