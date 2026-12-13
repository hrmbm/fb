import React, { useMemo, useState } from 'react';
import {
  Archive,
  CheckCheck,
  ExternalLink,
  MessageSquarePlus,
  Search,
  UserPlus,
  StickyNote,
  MonitorPlay,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { WorkspaceData } from '../hooks/useWorkspaceData';
import type { ConversationRow } from '../types/workspace';
import { buildMessageDedupKey, formatCurrency } from '../lib/domain';
import { CHANNEL_ADAPTERS, getChannelCapability } from '../lib/adapters/channelAdapter';
import { getBrowserAdapter } from '../lib/adapters/browserAdapter';

interface UnifiedInboxViewProps {
  userId: string;
  data: WorkspaceData;
  companionUrl: string;
  activeAccountId: string | 'all';
  onRefresh: () => Promise<void>;
  onLogActivity: (action: string, entityType: string, entityId?: string, details?: Record<string, unknown>) => Promise<void>;
}

export const UnifiedInboxView: React.FC<UnifiedInboxViewProps> = ({
  userId,
  data,
  companionUrl,
  activeAccountId,
  onRefresh,
  onLogActivity,
}) => {
  const [search, setSearch] = useState('');
  const [channelFilter, setChannelFilter] = useState('all');
  const [selectedConvId, setSelectedConvId] = useState<string | null>(
    data.conversations[0]?.id || null
  );
  const [noteInput, setNoteInput] = useState('');
  const [replyLogInput, setReplyLogInput] = useState('');
  const [showQuickCapture, setShowQuickCapture] = useState(false);
  const [browserLaunchMsg, setBrowserLaunchMsg] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<'list' | 'thread' | 'context'>('list');

  // Quick Capture Form
  const [qcAccountId, setQcAccountId] = useState(data.accounts[0]?.id || '');
  const [qcChannel, setQcChannel] = useState('facebook_marketplace');
  const [qcCustomerName, setQcCustomerName] = useState('');
  const [qcContact, setQcContact] = useState('');
  const [qcProductId, setQcProductId] = useState('');
  const [qcMessage, setQcMessage] = useState('');
  const [qcCreateLead, setQcCreateLead] = useState(true);
  const [qcSubmitting, setQcSubmitting] = useState(false);
  const [qcError, setQcError] = useState<string | null>(null);

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.conversations.filter((conv) => {
      if (activeAccountId !== 'all' && conv.account_id !== activeAccountId) return false;
      if (channelFilter !== 'all' && conv.channel_code !== channelFilter) return false;
      if (!q) return true;
      const customer = data.customers.find((c) => c.id === conv.customer_id);
      const product = data.products.find((p) => p.id === conv.product_id);
      return (
        (customer?.full_name || '').toLowerCase().includes(q) ||
        (conv.last_message_preview || '').toLowerCase().includes(q) ||
        (product?.name || '').toLowerCase().includes(q)
      );
    });
  }, [data.conversations, data.customers, data.products, activeAccountId, channelFilter, search]);

  const activeConv: ConversationRow | undefined =
    filteredConversations.find((c) => c.id === selectedConvId) || filteredConversations[0];

  const activeCustomer = activeConv
    ? data.customers.find((c) => c.id === activeConv.customer_id)
    : undefined;
  const activeAccount = activeConv
    ? data.accounts.find((a) => a.id === activeConv.account_id)
    : undefined;
  const activeProduct = activeConv?.product_id
    ? data.products.find((p) => p.id === activeConv.product_id)
    : undefined;
  const activeLead = activeConv
    ? data.leads.find((l) => l.conversation_id === activeConv.id)
    : undefined;
  const activeMessages = activeConv
    ? data.messages.filter((m) => m.conversation_id === activeConv.id)
    : [];
  const channelCap = getChannelCapability(activeConv?.channel_code || 'manual_inbox');

  const handleQuickCapture = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetAccountId = qcAccountId || data.accounts[0]?.id;
    if (!targetAccountId || !qcCustomerName.trim() || !qcMessage.trim()) {
      setQcError('Account, Customer Name, and Message Text are required.');
      return;
    }

    setQcSubmitting(true);
    setQcError(null);
    const receivedAt = new Date().toISOString();

    try {
      const dedupKey = buildMessageDedupKey(
        targetAccountId,
        qcChannel,
        qcCustomerName,
        qcMessage,
        receivedAt
      );

      // Check deduplication
      const { data: dup } = await supabase
        .from('integration_events')
        .select('id')
        .eq('dedup_key', dedupKey)
        .maybeSingle();

      if (dup) {
        setQcError('Duplicate message detected within the same minute.');
        setQcSubmitting(false);
        return;
      }

      const { data: customer, error: custErr } = await supabase
        .from('customers')
        .insert({
          owner_id: userId,
          full_name: qcCustomerName.trim(),
          phone: qcContact.trim() || null,
        })
        .select('id')
        .single();
      if (custErr) throw custErr;

      const { data: conv, error: convErr } = await supabase
        .from('conversations')
        .insert({
          owner_id: userId,
          account_id: targetAccountId,
          channel_code: qcChannel,
          customer_id: customer.id,
          product_id: qcProductId || null,
          status: 'open',
          unread_count: 1,
          last_message_preview: qcMessage.trim().slice(0, 140),
          last_message_at: receivedAt,
          original_url:
            qcChannel === 'facebook_marketplace'
              ? 'https://www.facebook.com/marketplace/inbox'
              : null,
          data_source: 'manual_capture',
        })
        .select('id')
        .single();
      if (convErr) throw convErr;

      const insertedAt = new Date().toISOString();
      await supabase.from('messages').insert({
        owner_id: userId,
        conversation_id: conv.id,
        account_id: targetAccountId,
        channel_code: qcChannel,
        customer_id: customer.id,
        product_id: qcProductId || null,
        dedup_hash: dedupKey,
        direction: 'incoming',
        message_text: qcMessage.trim(),
        data_source: 'manual_capture',
        status: 'received',
        event_received_at: receivedAt,
        db_inserted_at: insertedAt,
        sent_at: receivedAt,
      });

      const latencyMs = Math.max(1, Date.parse(insertedAt) - Date.parse(receivedAt));
      await supabase.from('integration_events').insert({
        owner_id: userId,
        source_type: qcChannel,
        event_name: 'quick_capture_message',
        dedup_key: dedupKey,
        status: 'processed',
        event_received_at: receivedAt,
        db_inserted_at: insertedAt,
        dashboard_ack_at: insertedAt,
        notification_dispatched_at: insertedAt,
        latency_ms: latencyMs,
      });

      await supabase.from('notifications').insert({
        owner_id: userId,
        event_type: 'incoming_message',
        title: `Quick Capture · ${qcCustomerName.trim()}`,
        body: qcMessage.trim().slice(0, 100),
        entity_type: 'conversation',
        entity_id: conv.id,
      });

      if (qcCreateLead) {
        const product = data.products.find((p) => p.id === qcProductId);
        await supabase.from('leads').insert({
          owner_id: userId,
          customer_id: customer.id,
          conversation_id: conv.id,
          account_id: targetAccountId,
          product_id: qcProductId || null,
          channel_code: qcChannel,
          title: `${qcCustomerName.trim()}${product ? ` — ${product.name}` : ''}`,
          contact_info: qcContact.trim() || null,
          lead_value: product ? product.price : 0,
          currency: 'IDR',
          stage: 'new',
          metric_source: product ? 'estimated' : 'manually_recorded',
        });
      }

      await onLogActivity('inbox.quick_captured', 'conversations', conv.id, {
        customer: qcCustomerName.trim(),
        channel: qcChannel,
      });

      setSelectedConvId(conv.id);
      setQcCustomerName('');
      setQcContact('');
      setQcMessage('');
      setShowQuickCapture(false);
      await onRefresh();
    } catch (err) {
      setQcError(err instanceof Error ? err.message : 'Quick Capture failed');
    } finally {
      setQcSubmitting(false);
    }
  };

  const handleMarkRead = async (conv: ConversationRow) => {
    await supabase
      .from('conversations')
      .update({ unread_count: conv.unread_count > 0 ? 0 : 1 })
      .eq('id', conv.id);
    await onRefresh();
  };

  const handleArchiveConv = async (conv: ConversationRow) => {
    await supabase.from('conversations').update({ status: 'archived' }).eq('id', conv.id);
    await onRefresh();
  };

  const handleSaveInternalNote = async () => {
    if (!activeConv || !noteInput.trim()) return;
    const now = new Date().toISOString();
    await supabase.from('messages').insert({
      owner_id: userId,
      conversation_id: activeConv.id,
      account_id: activeConv.account_id,
      channel_code: activeConv.channel_code,
      customer_id: activeConv.customer_id,
      product_id: activeConv.product_id,
      direction: 'internal_note',
      message_text: noteInput.trim(),
      data_source: 'manual_capture',
      status: 'logged_locally',
      event_received_at: now,
      db_inserted_at: now,
      sent_at: now,
    });
    setNoteInput('');
    await onRefresh();
  };

  const handleLogManualOutgoing = async () => {
    if (!activeConv || !replyLogInput.trim()) return;
    const now = new Date().toISOString();
    await supabase.from('messages').insert({
      owner_id: userId,
      conversation_id: activeConv.id,
      account_id: activeConv.account_id,
      channel_code: activeConv.channel_code,
      customer_id: activeConv.customer_id,
      product_id: activeConv.product_id,
      direction: 'outgoing',
      message_text: replyLogInput.trim(),
      data_source: 'manual_capture',
      status: 'logged_locally',
      event_received_at: now,
      db_inserted_at: now,
      sent_at: now,
    });
    await supabase
      .from('conversations')
      .update({ last_message_preview: replyLogInput.trim().slice(0, 140), last_message_at: now, unread_count: 0 })
      .eq('id', activeConv.id);
    setReplyLogInput('');
    await onRefresh();
  };

  const handleConvertToLead = async () => {
    if (!activeConv || !activeCustomer || activeLead) return;
    const { data: newLead } = await supabase
      .from('leads')
      .insert({
        owner_id: userId,
        customer_id: activeCustomer.id,
        conversation_id: activeConv.id,
        account_id: activeConv.account_id,
        product_id: activeConv.product_id,
        channel_code: activeConv.channel_code,
        title: `${activeCustomer.full_name}${activeProduct ? ` — ${activeProduct.name}` : ''}`,
        contact_info: activeCustomer.phone || activeCustomer.email || null,
        lead_value: activeProduct ? activeProduct.price : 0,
        currency: 'IDR',
        stage: 'new',
        metric_source: activeProduct ? 'estimated' : 'manually_recorded',
      })
      .select('id')
      .single();

    if (newLead) {
      await supabase.from('notifications').insert({
        owner_id: userId,
        event_type: 'new_lead',
        title: 'New Lead Converted',
        body: `${activeCustomer.full_name} converted from Unified Inbox`,
        entity_type: 'lead',
        entity_id: newLead.id,
      });
    }
    await onLogActivity('lead.converted_from_inbox', 'leads', newLead?.id);
    await onRefresh();
  };

  const handleOpenOriginalConversation = async () => {
    if (!activeConv || !activeAccount) return;
    const profile = data.browserProfiles.find((bp) => bp.id === activeAccount.browser_profile_id);
    const targetUrl = activeConv.original_url || 'https://www.facebook.com/marketplace/inbox';
    if (!profile) {
      setBrowserLaunchMsg(`Open ${targetUrl} in the browser logged into "${activeAccount.account_name}".`);
      return;
    }
    const adapter = getBrowserAdapter(profile.adapter_type);
    const res = await adapter.launchProfile(profile, targetUrl, companionUrl);
    setBrowserLaunchMsg(res.message);
  };

  return (
    <div className="space-y-4">
      {/* Top Action Bar */}
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Unified Inbox</h1>
          <p className="mt-0.5 text-sm text-slate-600">
            Centralized buyer conversations across accounts · Quick Capture syncs instantly via Supabase Realtime.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setQcAccountId(data.accounts[0]?.id || '');
            setQcError(null);
            setShowQuickCapture(true);
          }}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
        >
          <MessageSquarePlus className="h-3.5 w-3.5" />
          Quick Capture Message
        </button>
      </div>

      {/* Mobile Pane Switcher */}
      <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 lg:hidden">
        {(['list', 'thread', 'context'] as const).map((pane) => (
          <button
            key={pane}
            type="button"
            onClick={() => setMobilePane(pane)}
            className={`rounded-md py-1.5 text-xs font-medium capitalize ${
              mobilePane === pane ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            {pane === 'list' ? `Chats (${filteredConversations.length})` : pane === 'thread' ? 'Messages' : 'Customer'}
          </button>
        ))}
      </div>

      {/* 3-Column Support Inbox */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 min-h-[600px]">
        {/* LEFT: Conversation List */}
        <div
          className={`lg:col-span-4 rounded-xl border border-slate-200 bg-white flex-col overflow-hidden ${
            mobilePane === 'list' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          <div className="p-3 border-b border-slate-200 space-y-2">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search buyer, message, or product..."
                aria-label="Search conversations"
                className="w-full rounded-lg border border-slate-300 pl-8 pr-3 py-1.5 text-xs focus:border-slate-900 focus:outline-none"
              />
            </div>
            <select
              aria-label="Filter by channel"
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700"
            >
              <option value="all">All Channels</option>
              {Object.values(CHANNEL_ADAPTERS).map((ch) => (
                <option key={ch.code} value={ch.code}>
                  {ch.displayName} — {ch.statusLabel}
                </option>
              ))}
            </select>
          </div>

          <div className="flex-1 divide-y divide-slate-100 overflow-y-auto">
            {filteredConversations.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No conversations yet. Click <strong>Quick Capture Message</strong> to log a buyer chat immediately.
              </div>
            ) : (
              filteredConversations.map((conv) => {
                const cust = data.customers.find((c) => c.id === conv.customer_id);
                const acc = data.accounts.find((a) => a.id === conv.account_id);
                const selected = activeConv?.id === conv.id;
                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => {
                      setSelectedConvId(conv.id);
                      setMobilePane('thread');
                    }}
                    className={`w-full text-left p-3.5 transition-colors hover:bg-slate-50 ${
                      selected ? 'bg-slate-100/80' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 truncate">
                        {cust?.full_name || 'Buyer'}
                      </span>
                      <span className="font-mono text-[11px] text-slate-400 shrink-0">
                        {new Date(conv.last_message_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className="truncate">
                        {acc?.account_name || 'Account'} · {conv.channel_code.replace('_', ' ')}
                      </span>
                      {conv.unread_count > 0 && (
                        <span className="font-mono font-semibold text-sky-700 shrink-0">
                          {conv.unread_count} unread
                        </span>
                      )}
                    </div>
                    <p className="mt-1.5 text-xs text-slate-600 line-clamp-2">
                      {conv.last_message_preview}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* CENTER: Timeline & Honest Composer */}
        <div
          className={`lg:col-span-5 rounded-xl border border-slate-200 bg-white flex-col overflow-hidden ${
            mobilePane === 'thread' ? 'flex' : 'hidden lg:flex'
          }`}
        >
          {!activeConv ? (
            <div className="flex-1 flex items-center justify-center p-6 text-xs text-slate-500">
              Select a conversation to view messages.
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                <div className="min-w-0">
                  <h2 className="text-sm font-semibold text-slate-900 truncate">
                    {activeCustomer?.full_name || 'Buyer'}
                  </h2>
                  <p className="text-[11px] text-slate-500">
                    {activeAccount?.account_name} · {channelCap.displayName} ({channelCap.statusLabel})
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleMarkRead(activeConv)}
                    className="rounded-md border border-slate-200 px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <CheckCheck className="inline h-3 w-3 mr-1" />
                    {activeConv.unread_count > 0 ? 'Mark Read' : 'Mark Unread'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleArchiveConv(activeConv)}
                    className="rounded-md border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50"
                    title="Archive conversation"
                  >
                    <Archive className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {browserLaunchMsg && (
                <div className="border-b border-sky-200 bg-sky-50 px-4 py-2 text-xs text-sky-900">
                  {browserLaunchMsg}
                </div>
              )}

              <div className="flex-1 space-y-3 overflow-y-auto p-4 bg-slate-50/50">
                {activeMessages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-lg border p-3 text-xs ${
                      msg.direction === 'internal_note'
                        ? 'border-amber-200 bg-amber-50 text-amber-950'
                        : msg.direction === 'outgoing'
                        ? 'ml-6 border-slate-300 bg-white text-slate-900'
                        : 'mr-6 border-slate-200 bg-white text-slate-900'
                    }`}
                  >
                    <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                      <span className="font-medium">
                        {msg.direction === 'internal_note'
                          ? 'Internal Note'
                          : msg.direction === 'outgoing'
                          ? `Logged Reply (${msg.status.replace('_', ' ')})`
                          : `Incoming (${msg.data_source.replace('_', ' ')})`}
                      </span>
                      <span className="font-mono">
                        {new Date(msg.sent_at).toLocaleString()}
                      </span>
                    </div>
                    <p className="whitespace-pre-wrap leading-relaxed">{msg.message_text}</p>
                  </div>
                ))}
              </div>

              {/* Honest Outbound Action Zone */}
              <div className="border-t border-slate-200 p-3 space-y-2.5 bg-white">
                {!channelCap.supportsOutboundReply ? (
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-slate-600">
                        Direct API reply unavailable for {channelCap.displayName}. Reply inside the account&apos;s browser profile:
                      </span>
                      <button
                        type="button"
                        onClick={handleOpenOriginalConversation}
                        className="inline-flex items-center gap-1.5 rounded-md bg-slate-900 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-slate-800 whitespace-nowrap"
                      >
                        <MonitorPlay className="h-3 w-3" />
                        Open Original Conversation
                        <ExternalLink className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                ) : null}

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={replyLogInput}
                    onChange={(e) => setReplyLogInput(e.target.value)}
                    placeholder="Log reply sent in browser (saved locally in CRM timeline)..."
                    aria-label="Log outgoing reply"
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleLogManualOutgoing}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap"
                  >
                    Log Sent Reply
                  </button>
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    value={noteInput}
                    onChange={(e) => setNoteInput(e.target.value)}
                    placeholder="Add internal team note..."
                    aria-label="Add internal note"
                    className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleSaveInternalNote}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <StickyNote className="h-3 w-3" />
                    Save Note
                  </button>
                </div>
              </div>
            </>
          )}
        </div>

        {/* RIGHT: Customer Details, Product Interest & Lead Conversion */}
        <div
          className={`lg:col-span-3 rounded-xl border border-slate-200 bg-white p-4 space-y-5 ${
            mobilePane === 'context' ? 'block' : 'hidden lg:block'
          }`}
        >
          {!activeConv ? (
            <p className="text-xs text-slate-500">Customer &amp; product context appears here.</p>
          ) : (
            <>
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Customer Details
                </h3>
                <p className="mt-2 text-sm font-semibold text-slate-900">{activeCustomer?.full_name}</p>
                <p className="mt-0.5 text-xs text-slate-600">
                  {activeCustomer?.phone || 'No phone recorded'}
                  {activeCustomer?.location ? ` · ${activeCustomer.location}` : ''}
                </p>
              </div>

              <div className="border-t border-slate-100 pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Product Interest
                </h3>
                {activeProduct ? (
                  <div className="mt-2 space-y-1 text-xs">
                    <p className="font-medium text-slate-900">{activeProduct.name}</p>
                    <p className="font-mono text-slate-500">
                      {activeProduct.sku} · {formatCurrency(activeProduct.price, activeProduct.currency)}
                    </p>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-slate-500">No specific SKU linked.</p>
                )}
              </div>

              <div className="border-t border-slate-100 pt-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Account Origin &amp; Lead Status
                </h3>
                <p className="mt-2 text-xs text-slate-700">
                  Account: <span className="font-medium">{activeAccount?.account_name}</span>
                </p>
                {activeLead ? (
                  <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs">
                    <p className="font-semibold text-emerald-900">Lead Active · Stage: {activeLead.stage}</p>
                    <p className="mt-0.5 font-mono text-emerald-800">
                      Value: {formatCurrency(activeLead.lead_value, activeLead.currency)}
                    </p>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleConvertToLead}
                    className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800"
                  >
                    <UserPlus className="h-3.5 w-3.5" />
                    Convert to CRM Lead
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Quick Capture Modal */}
      {showQuickCapture && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="text-base font-bold text-slate-900">Quick Capture Incoming Message</h2>
            <p className="mt-1 text-xs text-slate-500">
              Paste a buyer message from Facebook Marketplace or any channel to ingest into Supabase Realtime immediately.
            </p>
            <form onSubmit={handleQuickCapture} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="qc-account" className="block text-xs font-medium text-slate-700">
                    Source Account *
                  </label>
                  <select
                    id="qc-account"
                    required
                    value={qcAccountId}
                    onChange={(e) => setQcAccountId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="">Select Account</option>
                    {data.accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.account_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="qc-channel" className="block text-xs font-medium text-slate-700">
                    Channel
                  </label>
                  <select
                    id="qc-channel"
                    value={qcChannel}
                    onChange={(e) => setQcChannel(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="facebook_marketplace">Facebook Marketplace</option>
                    <option value="messenger">Messenger (Page)</option>
                    <option value="instagram">Instagram</option>
                    <option value="whatsapp">WhatsApp</option>
                    <option value="manual_inbox">Manual Inbox</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="qc-customer" className="block text-xs font-medium text-slate-700">
                    Customer Name *
                  </label>
                  <input
                    id="qc-customer"
                    type="text"
                    required
                    value={qcCustomerName}
                    onChange={(e) => setQcCustomerName(e.target.value)}
                    placeholder="e.g. Budi Santoso"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="qc-contact" className="block text-xs font-medium text-slate-700">
                    Phone / Handle
                  </label>
                  <input
                    id="qc-contact"
                    type="text"
                    value={qcContact}
                    onChange={(e) => setQcContact(e.target.value)}
                    placeholder="0812..."
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="qc-product" className="block text-xs font-medium text-slate-700">
                  Product Discussed (optional)
                </label>
                <select
                  id="qc-product"
                  value={qcProductId}
                  onChange={(e) => setQcProductId(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                >
                  <option value="">General inquiry / No SKU</option>
                  {data.products.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.sku} — {p.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="qc-msg" className="block text-xs font-medium text-slate-700">
                  Pasted Message *
                </label>
                <textarea
                  id="qc-msg"
                  rows={3}
                  required
                  value={qcMessage}
                  onChange={(e) => setQcMessage(e.target.value)}
                  placeholder="Paste buyer inquiry here..."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={qcCreateLead}
                  onChange={(e) => setQcCreateLead(e.target.checked)}
                />
                Automatically create CRM Lead from this capture
              </label>

              {qcError && <p className="text-xs text-red-600">{qcError}</p>}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowQuickCapture(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={qcSubmitting}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white disabled:opacity-50"
                >
                  {qcSubmitting ? 'Ingesting...' : 'Capture & Sync'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
