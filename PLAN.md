# OMNI MARKETPLACE — RENCANA ARSITEKTUR & IMPLEMENTASI

## Tujuan Utama
Menyediakan dashboard operasional Facebook Marketplace yang bersih tanpa panduan bertele-tele, selalu ter-update otomatis baik versi PWA maupun dashboard web, mendukung penuh field dinamis tiap kategori Facebook Marketplace saat upload tunggal maupun upload massal XLS/XLSX/CSV terjadwal lintas akun, serta berjalan dengan humanifikasi browser lengkap:

1. **GitHub Pages Stabil & Auto-Update PWA + Dashboard**:
   - Workflow `.github/workflows/deploy-pages.yml` diperbaiki agar tidak gagal saat `package-lock.json` belum ada (menghapus `cache: "npm"` dan fallback otomatis `npm ci` → `npm install --no-audit --no-fund`) serta memverifikasi `dist/index.html` tidak mengandung `/src/main.tsx` sebelum upload artifact Pages.
   - `index.html` memakai `%BASE_URL%` untuk ikon (`apple-touch-icon.png`, `icon.svg`), sedangkan `vite.config.ts` mengaktifkan `base`, `dist/404.html`, `dist/.nojekyll`, dan `dist/version.json`.
   - Auto-update otomatis tanpa reload berulang (`src/lib/pwaAutoUpdate.ts` + Workbox `skipWaiting: true`, `clientsClaim: true`, `cleanupOutdatedCaches: true`): memeriksa pembaruan Service Worker & `version.json` saat app aktif/online/berkala, lalu me-reload halaman secara aman begitu versi baru siap.

2. **Field Dinamis Tiap Kategori Facebook Marketplace (`src/lib/marketplaceCategories.ts`, Migrasi `005_category_attributes.sql`)**:
   - Penambahan kolom `attributes JSONB` di tabel `products` dan `listings`.
   - Pemetaan skema field nyata per kategori Facebook Marketplace (`id_ID`), termasuk rute khusus FB:
     - `/marketplace/create/vehicle` (**Kendaraan**): `jenis_kendaraan`, `tahun`, `merek`, `model`, `jarak_tempuh`, `transmisi`, `bahan_bakar`, `warna_eksterior`, `warna_interior`, `kondisi_kendaraan` (tanpa dropdown Kondisi umum).
     - `/marketplace/create/rental` (**Properti & Sewa**): `tipe_iklan`, `jenis_properti`, `kamar_tidur`, `kamar_mandi`, `luas_m2`, `perabotan`.
     - `/marketplace/create/item` (**Elektronik**, **Pakaian**, **Barang Rumah Tangga**, **Alat Kantor**, **Alat Musik**, **Hobi**, **Peralatan Olahraga**, **Perlengkapan Renovasi Rumah**, **Taman & Outdoor**, **Mainan & Game**, **Keluarga**, **Kebutuhan Hewan Peliharaan**, **Hiburan**, **Iklan Baris**, **Barang Gratis**, **Lainnya**): field dinamis seperti `merek`, `model`, `warna`, `kapasitas_penyimpanan`, `ukuran`, `bahan`, `target_pengguna`, `platform`, plus `ketersediaan` & `tag_produk`.
   - Worker (`server/integratedWorker.ts` & `worker/src/marketplaceUploader.ts`) mengarahkan browser ke rute FB yang sesuai dan mengisi seluruh field dinamis + SKU secara terhumanisasi.

3. **Upload Massal & Terjadwal XLS/XLSX/CSV (`src/lib/marketplaceImport.ts`, `src/components/BulkXlsModal.tsx`)**:
   - Template `.xlsx` 4 sheet (`Produk`, `Media_Base64`, `Field_Kategori`, `Referensi`) sehingga agen AI lokal maupun operator dapat melihat daftar field spesifik tiap kategori secara langsung.
   - Mendukung kolom atribut eksplisit (`merek`, `model`, `tahun`, `transmisi`, `ukuran`, dll.) maupun `spesifikasi_json` dalam satu sel, target multi-akun (`akun_fb`), jadwal + jeda natural (`jadwal_upload`, `jeda_menit`), serta pemetaan gambar via Supabase Storage Bucket, Google Drive, maupun Base64 (`ref:<kode_gambar>` atau inline).

4. **Keamanan Cookies & Konverter JSON (`src/components/FacebookAccountsView.tsx`, `server/cookieVault.ts`)**:
   - Tombol **Konversi ke JSON** langsung di sisi klien pada modal *Login via Cookies* agar format tabel Chrome DevTools TSV / Header dapat diubah menjadi JSON rapi secara lokal sebelum diimpor sendiri oleh pengguna.

---

## Rencana & Tahapan Kerja

- [x] **Tahap 1 — Migrasi & Perbaikan GitHub Pages + Auto-Update**: Sinkronisasi workflow `deploy-pages.yml`, `%BASE_URL%`, `.nojekyll`, `404.html`, `version.json`, serta `setupAutoUpdate()` di `src/main.tsx`.
- [x] **Tahap 2 — Skema Field Dinamis Tiap Kategori & Migrasi DB `005`**: Buat `marketplaceCategories.ts` + kolom `attributes JSONB` di `products` & `listings` Supabase.
- [x] **Tahap 3 — Pembaruan UI Clean, Template 4-Sheet XLS, & Worker Multi-Rute**: Form produk dinamis, importer & template `Field_Kategori`, worker `/item` / `/vehicle` / `/rental`, dan tombol `Konversi ke JSON` pada modal cookies.
- [x] **Tahap 4 — Verifikasi Nyata End-to-End (`aboremosdra@gmail.com`)**: Uji 17 unit test, uji render GitHub Pages `/fb/` + `version.json` + SPA fallback, uji tombol `Konversi ke JSON`, uji UI form dinamis kategori, uji download template 4 sheet, serta uji import `.xlsx` Kendaraan + gambar Base64 → bucket & DB `attributes`.
