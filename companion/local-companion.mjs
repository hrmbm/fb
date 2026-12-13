#!/usr/bin/env node
/**
 * OMNI MARKETPLACE COMMAND CENTER — LOCAL COMPANION & BROWSER CONTAINER AGENT (v2.0)
 * Runs locally on desktop or inside the Omni Docker Browser Container (http://127.0.0.1:47890).
 *
 * Security & Compliance Boundaries:
 * - NEVER reads Facebook passwords, browser cookies, or page DOM/network traffic.
 * - ONLY launches/stops isolated browser profiles (CloakBrowser-Manager or isolated Chromium --user-data-dir).
 * - Implements Private Network Access (PNA) + origin CORS so GitHub Pages / HTTPS dashboards connect safely.
 */

import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const PORT = Number(process.env.COMPANION_PORT || 47890);
const BIND_HOST = process.env.COMPANION_BIND_HOST || '127.0.0.1';
const CLOAK_MANAGER_URL = (process.env.CLOAK_MANAGER_URL || 'http://127.0.0.1:4000').replace(/\/$/, '');
const CLOAK_MANAGER_TOKEN = process.env.CLOAK_MANAGER_TOKEN || '';
const COMPANION_TOKEN = process.env.LOCAL_COMPANION_TOKEN || '';
const GENERIC_BROWSER_BIN = process.env.GENERIC_BROWSER_BIN || '';
const PROFILE_BASE_DIR = process.env.OMNI_PROFILE_DIR || path.join(os.homedir(), '.omni-browser-profiles');
const NOVNC_URL = process.env.NOVNC_URL || '';
const EXTRA_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const ALLOWED_ORIGIN_PATTERNS = [
  /^http:\/\/localhost(:\d+)?$/,
  /^http:\/\/127\.0\.0\.1(:\d+)?$/,
  /^https:\/\/[a-z0-9-]+\.github\.io$/,
  /^https:\/\/[a-z0-9-]+\.run\.app$/,
];

function isOriginAllowed(origin) {
  if (!origin) return true;
  if (EXTRA_ORIGINS.includes(origin)) return true;
  return ALLOWED_ORIGIN_PATTERNS.some((rx) => rx.test(origin));
}

function setCorsHeaders(req, res) {
  const origin = req.headers.origin;
  if (origin && isOriginAllowed(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Companion-Token');
  if (req.headers['access-control-request-private-network'] === 'true') {
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
  }
}

function sendJson(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const raw = Buffer.concat(chunks).toString('utf8');
  return raw ? JSON.parse(raw) : {};
}

async function callCloakManager(endpoint, method = 'GET', body) {
  const headers = { 'Content-Type': 'application/json' };
  if (CLOAK_MANAGER_TOKEN) headers['Authorization'] = `Bearer ${CLOAK_MANAGER_TOKEN}`;
  const resp = await fetch(`${CLOAK_MANAGER_URL}${endpoint}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(4000),
  });
  const text = await resp.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = { raw: text };
  }
  return { ok: resp.ok, status: resp.status, data: json };
}

function findPlaywrightChromium() {
  const roots = [path.join(os.homedir(), '.cache', 'ms-playwright'), '/ms-playwright'];
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    try {
      const entries = fs.readdirSync(root);
      for (const dir of entries) {
        if (!dir.startsWith('chromium')) continue;
        const candidates = [
          path.join(root, dir, 'chrome-linux', 'chrome'),
          path.join(root, dir, 'chrome-linux64', 'chrome'),
          path.join(root, dir, 'chrome-headless-shell-linux64', 'chrome-headless-shell'),
          path.join(root, dir, 'chrome-win', 'chrome.exe'),
        ];
        const hit = candidates.find((p) => fs.existsSync(p));
        if (hit) return hit;
      }
    } catch {
      // ignore permission errors
    }
  }
  return null;
}

function findDefaultChromiumBinary() {
  if (GENERIC_BROWSER_BIN && fs.existsSync(GENERIC_BROWSER_BIN)) return GENERIC_BROWSER_BIN;
  const candidates = [
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  return candidates.find((p) => fs.existsSync(p)) || findPlaywrightChromium();
}

const activeGenericProcesses = new Map();

function sanitizeProfileName(name) {
  return String(name || 'default').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
}

const server = http.createServer(async (req, res) => {
  setCorsHeaders(req, res);

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (COMPANION_TOKEN) {
    const provided = req.headers['x-companion-token'] || '';
    if (provided !== COMPANION_TOKEN) {
      sendJson(res, 401, { error: 'Invalid companion token (X-Companion-Token mismatch)' });
      return;
    }
  }

  const url = new URL(req.url || '/', `http://${BIND_HOST}:${PORT}`);

  try {
    if (req.method === 'GET' && url.pathname === '/health') {
      let cloakAvailable = false;
      let cloakStatus = null;
      try {
        const health = await callCloakManager('/api/health');
        cloakAvailable = health.ok;
        cloakStatus = health.data;
      } catch {
        cloakAvailable = false;
      }
      const detectedBin = findDefaultChromiumBinary();
      sendJson(res, 200, {
        status: 'online',
        agentVersion: '2.0.0',
        platform: process.platform,
        cloakManagerUrl: CLOAK_MANAGER_URL,
        cloakAvailable,
        cloakStatus,
        genericBrowserAvailable: Boolean(detectedBin),
        genericBrowserBinary: detectedBin ? path.basename(detectedBin) : null,
        novncUrl: NOVNC_URL || null,
        profileBaseDir: PROFILE_BASE_DIR,
        activeGenericProfiles: Array.from(activeGenericProcesses.entries()).map(([name, info]) => ({
          name,
          pid: info.pid,
          startedAt: info.startedAt,
          targetUrl: info.targetUrl,
        })),
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/profiles/status') {
      sendJson(res, 200, {
        activeProfiles: Array.from(activeGenericProcesses.entries()).map(([name, info]) => ({
          name,
          pid: info.pid,
          startedAt: info.startedAt,
          userDataDir: info.userDataDir,
          targetUrl: info.targetUrl,
        })),
      });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/cloak/profiles') {
      const result = await callCloakManager('/api/profiles');
      sendJson(res, result.status, result.data || {});
      return;
    }

    if (req.method === 'POST' && url.pathname === '/cloak/profiles') {
      const body = await readJsonBody(req);
      const result = await callCloakManager('/api/profiles', 'POST', body);
      sendJson(res, result.status, result.data || {});
      return;
    }

    if (req.method === 'POST' && url.pathname === '/profiles/launch') {
      const body = await readJsonBody(req);
      const { adapterType = 'cloak', externalProfileId, profileName, targetUrl = 'https://www.facebook.com/marketplace', proxyUrl } = body;

      if (adapterType === 'cloak' && externalProfileId) {
        try {
          const result = await callCloakManager(`/api/profiles/${encodeURIComponent(externalProfileId)}/launch`, 'POST', {
            startUrl: targetUrl,
          });
          if (result.ok) {
            sendJson(res, 200, {
              launched: true,
              adapter: 'cloak',
              externalProfileId,
              novncUrl: NOVNC_URL || null,
              details: result.data,
            });
            return;
          }
        } catch {
          // If CloakBrowser-Manager is unavailable and profileName is supplied, do not crash; surface error or fallback info
        }
      }

      const bin = findDefaultChromiumBinary();
      if (!bin) {
        sendJson(res, 404, {
          launched: false,
          adapter: adapterType,
          error: 'No CloakBrowser-Manager or local Chrome/Chromium executable detected. Set GENERIC_BROWSER_BIN or start Docker container.',
        });
        return;
      }

      const safeName = sanitizeProfileName(profileName || externalProfileId || 'default');
      const userDataDir = path.join(PROFILE_BASE_DIR, safeName);
      fs.mkdirSync(userDataDir, { recursive: true });

      const existing = activeGenericProcesses.get(safeName);
      if (existing) {
        sendJson(res, 200, {
          launched: true,
          alreadyRunning: true,
          adapter: 'generic',
          profileName: safeName,
          userDataDir,
          pid: existing.pid,
          novncUrl: NOVNC_URL || null,
        });
        return;
      }

      const args = [
        `--user-data-dir=${userDataDir}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-dev-shm-usage',
      ];
      if (process.getuid && process.getuid() === 0) {
        args.push('--no-sandbox');
      }
      if (proxyUrl && /^(https?|socks5):\/\//i.test(proxyUrl)) {
        args.push(`--proxy-server=${proxyUrl}`);
      }
      if (targetUrl && /^https?:\/\//i.test(targetUrl)) {
        args.push(targetUrl);
      }

      const env = { ...process.env };
      if (!env.DISPLAY && NOVNC_URL) {
        env.DISPLAY = ':99';
      }

      const child = spawn(bin, args, { detached: true, stdio: 'ignore', env });
      child.unref();
      activeGenericProcesses.set(safeName, {
        pid: child.pid,
        child,
        userDataDir,
        targetUrl,
        startedAt: new Date().toISOString(),
      });
      child.on('exit', () => activeGenericProcesses.delete(safeName));

      sendJson(res, 200, {
        launched: true,
        adapter: 'generic',
        profileName: safeName,
        userDataDir,
        pid: child.pid,
        novncUrl: NOVNC_URL || null,
      });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/profiles/stop') {
      const body = await readJsonBody(req);
      const { adapterType = 'cloak', externalProfileId, profileName } = body;
      if (adapterType === 'cloak' && externalProfileId) {
        try {
          const result = await callCloakManager(`/api/profiles/${encodeURIComponent(externalProfileId)}/stop`, 'POST');
          if (result.ok) {
            sendJson(res, 200, { stopped: true, details: result.data });
            return;
          }
        } catch {
          // Fall through to generic process check
        }
      }

      const safeName = sanitizeProfileName(profileName || externalProfileId || 'default');
      const running = activeGenericProcesses.get(safeName);
      if (running) {
        try {
          process.kill(running.pid, 'SIGTERM');
        } catch {
          // already exited
        }
        activeGenericProcesses.delete(safeName);
        sendJson(res, 200, { stopped: true, profileName: safeName, pid: running.pid });
        return;
      }

      sendJson(res, 200, { stopped: false, message: 'No active container process found for this profile.' });
      return;
    }

    sendJson(res, 404, { error: 'Not found' });
  } catch (err) {
    sendJson(res, 502, { error: err instanceof Error ? err.message : 'Companion error' });
  }
});

server.listen(PORT, BIND_HOST, () => {
  console.log(`[Omni Local Companion v2] Listening on http://${BIND_HOST}:${PORT}`);
  console.log(`[Omni Local Companion v2] Profile storage: ${PROFILE_BASE_DIR}`);
  console.log(`[Omni Local Companion v2] CloakBrowser-Manager target: ${CLOAK_MANAGER_URL}`);
  if (NOVNC_URL) console.log(`[Omni Local Companion v2] noVNC Web Viewer: ${NOVNC_URL}`);
});
