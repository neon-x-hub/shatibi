import fs from 'fs/promises';
import { existsSync, readFileSync } from 'fs';
import path from 'path';
import { ValidationError } from '@/domain/common/errors';
import {
  ShatibiDataHeader,
  StorageMedium,
  StorageVerificationResult,
} from '@/domain/storage/provider';

export type { ShatibiDataHeader, StorageMedium, StorageVerificationResult };

export const DATA_HEADER_FILENAME = 'shatibi.data.json';
export const BOOTSTRAP_PATHS_FILENAME = '.shatibi-paths.json';
export const CURRENT_DATA_SCHEMA_VERSION = 1;
export const SUPPORTED_DATA_SCHEMA_MIN = 1;
export const SUPPORTED_DATA_SCHEMA_MAX = 1;

export function parseAndMigrateDataHeader(
  raw: unknown,
  expectedMedium: StorageMedium
): { header: ShatibiDataHeader | null; error?: string; warning?: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { header: null, error: `ملف التعريف ${DATA_HEADER_FILENAME} غير صالح.` };
  }
  const parsed = raw as Partial<ShatibiDataHeader>;
  if (parsed.app !== 'shatibi') {
    return { header: null, error: `ملف التعريف ${DATA_HEADER_FILENAME} لا يخص تطبيق الشاطبي.` };
  }
  const version = typeof parsed.schemaVersion === 'number' ? parsed.schemaVersion : 1;
  if (version < SUPPORTED_DATA_SCHEMA_MIN || version > SUPPORTED_DATA_SCHEMA_MAX) {
    return {
      header: null,
      error: `إصدار مخطط البيانات غير مدعوم: ${String(parsed.schemaVersion)} (المدعوم: v${SUPPORTED_DATA_SCHEMA_MIN}–v${SUPPORTED_DATA_SCHEMA_MAX}).`,
    };
  }
  if (parsed.storageMedium && parsed.storageMedium !== expectedMedium) {
    return {
      header: null,
      error: `وسيط التخزين في المجلد (${parsed.storageMedium}) لا يطابق المزوّد الحالي (${expectedMedium}).`,
    };
  }
  return {
    header: {
      app: 'shatibi',
      schemaVersion: CURRENT_DATA_SCHEMA_VERSION,
      storageMedium: parsed.storageMedium ?? expectedMedium,
      createdAt: typeof parsed.createdAt === 'number' ? parsed.createdAt : Date.now(),
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : Date.now(),
    },
  };
}

export const SEGMON_COLLECTION_NAMES = [
  'decks',
  'cards',
  'reviews',
  'mushafs',
  'mushaf_bookmarks',
  'tags',
  'settings',
] as const;

export interface BootstrapPathsConfig {
  version: 1;
  baseDataFolder: string;
  storageMedium: StorageMedium;
  updatedAt: number;
}

export interface StorageMediumVerifier {
  readonly medium: StorageMedium;
  verifyDirectory(dataRoot: string): Promise<StorageVerificationResult>;
  initializeDirectory(dataRoot: string): Promise<ShatibiDataHeader>;
}

export function getDefaultDataRoot(): string {
  return path.join(process.cwd(), 'data');
}

export function getBootstrapConfigPath(): string {
  return path.join(process.cwd(), BOOTSTRAP_PATHS_FILENAME);
}

export function isDataRootEnvOverridden(): boolean {
  return Boolean(process.env.SHATIBI_DATA_DIR && process.env.SHATIBI_DATA_DIR.trim() !== '');
}

/**
 * Synchronously resolves the configured base data folder from SHATIBI_DATA_DIR
 * or `.shatibi-paths.json`, falling back to `<cwd>/data`.
 */
export function resolveConfiguredDataRoot(): string {
  const envDir = process.env.SHATIBI_DATA_DIR?.trim();
  if (envDir) {
    return path.resolve(envDir);
  }

  const cfgPath = getBootstrapConfigPath();
  if (existsSync(cfgPath)) {
    try {
      const raw = readFileSync(cfgPath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<BootstrapPathsConfig>;
      if (typeof parsed.baseDataFolder === 'string' && parsed.baseDataFolder.trim() !== '') {
        return path.resolve(parsed.baseDataFolder.trim());
      }
    } catch {
      // Fall back to default data root if bootstrap file is unreadable
    }
  }

  return getDefaultDataRoot();
}

export function resolveConfiguredStorageMedium(): StorageMedium {
  const envMedium = process.env.SHATIBI_STORAGE_MEDIUM?.trim();
  if (envMedium) {
    return envMedium;
  }

  const cfgPath = getBootstrapConfigPath();
  if (existsSync(cfgPath)) {
    try {
      const raw = readFileSync(cfgPath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<BootstrapPathsConfig>;
      if (typeof parsed.storageMedium === 'string' && parsed.storageMedium.trim() !== '') {
        return parsed.storageMedium.trim();
      }
    } catch {
      // Fall back to default storage medium
    }
  }

  return 'segmon';
}

export async function writeBootstrapDataRootConfig(
  baseDataFolder: string,
  storageMedium: StorageMedium = 'segmon'
): Promise<BootstrapPathsConfig> {
  const resolved = path.resolve(baseDataFolder.trim());
  const payload: BootstrapPathsConfig = {
    version: 1,
    baseDataFolder: resolved,
    storageMedium,
    updatedAt: Date.now(),
  };
  const cfgPath = getBootstrapConfigPath();
  const tmpPath = `${cfgPath}.${process.pid}.${Date.now()}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(payload, null, 2), 'utf8');
  await fs.rename(tmpPath, cfgPath);
  return payload;
}

/**
 * Resolves a bundled static asset under `<dataRoot>/static/...`, falling back to
 * `<cwd>/data/static/...` so custom data directories do not need to duplicate static catalogs.
 */
export async function resolveStaticAssetPath(
  dataRoot: string,
  ...segments: string[]
): Promise<string> {
  const candidate = path.join(dataRoot, 'static', ...segments);
  try {
    await fs.access(candidate);
    return candidate;
  } catch {
    return path.join(process.cwd(), 'data', 'static', ...segments);
  }
}

async function checkDirWritable(dirPath: string): Promise<boolean> {
  const testFile = path.join(dirPath, `.shatibi-write-test-${process.pid}-${Date.now()}.tmp`);
  try {
    await fs.writeFile(testFile, 'ok', 'utf8');
    await fs.unlink(testFile).catch(() => undefined);
    return true;
  } catch {
    return false;
  }
}

async function findNearestExistingDir(targetPath: string): Promise<string | null> {
  let current = path.resolve(targetPath);
  while (true) {
    try {
      const st = await fs.stat(current);
      if (st.isDirectory()) return current;
      return null;
    } catch {
      const parent = path.dirname(current);
      if (parent === current) return null;
      current = parent;
    }
  }
}

export class SegmonStorageVerifier implements StorageMediumVerifier {
  readonly medium: StorageMedium = 'segmon';

  async verifyDirectory(dataRoot: string): Promise<StorageVerificationResult> {
    const targetPath = path.resolve(dataRoot);
    const warnings: string[] = [];
    const errors: string[] = [];
    const collectionsChecked: string[] = [];
    const recordCounts: Record<string, number> = {};
    let directoryExists = false;
    let writable = false;
    let header: ShatibiDataHeader | null = null;
    let mushafFoldersCount = 0;

    try {
      const st = await fs.stat(targetPath);
      if (!st.isDirectory()) {
        errors.push('المسار المحدّد يشير إلى ملف وليس مجلداً.');
        return {
          ok: false,
          targetPath,
          storageMedium: this.medium,
          directoryExists: false,
          writable: false,
          header: null,
          hasExistingData: false,
          collectionsChecked,
          recordCounts,
          mushafFoldersCount,
          warnings,
          errors,
        };
      }
      directoryExists = true;
      writable = await checkDirWritable(targetPath);
      if (!writable) {
        errors.push('المجلد المحدّد غير قابل للكتابة.');
      }
    } catch {
      directoryExists = false;
      const ancestor = await findNearestExistingDir(targetPath);
      if (ancestor) {
        writable = await checkDirWritable(ancestor);
      }
      if (!writable) {
        errors.push('لا يمكن إنشاء المجلد المحدّد أو الكتابة في مساره.');
      } else {
        warnings.push('المجلد غير موجود حالياً؛ سيتم إنشاؤه عند التهيئة أو النقل.');
      }
    }

    if (directoryExists) {
      // 1. Check shatibi.data.json header declaration if present
      const headerPath = path.join(targetPath, DATA_HEADER_FILENAME);
      try {
        const rawHeader = await fs.readFile(headerPath, 'utf8');
        const migrated = parseAndMigrateDataHeader(JSON.parse(rawHeader), this.medium);
        if (migrated.error) {
          errors.push(migrated.error);
        } else if (migrated.header) {
          header = migrated.header;
          if (migrated.warning) warnings.push(migrated.warning);
        }
      } catch (err) {
        const code = (err as NodeJS.ErrnoException)?.code;
        if (code !== 'ENOENT') {
          errors.push(`تعذّرت قراءة ملف التعريف ${DATA_HEADER_FILENAME} أو تحليله كـ JSON صالح.`);
        }
      }

      // 2. Verify Segmon db/ collections and segment JSON files
      const dbDir = path.join(targetPath, 'db');
      let dbExists = false;
      try {
        const dbStat = await fs.stat(dbDir);
        if (!dbStat.isDirectory()) {
          errors.push('المسار db داخل المجلد المحدّد ليس مجلداً.');
        } else {
          dbExists = true;
        }
      } catch {
        dbExists = false;
      }

      if (dbExists) {
        for (const col of SEGMON_COLLECTION_NAMES) {
          collectionsChecked.push(col);
          recordCounts[col] = 0;
          const colDir = path.join(dbDir, col);
          let entries;
          try {
            entries = await fs.readdir(colDir, { withFileTypes: true });
          } catch (err) {
            if ((err as NodeJS.ErrnoException)?.code === 'ENOENT') continue;
            errors.push(`تعذّر الوصول إلى مجموعة قاعدة البيانات "${col}".`);
            continue;
          }

          for (const item of entries) {
            if (!item.isFile()) continue;
            if (!item.name.startsWith('segment_') || !item.name.endsWith('.json')) continue;
            const segPath = path.join(colDir, item.name);
            try {
              const rawSeg = await fs.readFile(segPath, 'utf8');
              const parsedSeg = JSON.parse(rawSeg) as unknown;
              if (!parsedSeg || typeof parsedSeg !== 'object' || Array.isArray(parsedSeg)) {
                errors.push(`بنية ملف الشريحة غير صالحة: db/${col}/${item.name}`);
              } else {
                recordCounts[col] += Object.keys(parsedSeg as Record<string, unknown>).length;
              }
            } catch {
              errors.push(`ملف قاعدة البيانات تالف أو غير صالح: db/${col}/${item.name}`);
            }
          }
        }
      }

      // 3. Check mushafs/ directory
      const mushafsDir = path.join(targetPath, 'mushafs');
      try {
        const items = await fs.readdir(mushafsDir, { withFileTypes: true });
        mushafFoldersCount = items.filter((it) => it.isDirectory()).length;
      } catch {
        mushafFoldersCount = 0;
      }

      if (!header && (dbExists || mushafFoldersCount > 0)) {
        warnings.push(
          `توجد بيانات قائمة دون ملف التعريف ${DATA_HEADER_FILENAME}؛ سيتم إنشاؤه تلقائياً عند الاعتماد.`
        );
      }
    }

    const totalRecords = Object.values(recordCounts).reduce((acc, n) => acc + n, 0);
    const hasExistingData = totalRecords > 0 || mushafFoldersCount > 0 || header !== null;

    return {
      ok: errors.length === 0,
      targetPath,
      storageMedium: this.medium,
      directoryExists,
      writable,
      header,
      hasExistingData,
      collectionsChecked,
      recordCounts,
      mushafFoldersCount,
      warnings,
      errors,
    };
  }

  async initializeDirectory(dataRoot: string): Promise<ShatibiDataHeader> {
    const targetPath = path.resolve(dataRoot);
    await fs.mkdir(targetPath, { recursive: true });
    await fs.mkdir(path.join(targetPath, 'db'), { recursive: true });
    await fs.mkdir(path.join(targetPath, 'mushafs'), { recursive: true });

    for (const col of SEGMON_COLLECTION_NAMES) {
      await fs.mkdir(path.join(targetPath, 'db', col), { recursive: true });
    }

    const headerPath = path.join(targetPath, DATA_HEADER_FILENAME);
    const now = Date.now();
    let createdAt = now;
    try {
      const existing = JSON.parse(await fs.readFile(headerPath, 'utf8')) as Partial<ShatibiDataHeader>;
      if (typeof existing.createdAt === 'number') {
        createdAt = existing.createdAt;
      }
    } catch {
      // Fresh header
    }

    const header: ShatibiDataHeader = {
      app: 'shatibi',
      schemaVersion: 1,
      storageMedium: this.medium,
      createdAt,
      updatedAt: now,
    };

    const tmpPath = `${headerPath}.${process.pid}.${now}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(header, null, 2), 'utf8');
    await fs.rename(tmpPath, headerPath);
    return header;
  }
}

export function getStorageVerifier(medium: StorageMedium = 'segmon'): StorageMediumVerifier {
  switch (medium) {
    case 'segmon':
      return new SegmonStorageVerifier();
    default:
      throw new ValidationError(
        'UNSUPPORTED_STORAGE_MEDIUM',
        `وسيط التخزين غير مدعوم: ${String(medium)}`
      );
  }
}

export function isSubpathOrSame(parentDir: string, childDir: string): boolean {
  const rel = path.relative(path.resolve(parentDir), path.resolve(childDir));
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}
