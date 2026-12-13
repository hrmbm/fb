import React, { useMemo, useState } from 'react';
import { Calendar, Download, Kanban, Plus, Table2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { WorkspaceData } from '../hooks/useWorkspaceData';
import type { LeadRow } from '../types/workspace';
import { formatCurrency, toCsv } from '../lib/domain';

interface LeadsCenterViewProps {
  userId: string;
  data: WorkspaceData;
  activeAccountId: string | 'all';
  onRefresh: () => Promise<void>;
  onLogActivity: (action: string, entityType: string, entityId?: string, details?: Record<string, unknown>) => Promise<void>;
}

const STAGES: Array<{ id: LeadRow['stage']; label: string }> = [
  { id: 'new', label: 'New' },
  { id: 'contacted', label: 'Contacted' },
  { id: 'interested', label: 'Interested' },
  { id: 'negotiation', label: 'Negotiation' },
  { id: 'follow_up', label: 'Follow-up' },
  { id: 'won', label: 'Won' },
  { id: 'lost', label: 'Lost' },
];

export const LeadsCenterView: React.FC<LeadsCenterViewProps> = ({
  userId,
  data,
  activeAccountId,
  onRefresh,
  onLogActivity,
}) => {
  const [viewMode, setViewMode] = useState<'table' | 'kanban' | 'calendar'>('kanban');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [selectedLead, setSelectedLead] = useState<LeadRow | null>(null);
  const [noteInput, setNoteInput] = useState('');

  // Form
  const [customerName, setCustomerName] = useState('');
  const [contactInfo, setContactInfo] = useState('');
  const [accountId, setAccountId] = useState(data.accounts[0]?.id || '');
  const [productId, setProductId] = useState(data.products[0]?.id || '');
  const [leadValue, setLeadValue] = useState('0');
  const [nextFollowUp, setNextFollowUp] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const visibleLeads = useMemo(() => {
    if (activeAccountId === 'all') return data.leads;
    return data.leads.filter((l) => l.account_id === activeAccountId);
  }, [data.leads, activeAccountId]);

  const handleStageChange = async (lead: LeadRow, nextStage: LeadRow['stage']) => {
    const now = new Date().toISOString();
    await supabase
      .from('leads')
      .update({
        stage: nextStage,
        last_contact_at: now,
        won_at: nextStage === 'won' ? now : lead.won_at,
        metric_source: nextStage === 'won' ? 'manually_recorded' : lead.metric_source,
      })
      .eq('id', lead.id);

    await supabase.from('lead_activities').insert({
      owner_id: userId,
      lead_id: lead.id,
      activity_type: 'stage_changed',
      description: `Moved stage from ${lead.stage} to ${nextStage}`,
      created_by: userId,
    });

    await onLogActivity('lead.stage_changed', 'leads', lead.id, { from: lead.stage, to: nextStage });
    await onRefresh();
  };

  const handleCreateLead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim()) return;
    setSaving(true);
    try {
      const { data: customer } = await supabase
        .from('customers')
        .insert({
          owner_id: userId,
          full_name: customerName.trim(),
          phone: contactInfo.trim() || null,
        })
        .select('id')
        .single();

      const prod = data.products.find((p) => p.id === productId);
      const { data: lead } = await supabase
        .from('leads')
        .insert({
          owner_id: userId,
          customer_id: customer!.id,
          account_id: accountId || null,
          product_id: productId || null,
          channel_code: 'facebook_marketplace',
          title: `${customerName.trim()}${prod ? ` — ${prod.name}` : ''}`,
          contact_info: contactInfo.trim() || null,
          lead_value: Number(leadValue) || (prod ? prod.price : 0),
          currency: 'IDR',
          stage: 'new',
          next_follow_up_at: nextFollowUp ? new Date(nextFollowUp).toISOString() : null,
          notes: notes.trim() || null,
          metric_source: 'manually_recorded',
        })
        .select('id')
        .single();

      if (lead && nextFollowUp) {
        await supabase.from('follow_up_tasks').insert({
          owner_id: userId,
          lead_id: lead.id,
          account_id: accountId || null,
          product_id: productId || null,
          title: `Follow up: ${customerName.trim()}`,
          due_at: new Date(nextFollowUp).toISOString(),
          priority: 'medium',
          status: 'pending',
        });
      }

      if (lead) {
        await supabase.from('notifications').insert({
          owner_id: userId,
          event_type: 'new_lead',
          title: 'New Lead Created',
          body: `${customerName.trim()} added to pipeline`,
          entity_type: 'lead',
          entity_id: lead.id,
        });
      }

      setShowCreateModal(false);
      setCustomerName('');
      setContactInfo('');
      setLeadValue('0');
      setNextFollowUp('');
      setNotes('');
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleAddLeadNote = async () => {
    if (!selectedLead || !noteInput.trim()) return;
    await supabase.from('lead_activities').insert({
      owner_id: userId,
      lead_id: selectedLead.id,
      activity_type: 'note',
      description: noteInput.trim(),
      created_by: userId,
    });
    setNoteInput('');
    await onRefresh();
  };

  const handleDeleteLead = async (lead: LeadRow) => {
    await supabase.from('leads').delete().eq('id', lead.id);
    await onLogActivity('lead.deleted', 'leads', lead.id, { title: lead.title });
    setSelectedLead(null);
    await onRefresh();
  };

  const handleExportCsv = () => {
    const csv = toCsv(
      ['title', 'stage', 'value', 'contact', 'channel', 'next_follow_up', 'metric_source'],
      visibleLeads.map((l) => [
        l.title,
        l.stage,
        l.lead_value,
        l.contact_info,
        l.channel_code,
        l.next_follow_up_at,
        l.metric_source,
      ])
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `omni-leads-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Lead Center</h1>
          <p className="mt-1 text-sm text-slate-600">
            Track buyer inquiries from first contact through negotiation to won sales.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium ${
                viewMode === 'kanban' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <Kanban className="h-3.5 w-3.5" />
              Kanban
            </button>
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium ${
                viewMode === 'table' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <Table2 className="h-3.5 w-3.5" />
              Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 text-xs font-medium ${
                viewMode === 'calendar' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              <Calendar className="h-3.5 w-3.5" />
              Calendar
            </button>
          </div>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => setShowCreateModal(true)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
          >
            <Plus className="h-3.5 w-3.5" />
            New Lead
          </button>
        </div>
      </div>

      {/* Kanban View */}
      {viewMode === 'kanban' && (
        <div className="flex gap-4 overflow-x-auto pb-4">
          {STAGES.map((stage) => {
            const stageLeads = visibleLeads.filter((l) => l.stage === stage.id);
            return (
              <div
                key={stage.id}
                className="w-64 shrink-0 rounded-xl border border-slate-200 bg-slate-100/60 p-3 flex flex-col gap-2.5"
              >
                <div className="flex items-center justify-between px-1">
                  <span className="text-xs font-semibold text-slate-800">{stage.label}</span>
                  <span className="font-mono text-xs text-slate-500 tabular-nums">{stageLeads.length}</span>
                </div>
                {stageLeads.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-200 py-6 text-center text-[11px] text-slate-400">
                    Empty
                  </div>
                ) : (
                  stageLeads.map((lead) => {
                    const acc = data.accounts.find((a) => a.id === lead.account_id);
                    return (
                      <div
                        key={lead.id}
                        className="rounded-lg border border-slate-200 bg-white p-3 space-y-2"
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedLead(lead)}
                          className="text-left font-semibold text-xs text-slate-900 hover:text-sky-700 line-clamp-2"
                        >
                          {lead.title}
                        </button>
                        <div className="text-[11px] text-slate-500">
                          {acc?.account_name || 'Direct'} ·{' '}
                          <span className="font-mono text-slate-800 tabular-nums">
                            {formatCurrency(lead.lead_value, lead.currency)}
                          </span>
                        </div>
                        <select
                          aria-label={`Move stage for ${lead.title}`}
                          value={lead.stage}
                          onChange={(e) => handleStageChange(lead, e.target.value as LeadRow['stage'])}
                          className="w-full rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] text-slate-700"
                        >
                          {STAGES.map((s) => (
                            <option key={s.id} value={s.id}>
                              Stage: {s.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Table View */}
      {viewMode === 'table' && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Lead</th>
                  <th className="px-4 py-3 font-semibold">Account · Channel</th>
                  <th className="px-4 py-3 font-semibold text-right">Value</th>
                  <th className="px-4 py-3 font-semibold">Stage</th>
                  <th className="px-4 py-3 font-semibold">Next Follow-up</th>
                  <th className="px-4 py-3 font-semibold">Source</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visibleLeads.map((lead) => {
                  const acc = data.accounts.find((a) => a.id === lead.account_id);
                  return (
                    <tr key={lead.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setSelectedLead(lead)}
                          className="font-semibold text-slate-900 hover:text-sky-700"
                        >
                          {lead.title}
                        </button>
                        <div className="text-[11px] text-slate-500">{lead.contact_info || 'No contact'}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {acc?.account_name || '—'} · {lead.channel_code.replace('_', ' ')}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">
                        {formatCurrency(lead.lead_value, lead.currency)}
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={lead.stage}
                          onChange={(e) => handleStageChange(lead, e.target.value as LeadRow['stage'])}
                          className="rounded border border-slate-200 bg-white px-2 py-1 text-xs"
                        >
                          {STAGES.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.label}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3 font-mono text-slate-600">
                        {lead.next_follow_up_at
                          ? new Date(lead.next_follow_up_at).toLocaleString()
                          : 'Not set'}
                      </td>
                      <td className="px-4 py-3 text-slate-500">{lead.metric_source.replace('_', ' ')}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Calendar View */}
      {viewMode === 'calendar' && (
        <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
          <h2 className="text-sm font-semibold text-slate-900">Scheduled Follow-Up Timeline</h2>
          {visibleLeads.filter((l) => l.next_follow_up_at).length === 0 ? (
            <p className="text-xs text-slate-500">No follow-up dates assigned to leads yet.</p>
          ) : (
            <div className="divide-y divide-slate-100">
              {visibleLeads
                .filter((l) => l.next_follow_up_at)
                .sort((a, b) => Date.parse(a.next_follow_up_at!) - Date.parse(b.next_follow_up_at!))
                .map((lead) => (
                  <div key={lead.id} className="flex items-center justify-between py-3 text-xs">
                    <div>
                      <span className="font-semibold text-slate-900">{lead.title}</span>
                      <span className="ml-2 text-slate-500">· Stage: {lead.stage}</span>
                    </div>
                    <span className="font-mono text-slate-700">
                      {new Date(lead.next_follow_up_at!).toLocaleString()}
                    </span>
                  </div>
                ))}
            </div>
          )}
        </div>
      )}

      {/* Create Lead Modal */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="text-base font-bold text-slate-900">Create CRM Lead</h2>
            <form onSubmit={handleCreateLead} className="mt-4 space-y-3">
              <div>
                <label htmlFor="lead-cust" className="block text-xs font-medium text-slate-700">
                  Customer Name *
                </label>
                <input
                  id="lead-cust"
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="lead-contact" className="block text-xs font-medium text-slate-700">
                    Phone / Contact
                  </label>
                  <input
                    id="lead-contact"
                    type="text"
                    value={contactInfo}
                    onChange={(e) => setContactInfo(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="lead-val" className="block text-xs font-medium text-slate-700">
                    Lead Value (IDR)
                  </label>
                  <input
                    id="lead-val"
                    type="number"
                    min="0"
                    value={leadValue}
                    onChange={(e) => setLeadValue(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label htmlFor="lead-acc" className="block text-xs font-medium text-slate-700">
                    Source Account
                  </label>
                  <select
                    id="lead-acc"
                    value={accountId}
                    onChange={(e) => setAccountId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="">None</option>
                    {data.accounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.account_name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="lead-prod" className="block text-xs font-medium text-slate-700">
                    Product Interest
                  </label>
                  <select
                    id="lead-prod"
                    value={productId}
                    onChange={(e) => setProductId(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                  >
                    <option value="">None</option>
                    {data.products.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label htmlFor="lead-fu" className="block text-xs font-medium text-slate-700">
                  Next Follow-up
                </label>
                <input
                  id="lead-fu"
                  type="datetime-local"
                  value={nextFollowUp}
                  onChange={(e) => setNextFollowUp(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div>
                <label htmlFor="lead-notes" className="block text-xs font-medium text-slate-700">
                  Notes
                </label>
                <textarea
                  id="lead-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white"
                >
                  {saving ? 'Saving...' : 'Create Lead'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lead Detail & Activity Modal */}
      {selectedLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto space-y-4">
            <h2 className="text-base font-bold text-slate-900">{selectedLead.title}</h2>
            <div className="text-xs text-slate-600">
              Stage: <strong>{selectedLead.stage}</strong> · Value:{' '}
              <strong className="font-mono">{formatCurrency(selectedLead.lead_value, selectedLead.currency)}</strong>
            </div>

            <div className="border-t border-slate-100 pt-3 space-y-2">
              <h3 className="text-xs font-semibold text-slate-700">Activity Timeline</h3>
              <div className="max-h-48 overflow-y-auto space-y-2">
                {data.leadActivities
                  .filter((a) => a.lead_id === selectedLead.id)
                  .map((act) => (
                    <div key={act.id} className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
                      <div className="flex justify-between text-[11px] text-slate-500">
                        <span>{act.activity_type}</span>
                        <span className="font-mono">{new Date(act.created_at).toLocaleString()}</span>
                      </div>
                      <p className="mt-1 text-slate-800">{act.description}</p>
                    </div>
                  ))}
              </div>
              <div className="flex gap-2 pt-2">
                <input
                  type="text"
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Log call, negotiation note, or update..."
                  className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={handleAddLeadNote}
                  className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-medium text-white"
                >
                  Add Note
                </button>
              </div>
            </div>

            <div className="flex justify-between pt-2">
              <button
                type="button"
                onClick={() => handleDeleteLead(selectedLead)}
                className="rounded-lg border border-red-200 px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50"
              >
                Delete Lead
              </button>
              <button
                type="button"
                onClick={() => setSelectedLead(null)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
