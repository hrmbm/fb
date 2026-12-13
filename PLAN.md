# OMNI MARKETPLACE COMMAND CENTER — MASTER BUILD PLAN

## Prinsip Inti
1. **API-Free First ($0 Strategy)**: Tidak ada ketergantungan wajib pada Meta API berbayar, SaaS berlangganan, maupun backend AI Studio.
2. **100% Static GitHub Pages Ready**: Frontend hanya berkomunikasi langsung dengan Supabase (Auth, PostgREST, Realtime, RPC `SECURITY DEFINER`, Storage, Edge Functions) dan Local Companion / Docker Browser Container lokal operator (`http://127.0.0.1:47890`).
3. **Multi-Account Isolation**: Satu dashboard memetakan banyak akun ke profil CloakBrowser atau kontainer Chromium/noVNC terisolasi (`--user-data-dir`), tanpa pernah menyimpan password Facebook atau cookies sesi ke database dashboard.
4. **Realtime Operations & Honest Metrics**: Event valid langsung mengalir ke Postgres -> Supabase Realtime -> Live Dashboard & PWA, dengan pemisahan tegas mode *Human-Assisted* vs *Official Automation* dan sumber metrik (`actual`, `manually_recorded`, `connector_reported`, `estimated`).

---

## Status Fase Implementasi

- [x] **PHASE 1 — Research & Feasibility**: Audit CloakBrowser/CloakBrowser-Manager, studi pembanding (Multilogin, AdsPower, GoLogin, Dolphin Anty, Chatwoot), audit Meta API ($0 vs berbayar), dan evaluasi GitHub Pages + Supabase Free.
- [x] **PHASE 2 — System Architecture**: Desain modular `BrowserAdapter`, `ChannelAdapter`, Realtime Engine, Local Companion Bridge v2, dan PWA Push.
- [x] **PHASE 3 — Supabase Database & Edge Production**:
  - `supabase/migrations/001_initial_schema.sql`: 26 tabel relasional, RLS owner-scoped, 13 tabel Realtime, storage bucket `product-images`, `pg_cron` (`*/5 * * * *`).
  - `supabase/migrations/002_static_rpcs_and_hardening.sql`: RPC `get_workspace_storage_stats()`, `run_scheduled_operations_now()`, dan `seed_sample_workspace()`.
  - Supabase Auth `mailer_autoconfirm = true` + Edge Function `ingest-event` ter-deploy live (`WEBHOOK_SHARED_SECRET` dikonfigurasi di Supabase Secrets).
- [x] **PHASE 4 — Dashboard UI & PWA (Zero Express Dependency)**: 12 modul operasional, subpath & root Vite PWA (`dist/404.html`, relative `./` asset resolution), download script companion client-side, dan mobile 3-tab inbox + responsive card stack.
- [x] **PHASE 5 — Multi Account & Browser Container Center**: CRUD akun, grouping, tab khusus **Browser Containers** (launch/stop/delete container profil + tombol langsung **Open FB Login Container**).
- [x] **PHASE 6 — Isolated Docker + noVNC & Local Companion v2**: `companion/local-companion.mjs` (auto-detect Chrome/Edge/Chromium/Playwright/CloakBrowser, real PID tracking & stop, CORS + Private Network Access untuk `*.github.io`) dan paket Docker `docker/Dockerfile` + `docker/docker-compose.yml` (Chromium + Xvfb + x11vnc + noVNC web display `:6080`).
- [x] **PHASE 7–12 — Products, Publishing Workbench, Unified Inbox, Realtime, CRM, Analytics & Settings**: CRUD lengkap, tombol Copy All Fields, scheduler creator, Live Edge Function tester, GitHub Pages secret copy cards, dan form ganti password operator.
- [x] **PHASE 13 — Real Live Verification**:
  - Unit tests (`7/7`), `tsc --noEmit`, root & `/omni-command/` GitHub Pages subpath builds, real live Edge Function (`201 processed`, `200 duplicate`, `403 cross-tenant ownership`), real Postgres RPCs, real Local Companion launching & stopping isolated Chromium profile dir, dan Static-Bundle E2E (`vite preview` + `playwright-cli`) desktop & mobile (`390x844`).
- [x] **PHASE 14 — Operator Account & Container Ready**: Akun operator (`hrga.sfrd@gmail.com`) ter-provision di Supabase Auth dengan starter workspace (`Cloak-JKT-01`, `Cloak-BDG-02`, `Container-SBY-03`), siap login Facebook langsung via kontainer Docker/noVNC atau Local Companion.
- [x] **PHASE 15 — GitHub Pages Workflow**: `.github/workflows/deploy-pages.yml` siap otomatis build & deploy ke GitHub Pages hanya dengan 2 public repository secrets (`VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY`).
