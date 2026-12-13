import * as XLSX from 'xlsx';
import type { ProductRow, SocialAccountRow } from '../types/workspace';

export const FB_MARKETPLACE_CATEGORIES = [
  'Elektronik',
  'Barang Rumah Tangga',
  'Alat Kantor',
  'Alat Musik',
  'Pakaian',
  'Hobi',
  'Kendaraan',
  'Peralatan Olahraga',
  'Perlengkapan Renovasi Rumah',
  'Taman & Outdoor',
  'Mainan & Game',
  'Keluarga',
  'Kebutuhan Hewan Peliharaan',
  'Hiburan',
  'Iklan Baris',
  'Barang Gratis',
  'Lainnya',
] as const;

export type ConditionCode = ProductRow['condition'];

export type ImageSourceKind = 'supabase_url' | 'supabase_bucket' | 'google_drive' | 'base64' | 'url';

export interface ParsedImageSource {
  kind: ImageSourceKind;
  raw: string;
  resolvedUrl?: string;
  bucketName?: string;
  bucketPath?: string;
  mimeType?: string;
  base64Data?: string;
}

export interface ParsedBulkRow {
  rowNumber: number;
  sku: string;
  judul: string;
  harga: number;
  kategori: string;
  kondisi: ConditionCode;
  deskripsi: string;
  lokasi: string;
  targetAccountNames: string[];
  matchedAccounts: SocialAccountRow[];
  unmatchedAccountNames: string[];
  scheduledForIso: string;
  jedaMenit: number;
  images: ParsedImageSource[];
  warnings: string[];
  errors: string[];
}

export function normalizeCondition(raw: unknown): ConditionCode {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s || s === 'new' || s === 'baru') return 'new';
  if (s === 'like_new' || s.includes('seperti baru') || s.includes('like new')) return 'like_new';
  if (s === 'used_good' || s.includes('baik') || s.includes('good')) return 'used_good';
  if (s === 'used_fair' || s.includes('cukup') || s.includes('fair')) return 'used_fair';
  return 'new';
}

export function normalizeCategory(raw: unknown): string {
  const val = String(raw ?? '').trim();
  if (!val) return 'Elektronik';
  const lower = val.toLowerCase();
  const exact = FB_MARKETPLACE_CATEGORIES.find((c) => c.toLowerCase() === lower);
  if (exact) return exact;
  if (lower.includes('elektron') || lower.includes('komputer') || lower.includes('laptop') || lower.includes('hp') || lower.includes('handphone')) {
    return 'Elektronik';
  }
  if (lower.includes('furnitur') || lower.includes('rumah') || lower.includes('perabot')) {
    return 'Barang Rumah Tangga';
  }
  if (lower.includes('kantor')) return 'Alat Kantor';
  if (lower.includes('musik')) return 'Alat Musik';
  if (lower.includes('pakaian') || lower.includes('baju') || lower.includes('fashion')) return 'Pakaian';
  if (lower.includes('kendaraan') || lower.includes('motor') || lower.includes('mobil')) return 'Kendaraan';
  if (lower.includes('olahraga')) return 'Peralatan Olahraga';
  if (lower.includes('taman') || lower.includes('outdoor')) return 'Taman & Outdoor';
  if (lower.includes('mainan') || lower.includes('game')) return 'Mainan & Game';
  if (lower.includes('hewan')) return 'Kebutuhan Hewan Peliharaan';
  if (lower.includes('hobi') || lower.includes('kamera')) return 'Hobi';
  return val;
}

export function extractGoogleDriveId(raw: string): string | null {
  const trimmed = raw.trim();
  if (trimmed.startsWith('gdrive:')) {
    const id = trimmed.slice('gdrive:'.length).trim();
    return /^[a-zA-Z0-9_-]{10,}$/.test(id) ? id : null;
  }
  try {
    const u = new URL(trimmed);
    if (!u.hostname.includes('drive.google.com') && !u.hostname.includes('docs.google.com')) {
      return null;
    }
    const fileMatch = u.pathname.match(/\/file\/d\/([a-zA-Z0-9_-]+)/);
    if (fileMatch?.[1]) return fileMatch[1];
    const idParam = u.searchParams.get('id');
    if (idParam) return idParam;
    return null;
  } catch {
    return null;
  }
}

function detectMimeFromRawBase64(b64: string): string {
  const clean = b64.trim();
  if (clean.startsWith('iVBOR')) return 'image/png';
  if (clean.startsWith('/9j/')) return 'image/jpeg';
  if (clean.startsWith('UklGR')) return 'image/webp';
  if (clean.startsWith('R0lGOD')) return 'image/gif';
  return 'image/jpeg';
}

export function resolveImageInput(
  rawInput: string,
  mediaRefMap: Map<string, { mimeType?: string; base64: string }> = new Map()
): ParsedImageSource | null {
  let raw = (rawInput || '').trim();
  if (!raw) return null;

  // 1. Reference to Media_Base64 sheet: ref:<kode_gambar>
  if (raw.toLowerCase().startsWith('ref:')) {
    const key = raw.slice(4).trim().toLowerCase();
    const refEntry = mediaRefMap.get(key);
    if (!refEntry) return null;
    raw = refEntry.base64.startsWith('data:image/')
      ? refEntry.base64
      : `data:${refEntry.mimeType || detectMimeFromRawBase64(refEntry.base64)};base64,${refEntry.base64}`;
  }

  // 2. Data URI Base64
  const dataUriMatch = raw.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,([\s\S]+)$/i);
  if (dataUriMatch) {
    return {
      kind: 'base64',
      raw,
      mimeType: dataUriMatch[1].toLowerCase(),
      base64Data: dataUriMatch[2].replace(/\s+/g, ''),
    };
  }

  // 3. Raw base64 image payload (without data: prefix)
  const compact = raw.replace(/\s+/g, '');
  if (
    compact.length > 64 &&
    !compact.startsWith('http') &&
    !compact.startsWith('supabase://') &&
    !compact.startsWith('bucket:') &&
    /^[A-Za-z0-9+/=]+$/.test(compact) &&
    (compact.startsWith('/9j/') ||
      compact.startsWith('iVBOR') ||
      compact.startsWith('UklGR') ||
      compact.startsWith('R0lGOD'))
  ) {
    return {
      kind: 'base64',
      raw,
      mimeType: detectMimeFromRawBase64(compact),
      base64Data: compact,
    };
  }

  // 4. Supabase Storage shorthand: supabase://bucket/path or bucket:bucket/path or product-images/...
  if (raw.startsWith('supabase://') || raw.startsWith('bucket:')) {
    const stripped = raw.replace(/^(supabase:\/\/|bucket:)/, '').replace(/^\/+/, '');
    const slashIdx = stripped.indexOf('/');
    if (slashIdx > 0) {
      return {
        kind: 'supabase_bucket',
        raw,
        bucketName: stripped.slice(0, slashIdx),
        bucketPath: stripped.slice(slashIdx + 1),
      };
    }
  }
  if (raw.startsWith('product-images/')) {
    return {
      kind: 'supabase_bucket',
      raw,
      bucketName: 'product-images',
      bucketPath: raw.slice('product-images/'.length),
    };
  }

  // 5. Google Drive URL or gdrive:<id>
  const driveId = extractGoogleDriveId(raw);
  if (driveId) {
    return {
      kind: 'google_drive',
      raw,
      resolvedUrl: `https://drive.google.com/uc?export=download&id=${driveId}`,
    };
  }

  // 6. Standard HTTP(S) URL (including Supabase public URL)
  if (/^https?:\/\//i.test(raw)) {
    return {
      kind: raw.includes('.supabase.co/storage/') ? 'supabase_url' : 'url',
      raw,
      resolvedUrl: raw,
    };
  }

  return null;
}

export function base64ToUint8Array(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function parseScheduledDateTime(raw: unknown, nowMs = Date.now()): string {
  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return new Date(nowMs).toISOString();
  }

  if (raw instanceof Date && Number.isFinite(raw.getTime())) {
    return raw.toISOString();
  }

  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 25569) {
    // Excel serial date (days since 1899-12-30 UTC)
    const utcMs = Math.round((raw - 25569) * 86400 * 1000);
    return new Date(utcMs).toISOString();
  }

  const text = String(raw).trim();
  // Support DD/MM/YYYY HH:mm or DD-MM-YYYY HH:mm
  const dmy = text.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]) - 1;
    const year = Number(dmy[3]);
    const hour = Number(dmy[4] || 9);
    const min = Number(dmy[5] || 0);
    const sec = Number(dmy[6] || 0);
    const dt = new Date(year, month, day, hour, min, sec);
    if (Number.isFinite(dt.getTime())) return dt.toISOString();
  }

  // Support YYYY-MM-DD HH:mm
  const normalized = /^\d{4}-\d{2}-\d{2}\s+\d{1,2}:\d{2}/.test(text)
    ? text.replace(/\s+/, 'T')
    : text;
  const parsedMs = Date.parse(normalized);
  if (Number.isFinite(parsedMs)) {
    return new Date(parsedMs).toISOString();
  }

  return new Date(nowMs).toISOString();
}

export function computeHumanStaggerIso(baseIso: string, stepIndex: number, jedaMenit: number): string {
  const baseMs = Date.parse(baseIso) || Date.now();
  if (stepIndex <= 0) return new Date(baseMs).toISOString();
  const gapMin = Math.max(1, jedaMenit || 5);
  // Add +-12..40s human jitter per step so multi-account/multi-product schedules look natural
  const jitterMs = Math.round((Math.random() * 56 - 28) * 1000);
  return new Date(baseMs + stepIndex * gapMin * 60 * 1000 + jitterMs).toISOString();
}

export function parsePriceNumber(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(0, Math.round(raw));
  }
  const cleaned = String(raw ?? '').replace(/[^0-9]/g, '');
  const num = Number(cleaned || 0);
  return Number.isFinite(num) ? Math.max(0, num) : 0;
}

function normalizeHeaderKey(key: string): string {
  return key
    .trim()
    .toLowerCase()
    .replace(/[\s\-./]+/g, '_');
}

function getField(row: Record<string, unknown>, aliases: string[]): unknown {
  for (const alias of aliases) {
    if (alias in row && row[alias] !== undefined && String(row[alias]).trim() !== '') {
      return row[alias];
    }
  }
  return '';
}

export function parseMarketplaceSpreadsheetBuffer(
  buffer: ArrayBuffer,
  accounts: SocialAccountRow[]
): ParsedBulkRow[] {
  const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
  const sheetNames = workbook.SheetNames;
  if (sheetNames.length === 0) {
    throw new Error('File tidak memiliki sheet.');
  }

  // Optional Media_Base64 sheet for long base64 chunks (>32,767 chars)
  const mediaRefMap = new Map<string, { mimeType?: string; base64: string }>();
  const mediaSheetName = sheetNames.find((n) => n.toLowerCase().includes('media'));
  if (mediaSheetName) {
    const mediaRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[mediaSheetName], {
      defval: '',
    });
    for (const rawRow of mediaRows) {
      const normalized: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(rawRow)) {
        normalized[normalizeHeaderKey(k)] = v;
      }
      const code = String(getField(normalized, ['kode_gambar', 'kode', 'id', 'key'])).trim().toLowerCase();
      if (!code) continue;
      const mimeType = String(getField(normalized, ['mime_type', 'mime', 'tipe'])).trim() || undefined;
      const partKeys = Object.keys(normalized)
        .filter((k) => /^part_?\d+$/.test(k) || k === 'base64' || k === 'data')
        .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
      const joined = partKeys.map((k) => String(normalized[k] ?? '').trim()).join('');
      if (joined) {
        mediaRefMap.set(code, { mimeType, base64: joined });
      }
    }
  }

  const productSheetName =
    sheetNames.find((n) => !n.toLowerCase().includes('referensi') && !n.toLowerCase().includes('media')) ||
    sheetNames[0];

  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[productSheetName], {
    defval: '',
  });

  const parsedRows: ParsedBulkRow[] = [];

  rawRows.forEach((rawRow, idx) => {
    const row: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(rawRow)) {
      row[normalizeHeaderKey(k)] = v;
    }

    const judul = String(getField(row, ['judul', 'title', 'nama_produk', 'nama', 'name'])).trim();
    const rawHarga = getField(row, ['harga', 'price']);
    const rawAkun = String(getField(row, ['akun_fb', 'akun', 'account', 'accounts', 'target_akun'])).trim();

    // Skip completely empty trailing rows
    if (!judul && !rawHarga && !rawAkun) return;

    const sku = String(getField(row, ['sku', 'kode_produk'])).trim();
    const harga = parsePriceNumber(rawHarga);
    const kategori = normalizeCategory(getField(row, ['kategori', 'category', 'category_name']));
    const kondisi = normalizeCondition(getField(row, ['kondisi', 'condition']));
    const deskripsi = String(getField(row, ['deskripsi', 'description', 'keterangan'])).trim();
    const lokasi = String(getField(row, ['lokasi', 'location', 'kota'])).trim();
    const jadwalRaw = getField(row, ['jadwal_upload', 'jadwal', 'scheduled_for', 'schedule']);
    const scheduledForIso = parseScheduledDateTime(jadwalRaw);
    const jedaRaw = Number(getField(row, ['jeda_menit', 'jeda', 'delay_minutes', 'interval_menit']) || 5);
    const jedaMenit = Number.isFinite(jedaRaw) && jedaRaw >= 0 ? jedaRaw : 5;

    // Collect images from gambar_1..gambar_10 and/or gambar / images column
    const imageTokens: string[] = [];
    const multiImgCell = String(getField(row, ['gambar', 'images', 'foto', 'image_urls'])).trim();
    if (multiImgCell) {
      for (const token of multiImgCell.split(/[\n|]+/)) {
        if (token.trim()) imageTokens.push(token.trim());
      }
    }
    for (let i = 1; i <= 10; i++) {
      const cell = String(getField(row, [`gambar_${i}`, `foto_${i}`, `image_${i}`, `img_${i}`])).trim();
      if (cell) imageTokens.push(cell);
    }

    const images: ParsedImageSource[] = [];
    const warnings: string[] = [];
    const errors: string[] = [];

    for (const tok of imageTokens) {
      const resolved = resolveImageInput(tok, mediaRefMap);
      if (resolved) {
        images.push(resolved);
      } else {
        warnings.push(`Gambar tidak dikenali: ${tok.slice(0, 48)}`);
      }
    }

    if (!judul) errors.push('Judul produk wajib diisi.');
    if (judul.length > 100) warnings.push('Judul >100 karakter akan dipotong otomatis di Facebook.');
    if (harga <= 0) warnings.push('Harga 0 (gratis).');

    let targetAccountNames: string[] = [];
    let matchedAccounts: SocialAccountRow[] = [];
    const unmatchedAccountNames: string[] = [];

    if (/^(all|semua|\*)$/i.test(rawAkun)) {
      matchedAccounts = [...accounts];
      targetAccountNames = matchedAccounts.map((a) => a.account_name);
    } else if (rawAkun) {
      targetAccountNames = rawAkun
        .split(/[,;\n]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      for (const name of targetAccountNames) {
        const found = accounts.find(
          (a) => a.account_name.trim().toLowerCase() === name.toLowerCase()
        );
        if (found) {
          if (!matchedAccounts.some((m) => m.id === found.id)) {
            matchedAccounts.push(found);
          }
        } else {
          unmatchedAccountNames.push(name);
        }
      }
    } else if (accounts.length === 1) {
      matchedAccounts = [accounts[0]];
      targetAccountNames = [accounts[0].account_name];
    }

    if (unmatchedAccountNames.length > 0) {
      warnings.push(`Akun tidak ditemukan: ${unmatchedAccountNames.join(', ')}`);
    }
    if (matchedAccounts.length === 0) {
      errors.push('Minimal 1 akun_fb valid harus ditentukan.');
    }

    parsedRows.push({
      rowNumber: idx + 2,
      sku,
      judul: judul.slice(0, 100),
      harga,
      kategori,
      kondisi,
      deskripsi,
      lokasi,
      targetAccountNames,
      matchedAccounts,
      unmatchedAccountNames,
      scheduledForIso,
      jedaMenit,
      images,
      warnings,
      errors,
    });
  });

  return parsedRows;
}

export function downloadMarketplaceTemplateXlsx(accounts: SocialAccountRow[]): void {
  const wb = XLSX.utils.book_new();
  const sampleAccount = accounts[0]?.account_name || 'Heesyam';
  const sampleLocation = accounts[0]?.location || 'Sidoarjo';
  const sampleSchedule = new Date(Date.now() + 30 * 60 * 1000)
    .toISOString()
    .slice(0, 16)
    .replace('T', ' ');

  const productRows = [
    {
      sku: 'PRD-001',
      judul: 'Kursi Kerja Ergonomis Mesh Hitam',
      harga: 850000,
      kategori: 'Barang Rumah Tangga',
      kondisi: 'new',
      deskripsi: 'Kondisi baru, sandaran jaring adem, hidrolik lancar, siap kirim area kota.',
      lokasi: sampleLocation,
      akun_fb: sampleAccount,
      jadwal_upload: sampleSchedule,
      jeda_menit: 10,
      gambar_1: 'ref:img_kursi_1',
      gambar_2: 'https://drive.google.com/file/d/FILE_ID_OPSIONAL/view',
      gambar_3: 'supabase://product-images/contoh-foto.jpg',
      gambar_4: '',
      gambar_5: '',
    },
  ];

  const wsProducts = XLSX.utils.json_to_sheet(productRows);
  wsProducts['!cols'] = [
    { wch: 12 },
    { wch: 36 },
    { wch: 12 },
    { wch: 24 },
    { wch: 14 },
    { wch: 44 },
    { wch: 18 },
    { wch: 22 },
    { wch: 20 },
    { wch: 12 },
    { wch: 28 },
    { wch: 28 },
    { wch: 28 },
    { wch: 18 },
    { wch: 18 },
  ];
  XLSX.utils.book_append_sheet(wb, wsProducts, 'Produk');

  const mediaRows = [
    {
      kode_gambar: 'img_kursi_1',
      mime_type: 'image/jpeg',
      part_1: '',
      part_2: '',
      part_3: '',
      part_4: '',
      part_5: '',
    },
  ];
  const wsMedia = XLSX.utils.json_to_sheet(mediaRows);
  wsMedia['!cols'] = [
    { wch: 18 },
    { wch: 16 },
    { wch: 32 },
    { wch: 32 },
    { wch: 32 },
    { wch: 32 },
    { wch: 32 },
  ];
  XLSX.utils.book_append_sheet(wb, wsMedia, 'Media_Base64');

  const maxLen = Math.max(FB_MARKETPLACE_CATEGORIES.length, accounts.length, 4);
  const conditions = ['new', 'like_new', 'used_good', 'used_fair'];
  const refRows = Array.from({ length: maxLen }, (_, idx) => ({
    kategori_fb: FB_MARKETPLACE_CATEGORIES[idx] || '',
    kondisi_valid: conditions[idx] || '',
    akun_fb_terdaftar: accounts[idx]?.account_name || '',
    lokasi_akun: accounts[idx]?.location || '',
  }));
  const wsRef = XLSX.utils.json_to_sheet(refRows);
  wsRef['!cols'] = [{ wch: 28 }, { wch: 16 }, { wch: 24 }, { wch: 20 }];
  XLSX.utils.book_append_sheet(wb, wsRef, 'Referensi');

  XLSX.writeFile(wb, 'template-upload-fb-marketplace.xlsx');
}
