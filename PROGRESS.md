# OMNI MARKETPLACE — CATATAN PROGRES

## Ringkasan Status Terkini
Pembaruan menyeluruh telah selesai dan diuji secara nyata pada akun `aboremosdra@gmail.com` dengan Chromium Playwright aktif: perbaikan halaman putih GitHub Pages, dukungan parser cookies Chrome DevTools TSV, penelusuran langsung kategori Facebook Marketplace, humanifikasi penuh interaksi browser, fitur download template & import massal terjadwal XLS/XLSX/CSV (mendukung gambar Supabase Bucket, Google Drive, dan Base64), serta pembersihan UI tanpa teks panduan yang mengganggu.

---

## Log Kemajuan & Hasil Pengujian Nyata

### 1. Perbaikan Halaman Putih GitHub Pages (`hrmbm.github.io/fb/`)
- **[SELESAI]**: Menghapus `.github/workflows/jekyll-gh-pages.yml` yang sebelumnya bentrok dengan `.github/workflows/deploy-pages.yml` dan menimpa bundle Vite dengan `index.html` mentah (`/src/main.tsx`).
- **[SELESAI]**: Menambahkan `public/.nojekyll`, `RootErrorBoundary` pada `src/main.tsx`, dan meningkatkan `workbox.maximumFileSizeToCacheInBytes` (`5 MiB`) di `vite.config.ts` agar build PWA dengan library `xlsx` sukses.
- **[TERUJI NYATA]**: Build `VITE_BASE_PATH=/fb/ npm run build` dijalankan dan disajikan via HTTP server pada path `/fb/`, lalu dibuka dengan Chromium Playwright: `dist/.nojekyll` & `dist/404.html` ada, heading `Omni Marketplace` tampil penuh, `0` console error, `0` HTTP 404 asset.

### 2. Pengujian Cookies Akun `Heesyam` & Penelusuran Facebook
- **[SELESAI]**: Memperbarui `server/cookieVault.ts` agar mendukung format salinan tabel **Chrome DevTools Cookies (TSV)** beserta parsing tanggal ISO (`2027-12-13T...Z`), `Session`, tanda centang `✓` (`HttpOnly`/`Secure`), dan `SameSite`.
- **[TEMUAN NYATA FACEBOOK — AKUN `Heesyam`]**:
  - Cookies yang diberikan (`c_user=100057297716674`, `xs=26%3AgUX9ZvYyMnL10g...`, `datr`, `fr`, `sb`, dll.) diuji langsung lewat endpoint `POST /api/worker/accounts/2fd040dc-927a-4fbe-8953-ac0be84863ec/import-cookies` dan langsung ke `https://www.facebook.com/me`.
  - Server Facebook merespons HTTP `400` dengan header `set-cookie: c_user=deleted; xs=deleted` (token sesi `xs` sudah kedaluwarsa/dicabut oleh Facebook, sedangkan token perangkat `datr`/`sb`/`fr` masih mengenali profil **Heesyam** di layar login). Worker secara jujur mempertahankan status `logged_out` dan menunggu cookies `c_user`+`xs` terbaru dari sesi aktif atau login via Live Browser.
- **[HASIL PENELUSURAN FACEBOOK MARKETPLACE]**:
  - Kategori asli Facebook Marketplace (`id_ID`) berhasil dipetakan ke `FB_MARKETPLACE_CATEGORIES` dan dropdown produk (`Elektronik`, `Barang Rumah Tangga`, `Alat Kantor`, `Alat Musik`, `Pakaian`, `Hobi`, `Kendaraan`, `Peralatan Olahraga`, `Perlengkapan Renovasi Rumah`, `Taman & Outdoor`, `Mainan & Game`, `Keluarga`, `Kebutuhan Hewan Peliharaan`, `Hiburan`, `Iklan Baris`, `Barang Gratis`, `Lainnya`).

### 3. Humanifikasi Proses Browser Facebook (`server/humanize.ts`, `server/integratedWorker.ts`)
- **[SELESAI]**: Menambahkan `STEALTH_INIT_SCRIPT`, `DEFAULT_DESKTOP_USER_AGENT`, locale `id-ID` (`Asia/Jakarta`), jeda distribusi Gaussian (`humanPause`, `humanBetween`), scroll wheel bertahap (`humanScroll`), gerakan kursor bertahap ke titik interior acak + dwell klik (`humanClickLocator`), ketikan berirama manusia (`humanTypeLocator`), serta cooldown otomatis 45–85 detik antar upload di akun FB yang sama.
- **[SELESAI]**: Menambahkan endpoint `POST /api/worker/publish-due` dan menghormati `scheduled_for` pada `POST /api/worker/publish`.

### 4. Template & Import Massal Terjadwal XLS + Clean UI
- **[SELESAI]**: Membuat `src/lib/marketplaceImport.ts` dan `src/components/BulkXlsModal.tsx`:
  - Tombol **Template XLS** menghasilkan `template-upload-fb-marketplace.xlsx` berisi 3 sheet (`Produk`, `Media_Base64`, `Referensi`).
  - Mendukung target multi-akun (`akun_fb`: satu nama, daftar dipisah koma, atau `ALL`), penjadwalan (`jadwal_upload` + `jeda_menit` dengan jitter natural), serta pemetaan gambar via **Supabase Bucket** (`supabase://...` / URL), **Google Drive** (`drive.google.com/...` / `gdrive:...`), dan **Base64** (`data:image/...;base64,...`, raw Base64, maupun `ref:<kode_gambar>` di sheet `Media_Base64` untuk melewati batas 32.767 karakter sel Excel).
- **[SELESAI]**: Pembaruan UI bersih di `FacebookAccountsView.tsx`, `RemoteBrowserModal.tsx`, `MyProductsView.tsx`, `UploadQueueView.tsx`, dan `LiveInboxView.tsx` tanpa kotak panduan yang tidak diperlukan.

### 5. Tabel Verifikasi Pengujian Nyata
| Pengujian | Cakupan | Hasil |
| :--- | :--- | :--- |
| Unit Test (`cookieVault`, `domain`, `marketplaceImport`) | 15 test (termasuk Chrome DevTools TSV, `Media_Base64`, Drive/Bucket, stagger) | **15/15 LULUS** |
| Build & Render GitHub Pages (`VITE_BASE_PATH=/fb/`) | `.nojekyll`, `404.html`, render Playwright di subpath `/fb/`, 0 error konsol/404 | **LULUS** |
| Login Nyata `aboremosdra@gmail.com` + Import Cookies `Heesyam` | Sesi JWT asli, endpoint `/import-cookies` ke Facebook Marketplace langsung | **LULUS** (terdeteksi jujur `xs` kedaluwarsa dari server FB) |
| Download Template XLS & Import Massal Base64 Terjadwal | Template `.xlsx` 3 sheet, upload Base64 → bucket `product-images` (`200 image/png`), insert DB `products` & `publishing_jobs` `Terjadwal` | **LULUS** |
| Build & TypeScript Check (`npm run build` & `tsc --noEmit`) | Seluruh bundle frontend & backend server | **LULUS** |
