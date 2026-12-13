import React, { useState } from 'react';
import { Activity, Box, Download, ExternalLink, RefreshCw, Send, Server } from 'lucide-react';
import type { WorkspaceData } from '../hooks/useWorkspaceData';
import type { CompanionHealth } from '../lib/adapters/browserAdapter';
import { CHANNEL_ADAPTERS } from '../lib/adapters/channelAdapter';
import { computeRealtimeLatencyMetrics } from '../lib/domain';
import { downloadCompanionScript } from '../lib/companionScript';

interface IntegrationViewProps {
  userId: string;
  accessToken: string;
  data: WorkspaceData;
  companionUrl: string;
  companionHealth: CompanionHealth;
  reconnectCount: number;
  onRecheckCompanion: () => Promise<void>;
  onRefresh: () => Promise<void>;
}

export const IntegrationView: React.FC<IntegrationViewProps> = ({
  userId,
  accessToken,
  data,
  companionUrl,
  companionHealth,
  reconnectCount,
  onRecheckCompanion,
  onRefresh,
}) => {
  const latency = computeRealtimeLatencyMetrics(data.integrationEvents);
  const [testingEdge, setTestingEdge] = useState(false);
  const [edgeResult, setEdgeResult] = useState<string | null>(null);

  const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string) || '';
  const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string) || '';

  const handleTestLiveEdgeFunction = async () => {
    if (!supabaseUrl) return;
    setTestingEdge(true);
    setEdgeResult(null);
    const started = performance.now();
    try {
      const resp = await fetch(`${supabaseUrl.replace(/\/$/, '')}/functions/v1/ingest-event`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
          ...(supabaseAnonKey ? { apikey: supabaseAnonKey } : {}),
        },
        body: JSON.stringify({
          owner_id: userId,
          source_type: 'manual_inbox',
          event_name: 'live_connectivity_probe',
          dedup_key: `probe-${userId.slice(0, 8)}-${Date.now()}`,
          data: { tested_from: window.location.origin },
        }),
      });
      const json = await resp.json();
      const roundtrip = Math.round(performance.now() - started);
      if (!resp.ok) throw new Error(json.error || `HTTP ${resp.status}`);
      setEdgeResult(
        `Live Edge Function OK (${resp.status} ${json.status}) · Server latency ${json.latency_ms} ms · Round-trip ${roundtrip} ms`
      );
      await onRefresh();
    } catch (err) {
      setEdgeResult(`Edge test error: ${err instanceof Error ? err.message : 'Request failed'}`);
    } finally {
      setTestingEdge(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">
            Browser Containers, Integrations &amp; Realtime
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Isolated Chromium/Docker containers for direct Facebook login, CloakBrowser bridge, and live Edge Function telemetry.
          </p>
        </div>
        <button
          type="button"
          onClick={handleTestLiveEdgeFunction}
          disabled={testingEdge}
          className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
        >
          <Send className="h-3.5 w-3.5" />
          {testingEdge ? 'Testing Live Edge...' : 'Test Live Edge Function'}
        </button>
      </div>

      {edgeResult && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900 font-medium">
          {edgeResult}
        </div>
      )}

      {/* Local Companion & CloakBrowser Card */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <Server className="h-5 w-5 text-slate-700" />
            <div>
              <h2 className="text-sm font-semibold text-slate-900">
                Browser Container &amp; CloakBrowser Bridge (v{companionHealth.agentVersion || '2.0'})
              </h2>
              <p className="text-xs text-slate-500">
                Target: <span className="font-mono">{companionUrl}</span> · Status:{' '}
                <span className={companionHealth.online ? 'font-semibold text-emerald-700' : 'font-semibold text-amber-700'}>
                  {companionHealth.online
                    ? `Online (${companionHealth.genericBrowserBinary || 'Browser detected'})`
                    : 'Offline (Manual fallback active)'}
                </span>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {companionHealth.novncUrl && (
              <a
                href={companionHealth.novncUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open Container Desktop (noVNC)
              </a>
            )}
            <button
              type="button"
              onClick={onRecheckCompanion}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Test Connection
            </button>
            <button
              type="button"
              onClick={downloadCompanionScript}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" />
              Download Companion Script
            </button>
          </div>
        </div>

        {/* Active container sessions if companion online */}
        {companionHealth.activeGenericProfiles && companionHealth.activeGenericProfiles.length > 0 && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs">
            <div className="font-semibold text-emerald-900 mb-1">
              Active Isolated Container Sessions ({companionHealth.activeGenericProfiles.length}):
            </div>
            <div className="space-y-1">
              {companionHealth.activeGenericProfiles.map((sess) => (
                <div key={sess.name} className="flex items-center justify-between font-mono text-[11px] text-emerald-800">
                  <span>{sess.name} (PID {sess.pid})</span>
                  <span>Started {new Date(sess.startedAt).toLocaleTimeString()}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 space-y-1.5">
            <p className="font-semibold text-slate-900">Option A · Run on Your Desktop (Node 18+ + Chrome/CloakBrowser):</p>
            <pre className="font-mono text-[11px] bg-white border border-slate-200 rounded p-2 overflow-x-auto">
              node omni-local-companion.mjs
            </pre>
            <p className="text-[11px] text-slate-500">
              Auto-detects Chrome, Edge, Chromium, Playwright, or CloakBrowser-Manager (`http://127.0.0.1:4000`). Includes Private Network Access (PNA) + GitHub Pages CORS headers.
            </p>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-700 space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-slate-900">
              <Box className="h-3.5 w-3.5 text-slate-600" />
              Option B · Isolated Docker Browser Container (Chromium + noVNC):
            </div>
            <pre className="font-mono text-[11px] bg-white border border-slate-200 rounded p-2 overflow-x-auto">
              cd docker &amp;&amp; docker compose up -d
            </pre>
            <p className="text-[11px] text-slate-500">
              Spins up an isolated X11 Chromium container accessible at <span className="font-mono">http://localhost:6080</span> with persistent `./browser-profiles` for direct Facebook login.
            </p>
          </div>
        </div>
      </div>

      {/* Channel Connectors Matrix */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">Omnichannel Connector Policy Matrix ($0 First)</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-4 py-3 font-semibold">Channel</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Auto Ingest</th>
                <th className="px-4 py-3 font-semibold">API Reply</th>
                <th className="px-4 py-3 font-semibold">Cost Tier &amp; Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {Object.values(CHANNEL_ADAPTERS).map((ch) => (
                <tr key={ch.code}>
                  <td className="px-4 py-3 font-semibold text-slate-900">{ch.displayName}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`font-medium ${
                        ch.costTier === 'free'
                          ? 'text-emerald-700'
                          : ch.costTier === 'free_quota_then_paid'
                          ? 'text-amber-700'
                          : 'text-slate-600'
                      }`}
                    >
                      {ch.statusLabel}
                    </span>
                  </td>
                  <td className="px-4 py-3">{ch.supportsAutoIngest ? 'Yes' : 'Manual Quick Capture'}</td>
                  <td className="px-4 py-3">{ch.supportsOutboundReply ? 'Yes (24h window)' : 'Open Container'}</td>
                  <td className="px-4 py-3 text-slate-600">{ch.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Realtime Latency Monitor */}
      <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-slate-600" />
            <h2 className="text-sm font-semibold text-slate-900">Realtime Engine Latency Telemetry</h2>
          </div>
          <span className="font-mono text-xs text-slate-500">Reconnects: {reconnectCount}</span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div className="rounded-lg border border-slate-200 p-3">
            <div className="text-[11px] text-slate-500">Events Tracked</div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums">{latency.total}</div>
          </div>
          <div className="rounded-lg border border-slate-200 p-3">
            <div className="text-[11px] text-slate-500">P50 Latency</div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums">{latency.p50Ms} ms</div>
          </div>
          <div className="rounded-lg border border-slate-200 p-3">
            <div className="text-[11px] text-slate-500">P95 Latency</div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums">{latency.p95Ms} ms</div>
          </div>
          <div className="rounded-lg border border-slate-200 p-3">
            <div className="text-[11px] text-slate-500">Duplicates Blocked</div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums">{latency.duplicateCount}</div>
          </div>
          <div className="rounded-lg border border-slate-200 p-3">
            <div className="text-[11px] text-slate-500">Failed Events</div>
            <div className="mt-1 font-mono text-lg font-bold tabular-nums">{latency.failedCount}</div>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="px-3 py-2 font-semibold">Event</th>
                <th className="px-3 py-2 font-semibold">Received</th>
                <th className="px-3 py-2 font-semibold">DB Inserted</th>
                <th className="px-3 py-2 font-semibold">Dashboard Ack</th>
                <th className="px-3 py-2 font-semibold text-right">Latency</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {data.integrationEvents.slice(0, 12).map((ev) => (
                <tr key={ev.id}>
                  <td className="px-3 py-2 font-mono">{ev.source_type} · {ev.event_name}</td>
                  <td className="px-3 py-2 font-mono text-[11px] text-slate-500">
                    {new Date(ev.event_received_at).toLocaleTimeString()}
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-slate-500">
                    {new Date(ev.db_inserted_at).toLocaleTimeString()}
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-slate-500">
                    {ev.dashboard_ack_at ? new Date(ev.dashboard_ack_at).toLocaleTimeString() : '—'}
                  </td>
                  <td className="px-3 py-2 text-right font-mono tabular-nums">
                    {ev.latency_ms ?? '—'} ms
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
