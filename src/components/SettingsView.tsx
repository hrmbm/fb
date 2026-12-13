import React, { useEffect, useState } from 'react';
import { Bell, Check, Copy, KeyRound, LogOut, RefreshCw, Shield } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface SettingsViewProps {
  accessToken: string;
  userEmail: string;
  companionUrl: string;
  companionToken: string;
  onChangeCompanionConfig: (url: string, token: string) => void;
  onSignOut: () => Promise<void>;
}

interface StorageStats {
  dbBytes: number;
  freeQuotaBytes: number;
  counts: Record<string, number>;
  cronJob: { jobname: string; schedule: string; active: boolean } | null;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  accessToken,
  userEmail,
  companionUrl,
  companionToken,
  onChangeCompanionConfig,
  onSignOut,
}) => {
  const [stats, setStats] = useState<StorageStats | null>(null);
  const [statsError, setStatsError] = useState<string | null>(null);
  const [urlDraft, setUrlDraft] = useState(companionUrl);
  const [tokenDraft, setTokenDraft] = useState(companionToken);
  const [savedConfig, setSavedConfig] = useState(false);

  const [newPassword, setNewPassword] = useState('');
  const [pwStatus, setPwStatus] = useState<string | null>(null);
  const [updatingPw, setUpdatingPw] = useState(false);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const [notifPerm, setNotifPerm] = useState(
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported'
  );
  const [loadingStats, setLoadingStats] = useState(false);

  const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string) || '';
  const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string) || '';
  const edgeWebhookUrl = supabaseUrl ? `${supabaseUrl.replace(/\/$/, '')}/functions/v1/ingest-event` : '';

  const loadStats = async () => {
    setLoadingStats(true);
    setStatsError(null);
    try {
      const { data, error } = await supabase.rpc('get_workspace_storage_stats');
      if (error) throw error;
      setStats(data as StorageStats);
    } catch (err) {
      setStatsError(err instanceof Error ? err.message : 'Unable to fetch storage metrics');
    } finally {
      setLoadingStats(false);
    }
  };

  useEffect(() => {
    loadStats();
  }, [accessToken]);

  const handleSaveCompanion = (e: React.FormEvent) => {
    e.preventDefault();
    onChangeCompanionConfig(urlDraft.trim(), tokenDraft.trim());
    setSavedConfig(true);
    window.setTimeout(() => setSavedConfig(false), 1800);
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      setPwStatus('Error: Password minimal 8 karakter.');
      return;
    }
    setUpdatingPw(true);
    setPwStatus(null);
    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
      setNewPassword('');
      setPwStatus('Password operator berhasil diperbarui.');
    } catch (err) {
      setPwStatus(err instanceof Error ? err.message : 'Failed to update password');
    } finally {
      setUpdatingPw(false);
    }
  };

  const copyText = async (id: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedKey(id);
    window.setTimeout(() => setCopiedKey(null), 1500);
  };

  const requestNotifications = async () => {
    if (typeof Notification === 'undefined') return;
    const result = await Notification.requestPermission();
    setNotifPerm(result);
    if (result === 'granted') {
      new Notification('Omni Marketplace Command Center', {
        body: 'Browser & PWA realtime notifications are enabled.',
        icon: './pwa-192x192.png',
      });
    }
  };

  const dbMb = stats ? (stats.dbBytes / (1024 * 1024)).toFixed(2) : '—';
  const dbPct = stats ? Math.min(100, ((stats.dbBytes / stats.freeQuotaBytes) * 100)).toFixed(2) : '0';

  const costRows = [
    {
      component: 'Frontend Hosting (PWA)',
      provider: 'GitHub Pages / Static',
      quota: '1 GB storage · 100 GB/mo bandwidth',
      usage: '100% Static Bundle (Zero Express)',
      limitation: 'Static HTML/JS only; server secrets stay in Supabase',
      upgrade: 'Optional Cloudflare Pages / Vercel Pro',
    },
    {
      component: 'PostgreSQL Database',
      provider: 'Supabase Free',
      quota: '500 MB DB',
      usage: stats ? `${dbMb} MB (${dbPct}%)` : 'Checking...',
      limitation: 'Auto-pauses after 7 days complete inactivity',
      upgrade: 'Supabase Pro ($25/mo) only if > 500 MB',
    },
    {
      component: 'Realtime WebSockets',
      provider: 'Supabase Free',
      quota: '200 concurrent connections',
      usage: '1 active operator session',
      limitation: '200 max simultaneous sockets',
      upgrade: 'Supabase Pro if team > 200 concurrent',
    },
    {
      component: 'Scheduled Operations',
      provider: 'Supabase pg_cron',
      quota: 'Included ($0)',
      usage: stats?.cronJob ? `${stats.cronJob.schedule} (active)` : 'Active on Postgres',
      limitation: 'Pauses if free DB sleeps 7+ days',
      upgrade: 'None required',
    },
    {
      component: 'Browser Isolation',
      provider: 'CloakBrowser / Docker Container',
      quota: '1 concurrent Cloak free; Unlimited Docker/Chromium',
      usage: `${stats?.counts?.profiles ?? 0} profiles mapped`,
      limitation: 'Runs on operator PC or self-hosted container',
      upgrade: 'CloakBrowser Pro or Multi-container VPS',
    },
    {
      component: 'Meta / Marketplace APIs',
      provider: 'API-Free First Policy',
      quota: '$0 mandatory cost',
      usage: 'Human-Assisted + Quick Capture',
      limitation: 'No C2C Marketplace auto-publish API',
      upgrade: 'WhatsApp/Enterprise API strictly optional',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Settings &amp; Cost Monitor</h1>
          <p className="mt-1 text-sm text-slate-600">
            Signed in as <strong>{userEmail}</strong> · 100% GitHub Pages static-compatible workspace.
          </p>
        </div>
        <button
          type="button"
          onClick={async () => {
            await supabase.auth.signOut();
            await onSignOut();
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign Out
        </button>
      </div>

      {/* Preferences & Security */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <form onSubmit={handleSaveCompanion} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">Browser Container / Companion Endpoint</h2>
          <div className="space-y-2">
            <input
              type="url"
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
              placeholder="http://127.0.0.1:47890"
              aria-label="Local Companion URL"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
            />
            <input
              type="password"
              value={tokenDraft}
              onChange={(e) => setTokenDraft(e.target.value)}
              placeholder="Optional X-Companion-Token"
              aria-label="Companion Token"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
            />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[11px] text-emerald-700">{savedConfig ? 'Saved locally!' : ''}</span>
            <button
              type="submit"
              className="rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
            >
              Save Bridge Config
            </button>
          </div>
        </form>

        <form onSubmit={handleChangePassword} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-slate-500" />
            <h2 className="text-sm font-semibold text-slate-900">Operator Security Password</h2>
          </div>
          <input
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New workspace password (min 8 chars)"
            aria-label="New operator password"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-slate-600 truncate">{pwStatus || 'Update your Supabase login password.'}</span>
            <button
              type="submit"
              disabled={updatingPw}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 shrink-0"
            >
              {updatingPw ? 'Saving...' : 'Update Password'}
            </button>
          </div>
        </form>

        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">PWA &amp; Desktop Notifications</h2>
          <p className="text-xs text-slate-600">
            Permission status: <strong className="font-mono">{notifPerm}</strong>
          </p>
          <button
            type="button"
            onClick={requestNotifications}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-300 px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
          >
            <Bell className="h-3.5 w-3.5" />
            Enable Realtime Notifications
          </button>
        </div>
      </div>

      {/* GitHub Pages Deployment Config (Public RLS-Safe Keys Only) */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex items-start gap-2.5">
          <Shield className="mt-0.5 h-4 w-4 text-emerald-700 shrink-0" />
          <div>
            <h2 className="text-sm font-semibold text-slate-900">GitHub Pages Serverless Configuration</h2>
            <p className="text-xs text-slate-600">
              Add these two public RLS-protected variables as GitHub Repository Secrets to deploy independently via{' '}
              <span className="font-mono">.github/workflows/deploy-pages.yml</span>. Server secrets remain safely in Supabase.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3 text-xs">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700">
              <span>VITE_SUPABASE_URL</span>
              <button
                type="button"
                onClick={() => copyText('url', supabaseUrl)}
                className="inline-flex items-center gap-1 text-sky-700 hover:underline"
              >
                {copiedKey === 'url' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copiedKey === 'url' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="mt-1 font-mono text-[11px] text-slate-800 break-all">{supabaseUrl || 'Not configured'}</div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700">
              <span>VITE_SUPABASE_ANON_KEY</span>
              <button
                type="button"
                onClick={() => copyText('anon', supabaseAnonKey)}
                className="inline-flex items-center gap-1 text-sky-700 hover:underline"
              >
                {copiedKey === 'anon' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copiedKey === 'anon' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="mt-1 font-mono text-[11px] text-slate-800 truncate">
              {supabaseAnonKey ? `${supabaseAnonKey.slice(0, 28)}...` : 'Not configured'}
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <div className="flex items-center justify-between text-[11px] font-semibold text-slate-700">
              <span>Live Edge Webhook URL</span>
              <button
                type="button"
                onClick={() => copyText('edge', edgeWebhookUrl)}
                className="inline-flex items-center gap-1 text-sky-700 hover:underline"
              >
                {copiedKey === 'edge' ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                {copiedKey === 'edge' ? 'Copied' : 'Copy'}
              </button>
            </div>
            <div className="mt-1 font-mono text-[11px] text-slate-800 break-all">{edgeWebhookUrl || '—'}</div>
          </div>
        </div>
      </div>

      {/* Cost Monitor Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Cost &amp; Free Quota Monitor</h2>
            <p className="text-xs text-slate-500">Live PostgreSQL RPC telemetry against Supabase Free &amp; GitHub Pages limits.</p>
          </div>
          <button
            type="button"
            onClick={loadStats}
            disabled={loadingStats}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs text-slate-700 hover:bg-slate-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingStats ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {statsError && (
          <div className="border-b border-red-200 bg-red-50 px-5 py-2.5 text-xs text-red-700">
            {statsError}
          </div>
        )}

        {/* Mobile Card Stack */}
        <div className="divide-y divide-slate-100 md:hidden">
          {costRows.map((row) => (
            <div key={row.component} className="p-4 space-y-1.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">{row.component}</span>
                <span className="font-mono text-emerald-700">{row.usage}</span>
              </div>
              <div className="text-slate-600">
                {row.provider} · <span className="font-mono">{row.quota}</span>
              </div>
              <div className="text-slate-500">{row.limitation}</div>
            </div>
          ))}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Component</th>
                <th className="px-4 py-3 font-semibold">Provider</th>
                <th className="px-4 py-3 font-semibold">Free Quota</th>
                <th className="px-4 py-3 font-semibold">Current Usage</th>
                <th className="px-4 py-3 font-semibold">Limitation</th>
                <th className="px-4 py-3 font-semibold">Optional Upgrade</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {costRows.map((row) => (
                <tr key={row.component}>
                  <td className="px-4 py-3 font-semibold text-slate-900">{row.component}</td>
                  <td className="px-4 py-3 text-slate-700">{row.provider}</td>
                  <td className="px-4 py-3 font-mono text-slate-700">{row.quota}</td>
                  <td className="px-4 py-3 font-mono text-emerald-700">{row.usage}</td>
                  <td className="px-4 py-3 text-slate-600">{row.limitation}</td>
                  <td className="px-4 py-3 text-slate-500">{row.upgrade}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
