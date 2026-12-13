import React, { useState } from 'react';
import { Clock, Play, Plus } from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { WorkspaceData } from '../hooks/useWorkspaceData';

interface AutomationViewProps {
  userId: string;
  data: WorkspaceData;
  onRefresh: () => Promise<void>;
}

export const AutomationView: React.FC<AutomationViewProps> = ({ userId, data, onRefresh }) => {
  const [runningCron, setRunningCron] = useState(false);
  const [cronResult, setCronResult] = useState<string | null>(null);

  const [jobName, setJobName] = useState('');
  const [listingId, setListingId] = useState('');
  const [scheduledFor, setScheduledFor] = useState('');
  const [creating, setCreating] = useState(false);

  const handleRunCronNow = async () => {
    setRunningCron(true);
    setCronResult(null);
    try {
      const { data: rpcRes, error } = await supabase.rpc('run_scheduled_operations_now');
      if (error) throw error;
      const result = rpcRes as { processed: number; ranAt: string };
      setCronResult(
        `pg_cron executed cleanly: ${result.processed} due items processed at ${new Date(result.ranAt).toLocaleTimeString()}.`
      );
      await onRefresh();
    } catch (err) {
      setCronResult(err instanceof Error ? err.message : 'Cron test failed');
    } finally {
      setRunningCron(false);
    }
  };

  const handleCreateJob = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!jobName.trim() || !scheduledFor) return;
    setCreating(true);
    try {
      const listing = data.listings.find((l) => l.id === listingId);
      await supabase.from('publishing_jobs').insert({
        owner_id: userId,
        job_name: jobName.trim(),
        listing_id: listing?.id || null,
        account_id: listing?.account_id || data.accounts[0]?.id || null,
        product_id: listing?.product_id || null,
        publishing_mode: 'human_assisted',
        scheduled_for: new Date(scheduledFor).toISOString(),
        status: 'pending',
        requires_manual_action: true,
      });
      setJobName('');
      setScheduledFor('');
      await onRefresh();
    } finally {
      setCreating(false);
    }
  };

  const handleCancelJob = async (jobId: string) => {
    await supabase.from('publishing_jobs').update({ status: 'cancelled' }).eq('id', jobId);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Scheduled Operations &amp; Cron</h1>
          <p className="mt-1 text-sm text-slate-600">
            Powered directly by Supabase pg_cron (*/5 * * * *) at $0 cost. Works identically on GitHub Pages without a Node server.
          </p>
        </div>
        <button
          type="button"
          onClick={handleRunCronNow}
          disabled={runningCron}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap"
        >
          <Play className="h-3.5 w-3.5" />
          {runningCron ? 'Running Scheduler...' : 'Run Scheduler Now'}
        </button>
      </div>

      {cronResult && (
        <div className="rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-xs text-sky-900">
          {cronResult}
        </div>
      )}

      {/* Quick Schedule Creator */}
      <form
        onSubmit={handleCreateJob}
        className="rounded-xl border border-slate-200 bg-white p-4 grid grid-cols-1 gap-3 md:grid-cols-4 items-end"
      >
        <div>
          <label htmlFor="job-name" className="block text-xs font-medium text-slate-700">
            Schedule Task Title *
          </label>
          <input
            id="job-name"
            type="text"
            required
            value={jobName}
            onChange={(e) => setJobName(e.target.value)}
            placeholder="e.g. Repost Kursi Jakarta"
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
        </div>
        <div>
          <label htmlFor="job-listing" className="block text-xs font-medium text-slate-700">
            Linked Draft Listing (optional)
          </label>
          <select
            id="job-listing"
            value={listingId}
            onChange={(e) => setListingId(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
          >
            <option value="">General publishing reminder</option>
            {data.listings.map((l) => (
              <option key={l.id} value={l.id}>
                {l.title}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="job-due" className="block text-xs font-medium text-slate-700">
            Scheduled Timestamp *
          </label>
          <input
            id="job-due"
            type="datetime-local"
            required
            value={scheduledFor}
            onChange={(e) => setScheduledFor(e.target.value)}
            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
          />
        </div>
        <button
          type="submit"
          disabled={creating}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
        >
          <Plus className="h-3.5 w-3.5" />
          {creating ? 'Scheduling...' : 'Schedule Task'}
        </button>
      </form>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">Scheduled Publishing Jobs</h2>
            <Clock className="h-4 w-4 text-slate-400" />
          </div>
          {data.publishingJobs.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-500">
              No scheduled publishing jobs yet. Schedule above or in Publishing Center.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.publishingJobs.map((job) => (
                <div key={job.id} className="flex items-center justify-between p-4 text-xs">
                  <div>
                    <div className="font-semibold text-slate-900">{job.job_name}</div>
                    <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                      Due: {new Date(job.scheduled_for).toLocaleString()} · {job.status.replace(/_/g, ' ')}
                    </div>
                  </div>
                  {job.status === 'pending' && (
                    <button
                      type="button"
                      onClick={() => handleCancelJob(job.id)}
                      className="rounded border border-slate-200 px-2.5 py-1 text-[11px] text-slate-600 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">Scheduler Execution Logs</h2>
          </div>
          {data.publishingLogs.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-500">No cron execution logs recorded yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
              {data.publishingLogs.map((log) => (
                <div key={log.id} className="p-3.5 text-xs">
                  <div className="flex justify-between text-[11px] text-slate-500">
                    <span className="font-mono uppercase">{log.level}</span>
                    <span className="font-mono">{new Date(log.created_at).toLocaleString()}</span>
                  </div>
                  <p className="mt-1 text-slate-800">{log.message}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
