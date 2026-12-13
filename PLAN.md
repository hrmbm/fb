# OMNI MARKETPLACE — RENCANA ARSITEKTUR & IMPLEMENTASI

## Tujuan Utama
Menyediakan dashboard operasional Facebook Marketplace yang bersih tanpa panduan bertele-tele, siap untuk upload massal terjadwal lintas akun via XLS/XLSX/CSV, humanifikasi penuh seluruh interaksi browser Facebook, serta build GitHub Pages yang stabil:

1. **4 Menu Utama & UI Clean**:
   - **Akun Facebook**: Daftar akun FB dengan status sesi nyata (`Terhubung` / `Perlu Login` / `Butuh Verifikasi`), tombol **Buka Browser & Login FB** (layar browser remote ringan bebas kedip), dan **Login via Cookies** (mendukung JSON Cookie-Editor, Netscape `cookies.txt`, Chrome DevTools TSV copy-paste, serta Cookie header `c_user=...; xs=...`).
   - **Produk Saya**: CRUD produk asli, tombol **Template XLS**, tombol **Import XLS**, dan modal upload multi-akun dengan penjadwalan serta jeda antar akun.
   - **Antrean & Status Upload**: Progres upload real-time (`Terjadwal` / `Menunggu` → `Jeda Natural Anti-Spam` → `Membuka Halaman FB Marketplace` → `Sedang Mengisi Form` → `Butuh Verifikasi CAPTCHA` / `Butuh Login Ulang` / `Tayang di FB`) + tombol **Jalankan Antrean** untuk job yang jatuh tempo.
   - **Pesan Masuk (Live)**: Kotak masuk chat FB real-time berbasis Supabase Realtime dan pengiriman balasan langsung ke Messenger pembeli.

2. **Riset Langsung Facebook Marketplace (Acuan Upload Massal & Template XLS)**:
   - Hasil penelusuran langsung Facebook Marketplace (`id_ID`):
     - **Kategori Utama FB Marketplace**: `Elektronik`, `Barang Rumah Tangga`, `Alat Kantor`, `Alat Musik`, `Pakaian`, `Hobi`, `Kendaraan`, `Peralatan Olahraga`, `Perlengkapan Renovasi Rumah`, `Taman & Outdoor`, `Mainan & Game`, `Keluarga`, `Kebutuhan Hewan Peliharaan`, `Hiburan`, `Iklan Baris`, `Barang Gratis`, `Lainnya`.
     - **Kondisi Valid**: `new` (`Baru`), `like_new` (`Bekas - Seperti Baru`), `used_good` (`Bekas - Baik`), `used_fair` (`Bekas - Cukup`).
     - **Batasan Penting**: Judul maksimal 100 karakter; lokasi wajib dipilih dari saran dropdown autocomplete FB; foto diunggah lewat `input[type="file"]`; upload beruntun di akun yang sama butuh cooldown natural agar tidak memicu checkpoint/spam flag.

3. **Upload Massal & Terjadwal XLS/XLSX/CSV (`src/lib/marketplaceImport.ts`, `src/components/BulkXlsModal.tsx`)**:
   - **Template `.xlsx` 3 Sheet** (`Produk`, `Media_Base64`, `Referensi`) yang ramah untuk diisi manual maupun oleh agen AI lokal:
     - Mendukung multi-akun di kolom `akun_fb` (`Heesyam, Akun2` atau `ALL`), kolom `jadwal_upload`, dan `jeda_menit` (stagger otomatis + jitter acak).
     - Pemetaan gambar fleksibel:
       - **Supabase Storage Bucket** (`supabase://product-images/...` atau URL publik Supabase).
       - **Google Drive** (`https://drive.google.com/file/d/...` atau `gdrive:<id>`) dinormalisasi otomatis ke tautan unduhan langsung.
       - **Base64 / Data URI**: bisa langsung di sel (`data:image/...;base64,...` atau raw Base64, cocok di CSV atau gambar kecil) maupun lewat sheet `Media_Base64` (`ref:<kode_gambar>` dengan `part_1..part_5`) untuk menembus batas 32.767 karakter per sel Excel, lalu diunggah otomatis ke bucket `product-images`.

4. **Humanifikasi Proses Browser Facebook (`server/humanize.ts`, `server/integratedWorker.ts`)**:
   - Profil browser desktop natural (`id-ID`, `Asia/Jakarta`, User-Agent Chrome desktop, stealth init script menyembunyikan `navigator.webdriver`).
   - Distribusi jeda Gaussian (`humanBetween`, `humanPause`), scroll halus bertahap (`humanScroll`), pergerakan kursor bertahap ke titik interior acak elemen + durasi tekan klik (`humanClickLocator`), ketikan huruf-per-huruf dengan ritme manusia (`humanTypeLocator`), serta cooldown acak 45–85 detik antar upload beruntun di akun yang sama.

5. **Perbaikan GitHub Pages White Page**:
   - Menghapus workflow bentrok `.github/workflows/jekyll-gh-pages.yml` yang menimpa hasil build Vite dengan `index.html` mentah.
   - Menambahkan `public/.nojekyll`, `RootErrorBoundary` di `src/main.tsx`, dan konfigurasi `workbox.maximumFileSizeToCacheInBytes` di `vite.config.ts`.

---

## Rencana & Tahapan Kerja

- [x] **Tahap 1 — Migrasi & Normalisasi Lingkungan Node.js**: Sinkronisasi `tsconfig.json`, `.env.example`, penghapusan `bun.lock`, serta konfigurasi host proxy Vite.
- [x] **Tahap 2 — Perbaikan GitHub Pages White Page**: Hapus `.github/workflows/jekyll-gh-pages.yml`, tambah `public/.nojekyll`, tambah `RootErrorBoundary`, dan uji build `VITE_BASE_PATH=/fb/`.
- [x] **Tahap 3 — Dukungan Chrome DevTools TSV Cookies & Penelusuran Facebook**: Upgrade `server/cookieVault.ts` + unit test, instalasi Playwright Chromium, penelusuran kategori & struktur form FB Marketplace, dan pengujian cookies `Heesyam`.
- [x] **Tahap 4 — Mesin Humanifikasi Browser Facebook**: Implementasi `server/humanize.ts` dan integrasi menyeluruh ke `server/integratedWorker.ts` (publish, cooldown per akun, inbox sync, dan balas chat).
- [x] **Tahap 5 — Upload Massal & Terjadwal XLS + Template + Peta Gambar (Bucket/Drive/Base64) + Clean UI**: Implementasi `marketplaceImport.ts`, `BulkXlsModal.tsx`, pembaruan `MyProductsView.tsx` & `UploadQueueView.tsx`, serta penghapusan panduan yang tidak perlu di UI.
- [x] **Tahap 6 — Verifikasi Nyata End-to-End (`aboremosdra@gmail.com`)**: Uji unit (15 test), uji render GitHub Pages `/fb/`, serta uji nyata login dashboard, import cookies `Heesyam`, download template `.xlsx`, import `.xlsx` dengan gambar Base64 → bucket `product-images` → antrean terjadwal Supabase.
