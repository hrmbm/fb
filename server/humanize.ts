import type { Locator, Page } from 'playwright';

export function randomBetween(min: number, max: number): number {
  if (max <= min) return min;
  return min + Math.random() * (max - min);
}

/**
 * Triangular-like distribution clustered naturally around the midpoint
 * instead of flat uniform bot timings.
 */
export function humanBetween(min: number, max: number): number {
  if (max <= min) return min;
  const r = (Math.random() + Math.random()) / 2;
  return Math.round(min + r * (max - min));
}

export async function humanPause(page: Page, minMs: number, maxMs: number): Promise<void> {
  const delay = humanBetween(minMs, maxMs);
  await page.waitForTimeout(delay);
}

export async function humanSleep(minMs: number, maxMs: number): Promise<void> {
  const delay = humanBetween(minMs, maxMs);
  await new Promise((resolve) => setTimeout(resolve, delay));
}

export async function humanScroll(
  page: Page,
  totalDeltaY = humanBetween(180, 480)
): Promise<void> {
  const steps = humanBetween(3, 6);
  const perStep = totalDeltaY / steps;
  for (let i = 0; i < steps; i++) {
    const stepDelta = perStep * randomBetween(0.75, 1.25);
    await page.mouse.wheel(0, stepDelta).catch(() => {});
    await humanPause(page, 60, 170);
  }
}

export async function humanClickLocator(page: Page, locator: Locator): Promise<boolean> {
  try {
    await locator.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => {});
    await humanPause(page, 120, 320);

    const box = await locator.boundingBox({ timeout: 4000 }).catch(() => null);
    if (!box || box.width < 2 || box.height < 2) {
      await locator.click({ timeout: 4000 });
      return true;
    }

    const targetX = box.x + box.width * randomBetween(0.28, 0.72);
    const targetY = box.y + box.height * randomBetween(0.3, 0.7);
    const steps = humanBetween(8, 18);

    await page.mouse.move(targetX, targetY, { steps });
    await humanPause(page, 50, 140);
    await page.mouse.down({ button: 'left' });
    await humanPause(page, 45, 115);
    await page.mouse.up({ button: 'left' });
    return true;
  } catch {
    return false;
  }
}

export async function humanTypeLocator(
  page: Page,
  locator: Locator,
  value: string,
  options: { clearFirst?: boolean } = {}
): Promise<boolean> {
  try {
    const clicked = await humanClickLocator(page, locator);
    if (!clicked) return false;
    await humanPause(page, 140, 340);

    if (options.clearFirst !== false) {
      await page.keyboard.press('ControlOrMeta+a').catch(() => {});
      await humanPause(page, 60, 140);
      await page.keyboard.press('Backspace').catch(() => {});
      await humanPause(page, 90, 220);
    }

    const text = value || '';
    if (!text) return true;

    // Short/medium fields (title, price, location, chat): keystroke-by-keystroke with human jitter
    if (text.length <= 120) {
      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        await page.keyboard.type(ch, { delay: 0 });
        if (ch === ' ' || ch === ',' || ch === '.') {
          await humanPause(page, 85, 220);
        } else {
          await humanPause(page, 38, 135);
        }
      }
      return true;
    }

    // Long descriptions: type in natural phrase chunks with slight reading pauses
    const chunks = text.match(/[\s\S]{1,42}/g) || [text];
    for (const chunk of chunks) {
      if (chunk.length <= 18) {
        for (const ch of chunk) {
          await page.keyboard.type(ch, { delay: 0 });
          await humanPause(page, 28, 95);
        }
      } else {
        await page.keyboard.insertText(chunk);
      }
      await humanPause(page, 130, 360);
    }
    return true;
  } catch {
    return false;
  }
}

export const STEALTH_INIT_SCRIPT = `
  try {
    Object.defineProperty(navigator, 'webdriver', { get: () => undefined });
    Object.defineProperty(navigator, 'languages', { get: () => ['id-ID', 'id', 'en-US', 'en'] });
    if (!window.chrome) {
      window.chrome = { runtime: {} };
    }
  } catch {}
`;

export const DEFAULT_DESKTOP_USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
