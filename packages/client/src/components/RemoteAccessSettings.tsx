import { useEffect, useState, type FormEvent } from 'react';
import type { AppSettings } from '@gfs/shared';
import { remoteApi, type AuditEntry, type AuthStatus, type PairInfo, type TunnelStatus } from '../api/remote';

function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 break-all text-base text-slate-900">{value}</p>
      <button
        type="button"
        className="mt-2 min-h-12 rounded-lg bg-white px-4 text-base font-semibold text-slate-800 ring-1 ring-slate-300"
        onClick={() => void copy()}
      >
        {copied ? 'Copied' : 'Copy link'}
      </button>
    </div>
  );
}

export function RemoteAccessSettings() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [status, setStatus] = useState<AuthStatus | null>(null);
  const [pair, setPair] = useState<PairInfo | null>(null);
  const [tunnel, setTunnel] = useState<TunnelStatus | null>(null);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [officerPassword, setOfficerPassword] = useState('');
  const [stewardPassword, setStewardPassword] = useState('');
  const [remoteUrl, setRemoteUrl] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function refresh() {
    const [nextSettings, nextStatus, nextPair, nextTunnel, nextAudit] = await Promise.all([
      remoteApi.getSettings(),
      remoteApi.status(),
      remoteApi.pairInfo(),
      remoteApi.tunnelStatus(),
      remoteApi.audit(),
    ]);
    setSettings(nextSettings);
    setStatus(nextStatus);
    setPair(nextPair);
    setTunnel(nextTunnel);
    setAudit(nextAudit.entries);
    setRemoteUrl(nextSettings.remote.cloudflareTunnelUrl ?? '');
  }

  useEffect(() => {
    refresh().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : 'Could not load remote access settings.');
    });
  }, []);

  async function savePasswords(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await remoteApi.updateSettings({
        remote: {
          enabled: true,
          officerPassword: officerPassword || undefined,
          stewardPassword: stewardPassword || undefined,
          cloudflareTunnelUrl: remoteUrl.trim() ? remoteUrl.trim() : null,
          tailscaleEnabled: Boolean(tunnel?.tailscaleInstalled),
          cloudflareTunnelEnabled: Boolean(remoteUrl.trim()),
        },
      });
      setOfficerPassword('');
      setStewardPassword('');
      await refresh();
      setMessage('Remote access settings saved.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not save settings.');
    } finally {
      setBusy(false);
    }
  }

  async function toggleLocalhost(enabled: boolean) {
    setBusy(true);
    setError(null);
    try {
      await remoteApi.setLocalhostBypass(enabled);
      await refresh();
      setMessage(enabled ? 'This computer will open without a password.' : 'This computer will ask for a password.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not change the computer sign-in setting.');
    } finally {
      setBusy(false);
    }
  }

  const phonePath = pair?.phoneScanPath ?? '/scan?mode=phone';

  return (
    <section className="space-y-5">
      <div className="rounded-2xl border border-slate-300 bg-white p-5 shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-wide text-slate-500">Remote access</p>
        <h2 className="mt-2 text-3xl font-bold text-slate-900">Phones and other computers</h2>
        <p className="mt-3 text-lg text-slate-700">
          Grievance files stay on this union hall computer. Phones can scan or look up files only while this computer is
          turned on and awake.
        </p>
        <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-base font-semibold text-amber-950">
          Keep this PC powered on. If it sleeps or shuts down, phones cannot reach the files.
        </p>
      </div>

      <form className="rounded-2xl border border-slate-300 bg-white p-5 shadow-sm" onSubmit={savePasswords}>
        <h3 className="text-2xl font-bold">Passwords</h3>
        <p className="mt-2 text-base text-slate-700">
          Officers can change settings, trash, and backups. Stewards can look up files and send scans.
        </p>
        <label className="mt-4 block text-base font-semibold">
          Officer password {settings?.remote.officerPasswordSet ? '(already set)' : '(not set yet)'}
          <input
            className="mt-2 min-h-14 w-full rounded-xl border border-slate-400 px-4 text-xl"
            type="password"
            value={officerPassword}
            onChange={(event) => setOfficerPassword(event.target.value)}
            placeholder="Leave blank to keep the current password"
          />
        </label>
        <label className="mt-4 block text-base font-semibold">
          Steward password {settings?.remote.stewardPasswordSet ? '(already set)' : '(not set yet)'}
          <input
            className="mt-2 min-h-14 w-full rounded-xl border border-slate-400 px-4 text-xl"
            type="password"
            value={stewardPassword}
            onChange={(event) => setStewardPassword(event.target.value)}
            placeholder="Leave blank to keep the current password"
          />
        </label>
        <label className="mt-4 block text-base font-semibold">
          Remote web address, if you use Cloudflare Tunnel
          <input
            className="mt-2 min-h-14 w-full rounded-xl border border-slate-400 px-4 text-lg"
            type="url"
            value={remoteUrl}
            onChange={(event) => setRemoteUrl(event.target.value)}
            placeholder="https://files.example.com"
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="mt-4 min-h-14 w-full rounded-xl bg-slate-900 px-4 text-xl font-semibold text-white disabled:bg-slate-400"
        >
          Save passwords and remote address
        </button>
      </form>

      <div className="rounded-2xl border border-slate-300 bg-white p-5 shadow-sm">
        <h3 className="text-2xl font-bold">This computer</h3>
        <p className="mt-2 text-base text-slate-700">
          When this is on, anyone sitting at the union hall PC can open the files without typing a password.
        </p>
        <button
          type="button"
          disabled={busy}
          className={`mt-4 min-h-14 w-full rounded-xl px-4 text-lg font-semibold ${
            status?.localhostBypass ? 'bg-emerald-700 text-white' : 'bg-slate-100 text-slate-800'
          }`}
          onClick={() => void toggleLocalhost(!(status?.localhostBypass ?? true))}
        >
          {status?.localhostBypass ? 'Password not needed on this PC' : 'Ask for a password on this PC'}
        </button>
      </div>

      <div className="rounded-2xl border border-slate-300 bg-white p-5 shadow-sm">
        <h3 className="text-2xl font-bold">Scan with a phone on hall Wi-Fi</h3>
        <p className="mt-2 text-base text-slate-700">
          Connect the phone to the same Wi-Fi as this computer, then scan the code or open the link.
        </p>
        {pair?.qrDataUrl ? (
          <img src={pair.qrDataUrl} alt="QR code for phone scanning on hall Wi-Fi" className="mx-auto mt-4 h-56 w-56" />
        ) : (
          <p className="mt-4 text-base text-slate-600">No hall Wi-Fi address was found yet.</p>
        )}
        <div className="mt-4 space-y-3">
          {(pair?.localUrls ?? []).map((url) => (
            <CopyRow key={url} label="Hall Wi-Fi link" value={`${url}${phonePath}`} />
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-300 bg-white p-5 shadow-sm">
        <h3 className="text-2xl font-bold">Use files away from the hall</h3>
        {pair?.remoteQrDataUrl ? (
          <img src={pair.remoteQrDataUrl} alt="QR code for remote phone scanning" className="mx-auto mt-4 h-56 w-56" />
        ) : null}
        {pair?.remoteUrl ? <div className="mt-4"><CopyRow label="Remote link" value={`${pair.remoteUrl}${phonePath}`} /></div> : null}

        <div className="mt-5 rounded-xl bg-slate-50 p-4">
          <h4 className="text-xl font-bold">Tailscale (recommended)</h4>
          <p className="mt-2 text-base text-slate-700">
            Tailscale is free for up to 3 users and 100 devices. It keeps the files private and does not put them on the
            public internet.
          </p>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-base text-slate-800">
            <li>On this union hall computer, install Tailscale from tailscale.com and sign in.</li>
            <li>On each phone or home computer, install the Tailscale app and sign in with the same account.</li>
            <li>Leave Tailscale running. Then open the Tailscale address shown below, plus the phone scan page if needed.</li>
          </ol>
          <p className="mt-3 text-base text-slate-800">
            Tailscale on this PC:{' '}
            {tunnel?.tailscaleInstalled
              ? tunnel.tailscaleIp
                ? `ready at ${tunnel.tailscaleIp}`
                : 'installed, address not found yet'
              : 'not installed yet'}
          </p>
        </div>

        <div className="mt-4 rounded-xl bg-slate-50 p-4">
          <h4 className="text-xl font-bold">Cloudflare Tunnel</h4>
          <p className="mt-2 text-base text-slate-700">
            Cloudflare Tunnel can give a private https link for $0/month. Phones do not need an extra app, but the link
            should stay private and every visitor still needs the Officer or Steward password.
          </p>
          <ol className="mt-3 list-decimal space-y-2 pl-5 text-base text-slate-800">
            <li>Create a free Cloudflare account and add a domain you control.</li>
            <li>Install cloudflared on this union hall computer.</li>
            <li>Point the tunnel at this app on the computer, then paste the https address above and save.</li>
          </ol>
          <p className="mt-3 text-base text-slate-800">
            Cloudflare Tunnel program: {tunnel?.cloudflaredInstalled ? 'installed' : 'not installed yet'}
          </p>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-300 bg-white p-5 shadow-sm">
        <h3 className="text-2xl font-bold">Remote activity</h3>
        <p className="mt-2 text-base text-slate-700">Recent sign-ins, file views, uploads, and Officer changes from phones and other computers.</p>
        <div className="mt-4 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-300 text-slate-600">
                <th className="px-2 py-2 font-semibold">When</th>
                <th className="px-2 py-2 font-semibold">Who</th>
                <th className="px-2 py-2 font-semibold">From</th>
                <th className="px-2 py-2 font-semibold">What happened</th>
              </tr>
            </thead>
            <tbody>
              {audit.length === 0 ? (
                <tr>
                  <td className="px-2 py-3 text-slate-600" colSpan={4}>
                    No remote activity yet.
                  </td>
                </tr>
              ) : (
                audit.map((entry) => (
                  <tr key={entry.id} className="border-b border-slate-200">
                    <td className="px-2 py-2 whitespace-nowrap">{new Date(entry.timestamp).toLocaleString()}</td>
                    <td className="px-2 py-2">{entry.role}</td>
                    <td className="px-2 py-2">{entry.ip}</td>
                    <td className="px-2 py-2">{entry.action}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {message ? <p className="rounded-xl bg-emerald-50 px-4 py-3 text-base text-emerald-900">{message}</p> : null}
      {error ? (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-base font-semibold text-red-800" role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
