import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  FolderKanban,
  Globe,
  MonitorPlay,
  Plus,
  Search,
  Shield,
  Square,
  Terminal,
  Trash2,
  Edit3,
  RefreshCw,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { WorkspaceData } from '../hooks/useWorkspaceData';
import type { AccountGroupRow, BrowserProfileRow, SocialAccountRow } from '../types/workspace';
import {
  type AdapterKind,
  type CompanionHealth,
  type LaunchResult,
  fetchCloakProfilesFromCompanion,
  getBrowserAdapter,
} from '../lib/adapters/browserAdapter';

interface AccountCenterViewProps {
  userId: string;
  data: WorkspaceData;
  companionUrl: string;
  companionHealth: CompanionHealth;
  onRefresh: () => Promise<void>;
  onRecheckCompanion: () => Promise<void>;
  onLogActivity: (action: string, entityType: string, entityId?: string, details?: Record<string, unknown>) => Promise<void>;
  onSwitchAccount: (accountId: string) => void;
  activeAccountId: string | 'all';
}

export const AccountCenterView: React.FC<AccountCenterViewProps> = ({
  userId,
  data,
  companionUrl,
  companionHealth,
  onRefresh,
  onRecheckCompanion,
  onLogActivity,
  onSwitchAccount,
  activeAccountId,
}) => {
  const [viewTab, setViewTab] = useState<'accounts' | 'containers' | 'groups'>('accounts');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [showAccountModal, setShowAccountModal] = useState(false);
  const [editingAccount, setEditingAccount] = useState<SocialAccountRow | null>(null);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showGroupModal, setShowGroupModal] = useState(false);
  const [launchFeedback, setLaunchFeedback] = useState<LaunchResult | null>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cloakSyncStatus, setCloakSyncStatus] = useState<string | null>(null);

  // Account form state
  const [accName, setAccName] = useState('');
  const [accLabel, setAccLabel] = useState('');
  const [accPlatform, setAccPlatform] = useState<SocialAccountRow['platform']>('facebook_marketplace');
  const [accProfileId, setAccProfileId] = useState<string>('');
  const [accStatus, setAccStatus] = useState<SocialAccountRow['account_status']>('active');
  const [accLocation, setAccLocation] = useState('');
  const [accNotes, setAccNotes] = useState('');
  const [accGroupIds, setAccGroupIds] = useState<string[]>([]);

  // Browser profile form state (never stores proxy password!)
  const [profName, setProfName] = useState('');
  const [profAdapter, setProfAdapter] = useState<AdapterKind>('cloak');
  const [profExtId, setProfExtId] = useState('');
  const [profUserDataDir, setProfUserDataDir] = useState('');
  const [profProxyType, setProfProxyType] = useState<BrowserProfileRow['proxy_type']>('direct');
  const [profProxyHost, setProfProxyHost] = useState('');
  const [profProxyPort, setProfProxyPort] = useState('');
  const [profProxyUser, setProfProxyUser] = useState('');
  const [profNotes, setProfNotes] = useState('');

  // Group form state
  const [groupName, setGroupName] = useState('');
  const [groupType, setGroupType] = useState<AccountGroupRow['group_type']>('brand');
  const [groupDesc, setGroupDesc] = useState('');

  const filteredAccounts = useMemo(() => {
    return data.accounts.filter((acc) => {
      const q = search.trim().toLowerCase();
      const matchesSearch =
        !q ||
        acc.account_name.toLowerCase().includes(q) ||
        (acc.account_label || '').toLowerCase().includes(q) ||
        (acc.location || '').toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'all' || acc.account_status === statusFilter;
      const matchesGroup =
        groupFilter === 'all' ||
        data.groupMembers.some((m) => m.account_id === acc.id && m.group_id === groupFilter);
      return matchesSearch && matchesStatus && matchesGroup;
    });
  }, [data.accounts, data.groupMembers, search, statusFilter, groupFilter]);

  const openNewAccountModal = () => {
    setEditingAccount(null);
    setAccName('');
    setAccLabel('');
    setAccPlatform('facebook_marketplace');
    setAccProfileId(data.browserProfiles[0]?.id || '');
    setAccStatus('active');
    setAccLocation('');
    setAccNotes('');
    setAccGroupIds([]);
    setErrorMsg(null);
    setShowAccountModal(true);
  };

  const openEditAccountModal = (acc: SocialAccountRow) => {
    setEditingAccount(acc);
    setAccName(acc.account_name);
    setAccLabel(acc.account_label || '');
    setAccPlatform(acc.platform);
    setAccProfileId(acc.browser_profile_id || '');
    setAccStatus(acc.account_status);
    setAccLocation(acc.location || '');
    setAccNotes(acc.notes || '');
    setAccGroupIds(data.groupMembers.filter((m) => m.account_id === acc.id).map((m) => m.group_id));
    setErrorMsg(null);
    setShowAccountModal(true);
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accName.trim()) {
      setErrorMsg('Account name is required.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const payload = {
        owner_id: userId,
        account_name: accName.trim(),
        account_label: accLabel.trim() || null,
        platform: accPlatform,
        browser_profile_id: accProfileId || null,
        account_status: accStatus,
        location: accLocation.trim() || null,
        notes: accNotes.trim() || null,
      };

      let accountId = editingAccount?.id;
      if (editingAccount) {
        const { error } = await supabase.from('social_accounts').update(payload).eq('id', editingAccount.id);
        if (error) throw error;
        await onLogActivity('account.updated', 'social_accounts', editingAccount.id, { account_name: payload.account_name });
      } else {
        const { data: inserted, error } = await supabase.from('social_accounts').insert(payload).select('id').single();
        if (error) throw error;
        accountId = inserted.id;
        await onLogActivity('account.created', 'social_accounts', accountId, { account_name: payload.account_name });
      }

      if (accountId) {
        await supabase.from('account_group_members').delete().eq('account_id', accountId);
        if (accGroupIds.length > 0) {
          await supabase.from('account_group_members').insert(
            accGroupIds.map((gid) => ({ owner_id: userId, group_id: gid, account_id: accountId! }))
          );
        }
      }

      setShowAccountModal(false);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save account');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAccount = async (acc: SocialAccountRow) => {
    const { error } = await supabase.from('social_accounts').delete().eq('id', acc.id);
    if (!error) {
      await onLogActivity('account.deleted', 'social_accounts', acc.id, { account_name: acc.account_name });
      await onRefresh();
    }
  };

  const handleVerifySession = async (acc: SocialAccountRow, nextStatus: SocialAccountRow['session_status']) => {
    const now = new Date().toISOString();
    await supabase
      .from('social_accounts')
      .update({
        session_status: nextStatus,
        last_manually_verified_at: now,
        last_activity_at: now,
      })
      .eq('id', acc.id);
    await onLogActivity('account.session_verified', 'social_accounts', acc.id, { session_status: nextStatus });
    await onRefresh();
  };

  const handleLaunchProfile = async (acc: SocialAccountRow) => {
    const profile = data.browserProfiles.find((bp) => bp.id === acc.browser_profile_id);
    if (!profile) {
      setLaunchFeedback({
        success: false,
        adapterUsed: 'manual',
        mode: 'manual_fallback',
        message: `Account "${acc.account_name}" has no assigned browser profile yet. Edit the account to assign one.`,
        targetUrl: 'https://www.facebook.com/marketplace',
      });
      return;
    }

    const adapter = getBrowserAdapter(profile.adapter_type);
    const result = await adapter.launchProfile(
      profile,
      'https://www.facebook.com/marketplace',
      companionUrl
    );
    setLaunchFeedback(result);

    const now = new Date().toISOString();
    await supabase.from('browser_profiles').update({ last_launched_at: now }).eq('id', profile.id);
    await supabase.from('social_accounts').update({ last_activity_at: now }).eq('id', acc.id);
    await onLogActivity('browser.launch_requested', 'browser_profiles', profile.id, {
      adapter: profile.adapter_type,
      mode: result.mode,
      account: acc.account_name,
    });
    await onRecheckCompanion();
    await onRefresh();
  };

  const handleLaunchContainerDirectly = async (profile: BrowserProfileRow, targetUrl = 'https://www.facebook.com/') => {
    const adapter = getBrowserAdapter(profile.adapter_type);
    const result = await adapter.launchProfile(profile, targetUrl, companionUrl);
    setLaunchFeedback(result);
    await supabase.from('browser_profiles').update({ last_launched_at: new Date().toISOString() }).eq('id', profile.id);
    await onLogActivity('browser.container_launched', 'browser_profiles', profile.id, {
      profile: profile.name,
      mode: result.mode,
    });
    await onRecheckCompanion();
    await onRefresh();
  };

  const handleStopContainer = async (profile: BrowserProfileRow) => {
    const adapter = getBrowserAdapter(profile.adapter_type);
    const res = await adapter.stopProfile(profile, companionUrl);
    setLaunchFeedback({
      success: res.success,
      adapterUsed: profile.adapter_type,
      mode: 'companion_launch',
      message: res.message,
      targetUrl: 'https://www.facebook.com/',
    });
    await onRecheckCompanion();
  };

  const handleDeleteProfile = async (profile: BrowserProfileRow) => {
    await supabase.from('browser_profiles').delete().eq('id', profile.id);
    await onLogActivity('browser_profile.deleted', 'browser_profiles', profile.id, { name: profile.name });
    await onRefresh();
  };

  const handleDeleteGroup = async (grp: AccountGroupRow) => {
    await supabase.from('account_groups').delete().eq('id', grp.id);
    await onRefresh();
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!profName.trim()) {
      setErrorMsg('Profile name is required.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const { data: inserted, error } = await supabase
        .from('browser_profiles')
        .insert({
          owner_id: userId,
          name: profName.trim(),
          adapter_type: profAdapter,
          external_profile_id: profExtId.trim() || null,
          user_data_dir: profUserDataDir.trim() || null,
          proxy_type: profProxyType,
          proxy_host: profProxyType === 'direct' ? null : profProxyHost.trim() || null,
          proxy_port: profProxyType === 'direct' || !profProxyPort ? null : Number(profProxyPort),
          proxy_username: profProxyType === 'direct' ? null : profProxyUser.trim() || null,
          connection_status: profProxyType === 'direct' ? 'direct' : 'untested',
          notes: profNotes.trim() || null,
        })
        .select('id')
        .single();
      if (error) throw error;
      await onLogActivity('browser_profile.created', 'browser_profiles', inserted.id, {
        name: profName.trim(),
        adapter: profAdapter,
      });
      setProfName('');
      setProfExtId('');
      setProfUserDataDir('');
      setProfProxyHost('');
      setProfProxyPort('');
      setProfProxyUser('');
      setProfNotes('');
      setShowProfileModal(false);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create browser profile');
    } finally {
      setSaving(false);
    }
  };

  const handleSyncCloakProfiles = async () => {
    setCloakSyncStatus('Checking CloakBrowser-Manager...');
    try {
      const remoteProfiles = await fetchCloakProfilesFromCompanion(companionUrl);
      let imported = 0;
      for (const rp of remoteProfiles) {
        const exists = data.browserProfiles.some(
          (bp) => bp.external_profile_id === rp.id || bp.name === rp.name
        );
        if (!exists) {
          await supabase.from('browser_profiles').insert({
            owner_id: userId,
            name: rp.name || rp.id,
            adapter_type: 'cloak',
            external_profile_id: rp.id,
            proxy_type: 'direct',
            connection_status: 'direct',
          });
          imported++;
        }
      }
      setCloakSyncStatus(`Synced ${remoteProfiles.length} CloakBrowser profiles (${imported} new imported).`);
      await onRefresh();
    } catch (err) {
      setCloakSyncStatus(err instanceof Error ? err.message : 'Local Companion / CloakBrowser-Manager offline.');
    }
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    setSaving(true);
    try {
      await supabase.from('account_groups').insert({
        owner_id: userId,
        name: groupName.trim(),
        group_type: groupType,
        description: groupDesc.trim() || null,
      });
      setGroupName('');
      setGroupDesc('');
      setShowGroupModal(false);
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Account Center</h1>
          <p className="mt-1 text-sm text-slate-600">
            Map each marketplace account to an isolated CloakBrowser or Chromium profile. Logins happen directly in the browser.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowGroupModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <FolderKanban className="h-3.5 w-3.5" />
            New Group
          </button>
          <button
            type="button"
            onClick={() => setShowProfileModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Globe className="h-3.5 w-3.5" />
            New Browser Profile
          </button>
          <button
            type="button"
            onClick={openNewAccountModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Account
          </button>
        </div>
      </div>

      {/* Security & CloakBrowser Bridge Bar */}
      <div className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <Shield className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
          <div className="text-xs text-slate-600">
            <span className="font-semibold text-slate-900">Session Isolation Active:</span>{' '}
            Local Companion is{' '}
            <span className={companionHealth.online ? 'font-semibold text-emerald-700' : 'font-semibold text-amber-700'}>
              {companionHealth.online ? 'Online' : 'Offline (Manual Fallback Ready)'}
            </span>
            {' · '}CloakBrowser-Manager:{' '}
            <span className={companionHealth.cloakAvailable ? 'font-semibold text-emerald-700' : 'text-slate-700'}>
              {companionHealth.cloakAvailable ? 'Connected' : 'Not Detected'}
            </span>
            {cloakSyncStatus && <span className="ml-2 text-sky-700">({cloakSyncStatus})</span>}
          </div>
        </div>
        <button
          type="button"
          onClick={handleSyncCloakProfiles}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Sync Cloak Profiles
        </button>
      </div>

      {/* Launch Result / Manual Fallback Banner */}
      {launchFeedback && (
        <div
          className={`rounded-xl border p-4 text-xs ${
            launchFeedback.success && launchFeedback.mode === 'companion_launch'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-2">
              <p className="font-semibold">{launchFeedback.message}</p>
              {launchFeedback.novncUrl && (
                <div>
                  <a
                    href={launchFeedback.novncUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Open Container Display (Login to Facebook Here)
                  </a>
                </div>
              )}
              {launchFeedback.cliCommand && (
                <div className="flex items-center gap-2 rounded-lg bg-white/80 px-3 py-1.5 font-mono text-[11px] text-slate-800 border border-slate-200">
                  <Terminal className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                  <span className="break-all">{launchFeedback.cliCommand}</span>
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setLaunchFeedback(null)}
              className="text-xs font-medium underline shrink-0"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Section Tabs */}
      <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1 w-fit">
        <button
          type="button"
          onClick={() => setViewTab('accounts')}
          className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            viewTab === 'accounts' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Accounts ({data.accounts.length})
        </button>
        <button
          type="button"
          onClick={() => setViewTab('containers')}
          className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            viewTab === 'containers' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Browser Containers ({data.browserProfiles.length})
        </button>
        <button
          type="button"
          onClick={() => setViewTab('groups')}
          className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            viewTab === 'groups' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          Groups ({data.accountGroups.length})
        </button>
      </div>

      {viewTab === 'containers' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.browserProfiles.length === 0 ? (
            <div className="col-span-full rounded-xl border border-slate-200 bg-white py-12 text-center">
              <p className="text-sm font-medium text-slate-700">No browser containers/profiles yet.</p>
              <button
                type="button"
                onClick={() => setShowProfileModal(true)}
                className="mt-3 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white"
              >
                Create Isolated Container Profile
              </button>
            </div>
          ) : (
            data.browserProfiles.map((prof) => {
              const running = companionHealth.activeGenericProfiles?.find(
                (s) => s.name === prof.name.replace(/[^a-zA-Z0-9_-]/g, '_')
              );
              const linkedCount = data.accounts.filter((a) => a.browser_profile_id === prof.id).length;
              return (
                <div key={prof.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">{prof.name}</h3>
                      <p className="text-xs text-slate-500">
                        {prof.adapter_type} · {linkedCount} linked {linkedCount === 1 ? 'account' : 'accounts'}
                      </p>
                    </div>
                    <button
                      type="button"
                      aria-label={`Delete profile ${prof.name}`}
                      onClick={() => handleDeleteProfile(prof)}
                      className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="space-y-1 text-xs text-slate-600 border-t border-slate-100 pt-2.5">
                    <div className="flex justify-between">
                      <span>Container State</span>
                      <span className={`font-mono font-semibold ${running ? 'text-emerald-700' : 'text-slate-600'}`}>
                        {running ? `Running (PID ${running.pid})` : 'Stopped'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Proxy</span>
                      <span className="font-mono">{prof.proxy_type === 'direct' ? 'Direct' : `${prof.proxy_type}://${prof.proxy_host}`}</span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                    <button
                      type="button"
                      onClick={() => handleLaunchContainerDirectly(prof, 'https://www.facebook.com/')}
                      className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800"
                    >
                      <MonitorPlay className="h-3.5 w-3.5" />
                      Open FB Login Container
                    </button>
                    {running && (
                      <button
                        type="button"
                        onClick={() => handleStopContainer(prof)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-2.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50"
                      >
                        <Square className="h-3 w-3" />
                        Stop
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {viewTab === 'groups' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {data.accountGroups.length === 0 ? (
            <div className="col-span-full rounded-xl border border-slate-200 bg-white py-12 text-center text-xs text-slate-500">
              No account groups yet. Click <strong>New Group</strong> to organize stores by brand, operator, or location.
            </div>
          ) : (
            data.accountGroups.map((g) => {
              const memberCnt = data.groupMembers.filter((m) => m.group_id === g.id).length;
              return (
                <div key={g.id} className="rounded-xl border border-slate-200 bg-white p-5 flex items-start justify-between">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">{g.name}</h3>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Dimension: {g.group_type} · {memberCnt} accounts
                    </p>
                    {g.description && <p className="mt-2 text-xs text-slate-600">{g.description}</p>}
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete group ${g.name}`}
                    onClick={() => handleDeleteGroup(g)}
                    className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      )}

      {viewTab === 'accounts' && (
        <>

      {/* Search & Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search accounts by name, label, or location..."
            aria-label="Search accounts"
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
          />
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by account status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="needs_verification">Needs Verification</option>
            <option value="paused">Paused</option>
            <option value="restricted">Restricted</option>
            <option value="archived">Archived</option>
          </select>

          <select
            aria-label="Filter by account group"
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700"
          >
            <option value="all">All Groups</option>
            {data.accountGroups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({g.group_type})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Account Cards Grid */}
      {filteredAccounts.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white py-12 text-center">
          <p className="text-sm font-medium text-slate-700">No matching accounts found.</p>
          <p className="mt-1 text-xs text-slate-500">
            Create a browser profile and add your first marketplace account to start isolated operations.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredAccounts.map((acc) => {
            const profile = data.browserProfiles.find((bp) => bp.id === acc.browser_profile_id);
            const assignedProducts = data.productAccounts.filter((pa) => pa.account_id === acc.id).length;
            const activeListings = data.listings.filter(
              (l) => l.account_id === acc.id && l.status === 'published'
            ).length;
            const incomingLeads = data.leads.filter((l) => l.account_id === acc.id).length;
            const groups = data.groupMembers
              .filter((m) => m.account_id === acc.id)
              .map((m) => data.accountGroups.find((g) => g.id === m.group_id)?.name)
              .filter(Boolean);
            const isFocused = activeAccountId === acc.id;

            return (
              <div
                key={acc.id}
                className={`rounded-xl border bg-white p-5 transition-colors ${
                  isFocused ? 'border-sky-600 ring-1 ring-sky-600/20' : 'border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-base font-semibold text-slate-900 truncate">{acc.account_name}</h3>
                    <p className="mt-0.5 text-xs text-slate-500 truncate">
                      {acc.account_label || 'No label'} · {acc.platform.replace('_', ' ')}
                      {acc.location ? ` · ${acc.location}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      aria-label={`Edit ${acc.account_name}`}
                      onClick={() => openEditAccountModal(acc)}
                      className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${acc.account_name}`}
                      onClick={() => handleDeleteAccount(acc)}
                      className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="mt-4 space-y-2 border-t border-slate-100 pt-3 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Browser Profile</span>
                    <span className="font-medium text-slate-900">
                      {profile ? `${profile.name} (${profile.adapter_type})` : 'Unassigned'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Proxy Mode</span>
                    <span className="font-mono text-slate-700">
                      {profile && profile.proxy_type !== 'direct'
                        ? `${profile.proxy_type}://${profile.proxy_host}:${profile.proxy_port || ''}`
                        : 'Direct Connection'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Account / Session</span>
                    <span className="font-medium text-slate-900">
                      {acc.account_status} ·{' '}
                      <span
                        className={
                          acc.session_status === 'active'
                            ? 'text-emerald-700'
                            : acc.session_status === 'logged_out'
                            ? 'text-red-700'
                            : 'text-amber-700'
                        }
                      >
                        {acc.session_status}
                      </span>
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500">Last Verified</span>
                    <span className="font-mono text-slate-600">
                      {acc.last_manually_verified_at
                        ? new Date(acc.last_manually_verified_at).toLocaleDateString()
                        : 'Never'}
                    </span>
                  </div>
                  {groups.length > 0 && (
                    <div className="flex items-center justify-between">
                      <span className="text-slate-500">Groups</span>
                      <span className="text-slate-700 truncate max-w-[180px]">{groups.join(', ')}</span>
                    </div>
                  )}
                </div>

                {/* Metrics Row */}
                <div className="mt-4 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-center">
                  <div>
                    <div className="text-sm font-bold tabular-nums text-slate-900">{assignedProducts}</div>
                    <div className="text-[11px] text-slate-500">Products</div>
                  </div>
                  <div>
                    <div className="text-sm font-bold tabular-nums text-slate-900">{activeListings}</div>
                    <div className="text-[11px] text-slate-500">Listings</div>
                  </div>
                  <div>
                    <div className="text-sm font-bold tabular-nums text-slate-900">{incomingLeads}</div>
                    <div className="text-[11px] text-slate-500">Leads</div>
                  </div>
                </div>

                {acc.notes && (
                  <p className="mt-3 text-xs text-slate-500 line-clamp-2">{acc.notes}</p>
                )}

                {/* Actions */}
                <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
                  <button
                    type="button"
                    onClick={() => handleLaunchProfile(acc)}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
                  >
                    <MonitorPlay className="h-3.5 w-3.5" />
                    Open Browser Profile
                  </button>
                  <button
                    type="button"
                    onClick={() => handleVerifySession(acc, acc.session_status === 'active' ? 'logged_out' : 'active')}
                    title="Mark session manually verified or logged out"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    {acc.session_status === 'active' ? 'Mark Out' : 'Verify'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onSwitchAccount(isFocused ? 'all' : acc.id)}
                    className="rounded-lg border border-slate-200 px-2.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    {isFocused ? 'Unfocus' : 'Switch'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
        </>
      )}

      {/* Modal: Add / Edit Account */}
      {showAccountModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <h2 className="text-base font-bold text-slate-900">
              {editingAccount ? 'Edit Marketplace Account' : 'Add Marketplace Account'}
            </h2>
            <p className="mt-1 text-xs text-slate-500">
              Password &amp; cookies are never stored. Assign a browser profile for isolated session login.
            </p>
            <form onSubmit={handleSaveAccount} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="acc-name" className="block text-xs font-medium text-slate-700">
                    Account Name *
                  </label>
                  <input
                    id="acc-name"
                    type="text"
                    required
                    value={accName}
                    onChange={(e) => setAccName(e.target.value)}
                    placeholder="e.g. Toko Furniture Jakarta"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="acc-label" className="block text-xs font-medium text-slate-700">
                    Label
                  </label>
                  <input
                    id="acc-label"
                    type="text"
                    value={accLabel}
                    onChange={(e) => setAccLabel(e.target.value)}
                    placeholder="e.g. Main Store"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="acc-platform" className="block text-xs font-medium text-slate-700">
                    Platform
                  </label>
                  <select
                    id="acc-platform"
                    value={accPlatform}
                    onChange={(e) => setAccPlatform(e.target.value as SocialAccountRow['platform'])}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="facebook_marketplace">Facebook Marketplace</option>
                    <option value="facebook_page">Facebook Page</option>
                    <option value="instagram">Instagram</option>
                    <option value="whatsapp">WhatsApp</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="acc-profile" className="block text-xs font-medium text-slate-700">
                    Browser Profile
                  </label>
                  <select
                    id="acc-profile"
                    value={accProfileId}
                    onChange={(e) => setAccProfileId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="">Unassigned</option>
                    {data.browserProfiles.map((bp) => (
                      <option key={bp.id} value={bp.id}>
                        {bp.name} ({bp.adapter_type})
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="acc-status" className="block text-xs font-medium text-slate-700">
                    Account Status
                  </label>
                  <select
                    id="acc-status"
                    value={accStatus}
                    onChange={(e) => setAccStatus(e.target.value as SocialAccountRow['account_status'])}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="active">Active</option>
                    <option value="paused">Paused</option>
                    <option value="needs_verification">Needs Verification</option>
                    <option value="restricted">Restricted</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="acc-location" className="block text-xs font-medium text-slate-700">
                    Location
                  </label>
                  <input
                    id="acc-location"
                    type="text"
                    value={accLocation}
                    onChange={(e) => setAccLocation(e.target.value)}
                    placeholder="e.g. Jakarta Selatan"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {data.accountGroups.length > 0 && (
                <div>
                  <span className="block text-xs font-medium text-slate-700">Account Groups</span>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {data.accountGroups.map((g) => {
                      const checked = accGroupIds.includes(g.id);
                      return (
                        <button
                          key={g.id}
                          type="button"
                          onClick={() =>
                            setAccGroupIds((prev) =>
                              checked ? prev.filter((id) => id !== g.id) : [...prev, g.id]
                            )
                          }
                          className={`rounded-md border px-2.5 py-1 text-xs font-medium ${
                            checked
                              ? 'border-slate-900 bg-slate-900 text-white'
                              : 'border-slate-200 bg-white text-slate-700'
                          }`}
                        >
                          {g.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="acc-notes" className="block text-xs font-medium text-slate-700">
                  Notes
                </label>
                <textarea
                  id="acc-notes"
                  rows={2}
                  value={accNotes}
                  onChange={(e) => setAccNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              {errorMsg && <p className="text-xs text-red-600">{errorMsg}</p>}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowAccountModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: New Browser Profile */}
      {showProfileModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <h2 className="text-base font-bold text-slate-900">Create Browser Profile</h2>
            <p className="mt-1 text-xs text-slate-500">
              Defaults to Direct Connection. Proxy passwords are never stored in the database.
            </p>
            <form onSubmit={handleSaveProfile} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="prof-name" className="block text-xs font-medium text-slate-700">
                    Profile Name *
                  </label>
                  <input
                    id="prof-name"
                    type="text"
                    required
                    value={profName}
                    onChange={(e) => setProfName(e.target.value)}
                    placeholder="e.g. Cloak-Account-01"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="prof-adapter" className="block text-xs font-medium text-slate-700">
                    Browser Adapter
                  </label>
                  <select
                    id="prof-adapter"
                    value={profAdapter}
                    onChange={(e) => setProfAdapter(e.target.value as AdapterKind)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="cloak">CloakBrowserAdapter</option>
                    <option value="generic">GenericBrowserAdapter (Chromium)</option>
                    <option value="manual">ManualBrowserAdapter</option>
                  </select>
                </div>
              </div>

              {profAdapter === 'cloak' ? (
                <div>
                  <label htmlFor="prof-ext-id" className="block text-xs font-medium text-slate-700">
                    CloakBrowser Profile ID (optional)
                  </label>
                  <input
                    id="prof-ext-id"
                    type="text"
                    value={profExtId}
                    onChange={(e) => setProfExtId(e.target.value)}
                    placeholder="e.g. cb_prof_01"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
              ) : (
                <div>
                  <label htmlFor="prof-dir" className="block text-xs font-medium text-slate-700">
                    User Data Directory
                  </label>
                  <input
                    id="prof-dir"
                    type="text"
                    value={profUserDataDir}
                    onChange={(e) => setProfUserDataDir(e.target.value)}
                    placeholder="~/.omni-browser-profiles/account-01"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label htmlFor="prof-proxy-type" className="block text-xs font-medium text-slate-700">
                    Proxy Type
                  </label>
                  <select
                    id="prof-proxy-type"
                    value={profProxyType}
                    onChange={(e) => setProfProxyType(e.target.value as BrowserProfileRow['proxy_type'])}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="direct">Direct Connection</option>
                    <option value="http">HTTP</option>
                    <option value="https">HTTPS</option>
                    <option value="socks5">SOCKS5</option>
                  </select>
                </div>
                {profProxyType !== 'direct' && (
                  <>
                    <div>
                      <label htmlFor="prof-proxy-host" className="block text-xs font-medium text-slate-700">
                        Host
                      </label>
                      <input
                        id="prof-proxy-host"
                        type="text"
                        value={profProxyHost}
                        onChange={(e) => setProfProxyHost(e.target.value)}
                        placeholder="127.0.0.1"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                      />
                    </div>
                    <div>
                      <label htmlFor="prof-proxy-port" className="block text-xs font-medium text-slate-700">
                        Port
                      </label>
                      <input
                        id="prof-proxy-port"
                        type="number"
                        value={profProxyPort}
                        onChange={(e) => setProfProxyPort(e.target.value)}
                        placeholder="8080"
                        className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                      />
                    </div>
                  </>
                )}
              </div>

              {profProxyType !== 'direct' && (
                <div>
                  <label htmlFor="prof-proxy-user" className="block text-xs font-medium text-slate-700">
                    Proxy Username (configure password directly inside browser profile)
                  </label>
                  <input
                    id="prof-proxy-user"
                    type="text"
                    value={profProxyUser}
                    onChange={(e) => setProfProxyUser(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              )}

              <div>
                <label htmlFor="prof-notes" className="block text-xs font-medium text-slate-700">
                  Notes
                </label>
                <input
                  id="prof-notes"
                  type="text"
                  value={profNotes}
                  onChange={(e) => setProfNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              {errorMsg && <p className="text-xs text-red-600">{errorMsg}</p>}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowProfileModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {saving ? 'Creating...' : 'Save Browser Profile'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: New Account Group */}
      {showGroupModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="text-base font-bold text-slate-900">Create Account Group</h2>
            <form onSubmit={handleSaveGroup} className="mt-4 space-y-3">
              <div>
                <label htmlFor="grp-name" className="block text-xs font-medium text-slate-700">
                  Group Name *
                </label>
                <input
                  id="grp-name"
                  type="text"
                  required
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  placeholder="e.g. Jakarta Furniture Team"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label htmlFor="grp-type" className="block text-xs font-medium text-slate-700">
                  Group Dimension
                </label>
                <select
                  id="grp-type"
                  value={groupType}
                  onChange={(e) => setGroupType(e.target.value as AccountGroupRow['group_type'])}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                >
                  <option value="brand">Brand</option>
                  <option value="business">Business</option>
                  <option value="product_category">Product Category</option>
                  <option value="operator">Operator</option>
                  <option value="location">Location</option>
                  <option value="custom">Custom</option>
                </select>
              </div>
              <div>
                <label htmlFor="grp-desc" className="block text-xs font-medium text-slate-700">
                  Description
                </label>
                <input
                  id="grp-desc"
                  type="text"
                  value={groupDesc}
                  onChange={(e) => setGroupDesc(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowGroupModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white"
                >
                  Create Group
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
