# OMNI MARKETPLACE — RENCANA ARSITEKTUR & IMPLEMENTASI

## Tujuan Utama
Menyediakan dashboard operasional Facebook Marketplace dalam Bahasa Indonesia yang **langsung siap pakai tanpa data dummy, tanpa `localhost`, tahan terhadap 2FA lewat penyimpanan sesi persisten, dan siap build otomatis ke GitHub Pages**:

1. **4 Menu Utama Sederhana**:
   - **Akun Facebook**: Daftar akun FB dengan status login nyata (`Terhubung` / `Perlu Login` / `Butuh Verifikasi`), tombol **Buka Browser & Login FB** (layar browser remote ringan bebas kedip), dan tombol **Login via Cookies** (solusi jika akun terkena 2FA di server).
   - **Produk Saya**: CRUD produk asli dengan upload foto langsung ke Supabase Storage (`product-images`) dan tombol satu klik **Upload Otomatis ke FB Marketplace**.
   - **Antrean & Status Upload**: Progres upload real-time (`Menunggu` → `Membuka Halaman FB Marketplace` → `Sedang Mengisi Form` → `Butuh Verifikasi CAPTCHA` / `Butuh Login Ulang` / `Tayang di FB`) beserta screenshot bukti dan tautan iklan FB asli.
   - **Pesan Masuk (Live)**: Kotak masuk chat FB real-time berbasis Supabase Realtime (notifikasi toast + suara chime) dan kolom balas pesan (`outbound_messages`) yang dikirimkan oleh worker langsung ke chat Messenger pembeli.

2. **Browser Remote, Sesi Persisten Cookies & Otomasi**:
   - **Worker Terintegrasi (`server/integratedWorker.ts`, `server/liveViewerHtml.ts`, `server/cookieVault.ts`)**: Berjalan langsung pada `/api/worker/*` & WebSocket `/api/worker/ws`. Layar browser remote memakai binary JPEG streaming ter-throttle (`1024x680`) dan kanvas tanpa kedip agar ringan serta responsif saat mengetik.
   - **Login via Cookies & Persistensi Lintas Restart (`004_account_session_cookies.sql`)**:
     - Mendukung impor cookies dalam 3 format populer sekaligus: **JSON (Cookie-Editor / EditThisCookie / Playwright storageState)**, **Netscape `cookies.txt`**, dan **Cookie header string** (`c_user=...; xs=...`).
     - Cookies diverifikasi langsung ke halaman Facebook Marketplace oleh worker, lalu dienkripsi **AES-256-GCM** di server dan disimpan di tabel privat `account_session_cookies` (hanya dapat diakses `service_role`, tidak pernah dikembalikan ke browser client).
     - Saat browser worker dibuka kembali (termasuk setelah server restart atau container baru), cookies persisten otomatis dipulihkan ke konteks Chromium akun tersebut sehingga operator tidak perlu login ulang lagi.
     - Login manual melalui Live Browser yang berhasil juga otomatis menyimpan snapshot cookies terenkripsi ke akun tersebut.

3. **Build GitHub Pages & Keamanan**:
   - `package-lock.json` tersinkronisasi penuh dengan `package.json` (`esbuild@^0.28.2` selaras `vite@8`) agar workflow GitHub Actions (`deploy-pages.yml` dengan `cache: 'npm'` + `npm ci`) berjalan tanpa error.
   - Akses layar browser remote dan endpoint worker dilindungi verifikasi JWT Supabase + kepemilikan `owner_id` + tiket HMAC berbatas waktu (`30 menit`).

---

## Rencana & Tahapan Kerja

- [x] **Tahap 1 — Pembersihan Total Data Dummy & Kode Lama**: Hapus seeder (`seed_sample_workspace()`), gambar/produk/chat dummy, referensi `CloakBrowser`, dan `localhost:47890`.
- [x] **Tahap 2 — Migrasi Skema Supabase (`003_overhaul_cloud_worker.sql` & `004_account_session_cookies.sql`)**: Tambahkan `outbound_messages`, kolom progres & screenshot, bucket storage, publikasi `supabase_realtime`, serta vault cookies terenkripsi `account_session_cookies`.
- [x] **Tahap 3 — Dashboard 4 Menu Bahasa Indonesia**: Antarmuka `FacebookAccountsView`, `MyProductsView`, `UploadQueueView`, `LiveInboxView`, `RemoteBrowserModal`, `AuthGate`.
- [x] **Tahap 4 — Worker Browser Remote Tanpa Kedip & Persistensi Cookies**: Optimasi WebSocket CDP screencast biner tanpa kedip, parser & endpoint `import-cookies` / `clear-cookies`, serta pemulihan otomatis cookies per akun.
- [x] **Tahap 5 — Perbaikan Build GitHub Pages (`package-lock.json`)**: Selaraskan dependensi `esbuild` & hasilkan `package-lock.json` agar `npm ci` dan `npm run build` di GitHub Actions sukses.
- [x] **Tahap 6 — Verifikasi End-to-End Menyeluruh**: Uji unit parser & enkripsi cookies, login UI, layar browser remote tanpa kedip, import & reset cookies FB, serta verifikasi simulasi `npm run build` GitHub Pages.
