import React, { useEffect, useMemo, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  Activity,
  BarChart3,
  Bell,
  CalendarClock,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Clock,
  Inbox,
  LayoutDashboard,
  Menu,
  Package,
  PlugZap,
  Search,
  Send,
  Settings,
  ShieldCheck,
  Target,
  Users,
  WifiOff,
  X,
} from 'lucide-react';
import { supabase } from './lib/supabase';
import { useWorkspaceData } from './hooks/useWorkspaceData';
import { useOnlineStatus } from './hooks/usePWAInstall';
import { PWAInstallButton } from './components/PWAInstallButton';
import { AuthGate } from './components/AuthGate';
import { OverviewView } from './components/OverviewView';
import { AccountCenterView } from './components/AccountCenterView';
import { ProductCenterView } from './components/ProductCenterView';
import { PublishingCenterView } from './components/PublishingCenterView';
import { UnifiedInboxView } from './components/UnifiedInboxView';
import { LeadsCenterView } from './components/LeadsCenterView';
import { FollowUpView } from './components/FollowUpView';
import { AnalyticsView } from './components/AnalyticsView';
import { AutomationView } from './components/AutomationView';
import { IntegrationView } from './components/IntegrationView';
import { ActivityLogsView } from './components/ActivityLogsView';
import { SettingsView } from './components/SettingsView';
import { checkCompanionHealth, type CompanionHealth } from './lib/adapters/browserAdapter';
import type { NavRoute } from './types/workspace';

const SIDEBAR_ITEMS: Array<{ id: NavRoute; label: string; icon: React.FC<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'accounts', label: 'Account Center', icon: Users },
  { id: 'products', label: 'Products', icon: Package },
  { id: 'publishing', label: 'Publishing Center', icon: Send },
  { id: 'inbox', label: 'Unified Inbox', icon: Inbox },
  { id: 'leads', label: 'Leads', icon: Target },
  { id: 'followup', label: 'Follow-up', icon: Clock },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'automation', label: 'Automation', icon: CalendarClock },
  { id: 'integration', label: 'Integration', icon: PlugZap },
  { id: 'activity', label: 'Activity Logs', icon: Activity },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [activeRoute, setActiveRoute] = useState<NavRoute>('overview');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [activeAccountId, setActiveAccountId] = useState<string | 'all'>('all');
  const [globalSearch, setGlobalSearch] = useState('');
  const [showNotifMenu, setShowNotifMenu] = useState(false);
  const [companionUrl, setCompanionUrl] = useState(
    () => localStorage.getItem('omni_companion_url') || import.meta.env.VITE_LOCAL_COMPANION_URL || 'http://127.0.0.1:47890'
  );
  const [companionToken, setCompanionToken] = useState(
    () => localStorage.getItem('omni_companion_token') || ''
  );
  const [companionHealth, setCompanionHealth] = useState<CompanionHealth>({
    online: false,
    cloakAvailable: false,
    genericBrowserAvailable: false,
  });
  const [seedError, setSeedError] = useState<string | null>(null);

  const isOnline = useOnlineStatus();

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setAuthReady(true);
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  const refreshCompanion = async (url = companionUrl, token = companionToken) => {
    const res = await checkCompanionHealth(url, token);
    setCompanionHealth(res);
  };

  useEffect(() => {
    if (session?.user) {
      refreshCompanion();
    }
  }, [companionUrl, companionToken, session?.user]);

  const { data, loading, error, realtimeStatus, reconnectCount, refresh, logActivity } =
    useWorkspaceData(session);

  const unreadNotifs = data.notifications.filter((n) => !n.is_read);
  const unreadInboxCount = data.conversations.reduce((sum, c) => sum + (c.unread_count || 0), 0);
  const pendingFollowUps = data.followUps.filter((f) => f.status === 'pending').length;

  const searchResults = useMemo(() => {
    const q = globalSearch.trim().toLowerCase();
    if (!q) return [];
    const results: Array<{ label: string; sub: string; route: NavRoute }> = [];
    for (const a of data.accounts) {
      if (a.account_name.toLowerCase().includes(q)) {
        results.push({ label: a.account_name, sub: 'Account', route: 'accounts' });
      }
    }
    for (const p of data.products) {
      if (p.name.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q)) {
        results.push({ label: `${p.sku} · ${p.name}`, sub: 'Product', route: 'products' });
      }
    }
    for (const l of data.leads) {
      if (l.title.toLowerCase().includes(q)) {
        results.push({ label: l.title, sub: `Lead (${l.stage})`, route: 'leads' });
      }
    }
    return results.slice(0, 6);
  }, [globalSearch, data.accounts, data.products, data.leads]);

  const handleSeedSample = async () => {
    if (!session?.user) return;
    setSeedError(null);
    const { error: rpcError } = await supabase.rpc('seed_sample_workspace');
    if (rpcError) {
      setSeedError(rpcError.message);
      return;
    }
    await refresh();
  };

  const markAllNotificationsRead = async () => {
    if (unreadNotifs.length === 0) return;
    await supabase
      .from('notifications')
      .update({ is_read: true })
      .in(
        'id',
        unreadNotifs.map((n) => n.id)
      );
    await refresh();
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center text-sm text-slate-600">
        Initializing workspace...
      </div>
    );
  }

  if (!session) {
    return <AuthGate />;
  }

  const operatorName = data.profile?.full_name || session.user.email || 'Operator';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:flex flex-col border-r border-slate-200 bg-white transition-all duration-200 shrink-0 ${
          sidebarCollapsed ? 'w-16' : 'w-60'
        }`}
      >
        <div className="flex h-14 items-center justify-between border-b border-slate-200 px-3.5">
          {!sidebarCollapsed && (
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <div className="font-display text-xs font-bold tracking-tight text-slate-900 truncate">
                  Omni Command
                </div>
                <div className="text-[10px] text-slate-400 truncate">Marketplace OS</div>
              </div>
            </div>
          )}
          <button
            type="button"
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => setSidebarCollapsed((c) => !c)}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            {sidebarCollapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
          </button>
        </div>

        <nav className="flex-1 space-y-0.5 p-2.5 overflow-y-auto" aria-label="Main Navigation">
          {SIDEBAR_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeRoute === item.id;
            const badge =
              item.id === 'inbox' && unreadInboxCount > 0
                ? unreadInboxCount
                : item.id === 'followup' && pendingFollowUps > 0
                ? pendingFollowUps
                : null;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveRoute(item.id)}
                title={sidebarCollapsed ? item.label : undefined}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="h-4 w-4 shrink-0" />
                  {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                </span>
                {!sidebarCollapsed && badge !== null && (
                  <span className={`font-mono text-[11px] tabular-nums ${active ? 'text-sky-300' : 'text-sky-700'}`}>
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {!sidebarCollapsed && (
          <div className="border-t border-slate-100 p-3 text-[11px] text-slate-500 space-y-1">
            <div className="flex items-center justify-between">
              <span>Supabase Realtime</span>
              <span className="font-mono text-emerald-700 capitalize">{realtimeStatus}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Browser Bridge</span>
              <span className={`font-mono ${companionHealth.online ? 'text-emerald-700' : 'text-slate-500'}`}>
                {companionHealth.online ? 'Online' : 'Manual'}
              </span>
            </div>
          </div>
        )}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setMobileNavOpen(false)} />
          <aside className="relative z-10 flex w-64 flex-col bg-white border-r border-slate-200">
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-slate-900" />
                <span className="font-display text-sm font-bold text-slate-900">Omni Command</span>
              </div>
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setMobileNavOpen(false)}
                className="rounded p-1.5 text-slate-500"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <nav className="flex-1 space-y-0.5 p-2 overflow-y-auto">
              {SIDEBAR_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeRoute === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveRoute(item.id);
                      setMobileNavOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-xs font-medium ${
                      active ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 backdrop-blur-xs px-4 lg:px-6">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileNavOpen(true)}
              className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 md:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>

            {/* Global Search */}
            <div className="relative flex-1 max-w-xs sm:max-w-sm">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder="Search accounts, SKUs, leads..."
                aria-label="Global workspace search"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 pl-8 pr-3 py-1.5 text-xs text-slate-900 focus:border-slate-400 focus:bg-white focus:outline-none"
              />
              {searchResults.length > 0 && (
                <div className="absolute left-0 right-0 top-9 z-40 rounded-lg border border-slate-200 bg-white shadow-lg divide-y divide-slate-100">
                  {searchResults.map((res, i) => (
                    <button
                      key={res.label + i}
                      type="button"
                      onClick={() => {
                        setActiveRoute(res.route);
                        setGlobalSearch('');
                      }}
                      className="flex w-full items-center justify-between px-3 py-2 text-left text-xs hover:bg-slate-50"
                    >
                      <span className="font-medium text-slate-900 truncate">{res.label}</span>
                      <span className="text-[11px] text-slate-500 shrink-0 ml-2">{res.sub}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Account Selector */}
            <select
              aria-label="Active account selector"
              value={activeAccountId}
              onChange={(e) => setActiveAccountId(e.target.value)}
              className="hidden sm:block max-w-[180px] rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700"
            >
              <option value="all">All Accounts ({data.accounts.length})</option>
              {data.accounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.account_name}
                </option>
              ))}
            </select>

            {/* Browser Container / Companion Shortcut */}
            <button
              type="button"
              onClick={() => setActiveRoute('integration')}
              title="Browser Container & Companion Status"
              className="hidden lg:inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  companionHealth.online ? 'bg-emerald-600' : 'bg-amber-500'
                }`}
              />
              <span className="whitespace-nowrap">
                {companionHealth.online ? 'Container Ready' : 'Container Setup'}
              </span>
            </button>

            {/* Live Realtime Connection Status */}
            <div
              className="hidden xl:flex items-center gap-1.5 text-xs text-slate-600 px-1.5"
              title="Supabase Realtime WebSocket Status"
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  realtimeStatus === 'connected'
                    ? 'bg-emerald-600'
                    : realtimeStatus === 'reconnecting' || realtimeStatus === 'connecting'
                    ? 'bg-amber-500'
                    : 'bg-slate-400'
                }`}
              />
              <span className="capitalize whitespace-nowrap">{realtimeStatus}</span>
            </div>

            {/* Notification Center */}
            <div className="relative">
              <button
                type="button"
                aria-label="Notifications"
                onClick={() => setShowNotifMenu((s) => !s)}
                className="relative rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-50"
              >
                <Bell className="h-4 w-4" />
                {unreadNotifs.length > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 font-mono text-[10px] font-bold text-white">
                    {unreadNotifs.length}
                  </span>
                )}
              </button>

              {showNotifMenu && (
                <div className="absolute right-0 top-10 z-40 w-80 rounded-xl border border-slate-200 bg-white shadow-xl">
                  <div className="flex items-center justify-between border-b border-slate-100 px-4 py-2.5">
                    <span className="text-xs font-semibold text-slate-900">Notifications</span>
                    <button
                      type="button"
                      onClick={markAllNotificationsRead}
                      className="inline-flex items-center gap-1 text-[11px] text-sky-700 hover:underline"
                    >
                      <CheckCheck className="h-3 w-3" />
                      Mark all read
                    </button>
                  </div>
                  <div className="max-h-72 overflow-y-auto divide-y divide-slate-100">
                    {data.notifications.length === 0 ? (
                      <p className="p-4 text-center text-xs text-slate-500">No notifications yet.</p>
                    ) : (
                      data.notifications.slice(0, 12).map((n) => (
                        <div key={n.id} className={`p-3 text-xs ${n.is_read ? 'opacity-65' : 'bg-sky-50/40'}`}>
                          <div className="font-semibold text-slate-900">{n.title}</div>
                          <p className="mt-0.5 text-slate-600">{n.body}</p>
                          <div className="mt-1 font-mono text-[10px] text-slate-400">
                            {new Date(n.created_at).toLocaleString()}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <PWAInstallButton />

            {/* Active Operator */}
            <button
              type="button"
              onClick={() => setActiveRoute('settings')}
              className="hidden sm:inline-flex items-center rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 max-w-[150px] truncate"
            >
              {operatorName}
            </button>
          </div>
        </header>

        {/* Main Content Viewport */}
        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          {(error || seedError) && (
            <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
              {error || seedError}
            </div>
          )}

          {loading && data.accounts.length === 0 ? (
            <div className="space-y-4">
              <div className="h-24 rounded-xl bg-slate-200/70 animate-pulse" />
              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <div className="h-32 rounded-xl bg-slate-200/70 animate-pulse" />
                <div className="h-32 rounded-xl bg-slate-200/70 animate-pulse" />
                <div className="h-32 rounded-xl bg-slate-200/70 animate-pulse" />
              </div>
            </div>
          ) : (
            <>
              {activeRoute === 'overview' && (
                <OverviewView
                  data={data}
                  activeAccountId={activeAccountId}
                  companionUrl={companionUrl}
                  companionHealth={companionHealth}
                  onNavigate={setActiveRoute}
                  onSeedSample={handleSeedSample}
                  onSelectAccount={(id) => setActiveAccountId(id)}
                  onRefresh={refresh}
                />
              )}
              {activeRoute === 'accounts' && (
                <AccountCenterView
                  userId={session.user.id}
                  data={data}
                  companionUrl={companionUrl}
                  companionHealth={companionHealth}
                  onRefresh={refresh}
                  onRecheckCompanion={() => refreshCompanion()}
                  onLogActivity={logActivity}
                  onSwitchAccount={(id) => setActiveAccountId(id)}
                  activeAccountId={activeAccountId}
                />
              )}
              {activeRoute === 'products' && (
                <ProductCenterView
                  userId={session.user.id}
                  data={data}
                  onRefresh={refresh}
                  onLogActivity={logActivity}
                />
              )}
              {activeRoute === 'publishing' && (
                <PublishingCenterView
                  userId={session.user.id}
                  data={data}
                  companionUrl={companionUrl}
                  onRefresh={refresh}
                  onLogActivity={logActivity}
                />
              )}
              {activeRoute === 'inbox' && (
                <UnifiedInboxView
                  userId={session.user.id}
                  data={data}
                  companionUrl={companionUrl}
                  activeAccountId={activeAccountId}
                  onRefresh={refresh}
                  onLogActivity={logActivity}
                />
              )}
              {activeRoute === 'leads' && (
                <LeadsCenterView
                  userId={session.user.id}
                  data={data}
                  activeAccountId={activeAccountId}
                  onRefresh={refresh}
                  onLogActivity={logActivity}
                />
              )}
              {activeRoute === 'followup' && (
                <FollowUpView
                  userId={session.user.id}
                  data={data}
                  onRefresh={refresh}
                />
              )}
              {activeRoute === 'analytics' && <AnalyticsView data={data} />}
              {activeRoute === 'automation' && (
                <AutomationView
                  userId={session.user.id}
                  data={data}
                  onRefresh={refresh}
                />
              )}
              {activeRoute === 'integration' && (
                <IntegrationView
                  userId={session.user.id}
                  accessToken={session.access_token}
                  data={data}
                  companionUrl={companionUrl}
                  companionHealth={companionHealth}
                  reconnectCount={reconnectCount}
                  onRecheckCompanion={() => refreshCompanion()}
                  onRefresh={refresh}
                />
              )}
              {activeRoute === 'activity' && <ActivityLogsView data={data} />}
              {activeRoute === 'settings' && (
                <SettingsView
                  accessToken={session.access_token}
                  userEmail={session.user.email || ''}
                  companionUrl={companionUrl}
                  companionToken={companionToken}
                  onChangeCompanionConfig={(nextUrl, nextToken) => {
                    localStorage.setItem('omni_companion_url', nextUrl);
                    localStorage.setItem('omni_companion_token', nextToken);
                    setCompanionUrl(nextUrl);
                    setCompanionToken(nextToken);
                  }}
                  onSignOut={async () => {
                    setSession(null);
                  }}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Offline PWA Banner */}
      {!isOnline && (
        <div className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3 py-2 text-xs font-medium text-white shadow-lg">
          <WifiOff className="h-3.5 w-3.5" />
          Offline Mode — Cached shell active
        </div>
      )}
    </div>
  );
}
