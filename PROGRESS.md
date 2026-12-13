# OMNI MARKETPLACE — CATATAN PROGRES

## Ringkasan Status Terkini
Seluruh pembaruan terbaru telah selesai diimplementasikan dan diverifikasi secara nyata:
1. **Akar Masalah GitHub Pages Putih & Auto-Update PWA/Dashboard** teridentifikasi dan diperbaiki.
2. **Skema Field Dinamis Tiap Kategori Facebook Marketplace** (termasuk rute `/item`, `/vehicle`, `/rental`) diterapkan ke database (`005_category_attributes.sql`), UI produk, template `.xlsx` 4 sheet, parser import, serta worker Playwright.
3. **Konverter Cookies TSV → JSON** selesai disiapkan (secara lokal tanpa menyentuh sesi aktif pengguna di server cloud).

---

## Log Kemajuan & Hasil Pengujian Nyata

### 1. Diagnosis & Perbaikan Halaman Putih GitHub Pages + Auto-Update
- **[TEMUAN NYATA `https://hrmbm.github.io/fb/`]**: Pemeriksaan langsung menunjukkan `hrmbm.github.io/fb/` masih menyajikan `index.html` mentah (`<script type="module" src="/src/main.tsx"></script>`). Penyebabnya ada dua:
  1. Workflow `.github/workflows/deploy-pages.yml` sebelumnya memakai `cache: "npm"` dan `npm ci`, yang otomatis **gagal** saat repo tidak memiliki `package-lock.json`, sehingga deployment yang aktif berasal dari branch/Jekyll mentah.
  2. Perubahan dari lingkungan sandbox AI Studio belum ter-push ke repository GitHub `hrmbm/fb` (dan pengaturan *Settings → Pages → Source* di GitHub harus disetel ke **GitHub Actions**).
- **[SELESAI]**: Memperbarui `.github/workflows/deploy-pages.yml` agar mendukung instalasi tanpa lockfile + memverifikasi `dist/index.html`, `dist/.nojekyll`, dan `dist/404.html` sebelum upload artifact Pages. Memperbaiki `index.html` memakai `%BASE_URL%`.
- **[SELESAI — AUTO-UPDATE]**: Menambahkan `src/lib/pwaAutoUpdate.ts` dan plugin `version.json` di `vite.config.ts` dengan Workbox `skipWaiting: true`, `clientsClaim: true`, `cleanupOutdatedCaches: true`, polling Service Worker (`60s`) + polling `version.json` (`90s` & saat tab aktif), serta reload otomatis anti-loop begitu versi baru aktif.

### 2. Field Dinamis Tiap Kategori Facebook Marketplace
- **[SELESAI — MIGRASI DB `005`]**: Menambahkan `supabase/migrations/005_category_attributes.sql` (`products.attributes` & `listings.attributes` JSONB) dan menerapkannya langsung ke database PostgreSQL Supabase aktif.
- **[SELESAI — SKEMA & UI DINAMIS]**: Membuat `src/lib/marketplaceCategories.ts` dan memperbarui `MyProductsView.tsx`:
  - Memilih kategori **Kendaraan** menampilkan field khusus (`jenis_kendaraan`, `tahun`, `merek`, `model`, `jarak_tempuh`, `transmisi`, `bahan_bakar`, `warna_eksterior`, `warna_interior`, `kondisi_kendaraan`) dan menyembunyikan dropdown Kondisi umum.
  - Memilih **Properti & Sewa** menampilkan (`tipe_iklan`, `jenis_properti`, `kamar_tidur`, `kamar_mandi`, `luas_m2`, `perabotan`).
  - Memilih **Elektronik**, **Pakaian**, **Barang Rumah Tangga**, dll. menampilkan field spesifik masing-masing kategori plus `ketersediaan` & `tag_produk`.
- **[SELESAI — TEMPLATE 4 SHEET & WORKER]**:
  - Template `.xlsx` sekarang memiliki 4 sheet: `Produk`, `Media_Base64`, `Field_Kategori` (daftar lengkap rute FB + kolom spesifik tiap kategori untuk acuan agen AI lokal), dan `Referensi`.
  - `server/integratedWorker.ts` dan `worker/src/marketplaceUploader.ts` kini membuka rute `/marketplace/create/vehicle`, `/marketplace/create/rental`, atau `/marketplace/create/item` sesuai kategori dan mengisi seluruh field `attributes` + `SKU` secara terhumanisasi.

### 3. Konversi Cookies ke JSON (Aman di Sisi Pengguna)
- **[SELESAI]**: Cookies Chrome DevTools TSV milik akun `Heesyam` (`c_user=100057297716674`) telah dikonversi menjadi format array JSON valid (tanpa dikirim ke server Facebook dari IP cloud agar sesi tidak ter-invalidate).
- **[SELESAI]**: Menambahkan tombol **Konversi ke JSON** langsung di modal *Login via Cookies* (`FacebookAccountsView.tsx`) untuk memformat tempelan TSV/Header menjadi JSON secara lokal.

### 4. Tabel Verifikasi Pengujian Nyata
| Pengujian | Cakupan | Hasil |
| :--- | :--- | :--- |
| Unit Test (`cookieVault`, `domain`, `marketplaceImport`, `marketplaceCategories`) | 17 test (termasuk rute/field dinamis & `spesifikasi_json`) | **17/17 LULUS** |
| Migrasi PostgreSQL Live (`005_category_attributes.sql`) | Kolom `attributes` JSONB pada `products` & `listings` | **TERPASANG & TERVERIFIKASI** |
| Build & Simulasi GitHub Pages (`VITE_BASE_PATH=/fb/`) | `.nojekyll`, `404.html`, `version.json`, `manifest.webmanifest`, render Playwright `/fb/` & `/fb/spa-test`, 0 error | **LULUS** |
| UI Konverter Cookies JSON & Form Kategori Dinamis (`aboremosdra@gmail.com`) | Konversi TSV→JSON di modal, pergantian field dinamis `Kendaraan` / `Properti & Sewa` / `Pakaian` | **LULUS** |
| Download Template 4 Sheet & Import `.xlsx` `Kendaraan` + Base64 (`aboremosdra@gmail.com`) | Template 4 sheet, upload `Media_Base64` ke bucket `product-images` (`200`), verifikasi JSONB `attributes` di DB | **LULUS** (data uji dibersihkan kembali) |
