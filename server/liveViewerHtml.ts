export function renderLiveViewerHtml(ticket: string): string {
  const safeTicket = JSON.stringify(ticket);
  return `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Live Browser Facebook</title>
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      width: 100%;
      height: 100%;
      background: #0f172a;
      color: #f8fafc;
      font-family: system-ui, -apple-system, sans-serif;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    .toolbar {
      height: 40px;
      background: #1e293b;
      border-bottom: 1px solid #334155;
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 0 12px;
      flex-shrink: 0;
    }
    .btn {
      background: #334155;
      color: #f8fafc;
      border: 1px solid #475569;
      border-radius: 6px;
      padding: 4px 10px;
      font-size: 12px;
      cursor: pointer;
    }
    .btn:hover { background: #475569; }
    .url-box {
      flex: 1;
      background: #0f172a;
      border: 1px solid #334155;
      border-radius: 6px;
      padding: 4px 10px;
      font-size: 12px;
      font-family: ui-monospace, monospace;
      color: #cbd5e1;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .status {
      font-size: 11px;
      color: #34d399;
      white-space: nowrap;
    }
    .stage {
      flex: 1;
      position: relative;
      display: flex;
      align-items: center;
      justify-content: center;
      background: #020617;
      overflow: hidden;
    }
    canvas {
      max-width: 100%;
      max-height: 100%;
      width: auto;
      height: auto;
      cursor: default;
      outline: none;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.4);
    }
    .overlay {
      position: absolute;
      inset: 0;
      display: flex;
      align-items: center;
      justify-content: center;
      background: rgba(15, 23, 42, 0.85);
      font-size: 13px;
      color: #e2e8f0;
      pointer-events: none;
    }
    .overlay.hidden { display: none; }
    .hint-bar {
      height: 28px;
      background: #1e293b;
      border-top: 1px solid #334155;
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0 12px;
      font-size: 11px;
      color: #94a3b8;
      flex-shrink: 0;
    }
    .quick-input {
      background: #0f172a;
      border: 1px solid #475569;
      border-radius: 4px;
      color: #fff;
      font-size: 11px;
      padding: 2px 8px;
      width: 220px;
    }
  </style>
</head>
<body>
  <div class="toolbar">
    <button type="button" class="btn" id="btn-back">Mundur</button>
    <button type="button" class="btn" id="btn-reload">Muat Ulang</button>
    <div class="url-box" id="url-display">Menghubungkan ke browser Facebook...</div>
    <span class="status" id="conn-status">Menyambung...</span>
  </div>

  <div class="stage">
    <canvas id="screen" width="1280" height="800" tabindex="0"></canvas>
    <div class="overlay" id="loading-overlay">Menyiapkan layar browser Facebook...</div>
  </div>

  <div class="hint-bar">
    <span>Klik langsung di layar browser untuk mengetik email, kata sandi, atau kode 2FA.</span>
    <form id="paste-form" style="display:flex;gap:6px;align-items:center;">
      <input id="paste-input" class="quick-input" type="text" placeholder="Ketik / tempel teks di sini lalu Kirim..." />
      <button type="submit" class="btn">Kirim Teks</button>
    </form>
  </div>

  <script>
    (function () {
      const ticket = ${safeTicket};
      const canvas = document.getElementById('screen');
      const ctx = canvas.getContext('2d');
      const overlay = document.getElementById('loading-overlay');
      const urlDisplay = document.getElementById('url-display');
      const statusEl = document.getElementById('conn-status');
      const btnBack = document.getElementById('btn-back');
      const btnReload = document.getElementById('btn-reload');
      const pasteForm = document.getElementById('paste-form');
      const pasteInput = document.getElementById('paste-input');

      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const wsUrl = proto + '//' + location.host + '/api/worker/ws?ticket=' + encodeURIComponent(ticket);
      const ws = new WebSocket(wsUrl);

      let viewW = 1280;
      let viewH = 800;
      let pendingImg = false;

      function send(msg) {
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify(msg));
        }
      }

      ws.onopen = function () {
        statusEl.textContent = 'Live';
        statusEl.style.color = '#34d399';
      };

      ws.onclose = function () {
        statusEl.textContent = 'Terputus';
        statusEl.style.color = '#f87171';
        overlay.textContent = 'Koneksi layar browser terputus. Tutup lalu buka ulang.';
        overlay.classList.remove('hidden');
      };

      ws.onmessage = function (ev) {
        try {
          const msg = JSON.parse(ev.data);
          if (msg.type === 'meta') {
            if (msg.url) urlDisplay.textContent = msg.url;
            if (msg.width && msg.height) {
              viewW = msg.width;
              viewH = msg.height;
              canvas.width = viewW;
              canvas.height = viewH;
            }
          } else if (msg.type === 'frame' && msg.data && !pendingImg) {
            pendingImg = true;
            const img = new Image();
            img.onload = function () {
              ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
              overlay.classList.add('hidden');
              pendingImg = false;
            };
            img.onerror = function () { pendingImg = false; };
            img.src = 'data:image/jpeg;base64,' + msg.data;
          }
        } catch {}
      };

      function mapCoords(e) {
        const rect = canvas.getBoundingClientRect();
        const x = Math.max(0, Math.min(viewW, Math.round(((e.clientX - rect.left) / rect.width) * viewW)));
        const y = Math.max(0, Math.min(viewH, Math.round(((e.clientY - rect.top) / rect.height) * viewH)));
        return { x, y };
      }

      canvas.addEventListener('mousedown', function (e) {
        canvas.focus();
        const pos = mapCoords(e);
        send({ type: 'mouse', action: 'down', x: pos.x, y: pos.y, button: e.button === 2 ? 'right' : 'left' });
      });

      canvas.addEventListener('mouseup', function (e) {
        const pos = mapCoords(e);
        send({ type: 'mouse', action: 'up', x: pos.x, y: pos.y, button: e.button === 2 ? 'right' : 'left' });
      });

      let lastMove = 0;
      canvas.addEventListener('mousemove', function (e) {
        const now = Date.now();
        if (now - lastMove < 40) return;
        lastMove = now;
        const pos = mapCoords(e);
        send({ type: 'mouse', action: 'move', x: pos.x, y: pos.y });
      });

      canvas.addEventListener('wheel', function (e) {
        e.preventDefault();
        send({ type: 'wheel', deltaX: e.deltaX, deltaY: e.deltaY });
      }, { passive: false });

      const SPECIAL_KEYS = new Set([
        'Enter', 'Backspace', 'Tab', 'Escape', 'Delete',
        'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
        'Home', 'End', 'PageUp', 'PageDown'
      ]);

      canvas.addEventListener('keydown', function (e) {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
          return;
        }
        if (SPECIAL_KEYS.has(e.key)) {
          e.preventDefault();
          send({ type: 'key', action: 'press', key: e.key });
          return;
        }
        if (e.key && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          send({ type: 'key', action: 'text', text: e.key });
        }
      });

      canvas.addEventListener('paste', function (e) {
        const txt = e.clipboardData && e.clipboardData.getData('text');
        if (txt) {
          e.preventDefault();
          send({ type: 'key', action: 'text', text: txt });
        }
      });

      pasteForm.addEventListener('submit', function (e) {
        e.preventDefault();
        const val = pasteInput.value;
        if (val) {
          send({ type: 'key', action: 'text', text: val });
          pasteInput.value = '';
          canvas.focus();
        }
      });

      btnBack.addEventListener('click', function () { send({ type: 'nav', action: 'back' }); });
      btnReload.addEventListener('click', function () { send({ type: 'nav', action: 'reload' }); });
    })();
  </script>
</body>
</html>`;
}
