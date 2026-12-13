# Panduan Deploy Cloud Remote Browser Worker (Tanpa Localhost)

Worker ini menjalankan Playwright Chromium, tampilan remote noVNC, serta otomasi Facebook Marketplace & Pesan Masuk secara real-time melalui **1 URL HTTPS publik**.

## Opsi 1: Deploy 1-Perintah ke Fly.io (Disarankan, Mendukung Disk Persisten)

1. Install Fly CLI lalu login:
   ```bash
   cd worker
   fly auth login
   ```
2. Buat aplikasi & disk persisten 3GB agar sesi login Facebook tidak hilang saat restart:
   ```bash
   cp fly.toml.example fly.toml
   fly launch --no-deploy --copy-config
   fly volumes create omni_fb_profiles --size 3 --region sin
   ```
3. Set variabel rahasia (isi nilai milik Anda, jangan bagikan ke publik):
   ```bash
   fly secrets set \
     SUPABASE_URL="https://PROJECT_REF.supabase.co" \
     SUPABASE_SERVICE_ROLE_KEY="SERVICE_ROLE_KEY_ANDA" \
     WORKER_PUBLIC_URL="https://NAMA_APP_ANDA.fly.dev" \
     ALLOWED_ORIGINS="https://USERNAME_GITHUB.github.io"
   ```
4. Deploy:
   ```bash
   fly deploy
   ```
5. Salin URL HTTPS worker Anda (`https://NAMA_APP_ANDA.fly.dev`) dan masukkan ke **GitHub Repository Secrets -> `VITE_WORKER_URL`**.

---

## Opsi 2: Deploy di VPS Ubuntu Murah + Docker + Caddy HTTPS Otomatis

1. Di VPS Ubuntu (minimal 2GB RAM), install Docker & Caddy:
   ```bash
   sudo apt update && sudo apt install -y docker.io caddy
   ```
2. Build & jalankan worker dengan volume persisten:
   ```bash
   cd worker
   docker build -t omni-fb-worker .
   docker run -d --name omni-fb-worker --restart unless-stopped \
     -p 127.0.0.1:8080:8080 \
     -v /var/lib/omni-fb-profiles:/data/fb-profiles \
     -e SUPABASE_URL="https://PROJECT_REF.supabase.co" \
     -e SUPABASE_SERVICE_ROLE_KEY="SERVICE_ROLE_KEY_ANDA" \
     -e WORKER_PUBLIC_URL="https://worker.domainanda.com" \
     -e ALLOWED_ORIGINS="https://USERNAME_GITHUB.github.io" \
     omni-fb-worker
   ```
3. Arahkan domain/subdomain ke IP VPS lalu aktifkan HTTPS otomatis lewat `/etc/caddy/Caddyfile`:
   ```caddy
   worker.domainanda.com {
       reverse_proxy 127.0.0.1:8080
   }
   ```
   Lalu `sudo systemctl reload caddy`.
4. Masukkan `https://worker.domainanda.com` ke GitHub Secret `VITE_WORKER_URL`.
