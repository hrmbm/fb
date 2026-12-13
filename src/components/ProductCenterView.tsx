import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Edit3,
  Eye,
  Link2,
  Package,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { WorkspaceData } from '../hooks/useWorkspaceData';
import type { ProductRow } from '../types/workspace';
import { findDuplicateSkus, formatCurrency, normalizeSku, parseCsv, resolveAssetUrl, toCsv } from '../lib/domain';

interface ProductCenterViewProps {
  userId: string;
  data: WorkspaceData;
  onRefresh: () => Promise<void>;
  onLogActivity: (action: string, entityType: string, entityId?: string, details?: Record<string, unknown>) => Promise<void>;
}

export const ProductCenterView: React.FC<ProductCenterViewProps> = ({
  userId,
  data,
  onRefresh,
  onLogActivity,
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductRow | null>(null);
  const [previewProduct, setPreviewProduct] = useState<ProductRow | null>(null);
  const [mappingProduct, setMappingProduct] = useState<ProductRow | null>(null);
  const [inlineEditId, setInlineEditId] = useState<string | null>(null);
  const [inlinePrice, setInlinePrice] = useState('');
  const [inlineQty, setInlineQty] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Form fields
  const [sku, setSku] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [categoryName, setCategoryName] = useState('General');
  const [price, setPrice] = useState('0');
  const [condition, setCondition] = useState<ProductRow['condition']>('new');
  const [quantity, setQuantity] = useState('1');
  const [location, setLocation] = useState('');
  const [status, setStatus] = useState<ProductRow['status']>('active');
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [newImageUrl, setNewImageUrl] = useState('');
  const [uploadingFiles, setUploadingFiles] = useState(false);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return data.products.filter((p) => {
      const matchesQ =
        !q ||
        p.sku.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.category_name.toLowerCase().includes(q) ||
        p.location.toLowerCase().includes(q);
      const matchesStatus = statusFilter === 'all' || p.status === statusFilter;
      return matchesQ && matchesStatus;
    });
  }, [data.products, search, statusFilter]);

  const duplicateMatches = useMemo(
    () => findDuplicateSkus(sku, data.products, editingProduct?.id),
    [sku, data.products, editingProduct?.id]
  );

  const openCreateModal = () => {
    setEditingProduct(null);
    setSku('');
    setName('');
    setDescription('');
    setCategoryName('General');
    setPrice('0');
    setCondition('new');
    setQuantity('1');
    setLocation('');
    setStatus('active');
    setImageUrls([]);
    setNewImageUrl('');
    setErrorMsg(null);
    setShowModal(true);
  };

  const openEditModal = (prod: ProductRow) => {
    setEditingProduct(prod);
    setSku(prod.sku);
    setName(prod.name);
    setDescription(prod.description);
    setCategoryName(prod.category_name);
    setPrice(String(prod.price));
    setCondition(prod.condition);
    setQuantity(String(prod.quantity));
    setLocation(prod.location);
    setStatus(prod.status);
    setImageUrls(
      data.productImages.filter((img) => img.product_id === prod.id).map((img) => img.storage_url)
    );
    setNewImageUrl('');
    setErrorMsg(null);
    setShowModal(true);
  };

  const handleUploadImages = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingFiles(true);
    try {
      const uploaded: string[] = [];
      for (const file of Array.from(files)) {
        const ext = file.name.split('.').pop() || 'jpg';
        const filePath = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error } = await supabase.storage.from('product-images').upload(filePath, file, {
          upsert: false,
        });
        if (!error) {
          const { data: pub } = supabase.storage.from('product-images').getPublicUrl(filePath);
          uploaded.push(pub.publicUrl);
        }
      }
      if (uploaded.length > 0) {
        setImageUrls((prev) => [...prev, ...uploaded]);
      }
    } finally {
      setUploadingFiles(false);
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const normSku = normalizeSku(sku);
    if (!normSku || !name.trim()) {
      setErrorMsg('SKU and Product Name are required.');
      return;
    }
    if (duplicateMatches.length > 0) {
      setErrorMsg(`Duplicate SKU detected: ${normSku} already exists.`);
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    try {
      const payload = {
        owner_id: userId,
        sku: normSku,
        name: name.trim(),
        description: description.trim(),
        category_name: categoryName.trim() || 'Uncategorized',
        price: Math.max(0, Number(price) || 0),
        currency: 'IDR',
        condition,
        quantity: Math.max(0, parseInt(quantity, 10) || 0),
        location: location.trim(),
        status,
      };

      let productId = editingProduct?.id;
      if (editingProduct) {
        const { error } = await supabase.from('products').update(payload).eq('id', editingProduct.id);
        if (error) throw error;
        await onLogActivity('product.updated', 'products', editingProduct.id, { sku: normSku });
      } else {
        const { data: inserted, error } = await supabase.from('products').insert(payload).select('id').single();
        if (error) throw error;
        productId = inserted.id;
        await onLogActivity('product.created', 'products', productId, { sku: normSku });
      }

      if (productId) {
        await supabase.from('product_images').delete().eq('product_id', productId);
        if (imageUrls.length > 0) {
          await supabase.from('product_images').insert(
            imageUrls.map((url, idx) => ({
              owner_id: userId,
              product_id: productId!,
              storage_url: url,
              sort_order: idx,
              is_primary: idx === 0,
            }))
          );
        }
      }

      setShowModal(false);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save product');
    } finally {
      setSaving(false);
    }
  };

  const handleInlineSave = async (prod: ProductRow) => {
    const nextPrice = Math.max(0, Number(inlinePrice) || 0);
    const nextQty = Math.max(0, parseInt(inlineQty, 10) || 0);
    await supabase
      .from('products')
      .update({ price: nextPrice, quantity: nextQty })
      .eq('id', prod.id);
    await onLogActivity('product.inline_updated', 'products', prod.id, {
      sku: prod.sku,
      price: nextPrice,
      quantity: nextQty,
    });
    setInlineEditId(null);
    await onRefresh();
  };

  const handleBulkStatusUpdate = async (newStatus: ProductRow['status']) => {
    if (selectedIds.length === 0) return;
    await supabase.from('products').update({ status: newStatus }).in('id', selectedIds);
    await onLogActivity('product.bulk_updated', 'products', undefined, {
      count: selectedIds.length,
      status: newStatus,
    });
    setSelectedIds([]);
    await onRefresh();
  };

  const handleDeleteProduct = async (prod: ProductRow) => {
    await supabase.from('products').delete().eq('id', prod.id);
    await onLogActivity('product.deleted', 'products', prod.id, { sku: prod.sku });
    await onRefresh();
  };

  const handleExportCsv = () => {
    const csv = toCsv(
      ['sku', 'name', 'description', 'category', 'price', 'condition', 'quantity', 'location', 'status'],
      filteredProducts.map((p) => [
        p.sku,
        p.name,
        p.description,
        p.category_name,
        p.price,
        p.condition,
        p.quantity,
        p.location,
        p.status,
      ])
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `omni-products-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportCsv = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const text = await file.text();
    const { rows } = parseCsv(text);
    const toInsert = [];
    for (const r of rows) {
      const candidateSku = normalizeSku(r.sku || r.SKU || `SKU-${Date.now()}`);
      if (findDuplicateSkus(candidateSku, data.products).length > 0) continue;
      toInsert.push({
        owner_id: userId,
        sku: candidateSku,
        name: r.name || r['Product Name'] || candidateSku,
        description: r.description || r.Description || '',
        category_name: r.category || r.Category || 'Imported',
        price: Math.max(0, Number(r.price || r.Price) || 0),
        currency: 'IDR',
        condition: (['new', 'like_new', 'used_good', 'used_fair'].includes(r.condition) ? r.condition : 'new') as ProductRow['condition'],
        quantity: Math.max(0, parseInt(r.quantity || r.Quantity || '1', 10) || 1),
        location: r.location || r.Location || '',
        status: 'active' as const,
      });
    }
    if (toInsert.length > 0) {
      await supabase.from('products').insert(toInsert);
      await onLogActivity('product.csv_imported', 'products', undefined, { imported: toInsert.length });
      await onRefresh();
    }
  };

  const toggleProductAccountMapping = async (productId: string, accountId: string) => {
    const existing = data.productAccounts.find(
      (pa) => pa.product_id === productId && pa.account_id === accountId
    );
    if (existing) {
      await supabase.from('product_accounts').delete().eq('id', existing.id);
    } else {
      await supabase.from('product_accounts').insert({
        owner_id: userId,
        product_id: productId,
        account_id: accountId,
        mapping_status: 'mapped',
      });
    }
    await onRefresh();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 border-b border-slate-200 pb-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="max-w-2xl">
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Product Center</h1>
          <p className="mt-1 text-sm text-slate-600">
            Single SKU source of truth across all marketplace accounts. Map one product to multiple accounts without duplicate entry.
          </p>
        </div>
        <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 shrink-0">
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap">
            <Upload className="h-3.5 w-3.5" />
            Import CSV
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              onChange={(e) => handleImportCsv(e.target.files)}
            />
          </label>
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            <Download className="h-3.5 w-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Product
          </button>
        </div>
      </div>

      {/* Filter & Bulk Action Bar */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by SKU, name, category, or location..."
            aria-label="Search products"
            className="w-full rounded-lg border border-slate-300 bg-white pl-9 pr-3 py-2 text-sm text-slate-900 focus:border-slate-900 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {selectedIds.length > 0 && (
            <div className="flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs">
              <span className="font-medium text-slate-700">{selectedIds.length} selected</span>
              <button
                type="button"
                onClick={() => handleBulkStatusUpdate('active')}
                className="font-medium text-emerald-700 hover:underline"
              >
                Set Active
              </button>
              <button
                type="button"
                onClick={() => handleBulkStatusUpdate('archived')}
                className="font-medium text-slate-600 hover:underline"
              >
                Archive
              </button>
            </div>
          )}
          <select
            aria-label="Filter by product status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700"
          >
            <option value="all">All Statuses</option>
            <option value="active">Active</option>
            <option value="draft">Draft</option>
            <option value="out_of_stock">Out of Stock</option>
            <option value="archived">Archived</option>
          </select>
        </div>
      </div>

      {/* Product Table */}
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {filteredProducts.length === 0 ? (
          <div className="py-12 text-center">
            <Package className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-2 text-sm font-medium text-slate-700">No products in catalog yet.</p>
            <p className="mt-1 text-xs text-slate-500">
              Add your first SKU or import a CSV to prepare multi-account listings.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-4 py-3 w-8">
                    <input
                      type="checkbox"
                      aria-label="Select all products"
                      checked={selectedIds.length === filteredProducts.length && filteredProducts.length > 0}
                      onChange={(e) =>
                        setSelectedIds(e.target.checked ? filteredProducts.map((p) => p.id) : [])
                      }
                    />
                  </th>
                  <th className="px-4 py-3 font-semibold">Product &amp; SKU</th>
                  <th className="px-4 py-3 font-semibold">Category · Condition</th>
                  <th className="px-4 py-3 font-semibold text-right">Price</th>
                  <th className="px-4 py-3 font-semibold text-right">Stock</th>
                  <th className="px-4 py-3 font-semibold">Accounts</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.map((prod) => {
                  const primaryImg = data.productImages.find((i) => i.product_id === prod.id);
                  const mappedCount = data.productAccounts.filter((pa) => pa.product_id === prod.id).length;
                  const isInline = inlineEditId === prod.id;
                  const checked = selectedIds.includes(prod.id);

                  return (
                    <tr key={prod.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <input
                          type="checkbox"
                          aria-label={`Select ${prod.name}`}
                          checked={checked}
                          onChange={(e) =>
                            setSelectedIds((prev) =>
                              e.target.checked ? [...prev, prod.id] : prev.filter((id) => id !== prod.id)
                            )
                          }
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <div className="h-10 w-12 shrink-0 overflow-hidden rounded-md border border-slate-200 bg-slate-100 flex items-center justify-center">
                            {primaryImg ? (
                              <img
                                src={resolveAssetUrl(primaryImg.storage_url, import.meta.env.BASE_URL)}
                                alt={prod.name}
                                referrerPolicy="no-referrer"
                                className="h-full w-full object-cover"
                              />
                            ) : (
                              <Package className="h-4 w-4 text-slate-400" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900 truncate max-w-[220px]">
                              {prod.name}
                            </div>
                            <div className="mt-0.5 font-mono text-[11px] text-slate-500">
                              {prod.sku} {prod.location ? `· ${prod.location}` : ''}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {prod.category_name} · {prod.condition.replace('_', ' ')}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">
                        {isInline ? (
                          <input
                            type="number"
                            aria-label="Inline price"
                            value={inlinePrice}
                            onChange={(e) => setInlinePrice(e.target.value)}
                            className="w-28 rounded border border-slate-300 px-2 py-1 text-right text-xs"
                          />
                        ) : (
                          formatCurrency(prod.price, prod.currency)
                        )}
                      </td>
                      <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-900">
                        {isInline ? (
                          <input
                            type="number"
                            aria-label="Inline quantity"
                            value={inlineQty}
                            onChange={(e) => setInlineQty(e.target.value)}
                            className="w-16 rounded border border-slate-300 px-2 py-1 text-right text-xs"
                          />
                        ) : (
                          prod.quantity
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={() => setMappingProduct(prod)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-sky-700 hover:underline tabular-nums"
                        >
                          <Link2 className="h-3.5 w-3.5" />
                          {mappedCount} mapped
                        </button>
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`font-medium ${
                            prod.status === 'active'
                              ? 'text-emerald-700'
                              : prod.status === 'out_of_stock'
                              ? 'text-amber-700'
                              : 'text-slate-500'
                          }`}
                        >
                          {prod.status.replace('_', ' ')}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex items-center gap-1">
                          {isInline ? (
                            <span className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleInlineSave(prod)}
                                className="rounded bg-slate-900 px-2 py-1 text-[11px] font-medium text-white"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                aria-label="Cancel inline edit"
                                onClick={() => setInlineEditId(null)}
                                className="rounded border border-slate-200 p-1 text-slate-500 hover:bg-slate-100"
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setInlineEditId(prod.id);
                                setInlinePrice(String(prod.price));
                                setInlineQty(String(prod.quantity));
                              }}
                              className="rounded px-2 py-1 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
                            >
                              Quick Edit
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={`Preview ${prod.name}`}
                            onClick={() => setPreviewProduct(prod)}
                            className="rounded p-1.5 text-slate-500 hover:bg-slate-100"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Edit ${prod.name}`}
                            onClick={() => openEditModal(prod)}
                            className="rounded p-1.5 text-slate-500 hover:bg-slate-100"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete ${prod.name}`}
                            onClick={() => handleDeleteProduct(prod)}
                            className="rounded p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-700"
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

      {/* Create/Edit Product Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto">
            <h2 className="text-base font-bold text-slate-900">
              {editingProduct ? 'Edit Product' : 'Add Master Product'}
            </h2>
            <form onSubmit={handleSaveProduct} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="prod-sku" className="block text-xs font-medium text-slate-700">
                    SKU (Unique ID) *
                  </label>
                  <input
                    id="prod-sku"
                    type="text"
                    required
                    value={sku}
                    onChange={(e) => setSku(e.target.value)}
                    placeholder="CHR-ERGO-01"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono uppercase"
                  />
                  {duplicateMatches.length > 0 && (
                    <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-700">
                      <AlertTriangle className="h-3 w-3" />
                      Duplicate SKU already exists: {duplicateMatches[0].name}
                    </p>
                  )}
                </div>
                <div>
                  <label htmlFor="prod-name" className="block text-xs font-medium text-slate-700">
                    Product Name *
                  </label>
                  <input
                    id="prod-name"
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ergonomic Mesh Chair"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="prod-desc" className="block text-xs font-medium text-slate-700">
                  Description
                </label>
                <textarea
                  id="prod-desc"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div>
                  <label htmlFor="prod-price" className="block text-xs font-medium text-slate-700">
                    Price (IDR)
                  </label>
                  <input
                    id="prod-price"
                    type="number"
                    min="0"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="prod-qty" className="block text-xs font-medium text-slate-700">
                    Quantity
                  </label>
                  <input
                    id="prod-qty"
                    type="number"
                    min="0"
                    value={quantity}
                    onChange={(e) => setQuantity(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="prod-cond" className="block text-xs font-medium text-slate-700">
                    Condition
                  </label>
                  <select
                    id="prod-cond"
                    value={condition}
                    onChange={(e) => setCondition(e.target.value as ProductRow['condition'])}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="new">New</option>
                    <option value="like_new">Like New</option>
                    <option value="used_good">Used Good</option>
                    <option value="used_fair">Used Fair</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="prod-status" className="block text-xs font-medium text-slate-700">
                    Status
                  </label>
                  <select
                    id="prod-status"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as ProductRow['status'])}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="active">Active</option>
                    <option value="draft">Draft</option>
                    <option value="out_of_stock">Out of Stock</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="prod-cat" className="block text-xs font-medium text-slate-700">
                    Category
                  </label>
                  <input
                    id="prod-cat"
                    type="text"
                    value={categoryName}
                    onChange={(e) => setCategoryName(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="prod-loc" className="block text-xs font-medium text-slate-700">
                    Location
                  </label>
                  <input
                    id="prod-loc"
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="Jakarta Selatan"
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              {/* Multi-image upload */}
              <div>
                <span className="block text-xs font-medium text-slate-700">Product Photos</span>
                <div className="mt-1.5 flex flex-wrap items-center gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50">
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingFiles ? 'Uploading...' : 'Upload to Supabase Storage'}
                    <input
                      type="file"
                      multiple
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => handleUploadImages(e.target.files)}
                    />
                  </label>
                  <div className="flex flex-1 gap-1.5">
                    <input
                      type="url"
                      value={newImageUrl}
                      onChange={(e) => setNewImageUrl(e.target.value)}
                      placeholder="Or paste image URL..."
                      className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (newImageUrl.trim()) {
                          setImageUrls((prev) => [...prev, newImageUrl.trim()]);
                          setNewImageUrl('');
                        }
                      }}
                      className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-medium"
                    >
                      Add
                    </button>
                  </div>
                </div>
                {imageUrls.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {imageUrls.map((url, idx) => (
                      <div key={url + idx} className="relative h-14 w-16 overflow-hidden rounded border border-slate-200">
                        <img
                          src={resolveAssetUrl(url, import.meta.env.BASE_URL)}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                        <button
                          type="button"
                          onClick={() => setImageUrls((prev) => prev.filter((_, i) => i !== idx))}
                          className="absolute right-0.5 top-0.5 rounded bg-slate-900/75 px-1 text-[10px] text-white"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {errorMsg && <p className="text-xs text-red-600">{errorMsg}</p>}

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Product'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Product Preview Modal */}
      {previewProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="text-base font-bold text-slate-900">{previewProduct.name}</h2>
            <p className="mt-1 font-mono text-xs text-slate-500">
              {previewProduct.sku} · {formatCurrency(previewProduct.price, previewProduct.currency)} · Stock {previewProduct.quantity}
            </p>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {data.productImages
                .filter((i) => i.product_id === previewProduct.id)
                .map((img) => (
                  <img
                    key={img.id}
                    src={resolveAssetUrl(img.storage_url, import.meta.env.BASE_URL)}
                    alt={previewProduct.name}
                    referrerPolicy="no-referrer"
                    className="h-24 w-full rounded-lg border border-slate-200 object-cover"
                  />
                ))}
            </div>
            <p className="mt-3 text-sm text-slate-700 whitespace-pre-line">{previewProduct.description}</p>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setPreviewProduct(null)}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Product-to-Account Mapping Drawer/Modal */}
      {mappingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 shadow-xl">
            <h2 className="text-base font-bold text-slate-900">Map Product to Accounts</h2>
            <p className="mt-1 text-xs text-slate-500">
              {mappingProduct.name} ({mappingProduct.sku})
            </p>
            <div className="mt-4 space-y-2 max-h-64 overflow-y-auto">
              {data.accounts.length === 0 ? (
                <p className="text-xs text-slate-500">Create accounts in Account Center first.</p>
              ) : (
                data.accounts.map((acc) => {
                  const mapped = data.productAccounts.find(
                    (pa) => pa.product_id === mappingProduct.id && pa.account_id === acc.id
                  );
                  return (
                    <label
                      key={acc.id}
                      className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2.5 text-xs cursor-pointer hover:bg-slate-50"
                    >
                      <div>
                        <span className="font-semibold text-slate-900">{acc.account_name}</span>
                        <span className="ml-2 text-slate-500">{acc.location || acc.platform}</span>
                      </div>
                      <input
                        type="checkbox"
                        checked={Boolean(mapped)}
                        onChange={() => toggleProductAccountMapping(mappingProduct.id, acc.id)}
                      />
                    </label>
                  );
                })
              )}
            </div>
            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={() => setMappingProduct(null)}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
