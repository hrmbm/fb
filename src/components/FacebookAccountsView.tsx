import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cookie,
  LogIn,
  Monitor,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import type { SocialAccountRow } from '../types/workspace';
import {
  checkRemoteLoginStatus,
  clearFacebookCookies,
  importFacebookCookies,
  openRemoteLoginBrowser,
} from '../lib/workerClient';

interface FacebookAccountsViewProps {
  userId: string;
  accessToken: string;
  workerUrl: string;
  accounts: SocialAccountRow[];
  initialCookieAccountId?: string | null;
  onClearInitialCookieAccount?: () => void;
  onRefresh: () => Promise<void>;
  onOpenViewer: (account: SocialAccountRow, viewerUrl: string) => void;
}

export const FacebookAccountsView: React.FC<FacebookAccountsViewProps> = ({
  userId,
  accessToken,
  workerUrl,
  accounts,
  initialCookieAccountId,
  onClearInitialCookieAccount,
  onRefresh,
  onOpenViewer,
}) => {
  const [showAdd, setShowAdd] = useState(false);
  const [accountName, setAccountName] = useState('');
  const [location, setLocation] = useState('');
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [cookieModalAcc, setCookieModalAcc] = useState<SocialAccountRow | null>(null);
  const [cookieText, setCookieText] = useState('');
  const [importingCookies, setImportingCookies] = useState(false);
  const [clearingCookies, setClearingCookies] = useState(false);
  const [cookieError, setCookieError] = useState<string | null>(null);

  useEffect(() => {
    if (!initialCookieAccountId) return;
    const found = accounts.find((a) => a.id === initialCookieAccountId);
    if (found) {
      setCookieError(null);
      setCookieText('');
      setCookieModalAcc(found);
      onClearInitialCookieAccount?.();
    }
  }, [initialCookieAccountId, accounts, onClearInitialCookieAccount]);

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!accountName.trim()) {
      setErrorMsg('Nama akun Facebook wajib diisi.');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const { error } = await supabase.from('social_accounts').insert({
        owner_id: userId,
        account_name: accountName.trim(),
        platform: 'facebook_marketplace',
        account_status: 'active',
        session_status: 'needs_login',
        location: location.trim() || null,
      });
      if (error) throw error;
      setAccountName('');
      setLocation('');
      setShowAdd(false);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menambah akun Facebook.');
    } finally {
      setSaving(false);
    }
  };

  const handleOpenBrowserLogin = async (acc: SocialAccountRow) => {
    setBusyId(acc.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      const res = await openRemoteLoginBrowser(workerUrl, accessToken, acc.id);
      await onRefresh();
      onOpenViewer(acc, res.viewerUrl);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal membuka browser remote.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCheckStatus = async (acc: SocialAccountRow) => {
    setBusyId(acc.id);
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      await checkRemoteLoginStatus(workerUrl, accessToken, acc.id);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal mengecek status login.');
    } finally {
      setBusyId(null);
    }
  };

  const handleImportCookies = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cookieModalAcc) return;
    if (!cookieText.trim()) {
      setCookieError('Tempel cookies Facebook atau pilih file JSON/TXT terlebih dahulu.');
      return;
    }
    setImportingCookies(true);
    setCookieError(null);
    setSuccessMsg(null);
    try {
      const res = await importFacebookCookies(workerUrl, accessToken, cookieModalAcc.id, cookieText);
      await onRefresh();
      setCookieText('');
      setCookieModalAcc(null);
      setSuccessMsg(
        `Akun "${cookieModalAcc.account_name}" berhasil terhubung via cookies (${res.cookieCount} cookies tersimpan persisten).`
      );
    } catch (err) {
      setCookieError(err instanceof Error ? err.message : 'Gagal mengimpor cookies Facebook.');
    } finally {
      setImportingCookies(false);
    }
  };

  const handleClearCookies = async () => {
    if (!cookieModalAcc) return;
    setClearingCookies(true);
    setCookieError(null);
    try {
      await clearFacebookCookies(workerUrl, accessToken, cookieModalAcc.id);
      await onRefresh();
      setCookieModalAcc(null);
      setSuccessMsg(`Cookies untuk "${cookieModalAcc.account_name}" telah dihapus.`);
    } catch (err) {
      setCookieError(err instanceof Error ? err.message : 'Gagal menghapus cookies.');
    } finally {
      setClearingCookies(false);
    }
  };

  const handleCookieFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      setCookieText(content);
      setCookieError(null);
    } catch {
      setCookieError('Gagal membaca file cookies.');
    } finally {
      e.target.value = '';
    }
  };

  const handleDelete = async (acc: SocialAccountRow) => {
    setBusyId(acc.id);
    setErrorMsg(null);
    try {
      const { error } = await supabase.from('social_accounts').delete().eq('id', acc.id);
      if (error) throw error;
      setConfirmDeleteId(null);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Gagal menghapus akun.');
    } finally {
      setBusyId(null);
    }
  };

  const renderStatus = (acc: SocialAccountRow) => {
    if (acc.session_status === 'active') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5" />
          Terhubung
        </span>
      );
    }
    if (acc.session_status === 'checkpoint') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
          <ShieldAlert className="h-3.5 w-3.5" />
          Butuh Verifikasi
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700">
        <LogIn className="h-3.5 w-3.5" />
        Perlu Login
      </span>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 border-b border-slate-200 pb-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-slate-900">Akun Facebook</h1>
          <p className="mt-1 text-sm text-slate-600">
            Hubungkan akun Facebook melalui browser remote atau impor cookies agar sesi tetap tersimpan tanpa login ulang atau 2FA.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setErrorMsg(null);
            setShowAdd(true);
          }}
          className="inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          Tambah Akun Facebook
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
          {successMsg}
        </div>
      )}

      {accounts.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center">
          <p className="text-sm font-semibold text-slate-900">Belum ada akun Facebook</p>
          <p className="mt-1 text-xs text-slate-500">
            Tambahkan akun Facebook pertama Anda, lalu masuk melalui browser remote atau impor cookies FB dari PC Anda.
          </p>
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" />
            Tambah Akun Pertama
          </button>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200 bg-white">
          {accounts.map((acc) => {
            const isBusy = busyId === acc.id;
            return (
              <div
                key={acc.id}
                className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className="text-sm font-semibold text-slate-900 truncate">{acc.account_name}</h2>
                    {renderStatus(acc)}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-slate-500">
                    <span>{acc.location || 'Lokasi belum diatur'}</span>
                    {acc.has_saved_cookies && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-medium text-slate-700">
                          Cookies persisten tersimpan ({acc.login_method === 'cookies' ? 'via Cookies' : 'via Browser'})
                        </span>
                      </>
                    )}
                    {acc.last_manually_verified_at && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">
                          Terverifikasi {new Date(acc.last_manually_verified_at).toLocaleString('id-ID')}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleOpenBrowserLogin(acc)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Monitor className="h-3.5 w-3.5" />
                    {isBusy ? 'Membuka Browser...' : 'Buka Browser & Login FB'}
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => {
                      setCookieError(null);
                      setCookieText('');
                      setCookieModalAcc(acc);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <Cookie className="h-3.5 w-3.5" />
                    Login via Cookies
                  </button>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleCheckStatus(acc)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                    Cek Status
                  </button>

                  {confirmDeleteId === acc.id ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleDelete(acc)}
                        className="rounded-lg bg-red-600 px-2.5 py-2 text-xs font-medium text-white hover:bg-red-700 whitespace-nowrap"
                      >
                        Hapus
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-lg border border-slate-300 px-2.5 py-2 text-xs text-slate-600 hover:bg-slate-50 whitespace-nowrap"
                      >
                        Batal
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      aria-label={`Hapus akun ${acc.account_name}`}
                      onClick={() => setConfirmDeleteId(acc.id)}
                      className="rounded-lg border border-slate-200 p-2 text-slate-500 hover:border-red-200 hover:text-red-600"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {showAdd && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/50 p-4">
          <form
            onSubmit={handleCreateAccount}
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Tambah Akun Facebook</h2>
              <button
                type="button"
                aria-label="Tutup modal"
                onClick={() => setShowAdd(false)}
                className="rounded p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div>
              <label htmlFor="fb-account-name" className="block text-xs font-medium text-slate-700">
                Nama Akun / Toko
              </label>
              <input
                id="fb-account-name"
                type="text"
                required
                value={accountName}
                onChange={(e) => setAccountName(e.target.value)}
                placeholder="Contoh: Toko Laptop Jakarta"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="fb-account-location" className="block text-xs font-medium text-slate-700">
                Kota / Lokasi Default
              </label>
              <input
                id="fb-account-location"
                type="text"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Contoh: Jakarta Selatan"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-slate-900 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
              >
                {saving ? 'Menyimpan...' : 'Simpan Akun'}
              </button>
            </div>
          </form>
        </div>
      )}

      {cookieModalAcc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <form
            onSubmit={handleImportCookies}
            className="w-full max-w-xl rounded-xl border border-slate-200 bg-white p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Login via Cookies · {cookieModalAcc.account_name}
                </h2>
                <p className="mt-1 text-xs text-slate-600">
                  Cocok jika akun terkena 2FA di server. Cookies terenkripsi disimpan persisten di akun ini sehingga Anda tidak perlu login ulang lagi.
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup modal cookies"
                onClick={() => setCookieModalAcc(null)}
                className="rounded p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 space-y-1">
              <div className="font-semibold text-slate-900">Cara ambil cookies dari browser PC Anda:</div>
              <p>1. Buka Facebook yang sudah login normal di Chrome/Edge Anda.</p>
              <p>2. Ekspor cookies memakai ekstensi <strong>Cookie-Editor</strong> (Export → JSON) atau file <strong>cookies.txt</strong> (Netscape), atau salin header <code className="font-mono">c_user=...; xs=...</code>.</p>
              <p>3. Tempel hasilnya di bawah (wajib memuat <code className="font-mono">c_user</code> dan <code className="font-mono">xs</code>).</p>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label htmlFor="fb-cookies-input" className="text-xs font-medium text-slate-700">
                  Data Cookies Facebook (JSON / Netscape / Header)
                </label>
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50">
                  <Upload className="h-3.5 w-3.5" />
                  Pilih File .json / .txt
                  <input
                    type="file"
                    accept=".json,.txt,application/json,text/plain"
                    onChange={handleCookieFileUpload}
                    className="hidden"
                  />
                </label>
              </div>
              <textarea
                id="fb-cookies-input"
                rows={7}
                value={cookieText}
                onChange={(e) => setCookieText(e.target.value)}
                placeholder='Contoh JSON: [{"name":"c_user","value":"1000...","domain":".facebook.com"}, ...]'
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono text-xs text-slate-900 focus:border-slate-900 focus:outline-none"
              />
            </div>

            {cookieError && (
              <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {cookieError}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
              <div>
                {cookieModalAcc.has_saved_cookies && (
                  <button
                    type="button"
                    disabled={clearingCookies || importingCookies}
                    onClick={handleClearCookies}
                    className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
                  >
                    {clearingCookies ? 'Menghapus...' : 'Hapus Cookies Tersimpan'}
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setCookieModalAcc(null)}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={importingCookies || clearingCookies}
                  className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-50"
                >
                  {importingCookies ? 'Memverifikasi Cookies...' : 'Simpan & Hubungkan'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
