import { ValidationError } from '@/domain/common/errors';
import {
  CanonicalMushafPageMask,
  RawMushafPageMask,
} from '@/domain/quran/mask-schema';
import {
  MushafReleaseInfo,
  MushafZipManifest,
  RemotePagePointer,
} from '@/domain/quran/mushaf-manifest';
import { AyahNumberingScheme, QiraahRiwayah } from '@/domain/quran/types';

export interface ParsedSchemaVersion {
  raw: string;
  major: number;
  minor: number;
}

export const CURRENT_MUSHAF_MANIFEST_SCHEMA_VERSION = '1.0';
export const SUPPORTED_MUSHAF_MANIFEST_MAJOR_MIN = 1;
export const SUPPORTED_MUSHAF_MANIFEST_MAJOR_MAX = 1;

export const SUPPORTED_MASK_MAJOR_MIN = 1;
export const SUPPORTED_MASK_MAJOR_MAX = 1;

export function parseSchemaVersion(
  raw: unknown,
  defaultVersion = CURRENT_MUSHAF_MANIFEST_SCHEMA_VERSION
): ParsedSchemaVersion {
  const str =
    typeof raw === 'string' && raw.trim().length > 0
      ? raw.trim()
      : typeof raw === 'number' && Number.isFinite(raw)
      ? String(raw)
      : defaultVersion;

  const match = /^v?(\d+)(?:\.(\d+))?(?:\.\d+)?(?:[-+].*)?$/i.exec(str);
  if (!match) {
    throw new ValidationError(
      'INVALID_SCHEMA_VERSION',
      `صيغة رقم إصدار المخطط غير صالحة: "${str}".`
    );
  }

  return {
    raw: str,
    major: Number(match[1]),
    minor: match[2] !== undefined ? Number(match[2]) : 0,
  };
}

export function assertSupportedSchemaMajor(
  artifactLabel: string,
  rawVersion: unknown,
  minMajor: number,
  maxMajor: number,
  defaultVersion = '1.0'
): ParsedSchemaVersion {
  const parsed = parseSchemaVersion(rawVersion, defaultVersion);
  if (parsed.major < minMajor || parsed.major > maxMajor) {
    throw new ValidationError(
      'UNSUPPORTED_SCHEMA_VERSION',
      `إصدار مخطط ${artifactLabel} (${parsed.raw}) غير مدعوم في هذا الإصدار (المدعوم: v${minMajor}.x – v${maxMajor}.x). يرجى تحديث التطبيق.`
    );
  }
  return parsed;
}

function normalizeReleaseInfo(obj: Record<string, unknown>): MushafReleaseInfo | undefined {
  const rawRelease = obj.release;
  if (rawRelease && typeof rawRelease === 'object' && !Array.isArray(rawRelease)) {
    const rel = rawRelease as Record<string, unknown>;
    const url = typeof rel.url === 'string' ? rel.url.trim() : '';
    const size = typeof rel.size === 'number' && Number.isFinite(rel.size) ? Math.max(0, Math.round(rel.size)) : 0;
    if (url && /^https?:\/\//i.test(url)) {
      return { url, size };
    }
  }

  // Backward-compatible migration from legacy `releaseZipUrl` / `releaseZipSize`
  const legacyUrl = typeof obj.releaseZipUrl === 'string' ? obj.releaseZipUrl.trim() : '';
  if (legacyUrl && /^https?:\/\//i.test(legacyUrl)) {
    const legacySize =
      typeof obj.releaseZipSize === 'number' && Number.isFinite(obj.releaseZipSize)
        ? Math.max(0, Math.round(obj.releaseZipSize))
        : typeof obj.releaseSize === 'number' && Number.isFinite(obj.releaseSize)
        ? Math.max(0, Math.round(obj.releaseSize))
        : 0;
    return { url: legacyUrl, size: legacySize };
  }

  return undefined;
}

/**
 * Normalizes and migrates `metadata.json` across schema 1.x versions
 * (e.g. legacy `releaseZipUrl` -> `release: { url, size }`, default fields,
 * and forward-compatible minor versions like `1.1`, `1.2`).
 */
export function migrateMushafManifest(raw: unknown): MushafZipManifest {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ValidationError('INVALID_MANIFEST_JSON', 'ملف metadata.json لا يحتوي على كائن JSON صالح.');
  }

  const obj = raw as Record<string, unknown>;
  const parsedVersion = assertSupportedSchemaMajor(
    'حزمة المصحف',
    obj.schemaVersion,
    SUPPORTED_MUSHAF_MANIFEST_MAJOR_MIN,
    SUPPORTED_MUSHAF_MANIFEST_MAJOR_MAX,
    CURRENT_MUSHAF_MANIFEST_SCHEMA_VERSION
  );

  const dimsObj =
    obj.defaultDimensions && typeof obj.defaultDimensions === 'object'
      ? (obj.defaultDimensions as Record<string, unknown>)
      : {};
  const width =
    typeof dimsObj.width === 'number' && dimsObj.width > 0 ? dimsObj.width : 1380;
  const height =
    typeof dimsObj.height === 'number' && dimsObj.height > 0 ? dimsObj.height : 2200;

  const pagesDelivery =
    obj.pagesDelivery === 'local' || obj.pagesDelivery === 'remote'
      ? obj.pagesDelivery
      : typeof obj.pagesDelivery === 'string'
      ? (obj.pagesDelivery as MushafZipManifest['pagesDelivery'])
      : 'remote';

  const spreadParity =
    obj.spreadParity === 'page1_solo_left_then_even_right'
      ? 'page1_solo_left_then_even_right'
      : 'odd_right_even_left';

  const release = normalizeReleaseInfo(obj);

  return {
    schemaVersion: `${parsedVersion.major}.${parsedVersion.minor}`,
    slug: typeof obj.slug === 'string' ? obj.slug.trim() : '',
    title: typeof obj.title === 'string' ? obj.title : '',
    ...(typeof obj.titleEn === 'string' ? { titleEn: obj.titleEn } : {}),
    ...(typeof obj.description === 'string' ? { description: obj.description } : {}),
    ...(obj.attribution && typeof obj.attribution === 'object'
      ? { attribution: obj.attribution as MushafZipManifest['attribution'] }
      : {}),
    riwayah: (typeof obj.riwayah === 'string' ? obj.riwayah : '') as QiraahRiwayah,
    numberingScheme: (typeof obj.numberingScheme === 'string'
      ? obj.numberingScheme
      : '') as AyahNumberingScheme,
    pageCount: typeof obj.pageCount === 'number' ? obj.pageCount : Number(obj.pageCount),
    standardLinesPerPage:
      typeof obj.standardLinesPerPage === 'number' && obj.standardLinesPerPage > 0
        ? obj.standardLinesPerPage
        : 15,
    defaultDimensions: { width, height },
    pagesDelivery,
    ...(release ? { release } : {}),
    spreadParity,
    isPageAyahAligned: obj.isPageAyahAligned !== false,
  };
}

/**
 * Normalizes `pages/*.json` remote pointers across 1.x schema revisions.
 */
export function migrateRemotePagePointer(raw: unknown, key = ''): RemotePagePointer {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ValidationError('INVALID_REMOTE_PAGE_POINTER', `ملف JSON غير صالح: ${key}`);
  }
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== undefined || obj.schema_version !== undefined) {
    assertSupportedSchemaMajor(
      `مؤشر الصفحة (${key})`,
      obj.schemaVersion ?? obj.schema_version,
      1,
      1
    );
  }

  return {
    url: typeof obj.url === 'string' ? obj.url.trim() : '',
    ...(typeof obj.fallbackUrl === 'string' && obj.fallbackUrl.trim()
      ? { fallbackUrl: obj.fallbackUrl.trim() }
      : {}),
    ...(typeof obj.width === 'number' ? { width: obj.width } : {}),
    ...(typeof obj.height === 'number' ? { height: obj.height } : {}),
    ...(typeof obj.sha256 === 'string' && obj.sha256.trim()
      ? { sha256: obj.sha256.trim().toLowerCase() }
      : {}),
  };
}

/**
 * Normalizes raw SVG mask JSON before validation, tolerating omitted optional
 * arrays in older masks and additive fields in newer 1.x minor versions.
 */
export function migrateRawPageMask(raw: unknown, key = ''): RawMushafPageMask {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new ValidationError('INVALID_MASK_JSON', `ملف القناع غير صالح: ${key}`);
  }
  const obj = raw as Record<string, unknown>;
  if (obj.schemaVersion !== undefined || obj.schema_version !== undefined) {
    assertSupportedSchemaMajor(
      `قناع الصفحة (${key})`,
      obj.schemaVersion ?? obj.schema_version,
      SUPPORTED_MASK_MAJOR_MIN,
      SUPPORTED_MASK_MAJOR_MAX
    );
  }

  const headers = Array.isArray(obj.headers) ? obj.headers : [];
  const ayahs = Array.isArray(obj.ayahs) ? obj.ayahs : [];
  const basmalas = Array.isArray(obj.basmalas) ? obj.basmalas : undefined;
  const thumunMarkers = Array.isArray(obj.thumun_markers) ? obj.thumun_markers : undefined;

  return {
    ...(obj as unknown as RawMushafPageMask),
    headers,
    headers_count: typeof obj.headers_count === 'number' ? obj.headers_count : headers.length,
    ayahs,
    ayahs_count: typeof obj.ayahs_count === 'number' ? obj.ayahs_count : ayahs.length,
    ...(basmalas ? { basmalas } : {}),
    ...(thumunMarkers ? { thumun_markers: thumunMarkers } : {}),
  };
}

/**
 * Read-time normalizer for persisted canonical masks stored on disk.
 */
export function migrateCanonicalPageMask(raw: unknown): CanonicalMushafPageMask {
  const base = migrateRawPageMask(raw) as unknown as CanonicalMushafPageMask;
  return {
    ...base,
    canonical_page_number:
      typeof base.canonical_page_number === 'number'
        ? base.canonical_page_number
        : base.page_number,
    ayahs: Array.isArray(base.ayahs) ? base.ayahs : [],
  };
}
