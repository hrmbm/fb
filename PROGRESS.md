# OMNI MARKETPLACE COMMAND CENTER — PROGRESS LOG

## PHASE 1–3 — Research, Architecture & Live Supabase Production
- **[RESULT]**: Schema Postgres (`001_initial_schema.sql` — 26 tabel RLS + `pg_cron` + storage bucket) dan RPC static client (`002_static_rpcs_and_hardening.sql` — `get_workspace_storage_stats`, `run_scheduled_operations_now`, `seed_sample_workspace`) terpasang & terverifikasi di proyek Supabase `nrovjpkiuwpvimfbaooh`.
- **[RESULT]**: Supabase Auth `mailer_autoconfirm = true` aktif; `WEBHOOK_SHARED_SECRET` tersimpan aman di Supabase Edge Function Secrets; Edge Function `ingest-event` ter-deploy live di `https://nrovjpkiuwpvimfbaooh.supabase.co/functions/v1/ingest-event` (mendukung JWT operator maupun `x-webhook-secret`, validasi kepemilikan `account_id`, serta deduplikasi idempoten).

## PHASE 4–12 — 100% Static GitHub Pages Frontend + Docker/Companion Browser Stack
- **[RESULT]**: Seluruh ketergantungan frontend terhadap `server.ts` (`/api/*`) dihilangkan sepenuhnya:
  - Seed sample, database storage monitor, dan eksekusi scheduler cron kini memakai Supabase RPC (`SECURITY DEFINER` + cek `auth.uid()`).
  - Download `omni-local-companion.mjs` diproses client-side via Vite `?raw` + `Blob`.
  - Gambar produk starter disimpan di `public/assets/sample/{chair,camera,espresso}.jpg` dan di-resolve via `resolveAssetUrl(url, import.meta.env.BASE_URL)` agar bekerja di domain root maupun subpath GitHub Pages (`/repo-name/`).
  - `vite.config.ts` otomatis menyalin `dist/index.html` ke `dist/404.html` dan mengatur PWA `start_url`/`scope` relatif (`./`).
  - Ditambahkan `.github/workflows/deploy-pages.yml` untuk CI/CD GitHub Pages otomatis.
- **[RESULT]**: Paket kontainer browser terisolasi siap pakai dibuat:
  - `companion/local-companion.mjs` (v2.0.0): auto-deteksi Chrome/Edge/Chromium/Playwright/CloakBrowser, spawn & stop PID terisolasi (`--user-data-dir`), `GET /profiles/status`, `X-Companion-Token` opsional, serta header CORS/PNA untuk `*.github.io`.
  - `docker/Dockerfile` + `docker/docker-compose.yml` + `docker/start-container.sh`: menjalankan Chromium terisolasi + Xvfb + Fluxbox + x11vnc + **noVNC web display** (`http://localhost:6080`) dan Local Companion (`http://127.0.0.1:47890`) dengan volume persisten `./browser-profiles`.

## PHASE 13 — Real Live Connection & Static-Bundle Verification
| Test | Expected | Actual | Status |
| :--- | :--- | :--- | :--- |
| Domain Unit Tests (`node:test`) | 7 helper murni (termasuk `resolveAssetUrl` GitHub Pages subpath) lulus | 7/7 lulus (`npx --yes tsx --test src/lib/domain.test.ts`) | **PASS** |
| Typecheck & Production Build (`vite build` root & `VITE_BASE_PATH=/omni-command/`) | Zero error; `dist/404.html`, manifest relatif `./`, dan `dist/assets/sample/*.jpg` terbentuk | Build sukses (`0` error TypeScript / Vite) | **PASS** |
| Live Supabase RPC & Auth (`hrga.sfrd@gmail.com`) | `signInWithPassword`, `seed_sample_workspace()`, `get_workspace_storage_stats()`, `run_scheduled_operations_now()` sukses via JWT operator | Login sukses, 3 profil + 3 akun + 3 produk ter-seed, DB telemetry `14.08 MB`, `pg_cron` aktif | **Live PASS** |
| Live Deployed Edge Function (`ingest-event`) | `POST` pertama membuat conversation + event (`201`), replay mengembalikan `200 duplicate`, cross-tenant `accountId` ditolak (`403`) | `201 processed` -> `200 duplicate` -> `403` terverifikasi langsung (probe dibersihkan) | **Live PASS** |
| Real Local Companion + Isolated Chromium Profile | Companion deteksi binary Chromium, spawn kontainer `--user-data-dir`, melapor PID di `/profiles/status`, lalu menghentikan proses | `chrome-headless-shell` ter-launch dengan PID aktif & direktori profil terbuat, lalu di-`Stop` bersih | **Live PASS** |
| Static Bundle Browser E2E (`vite preview` tanpa Express + `playwright-cli`) | Signup, Seed RPC, gambar produk termuat (`naturalWidth > 0`), Browser Container Launch/Stop, Automation RPC, Integration Live Edge, Settings DB Quota + Mobile `390x844` Inbox (`0px` overflow, `0` console error) | Seluruh alur lulus di static preview (`Errors: 0`), desktop & mobile screenshots tervalidasi visual | **Live E2E PASS** |

## PHASE 14 — Operator Credentials & Trial Ready
- **[RESULT]**: Akun operator `hrga.sfrd@gmail.com` sudah aktif dan ter-konfirmasi di Supabase Auth beserta starter kontainer `Cloak-JKT-01`, `Cloak-BDG-02`, dan `Container-SBY-03` untuk langsung mencoba login Facebook di kontainer terisolasi.
