import React, { useState } from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  Database,
  ExternalLink,
  Inbox,
  Layers,
  MessageSquarePlus,
  MonitorPlay,
  Package,
  Send,
  Users,
} from 'lucide-react';
import type { WorkspaceData } from '../hooks/useWorkspaceData';
import type { NavRoute, SocialAccountRow } from '../types/workspace';
import { formatCurrency, summarizeFunnelBySource } from '../lib/domain';
import { getBrowserAdapter, type CompanionHealth } from '../lib/adapters/browserAdapter';
import { supabase } from '../lib/supabase';

interface OverviewViewProps {
  data: WorkspaceData;
  activeAccountId: string | 'all';
  companionUrl: string;
  companionHealth: CompanionHealth;
  onNavigate: (route: NavRoute) => void;
  onSeedSample: () => Promise<void>;
  onSelectAccount: (accountId: string) => void;
  onRefresh: () => Promise<void>;
}

export const OverviewView: React.FC<OverviewViewProps> = ({
  data,
  activeAccountId,
  companionUrl,
  companionHealth,
  onNavigate,
  onSeedSample,
  onSelectAccount,
  onRefresh,
}) => {
  const [seeding, setSeeding] = useState(false);
  const [launchNotice, setLaunchNotice] = useState<string | null>(null);

  const filteredAccounts =
    activeAccountId === 'all'
      ? data.accounts
      : data.accounts.filter((a) => a.id === activeAccountId);

  const filteredListings =
    activeAccountId === 'all'
      ? data.listings
      : data.listings.filter((l) => l.account_id === activeAccountId);

  const filteredConversations =
    activeAccountId === 'all'
      ? data.conversations
      : data.conversations.filter((c) => c.account_id === activeAccountId);

  const filteredLeads =
    activeAccountId === 'all'
      ? data.leads
      : data.leads.filter((l) => l.account_id === activeAccountId);

  const pendingFollowUps = data.followUps.filter((f) => f.status === 'pending');
  const unreadMessages = filteredConversations.reduce((sum, c) => sum + (c.unread_count || 0), 0);

  const funnel = summarizeFunnelBySource({
    productsCount: data.products.length,
    listings: filteredListings,
    conversationsCount: filteredConversations.length,
    leads: filteredLeads,
    followUpsPending: pendingFollowUps.length,
  });

  const recordedRevenue =
    funnel.revenueBySource.actual +
    funnel.revenueBySource.manually_recorded +
    funnel.revenueBySource.connector_reported;

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onSeedSample();
    } finally {
      setSeeding(false);
    }
  };

  const handleQuickLaunch = async (acc: SocialAccountRow) => {
    const profile = data.browserProfiles.find((bp) => bp.id === acc.browser_profile_id);
    if (!profile) {
      setLaunchNotice(`Assign a browser profile to "${acc.account_name}" in Account Center first.`);
      return;
    }
    const adapter = getBrowserAdapter(profile.adapter_type);
    const res = await adapter.launchProfile(profile, 'https://www.facebook.com/marketplace', companionUrl);
    setLaunchNotice(res.message);
    await supabase.from('browser_profiles').update({ last_launched_at: new Date().toISOString() }).eq('id', profile.id);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Operations Overview</h1>
          <p className="mt-1 text-sm text-slate-600">
            One dashboard · {data.accounts.length} {data.accounts.length === 1 ? 'account' : 'accounts'} · Serverless Supabase + GitHub Pages ($0/mo)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {data.accounts.length === 0 && (
            <button
              type="button"
              onClick={handleSeed}
              disabled={seeding}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap"
            >
              <Database className="h-3.5 w-3.5" />
              {seeding ? 'Loading Sample...' : 'Load Sample Operational Dataset'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('inbox')}
            className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            Quick Capture Message
          </button>
        </div>
      </div>

      {launchNotice && (
        <div className="flex items-center justify-between rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900">
          <span>{launchNotice}</span>
          <button type="button" onClick={() => setLaunchNotice(null)} className="font-medium underline ml-3 shrink-0">
            Dismiss
          </button>
        </div>
      )}

      {/* Primary KPI Grid */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Managed Accounts</span>
            <Users className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
            {filteredAccounts.length}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {filteredAccounts.filter((a) => a.session_status === 'active').length} verified sessions ·{' '}
            {companionHealth.online ? 'Container online' : 'Manual fallback'}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Published Listings</span>
            <Send className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
            {funnel.publishedListings}
            <span className="ml-1 text-sm font-normal text-slate-400">/ {funnel.totalListings}</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {data.products.length} master {data.products.length === 1 ? 'SKU' : 'SKUs'} ·{' '}
            {(() => {
              const readyCount = data.publishingJobs.filter((j) => j.status === 'ready_for_manual').length;
              return `${readyCount} manual ${readyCount === 1 ? 'task' : 'tasks'} ready`;
            })()}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Unified Inbox</span>
            <Inbox className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
            {unreadMessages}
            <span className="ml-1.5 text-xs font-medium text-slate-500">unread</span>
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {filteredConversations.length} {filteredConversations.length === 1 ? 'conversation' : 'conversations'} · {pendingFollowUps.length} {pendingFollowUps.length === 1 ? 'follow-up' : 'follow-ups'} due
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between text-xs font-medium text-slate-500">
            <span>Recorded Won Sales</span>
            <Layers className="h-4 w-4 text-slate-400" />
          </div>
          <div className="mt-2 text-2xl font-bold tabular-nums text-slate-900">
            {formatCurrency(recordedRevenue)}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {funnel.wonCount} won ({funnel.conversionRate}% conv.) · Est. pipeline{' '}
            {formatCurrency(funnel.pipelineEstimated)}
          </div>
        </div>
      </div>

      {/* Main Split: Accounts & Quick Actions + First Account Trial Checklist */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-xl border border-slate-200 bg-white p-5">
          <div className="flex items-center justify-between pb-4 border-b border-slate-100">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Active Marketplace Accounts</h2>
              <p className="text-xs text-slate-500">
                Launch an isolated container directly or focus the dashboard on a single account.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('accounts')}
              className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:text-sky-800 whitespace-nowrap"
            >
              Manage Accounts
              <ArrowUpRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {filteredAccounts.length === 0 ? (
            <div className="py-10 text-center">
              <p className="text-sm font-medium text-slate-700">No marketplace accounts configured yet.</p>
              <p className="mt-1 text-xs text-slate-500">
                Add your first Facebook Marketplace account in Account Center or load the sample operational dataset above.
              </p>
              <button
                type="button"
                onClick={() => onNavigate('accounts')}
                className="mt-4 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
              >
                Add First Account
              </button>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredAccounts.map((acc) => {
                const profile = data.browserProfiles.find((bp) => bp.id === acc.browser_profile_id);
                const listingsCount = data.listings.filter(
                  (l) => l.account_id === acc.id && l.status === 'published'
                ).length;
                const leadsCount = data.leads.filter((l) => l.account_id === acc.id).length;

                return (
                  <div
                    key={acc.id}
                    className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-medium text-sm text-slate-900 truncate">
                          {acc.account_name}
                        </span>
                        {acc.account_label && (
                          <span className="text-xs text-slate-500">· {acc.account_label}</span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                        <span>{acc.platform.replace('_', ' ')}</span>
                        <span aria-hidden="true">·</span>
                        <span>Profile: {profile ? `${profile.name} (${profile.adapter_type})` : 'Unassigned'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{listingsCount} {listingsCount === 1 ? 'listing' : 'listings'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="tabular-nums">{leadsCount} {leadsCount === 1 ? 'lead' : 'leads'}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`text-xs font-medium ${
                          acc.session_status === 'active'
                            ? 'text-emerald-700'
                            : acc.session_status === 'logged_out'
                            ? 'text-red-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {acc.session_status === 'active'
                          ? 'Verified'
                          : acc.session_status === 'logged_out'
                          ? 'Logged Out'
                          : 'Needs Check'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleQuickLaunch(acc)}
                        className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800"
                      >
                        <MonitorPlay className="h-3 w-3" />
                        Launch
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectAccount(acc.id)}
                        className="rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        Focus
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Phase 14 First Account Trial Readiness + Shortcuts */}
        <div className="space-y-4">
          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-sm font-semibold text-slate-900">First Account Trial Checklist</h2>
            <p className="mt-1 text-xs text-slate-500">
              Live progress for onboarding your first Facebook Marketplace account safely.
            </p>
            <ul className="mt-4 space-y-2.5 text-xs">
              {[
                {
                  done: data.browserProfiles.length > 0,
                  label: '1. Create isolated Browser Container / Cloak profile',
                  route: 'accounts' as NavRoute,
                },
                {
                  done: data.accounts.length > 0,
                  label: '2. Map Facebook account (login inside container)',
                  route: 'accounts' as NavRoute,
                },
                {
                  done: data.products.length > 0,
                  label: '3. Add centralized product SKU & photos',
                  route: 'products' as NavRoute,
                },
                {
                  done: data.listings.length > 0,
                  label: '4. Prepare listing draft & publish via Human-Assisted mode',
                  route: 'publishing' as NavRoute,
                },
                {
                  done: data.conversations.length > 0,
                  label: '5. Capture buyer message via Quick Capture',
                  route: 'inbox' as NavRoute,
                },
                {
                  done: data.leads.length > 0,
                  label: '6. Convert conversation into tracked CRM lead',
                  route: 'leads' as NavRoute,
                },
              ].map((step) => (
                <li key={step.label} className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onNavigate(step.route)}
                    className="flex items-center gap-2 text-left hover:text-sky-700 transition-colors"
                  >
                    <CheckCircle2
                      className={`h-4 w-4 shrink-0 ${
                        step.done ? 'text-emerald-600' : 'text-slate-300'
                      }`}
                    />
                    <span className={step.done ? 'text-slate-800 font-medium' : 'text-slate-600'}>
                      {step.label}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Quick Shortcuts</h2>
              <Package className="h-4 w-4 text-slate-400" />
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onNavigate('products')}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <span>Add Product</span>
                <ExternalLink className="h-3 w-3 text-slate-400" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('publishing')}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <span>Bulk Prepare</span>
                <ExternalLink className="h-3 w-3 text-slate-400" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('integration')}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <span>Browser Bridge</span>
                <ExternalLink className="h-3 w-3 text-slate-400" />
              </button>
              <button
                type="button"
                onClick={() => onNavigate('analytics')}
                className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <span>Funnel Report</span>
                <ExternalLink className="h-3 w-3 text-slate-400" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Activity Audit */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h2 className="text-sm font-semibold text-slate-900">Recent Operational Activity</h2>
          <button
            type="button"
            onClick={() => onNavigate('activity')}
            className="text-xs font-medium text-sky-700 hover:text-sky-800"
          >
            View All Logs
          </button>
        </div>
        {data.activityLogs.length === 0 ? (
          <p className="py-4 text-xs text-slate-500">No activity events recorded yet.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {data.activityLogs.slice(0, 6).map((log) => (
              <div key={log.id} className="flex items-center justify-between py-2.5 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono font-medium text-slate-800">{log.action}</span>
                  <span className="text-slate-400">·</span>
                  <span className="text-slate-600 truncate">{log.entity_type}</span>
                </div>
                <span className="font-mono text-slate-400 shrink-0">
                  {new Date(log.created_at).toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
