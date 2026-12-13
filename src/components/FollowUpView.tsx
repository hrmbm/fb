import React, { useState } from 'react';
import { BellRing, CheckCircle2, Clock, Plus, Trash2 } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { WorkspaceData } from '../hooks/useWorkspaceData';
import type { FollowUpTaskRow } from '../types/workspace';

interface FollowUpViewProps {
  userId: string;
  data: WorkspaceData;
  onRefresh: () => Promise<void>;
}

export const FollowUpView: React.FC<FollowUpViewProps> = ({ userId, data, onRefresh }) => {
  const [filter, setFilter] = useState<'pending' | 'completed' | 'all'>('pending');
  const [title, setTitle] = useState('');
  const [leadId, setLeadId] = useState(data.leads[0]?.id || '');
  const [dueAt, setDueAt] = useState('');
  const [priority, setPriority] = useState<FollowUpTaskRow['priority']>('high');
  const [saving, setSaving] = useState(false);

  const visible = data.followUps.filter((t) => (filter === 'all' ? true : t.status === filter));

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !dueAt) return;
    setSaving(true);
    try {
      const lead = data.leads.find((l) => l.id === leadId);
      await supabase.from('follow_up_tasks').insert({
        owner_id: userId,
        lead_id: leadId || null,
        account_id: lead?.account_id || null,
        product_id: lead?.product_id || null,
        title: title.trim(),
        due_at: new Date(dueAt).toISOString(),
        priority,
        status: 'pending',
      });
      setTitle('');
      setDueAt('');
      await onRefresh();
    } finally {
      setSaving(false);
    }
  };

  const handleComplete = async (task: FollowUpTaskRow) => {
    await supabase
      .from('follow_up_tasks')
      .update({ status: 'completed', completed_at: new Date().toISOString() })
      .eq('id', task.id);
    await onRefresh();
  };

  const handleSnooze = async (task: FollowUpTaskRow) => {
    const nextDue = new Date(Date.parse(task.due_at) + 24 * 3600 * 1000).toISOString();
    await supabase
      .from('follow_up_tasks')
      .update({ due_at: nextDue, status: 'pending' })
      .eq('id', task.id);
    await onRefresh();
  };

  const handleDeleteTask = async (taskId: string) => {
    await supabase.from('follow_up_tasks').delete().eq('id', taskId);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Follow-up Center</h1>
          <p className="mt-1 text-sm text-slate-600">
            Track buyer follow-ups across accounts and receive Supabase Cron due reminders.
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-lg bg-slate-100 p-1">
          {(['pending', 'completed', 'all'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize ${
                filter === tab ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={handleCreate} className="rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-1 gap-3 md:grid-cols-5 items-end">
        <div className="md:col-span-2">
          <label htmlFor="fu-title" className="block text-xs font-medium text-slate-700">
            Follow-up Task *
          </label>
          <input
            id="fu-title"
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Confirm transfer & pickup time"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
        </div>
        <div>
          <label htmlFor="fu-lead" className="block text-xs font-medium text-slate-700">
            Linked Lead
          </label>
          <select
            id="fu-lead"
            value={leadId}
            onChange={(e) => setLeadId(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
          >
            <option value="">General task</option>
            {data.leads.map((l) => (
              <option key={l.id} value={l.id}>
                {l.title}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="fu-due" className="block text-xs font-medium text-slate-700">
            Due Date &amp; Time *
          </label>
          <input
            id="fu-due"
            type="datetime-local"
            required
            value={dueAt}
            onChange={(e) => setDueAt(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
        </div>
        <div className="flex gap-2">
          <select
            aria-label="Priority"
            value={priority}
            onChange={(e) => setPriority(e.target.value as FollowUpTaskRow['priority'])}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs"
          >
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
            <option value="urgent">Urgent</option>
          </select>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-slate-900 px-3 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Add
          </button>
        </div>
      </form>

      <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
        {visible.length === 0 ? (
          <div className="py-10 text-center text-xs text-slate-500">
            <BellRing className="mx-auto h-6 w-6 text-slate-300 mb-2" />
            No follow-up tasks in this view.
          </div>
        ) : (
          visible.map((task) => {
            const lead = data.leads.find((l) => l.id === task.lead_id);
            const acc = data.accounts.find((a) => a.id === task.account_id);
            const isOverdue = task.status === 'pending' && Date.parse(task.due_at) < Date.now();
            return (
              <div key={task.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">{task.title}</span>
                    <span
                      className={`text-xs font-medium ${
                        task.priority === 'urgent' || isOverdue
                          ? 'text-red-700'
                          : task.priority === 'high'
                          ? 'text-amber-700'
                          : 'text-slate-500'
                      }`}
                    >
                      {isOverdue ? 'Overdue' : task.priority}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-500">
                    {lead ? `Lead: ${lead.title} · ` : ''}
                    {acc ? `Account: ${acc.account_name} · ` : ''}
                    Due: <span className="font-mono">{new Date(task.due_at).toLocaleString()}</span>
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {task.status === 'pending' ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleSnooze(task)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                      >
                        <Clock className="h-3.5 w-3.5" />
                        +24h
                      </button>
                      <button
                        type="button"
                        onClick={() => handleComplete(task)}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-800"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Complete
                      </button>
                    </>
                  ) : (
                    <span className="text-xs font-medium text-emerald-700">Completed</span>
                  )}
                  <button
                    type="button"
                    aria-label={`Delete task ${task.title}`}
                    onClick={() => handleDeleteTask(task.id)}
                    className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
