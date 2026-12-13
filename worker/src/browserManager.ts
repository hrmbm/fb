import fs from 'node:fs';
import path from 'node:path';
import { chromium, type BrowserContext, type Page } from 'playwright';
import { config, supabaseAdmin } from './config.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ActiveContextEntry {
  accountId: string;
  context: BrowserContext;
  busy: boolean;
  lastActiveAt: number;
}

const activeContexts = new Map<string, ActiveContextEntry>();

export function assertValidAccountId(accountId: string): string {
  if (!UUID_RE.test(accountId)) {
    throw new Error('ID akun tidak valid.');
  }
  return accountId;
}

export function resolveProfileDir(accountId: string): string {
  const safeId = assertValidAccountId(accountId);
  fs.mkdirSync(config.profileBaseDir, { recursive: true });
  const resolved = path.resolve(config.profileBaseDir, safeId);
  if (!resolved.startsWith(config.profileBaseDir + path.sep)) {
    throw new Error('Path profil browser tidak valid.');
  }
  fs.mkdirSync(resolved, { recursive: true });
  return resolved;
}

export async function getOrLaunchAccountContext(accountId: string): Promise<BrowserContext> {
  const existing = activeContexts.get(accountId);
  if (existing) {
    try {
      // Check if context is still alive
      existing.context.pages();
      existing.lastActiveAt = Date.now();
      return existing.context;
    } catch {
      activeContexts.delete(accountId);
    }
  }

  const profileDir = resolveProfileDir(accountId);
  const hasDisplay = Boolean(process.env.DISPLAY);
  const useHeadless = config.headless || !hasDisplay;

  const context = await chromium.launchPersistentContext(profileDir, {
    headless: useHeadless,
    locale: 'id-ID',
    timezoneId: 'Asia/Jakarta',
    viewport: { width: 1366, height: 860 },
    args: [
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--disable-blink-features=AutomationControlled',
      '--window-size=1366,860',
    ],
  });

  context.on('close', () => {
    activeContexts.delete(accountId);
  });

  activeContexts.set(accountId, {
    accountId,
    context,
    busy: false,
    lastActiveAt: Date.now(),
  });

  return context;
}

export async function closeAccountContext(accountId: string): Promise<void> {
  const entry = activeContexts.get(accountId);
  if (!entry) return;
  activeContexts.delete(accountId);
  try {
    await entry.context.close();
  } catch {
    // Already closed
  }
  if (supabaseAdmin) {
    await supabaseAdmin
      .from('social_accounts')
      .update({ novnc_active: false })
      .eq('id', accountId);
  }
}

export function isAccountContextBusy(accountId: string): boolean {
  return Boolean(activeContexts.get(accountId)?.busy);
}

export async function withAccountLock<T>(
  accountId: string,
  fn: (context: BrowserContext) => Promise<T>
): Promise<T> {
  const context = await getOrLaunchAccountContext(accountId);
  const entry = activeContexts.get(accountId);
  if (entry) {
    if (entry.busy) {
      throw new Error('Browser untuk akun ini sedang menjalankan tugas lain. Tunggu sebentar.');
    }
    entry.busy = true;
    entry.lastActiveAt = Date.now();
  }
  try {
    return await fn(context);
  } finally {
    const latest = activeContexts.get(accountId);
    if (latest) {
      latest.busy = false;
      latest.lastActiveAt = Date.now();
    }
  }
}

export interface FacebookLoginCheck {
  loggedIn: boolean;
  checkpoint: boolean;
  captchaDetected: boolean;
  sessionStatus: 'active' | 'logged_out' | 'checkpoint';
  url: string;
}

export async function inspectFacebookSession(
  context: BrowserContext,
  page: Page
): Promise<FacebookLoginCheck> {
  const url = page.url();
  const cookies = await context.cookies('https://www.facebook.com');
  const hasCUser = cookies.some((c) => c.name === 'c_user' && Boolean(c.value));

  const lowerUrl = url.toLowerCase();
  const isLoginUrl =
    lowerUrl.includes('/login') ||
    lowerUrl.includes('login.php') ||
    lowerUrl.includes('/r.php');
  const isCheckpointUrl =
    lowerUrl.includes('/checkpoint') ||
    lowerUrl.includes('/two_step_verification') ||
    lowerUrl.includes('/recover');

  const domSignals = await page
    .evaluate(() => {
      const bodyText = (document.body?.innerText || '').toLowerCase();
      const hasLoginForm = Boolean(
        document.querySelector('input[name="email"], input[name="pass"], #loginbutton')
      );
      const hasCaptcha = Boolean(
        document.querySelector(
          'iframe[src*="captcha"], iframe[src*="recaptcha"], iframe[src*="arkose"], [data-testid*="captcha"]'
        )
      );
      const hasCheckpointText =
        bodyText.includes('security check') ||
        bodyText.includes('pemeriksaan keamanan') ||
        bodyText.includes('confirm your identity') ||
        bodyText.includes('konfirmasi identitas') ||
        bodyText.includes('account locked') ||
        bodyText.includes('akun dikunci') ||
        bodyText.includes('two-factor') ||
        bodyText.includes('autentikasi dua faktor');

      return { hasLoginForm, hasCaptcha, hasCheckpointText };
    })
    .catch(() => ({ hasLoginForm: false, hasCaptcha: false, hasCheckpointText: false }));

  const checkpoint = isCheckpointUrl || domSignals.hasCheckpointText;
  const captchaDetected = domSignals.hasCaptcha;
  const loggedIn =
    hasCUser && !isLoginUrl && !domSignals.hasLoginForm && !checkpoint && !captchaDetected;

  const sessionStatus: FacebookLoginCheck['sessionStatus'] = checkpoint
    ? 'checkpoint'
    : loggedIn
    ? 'active'
    : 'logged_out';

  return {
    loggedIn,
    checkpoint,
    captchaDetected,
    sessionStatus,
    url,
  };
}

export async function openFacebookLoginBrowser(accountId: string): Promise<FacebookLoginCheck> {
  const context = await getOrLaunchAccountContext(accountId);
  const pages = context.pages();
  const page = pages[0] || (await context.newPage());
  await page.bringToFront();

  const currentUrl = page.url();
  if (!currentUrl.includes('facebook.com')) {
    await page.goto('https://www.facebook.com/', { waitUntil: 'domcontentloaded', timeout: 45000 });
    await page.waitForTimeout(1500);
  }

  const status = await inspectFacebookSession(context, page);
  if (supabaseAdmin) {
    await supabaseAdmin
      .from('social_accounts')
      .update({
        session_status: status.sessionStatus,
        novnc_active: true,
        last_checked_at: new Date().toISOString(),
        ...(status.loggedIn ? { last_manually_verified_at: new Date().toISOString() } : {}),
      })
      .eq('id', accountId);
  }
  return status;
}

export async function verifyFacebookAccountStatus(accountId: string): Promise<FacebookLoginCheck> {
  const context = await getOrLaunchAccountContext(accountId);
  const page = context.pages()[0] || (await context.newPage());
  await page.goto('https://www.facebook.com/marketplace/', {
    waitUntil: 'domcontentloaded',
    timeout: 45000,
  });
  await page.waitForTimeout(1500);

  const status = await inspectFacebookSession(context, page);
  if (supabaseAdmin) {
    await supabaseAdmin
      .from('social_accounts')
      .update({
        session_status: status.sessionStatus,
        last_checked_at: new Date().toISOString(),
        ...(status.loggedIn ? { last_manually_verified_at: new Date().toISOString() } : {}),
      })
      .eq('id', accountId);
  }
  return status;
}

export async function uploadScreenshotProof(
  ownerId: string,
  namePrefix: string,
  page: Page
): Promise<string | null> {
  if (!supabaseAdmin) return null;
  try {
    const buffer = await page.screenshot({ fullPage: false, type: 'jpeg', quality: 82 });
    const filePath = `${ownerId}/${namePrefix}-${Date.now()}.jpg`;
    const { error } = await supabaseAdmin.storage
      .from('listing-proofs')
      .upload(filePath, buffer, { contentType: 'image/jpeg', upsert: true });
    if (error) return null;
    const { data } = supabaseAdmin.storage.from('listing-proofs').getPublicUrl(filePath);
    return data.publicUrl;
  } catch {
    return null;
  }
}

export function getActiveAccountIds(): string[] {
  return Array.from(activeContexts.keys());
}
