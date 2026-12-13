import React from 'react';
import type { WorkspaceData } from '../hooks/useWorkspaceData';
import { formatCurrency, summarizeFunnelBySource } from '../lib/domain';

interface AnalyticsViewProps {
  data: WorkspaceData;
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({ data }) => {
  const funnel = summarizeFunnelBySource({
    productsCount: data.products.length,
    listings: data.listings,
    conversationsCount: data.conversations.length,
    leads: data.leads,
    followUpsPending: data.followUps.filter((f) => f.status === 'pending').length,
  });

  const funnelStages = [
    { label: 'Master Products', count: data.products.length },
    { label: 'Active Listings', count: funnel.publishedListings },
    { label: 'Buyer Conversations', count: data.conversations.length },
    { label: 'Tracked Leads', count: data.leads.length },
    { label: 'Won Sales', count: funnel.wonCount },
  ];
  const maxFunnel = Math.max(1, ...funnelStages.map((s) => s.count));

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <h1 className="text-xl font-bold tracking-tight text-slate-900">Product Tracking &amp; Analytics</h1>
        <p className="mt-1 text-sm text-slate-600">
          End-to-end chain from Product → Account → Listing → Conversation → Lead → Sale. Metrics never include fabricated impressions or clicks.
        </p>
      </div>

      {/* Honest Metric Separation */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Actual Verified Revenue</div>
          <div className="mt-1.5 text-xl font-bold tabular-nums text-slate-900">
            {formatCurrency(funnel.revenueBySource.actual)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Source: Actual settlement</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Manually Recorded Sales</div>
          <div className="mt-1.5 text-xl font-bold tabular-nums text-slate-900">
            {formatCurrency(funnel.revenueBySource.manually_recorded)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Source: Operator confirmed</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Connector Reported</div>
          <div className="mt-1.5 text-xl font-bold tabular-nums text-slate-900">
            {formatCurrency(funnel.revenueBySource.connector_reported)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Source: Free API webhooks</div>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="text-xs font-medium text-slate-500">Open Pipeline (Estimated)</div>
          <div className="mt-1.5 text-xl font-bold tabular-nums text-slate-900">
            {formatCurrency(funnel.pipelineEstimated)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500">Conversion rate: {funnel.conversionRate}%</div>
        </div>
      </div>

      {/* Sales Funnel */}
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-sm font-semibold text-slate-900">Operational Sales Funnel</h2>
        <div className="mt-4 space-y-3">
          {funnelStages.map((stage) => {
            const pct = Math.round((stage.count / maxFunnel) * 100);
            return (
              <div key={stage.label} className="space-y-1">
                <div className="flex justify-between text-xs">
                  <span className="font-medium text-slate-700">{stage.label}</span>
                  <span className="font-mono font-semibold tabular-nums text-slate-900">{stage.count}</span>
                </div>
                <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div className="h-full rounded-full bg-slate-900" style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Product & Account Performance Tables */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">Product Performance</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">SKU · Product</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Listings</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Chats</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Leads</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Won</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.products.map((p) => {
                  const listCnt = data.listings.filter((l) => l.product_id === p.id).length;
                  const convCnt = data.conversations.filter((c) => c.product_id === p.id).length;
                  const leads = data.leads.filter((l) => l.product_id === p.id);
                  const wonCnt = leads.filter((l) => l.stage === 'won').length;
                  return (
                    <tr key={p.id}>
                      <td className="px-4 py-2.5">
                        <div className="font-medium text-slate-900 truncate max-w-[180px]">{p.name}</div>
                        <div className="font-mono text-[11px] text-slate-500">{p.sku}</div>
                      </td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{listCnt}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{convCnt}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{leads.length}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums font-semibold text-emerald-700">
                        {wonCnt}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="border-b border-slate-200 px-5 py-3.5">
            <h2 className="text-sm font-semibold text-slate-900">Account Comparison</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5 font-semibold">Account</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Published</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Chats</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Leads</th>
                  <th className="px-4 py-2.5 font-semibold text-right">Won Value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.accounts.map((a) => {
                  const pubCnt = data.listings.filter(
                    (l) => l.account_id === a.id && l.status === 'published'
                  ).length;
                  const convCnt = data.conversations.filter((c) => c.account_id === a.id).length;
                  const accLeads = data.leads.filter((l) => l.account_id === a.id);
                  const wonSum = accLeads
                    .filter((l) => l.stage === 'won')
                    .reduce((s, l) => s + Number(l.lead_value || 0), 0);
                  return (
                    <tr key={a.id}>
                      <td className="px-4 py-2.5 font-medium text-slate-900">{a.account_name}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{pubCnt}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{convCnt}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums">{accLeads.length}</td>
                      <td className="px-4 py-2.5 text-right font-mono tabular-nums text-slate-900">
                        {formatCurrency(wonSum)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};
