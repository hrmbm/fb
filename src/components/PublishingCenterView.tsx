import React, { useState } from 'react';
import {
  CalendarClock,
  Check,
  Copy,
  ExternalLink,
  Layers,
  MonitorPlay,
  Send,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { WorkspaceData } from '../hooks/useWorkspaceData';
import type { ListingRow } from '../types/workspace';
import { formatCurrency, renderListingDraft } from '../lib/domain';
import { getBrowserAdapter } from '../lib/adapters/browserAdapter';

interface PublishingCenterViewProps {
  userId: string;
  data: WorkspaceData;
  companionUrl: string;
  onRefresh: () => Promise<void>;
  onLogActivity: (action: string, entityType: string, entityId?: string, details?: Record<string, unknown>) => Promise<void>;
}

export const PublishingCenterView: React.FC<PublishingCenterViewProps> = ({
  userId,
  data,
  companionUrl,
  onRefresh,
  onLogActivity,
}) => {
  const [selectedProducts, setSelectedProducts] = useState<string[]>([]);
  const [selectedAccounts, setSelectedAccounts] = useState<string[]>([]);
  const [titleTemplate, setTitleTemplate] = useState('{{name}} ({{sku}})');
  const [descriptionTemplate, setDescriptionTemplate] = useState(
    '{{name}}\nKondisi: {{condition}}\nLokasi: {{location}}\nHarga: {{price}}\n\n{{description}}'
  );
  const [priceAdjustmentPct, setPriceAdjustmentPct] = useState('0');
  const [overrideLocation, setOverrideLocation] = useState('');
  const [scheduleTime, setScheduleTime] = useState('');
  const [preparing, setPreparing] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activeAssistListing, setActiveAssistListing] = useState<ListingRow | null>(null);
  const [launchNotice, setLaunchNotice] = useState<string | null>(null);
  const [publishedUrlInput, setPublishedUrlInput] = useState('');

  const handlePrepareBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedProducts.length === 0 || selectedAccounts.length === 0) return;

    setPreparing(true);
    try {
      const pct = Number(priceAdjustmentPct) || 0;
      const newListings = [];

      for (const prodId of selectedProducts) {
        const product = data.products.find((p) => p.id === prodId);
        if (!product) continue;

        for (const accId of selectedAccounts) {
          const account = data.accounts.find((a) => a.id === accId);
          if (!account) continue;

          const draft = renderListingDraft({
            product,
            accountName: account.account_name,
            titleTemplate,
            descriptionTemplate,
            priceAdjustmentPct: pct,
            customLocation: overrideLocation.trim() || account.location || product.location,
          });

          newListings.push({
            owner_id: userId,
            product_id: product.id,
            account_id: account.id,
            title: draft.title,
            description: draft.description,
            price: draft.price,
            currency: product.currency,
            location: draft.location,
            publishing_mode: 'human_assisted' as const,
            status: scheduleTime ? ('queued' as const) : ('awaiting_manual_action' as const),
            metric_source: 'manually_recorded' as const,
          });

          await supabase.from('product_accounts').upsert(
            {
              owner_id: userId,
              product_id: product.id,
              account_id: account.id,
              mapping_status: 'queued',
            },
            { onConflict: 'product_id,account_id' }
          );
        }
      }

      if (newListings.length > 0) {
        const { data: insertedListings } = await supabase
          .from('listings')
          .insert(newListings)
          .select('*');

        if (insertedListings && scheduleTime) {
          await supabase.from('publishing_jobs').insert(
            insertedListings.map((l) => ({
              owner_id: userId,
              job_name: `Publish ${l.title.slice(0, 48)}`,
              listing_id: l.id,
              account_id: l.account_id,
              product_id: l.product_id,
              publishing_mode: 'human_assisted',
              scheduled_for: new Date(scheduleTime).toISOString(),
              status: 'pending',
              requires_manual_action: true,
            }))
          );
        }

        await onLogActivity('publishing.batch_prepared', 'listings', undefined, {
          count: newListings.length,
          scheduled: Boolean(scheduleTime),
        });
      }

      setSelectedProducts([]);
      setSelectedAccounts([]);
      setScheduleTime('');
      await onRefresh();
    } finally {
      setPreparing(false);
    }
  };

  const copyField = async (label: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(label);
    window.setTimeout(() => setCopiedId(null), 1500);
  };

  const handleDeleteListing = async (listing: ListingRow) => {
    await supabase.from('listings').delete().eq('id', listing.id);
    await onLogActivity('listing.deleted', 'listings', listing.id, { title: listing.title });
    await onRefresh();
  };

  const handleLaunchBrowserForListing = async (listing: ListingRow) => {
    const acc = data.accounts.find((a) => a.id === listing.account_id);
    const profile = data.browserProfiles.find((bp) => bp.id === acc?.browser_profile_id);
    if (!profile) {
      setLaunchNotice(
        `No browser profile assigned to "${acc?.account_name || 'Account'}". Open Facebook Marketplace manually in the account's browser.`
      );
      return;
    }
    const adapter = getBrowserAdapter(profile.adapter_type);
    const res = await adapter.launchProfile(
      profile,
      'https://www.facebook.com/marketplace/create/item',
      companionUrl
    );
    setLaunchNotice(`${res.message}${res.cliCommand ? ` (${res.cliCommand})` : ''}`);
  };

  const handleConfirmPublished = async (listing: ListingRow) => {
    const now = new Date().toISOString();
    await supabase
      .from('listings')
      .update({
        status: 'published',
        listing_url: publishedUrlInput.trim() || null,
        published_at: now,
        metric_source: 'manually_recorded',
      })
      .eq('id', listing.id);

    await supabase.from('listing_history').insert({
      owner_id: userId,
      listing_id: listing.id,
      event_type: 'manual_publish_confirmed',
      previous_state: { status: listing.status },
      new_state: { status: 'published', listing_url: publishedUrlInput.trim() || null },
      actor_id: userId,
    });

    await supabase
      .from('product_accounts')
      .update({ mapping_status: 'listed' })
      .eq('product_id', listing.product_id)
      .eq('account_id', listing.account_id);

    await supabase
      .from('publishing_jobs')
      .update({ status: 'completed' })
      .eq('listing_id', listing.id);

    await onLogActivity('listing.published_confirmed', 'listings', listing.id, {
      title: listing.title,
    });

    setPublishedUrlInput('');
    setActiveAssistListing(null);
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Publishing Center</h1>
          <p className="mt-1 text-sm text-slate-600">
            Prepare multi-account Marketplace listings in batch. Uses honest Human-Assisted Publishing when free official APIs are unavailable.
          </p>
        </div>
      </div>

      {/* Mode Transparency Notice */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-900">Mode 1 · Official API Automation</span>
            <span className="text-xs font-medium text-slate-500">Unavailable ($0 Policy)</span>
          </div>
          <p className="mt-1.5 text-xs text-slate-600">
            Meta restricts Facebook Marketplace Partner Item API to enterprise commerce partners. No paid third-party middleware is used.
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-900">Mode 2 · Human-Assisted Publishing</span>
            <span className="text-xs font-medium text-emerald-700">Active ($0)</span>
          </div>
          <p className="mt-1.5 text-xs text-slate-600">
            Generates templated title, description, price &amp; images, launches the mapped CloakBrowser profile, and records publication only after your confirmation.
          </p>
        </div>
      </div>

      {/* Batch Preparation Builder */}
      <form onSubmit={handlePrepareBatch} className="rounded-xl border border-slate-200 bg-white p-5 space-y-5">
        <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
          <Layers className="h-4 w-4 text-slate-500" />
          <h2 className="text-sm font-semibold text-slate-900">Batch Listing Preparation</h2>
        </div>

        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {/* Select Products */}
          <div>
            <span className="block text-xs font-semibold text-slate-700">
              1. Select Products ({selectedProducts.length} chosen)
            </span>
            <div className="mt-2 max-h-44 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
              {data.products.length === 0 ? (
                <p className="p-3 text-xs text-slate-500">Add products in Product Center first.</p>
              ) : (
                data.products.map((p) => {
                  const checked = selectedProducts.includes(p.id);
                  return (
                    <label
                      key={p.id}
                      className="flex items-center justify-between px-3 py-2 text-xs cursor-pointer hover:bg-slate-50"
                    >
                      <span className="truncate pr-2">
                        <span className="font-mono text-slate-500 mr-2">{p.sku}</span>
                        <span className="font-medium text-slate-900">{p.name}</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedProducts((prev) =>
                            checked ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                          )
                        }
                      />
                    </label>
                  );
                })
              )}
            </div>
          </div>

          {/* Select Accounts */}
          <div>
            <span className="block text-xs font-semibold text-slate-700">
              2. Select Target Accounts ({selectedAccounts.length} chosen)
            </span>
            <div className="mt-2 max-h-44 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
              {data.accounts.length === 0 ? (
                <p className="p-3 text-xs text-slate-500">Add accounts in Account Center first.</p>
              ) : (
                data.accounts.map((a) => {
                  const checked = selectedAccounts.includes(a.id);
                  return (
                    <label
                      key={a.id}
                      className="flex items-center justify-between px-3 py-2 text-xs cursor-pointer hover:bg-slate-50"
                    >
                      <span className="truncate pr-2">
                        <span className="font-medium text-slate-900">{a.account_name}</span>
                        <span className="ml-2 text-slate-500">{a.location || a.platform}</span>
                      </span>
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedAccounts((prev) =>
                            checked ? prev.filter((id) => id !== a.id) : [...prev, a.id]
                          )
                        }
                      />
                    </label>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* Templates & Schedule */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label htmlFor="pub-title-tpl" className="block text-xs font-medium text-slate-700">
              Title Template
            </label>
            <input
              id="pub-title-tpl"
              type="text"
              value={titleTemplate}
              onChange={(e) => setTitleTemplate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
            />
          </div>
          <div>
            <label htmlFor="pub-price-adj" className="block text-xs font-medium text-slate-700">
              Price Adjustment (%)
            </label>
            <input
              id="pub-price-adj"
              type="number"
              value={priceAdjustmentPct}
              onChange={(e) => setPriceAdjustmentPct(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs tabular-nums"
            />
          </div>
          <div>
            <label htmlFor="pub-schedule" className="block text-xs font-medium text-slate-700">
              Schedule Reminder (optional)
            </label>
            <input
              id="pub-schedule"
              type="datetime-local"
              value={scheduleTime}
              onChange={(e) => setScheduleTime(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="md:col-span-2">
            <label htmlFor="pub-desc-tpl" className="block text-xs font-medium text-slate-700">
              Description Template (tokens: {'{{name}} {{sku}} {{price}} {{condition}} {{location}} {{description}}'})
            </label>
            <textarea
              id="pub-desc-tpl"
              rows={3}
              value={descriptionTemplate}
              onChange={(e) => setDescriptionTemplate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>
          <div>
            <label htmlFor="pub-loc" className="block text-xs font-medium text-slate-700">
              Location Override (optional)
            </label>
            <input
              id="pub-loc"
              type="text"
              value={overrideLocation}
              onChange={(e) => setOverrideLocation(e.target.value)}
              placeholder="Defaults to account/product location"
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={preparing || selectedProducts.length === 0 || selectedAccounts.length === 0}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {preparing
                ? 'Preparing Drafts...'
                : `Prepare ${selectedProducts.length * selectedAccounts.length} Listing Drafts`}
            </button>
          </div>
        </div>
      </form>

      {/* Listings Queue & History */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5">
          <h2 className="text-sm font-semibold text-slate-900">Publishing Queue &amp; Listing Status</h2>
          <span className="text-xs text-slate-500 tabular-nums">{data.listings.length} total listings</span>
        </div>

        {data.listings.length === 0 ? (
          <p className="py-10 text-center text-xs text-slate-500">
            No listings prepared yet. Select products and accounts above to generate ready drafts.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Listing Title</th>
                  <th className="px-4 py-3 font-semibold">Target Account</th>
                  <th className="px-4 py-3 font-semibold text-right">Price</th>
                  <th className="px-4 py-3 font-semibold">Mode</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Workflow Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.listings.map((l) => {
                  const account = data.accounts.find((a) => a.id === l.account_id);
                  return (
                    <tr key={l.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 truncate max-w-[260px]">{l.title}</div>
                        <div className="text-[11px] text-slate-500">{l.location || 'No location'}</div>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{account?.account_name || 'Unknown'}</td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">
                        {formatCurrency(l.price, l.currency)}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {l.publishing_mode === 'human_assisted' ? 'Human-Assisted' : 'Official API'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-medium ${
                            l.status === 'published'
                              ? 'text-emerald-700'
                              : l.status === 'awaiting_manual_action' || l.status === 'queued'
                              ? 'text-amber-700'
                              : 'text-slate-600'
                          }`}
                        >
                          {l.status.replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          {l.status !== 'published' ? (
                            <button
                              type="button"
                              onClick={() => {
                                setActiveAssistListing(l);
                                setLaunchNotice(null);
                                setPublishedUrlInput(l.listing_url || '');
                              }}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-medium text-white hover:bg-slate-800"
                            >
                              <MonitorPlay className="h-3 w-3" />
                              Assist Publish
                            </button>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700">
                              <Check className="h-3.5 w-3.5" />
                              Confirmed
                            </span>
                          )}
                          <button
                            type="button"
                            aria-label={`Delete listing ${l.title}`}
                            onClick={() => handleDeleteListing(l)}
                            className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-700"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Human-Assisted Publishing Workbench Modal */}
      {activeAssistListing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">Human-Assisted Publishing Workbench</h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Copy prepared fields, open the account&apos;s CloakBrowser profile, submit on Facebook Marketplace, then confirm below.
                </p>
              </div>
              <ShieldAlert className="h-5 w-5 text-amber-600 shrink-0" />
            </div>

            {launchNotice && (
              <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs text-sky-900">
                {launchNotice}
              </div>
            )}

            <div className="space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs">
              <div>
                <div className="flex items-center justify-between font-medium text-slate-700">
                  <span>Title</span>
                  <button
                    type="button"
                    onClick={() => copyField('title', activeAssistListing.title)}
                    className="inline-flex items-center gap-1 text-sky-700 hover:underline"
                  >
                    <Copy className="h-3 w-3" />
                    {copiedId === 'title' ? 'Copied!' : 'Copy Title'}
                  </button>
                </div>
                <p className="mt-1 rounded bg-white px-2.5 py-1.5 border border-slate-200 text-slate-900">
                  {activeAssistListing.title}
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between font-medium text-slate-700">
                  <span>Price</span>
                  <button
                    type="button"
                    onClick={() => copyField('price', String(activeAssistListing.price))}
                    className="inline-flex items-center gap-1 text-sky-700 hover:underline"
                  >
                    <Copy className="h-3 w-3" />
                    {copiedId === 'price' ? 'Copied!' : 'Copy Price'}
                  </button>
                </div>
                <p className="mt-1 rounded bg-white px-2.5 py-1.5 border border-slate-200 font-mono text-slate-900">
                  {activeAssistListing.price}
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between font-medium text-slate-700">
                  <span>Description</span>
                  <button
                    type="button"
                    onClick={() => copyField('desc', activeAssistListing.description)}
                    className="inline-flex items-center gap-1 text-sky-700 hover:underline"
                  >
                    <Copy className="h-3 w-3" />
                    {copiedId === 'desc' ? 'Copied!' : 'Copy Description'}
                  </button>
                </div>
                <pre className="mt-1 whitespace-pre-wrap rounded bg-white px-2.5 py-2 border border-slate-200 font-sans text-slate-800">
                  {activeAssistListing.description}
                </pre>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() =>
                  copyField(
                    'all',
                    `${activeAssistListing.title}\nRp ${activeAssistListing.price}\n\n${activeAssistListing.description}`
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800"
              >
                <Copy className="h-3.5 w-3.5" />
                {copiedId === 'all' ? 'All Copied!' : 'Copy All Fields'}
              </button>
              <button
                type="button"
                onClick={() => handleLaunchBrowserForListing(activeAssistListing)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50"
              >
                <MonitorPlay className="h-3.5 w-3.5" />
                Launch Mapped Browser Profile
              </button>
              <a
                href="https://www.facebook.com/marketplace/create/item"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Open Marketplace Create URL
              </a>
            </div>

            <div className="border-t border-slate-200 pt-4 space-y-3">
              <div>
                <label htmlFor="pub-confirm-url" className="block text-xs font-medium text-slate-700">
                  Listing URL (optional, paste after publishing)
                </label>
                <input
                  id="pub-confirm-url"
                  type="url"
                  value={publishedUrlInput}
                  onChange={(e) => setPublishedUrlInput(e.target.value)}
                  placeholder="https://www.facebook.com/marketplace/item/..."
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setActiveAssistListing(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700"
                >
                  Close
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirmPublished(activeAssistListing)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-800"
                >
                  <CalendarClock className="h-3.5 w-3.5" />
                  Confirm Manually Published
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
