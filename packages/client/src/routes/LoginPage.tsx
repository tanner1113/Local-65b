import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import type { RemoteRole } from '@gfs/shared';
import { remoteApi, type AuthStatus } from '../api/remote';

function safeNextPath(value: string | null): string {
  if (!value || !value.startsWith('/') || value.startsWith('//')) {
    return '/';
  }
  return value;
}

export function LoginPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const nextPath = useMemo(() => safeNextPath(params.get('next') ?? params.get('redirect')), [params]);
  const [status, setStatus] = useState<AuthStatus | null>(null);
  const [role, setRole] = useState<RemoteRole>('steward');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    remoteApi
      .status()
      .then((next) => {
        if (cancelled) {
          return;
        }
        setStatus(next);
        if (next.authenticated && !next.requiresLogin) {
          navigate(nextPath, { replace: true });
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Could not check sign-in.');
        }
      });
    return () => {
      cancelled = true;
    };
  }, [navigate, nextPath]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await remoteApi.login(role, password);
      navigate(nextPath, { replace: true });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Sign-in failed. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-lg rounded-2xl border border-slate-300 bg-white p-6 shadow-sm">
      <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">USW Local 65B</p>
      <h1 className="mt-2 text-3xl font-bold text-slate-900">Sign in</h1>
      <p className="mt-3 text-lg text-slate-700">
        Use the Officer or Steward password to open grievance files from a phone or another computer.
      </p>

      {status?.isLocalhost && status.localhostBypass ? (
        <p className="mt-4 rounded-xl bg-emerald-50 px-4 py-3 text-base text-emerald-900">
          This union hall computer is already signed in as Officer.
        </p>
      ) : null}

      <div className="mt-6 grid grid-cols-2 gap-3">
        <button
          type="button"
          className={`min-h-14 rounded-xl px-4 text-lg font-semibold ${
            role === 'steward' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-800'
          }`}
          onClick={() => setRole('steward')}
        >
          Steward
        </button>
        <button
          type="button"
          className={`min-h-14 rounded-xl px-4 text-lg font-semibold ${
            role === 'officer' ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-800'
          }`}
          onClick={() => setRole('officer')}
        >
          Officer
        </button>
      </div>

      <form className="mt-6 space-y-4" onSubmit={onSubmit}>
        <label className="block">
          <span className="text-base font-semibold text-slate-800">
            {role === 'officer' ? 'Officer password' : 'Steward password'}
          </span>
          <input
            className="mt-2 min-h-14 w-full rounded-xl border border-slate-400 px-4 text-xl"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
        </label>

        {error ? (
          <p className="rounded-xl bg-red-50 px-4 py-3 text-base font-semibold text-red-800" role="alert">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={busy || password.length === 0}
          className="min-h-14 w-full rounded-xl bg-slate-900 px-4 text-xl font-semibold text-white disabled:bg-slate-400"
        >
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
    </section>
  );
}
