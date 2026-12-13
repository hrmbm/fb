# OMNI MARKETPLACE — RENCANA ARSITEKTUR & IMPLEMENTASI

## Tujuan Utama
Menyediakan dashboard operasional Facebook Marketplace dalam Bahasa Indonesia yang **langsung siap pakai tanpa data dummy, tanpa `localhost`, dan tanpa meminta konfigurasi URL/secret manual dari pengguna**:

1. **4 Menu Utama Sederhana**:
   - **Akun Facebook**: Daftar akun FB dengan status login nyata (`Terhubung` / `Perlu Login` / `Butuh Verifikasi`) serta tombol **Buka Browser & Login FB** yang membuka layar browser remote interaktif langsung di dalam aplikasi.
   - **Produk Saya**: CRUD produk asli dengan upload foto langsung ke Supabase Storage (`product-images`) dan tombol satu klik **Upload Otomatis ke FB Marketplace**.
   - **Antrean & Status Upload**: Progres upload real-time (`Menunggu` → `Membuka Halaman FB Marketplace` → `Sedang Mengisi Form` → `Butuh Verifikasi CAPTCHA` / `Butuh Login Ulang` / `Tayang di FB`) beserta screenshot bukti dan tautan iklan FB asli.
   - **Pesan Masuk (Live)**: Kotak masuk chat FB real-time berbasis Supabase Realtime (notifikasi toast + suara chime) dan kolom balas pesan (`outbound_messages`) yang dikirimkan oleh worker langsung ke chat Messenger pembeli.

2. **Browser Remote & Otomasi Siap Jalan Tanpa Konfigurasi**:
   - **Worker Terintegrasi (`server/integratedWorker.ts` + `server/liveViewerHtml.ts`)**: Berjalan langsung pada server aplikasi (`/api/worker/*` & WebSocket `/api/worker/ws`), menggunakan Playwright Chromium dengan profil persisten terisolasi per akun (`./data/fb-profiles/<account_id>`) serta streaming layar interaktif berbasis CDP screencast. Pengguna cukup klik tombol di aplikasi tanpa install Docker/Node lokal maupun mengisi URL server.
   - **Cloud Worker Mandiri Opsional (`worker/`)**: Paket container terpisah (`worker/Dockerfile` dengan Chromium + Xvfb + x11vnc + websockify/noVNC HTTPS/WSS satu port `8080`) tetap tersedia bila ingin di-deploy terpisah untuk GitHub Pages statis.

3. **Keamanan & Akun Pengguna**:
   - Kata sandi dan sesi Facebook tidak pernah disimpan di database; login dilakukan langsung di layar browser terisolasi.
   - Akses layar browser remote dan endpoint worker dilindungi verifikasi JWT Supabase + tiket HMAC berbatas waktu (`30 menit`) per pemilik akun.
   - Koneksi Supabase publik di frontend dan akun operator (`aboremosdra@gmail.com` dan `hrga.sfrd@gmail.com`) sudah aktif langsung dari awal.

---

## Rencana & Tahapan Kerja

- [x] **Tahap 1 — Pembersihan Total Data Dummy & Kode Lama**: Hapus seeder (`seed_sample_workspace()`), gambar/produk/chat dummy, referensi `CloakBrowser`, `localhost:47890`, dan bersihkan tabel Supabase milik operator agar mulai 100% bersih.
- [x] **Tahap 2 — Migrasi Skema Supabase (`003_overhaul_cloud_worker.sql`)**: Tambahkan `outbound_messages`, kolom progres & bukti screenshot pada `publishing_jobs` dan `listings`, indeks deduplikasi `conversations`, bucket `product-images` & `listing-proofs`, serta publikasi `supabase_realtime`.
- [x] **Tahap 3 — Dashboard 4 Menu Bahasa Indonesia**: Bangun ulang antarmuka minimalis (`FacebookAccountsView`, `MyProductsView`, `UploadQueueView`, `LiveInboxView`, `RemoteBrowserModal`, `AuthGate`).
- [x] **Tahap 4 — Worker Otomasi & Browser Remote Tanpa `localhost`**: Bangun worker terintegrasi (`server/integratedWorker.ts` dengan streaming layar CDP interaktif) dan worker container mandiri (`worker/`).
- [x] **Tahap 5 — Hilangkan Permintaan URL/Secret & Aktifkan Akun Siap Jalan**: Hapus dialog konfigurasi URL/secret, sambungkan frontend langsung ke Supabase dan worker terintegrasi `/api/worker`, hapus `mockSupabase`, serta aktifkan akun `aboremosdra@gmail.com` dan `hrga.sfrd@gmail.com`.
- [x] **Tahap 6 — Verifikasi End-to-End Menyeluruh**: Uji login akun operator, streaming layar browser remote, upload foto & deteksi status FB Marketplace nyata, simulasi form DOM Marketplace, dan Supabase Realtime Pesan Masuk + balasan `outbound_messages` dengan 0 error.
