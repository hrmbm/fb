import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';
import type {
  AccountGroupMemberRow,
  AccountGroupRow,
  ActivityLogRow,
  BrowserProfileRow,
  ConversationRow,
  CustomerRow,
  FollowUpTaskRow,
  IntegrationEventRow,
  LeadActivityRow,
  LeadRow,
  ListingRow,
  MessageRow,
  NotificationRow,
  ProductAccountRow,
  ProductImageRow,
  ProductRow,
  ProfileRow,
  PublishingJobRow,
  PublishingLogRow,
  SocialAccountRow,
} from '../types/workspace';

export type RealtimeStatus = 'connecting' | 'connected' | 'reconnecting' | 'offline';

export interface WorkspaceData {
  profile: ProfileRow | null;
  browserProfiles: BrowserProfileRow[];
  accounts: SocialAccountRow[];
  accountGroups: AccountGroupRow[];
  groupMembers: AccountGroupMemberRow[];
  products: ProductRow[];
  productImages: ProductImageRow[];
  productAccounts: ProductAccountRow[];
  listings: ListingRow[];
  publishingJobs: PublishingJobRow[];
  publishingLogs: PublishingLogRow[];
  customers: CustomerRow[];
  conversations: ConversationRow[];
  messages: MessageRow[];
  leads: LeadRow[];
  leadActivities: LeadActivityRow[];
  followUps: FollowUpTaskRow[];
  notifications: NotificationRow[];
  integrationEvents: IntegrationEventRow[];
  activityLogs: ActivityLogRow[];
}

const EMPTY_DATA: WorkspaceData = {
  profile: null,
  browserProfiles: [],
  accounts: [],
  accountGroups: [],
  groupMembers: [],
  products: [],
  productImages: [],
  productAccounts: [],
  listings: [],
  publishingJobs: [],
  publishingLogs: [],
  customers: [],
  conversations: [],
  messages: [],
  leads: [],
  leadActivities: [],
  followUps: [],
  notifications: [],
  integrationEvents: [],
  activityLogs: [],
};

export function useWorkspaceData(session: Session | null) {
  const [data, setData] = useState<WorkspaceData>(EMPTY_DATA);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [realtimeStatus, setRealtimeStatus] = useState<RealtimeStatus>('connecting');
  const [reconnectCount, setReconnectCount] = useState(0);

  const fetchAll = useCallback(async () => {
    if (!session?.user) {
      setData(EMPTY_DATA);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [
        profileRes,
        bpRes,
        accRes,
        grpRes,
        memRes,
        prodRes,
        imgRes,
        paRes,
        listRes,
        jobsRes,
        jlogsRes,
        custRes,
        convRes,
        msgRes,
        leadRes,
        lactRes,
        fuRes,
        notifRes,
        evRes,
        actRes,
      ] = await Promise.all([
        supabase.from('profiles').select('*').eq('id', session.user.id).maybeSingle(),
        supabase.from('browser_profiles').select('*').order('created_at', { ascending: true }),
        supabase.from('social_accounts').select('*').order('created_at', { ascending: true }),
        supabase.from('account_groups').select('*').order('name', { ascending: true }),
        supabase.from('account_group_members').select('*'),
        supabase.from('products').select('*').order('updated_at', { ascending: false }),
        supabase.from('product_images').select('*').order('sort_order', { ascending: true }),
        supabase.from('product_accounts').select('*'),
        supabase.from('listings').select('*').order('updated_at', { ascending: false }),
        supabase.from('publishing_jobs').select('*').order('scheduled_for', { ascending: true }),
        supabase.from('publishing_logs').select('*').order('created_at', { ascending: false }).limit(80),
        supabase.from('customers').select('*').order('created_at', { ascending: false }),
        supabase.from('conversations').select('*').order('last_message_at', { ascending: false }),
        supabase.from('messages').select('*').order('sent_at', { ascending: true }).limit(400),
        supabase.from('leads').select('*').order('created_at', { ascending: false }),
        supabase.from('lead_activities').select('*').order('created_at', { ascending: false }).limit(120),
        supabase.from('follow_up_tasks').select('*').order('due_at', { ascending: true }),
        supabase.from('notifications').select('*').order('created_at', { ascending: false }).limit(50),
        supabase.from('integration_events').select('*').order('event_received_at', { ascending: false }).limit(100),
        supabase.from('activity_logs').select('*').order('created_at', { ascending: false }).limit(120),
      ]);

      const firstError = [
        profileRes.error,
        bpRes.error,
        accRes.error,
        prodRes.error,
        listRes.error,
        convRes.error,
        leadRes.error,
      ].find(Boolean);

      if (firstError) throw firstError;

      setData({
        profile: (profileRes.data as ProfileRow | null) || null,
        browserProfiles: (bpRes.data as BrowserProfileRow[]) || [],
        accounts: (accRes.data as SocialAccountRow[]) || [],
        accountGroups: (grpRes.data as AccountGroupRow[]) || [],
        groupMembers: (memRes.data as AccountGroupMemberRow[]) || [],
        products: (prodRes.data as ProductRow[]) || [],
        productImages: (imgRes.data as ProductImageRow[]) || [],
        productAccounts: (paRes.data as ProductAccountRow[]) || [],
        listings: (listRes.data as ListingRow[]) || [],
        publishingJobs: (jobsRes.data as PublishingJobRow[]) || [],
        publishingLogs: (jlogsRes.data as PublishingLogRow[]) || [],
        customers: (custRes.data as CustomerRow[]) || [],
        conversations: (convRes.data as ConversationRow[]) || [],
        messages: (msgRes.data as MessageRow[]) || [],
        leads: (leadRes.data as LeadRow[]) || [],
        leadActivities: (lactRes.data as LeadActivityRow[]) || [],
        followUps: (fuRes.data as FollowUpTaskRow[]) || [],
        notifications: (notifRes.data as NotificationRow[]) || [],
        integrationEvents: (evRes.data as IntegrationEventRow[]) || [],
        activityLogs: (actRes.data as ActivityLogRow[]) || [],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load workspace data');
    } finally {
      setLoading(false);
    }
  }, [session?.user]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  useEffect(() => {
    if (!session?.user) {
      setRealtimeStatus('offline');
      return;
    }

    setRealtimeStatus('connecting');
    let timer: number | undefined;
    const debouncedRefresh = () => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        fetchAll();
      }, 150);
    };

    const channel = supabase
      .channel(`workspace-${session.user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'social_accounts' }, debouncedRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'browser_profiles' }, debouncedRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'products' }, debouncedRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'product_accounts' }, debouncedRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'listings' }, debouncedRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'publishing_jobs' }, debouncedRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'conversations' }, debouncedRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'messages' }, debouncedRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'leads' }, debouncedRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'follow_up_tasks' }, debouncedRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'activity_logs' }, debouncedRefresh)
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'integration_events' },
        async (payload) => {
          const row = payload.new as IntegrationEventRow;
          if (row && !row.dashboard_ack_at) {
            const ackAt = new Date().toISOString();
            const start = Date.parse(row.event_received_at);
            const latency = Number.isNaN(start) ? row.latency_ms : Math.max(1, Date.parse(ackAt) - start);
            await supabase
              .from('integration_events')
              .update({ dashboard_ack_at: ackAt, latency_ms: latency })
              .eq('id', row.id);
          }
          debouncedRefresh();
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications' },
        (payload) => {
          const notif = payload.new as NotificationRow;
          if (
            typeof Notification !== 'undefined' &&
            Notification.permission === 'granted' &&
            notif?.title
          ) {
            try {
              new Notification(notif.title, {
                body: notif.body,
                icon: '/pwa-192x192.png',
                tag: notif.id,
              });
            } catch {
              // Service worker fallback handled silently
            }
          }
          debouncedRefresh();
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          setRealtimeStatus('connected');
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          setRealtimeStatus('reconnecting');
          setReconnectCount((c) => c + 1);
        } else if (status === 'CLOSED') {
          setRealtimeStatus('offline');
        }
      });

    return () => {
      if (timer) window.clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [session?.user, fetchAll]);

  const logActivity = useCallback(
    async (action: string, entityType: string, entityId?: string, details: Record<string, unknown> = {}) => {
      if (!session?.user) return;
      await supabase.from('activity_logs').insert({
        owner_id: session.user.id,
        actor_id: session.user.id,
        action,
        entity_type: entityType,
        entity_id: entityId || null,
        details,
      });
    },
    [session?.user]
  );

  return {
    data,
    loading,
    error,
    realtimeStatus,
    reconnectCount,
    refresh: fetchAll,
    logActivity,
  };
}
