import fs from 'fs/promises';
import path from 'path';

export interface MushafDiskCacheEntry {
  key: string;
  relativePath: string;
  contentType: string;
  sizeBytes: number;
  lastAccessedAt: number;
}

export interface MushafDiskCacheStats {
  itemCount: number;
  totalSizeBytes: number;
}

interface DiskCacheIndexFile {
  version: 1;
  entries: MushafDiskCacheEntry[];
}

function inferContentTypeFromExt(ext: string): string {
  switch (ext.toLowerCase()) {
    case '.svg':
      return 'image/svg+xml';
    case '.png':
      return 'image/png';
    case '.webp':
      return 'image/webp';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    default:
      return 'application/octet-stream';
  }
}

function isSafeRelativePath(relPath: string): boolean {
  if (!relPath || relPath.startsWith('/') || relPath.startsWith('\\')) return false;
  const parts = relPath.replace(/\\/g, '/').split('/');
  return parts.every((p) => p !== '' && p !== '.' && p !== '..');
}

/**
 * Bounded LRU disk cache for remotely hosted Mushaf page images.
 * Caches pages on request and evicts the oldest entries whenever total disk usage
 * exceeds the configured threshold.
 */
export class MushafPageDiskCache {
  private readonly cacheDir: string;
  private readonly indexPath: string;
  private readonly entries = new Map<string, MushafDiskCacheEntry>();
  private totalSizeBytes = 0;
  private loaded = false;
  private lastTimestamp = 0;
  private mutex: Promise<void> = Promise.resolve();

  constructor(dataRoot: string = path.join(process.cwd(), 'data')) {
    this.cacheDir = path.join(dataRoot, 'cache', 'mushaf-pages');
    this.indexPath = path.join(this.cacheDir, 'index.json');
  }

  private withLock<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.mutex.then(fn, fn);
    this.mutex = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  private nextTimestamp(): number {
    const now = Date.now();
    this.lastTimestamp = now > this.lastTimestamp ? now : this.lastTimestamp + 1;
    return this.lastTimestamp;
  }

  private async ensureLoaded(): Promise<void> {
    if (this.loaded) return;
    await fs.mkdir(this.cacheDir, { recursive: true });

    try {
      const raw = await fs.readFile(this.indexPath, 'utf8');
      const parsed = JSON.parse(raw) as DiskCacheIndexFile;
      if (parsed && Array.isArray(parsed.entries)) {
        const sorted = [...parsed.entries].sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);
        for (const entry of sorted) {
          if (!entry.key || !isSafeRelativePath(entry.relativePath)) continue;
          const absPath = path.join(this.cacheDir, entry.relativePath);
          try {
            const st = await fs.stat(absPath);
            if (!st.isFile()) continue;
            const sizeBytes = st.size;
            this.entries.set(entry.key, {
              ...entry,
              sizeBytes,
            });
            this.totalSizeBytes += sizeBytes;
            if (entry.lastAccessedAt > this.lastTimestamp) {
              this.lastTimestamp = entry.lastAccessedAt;
            }
          } catch {
            // File missing on disk; omit from index
          }
        }
        this.loaded = true;
        return;
      }
    } catch {
      // Fall back to scanning cache directory
    }

    await this.rebuildFromDisk();
    this.loaded = true;
  }

  private async rebuildFromDisk(): Promise<void> {
    const discovered: MushafDiskCacheEntry[] = [];
    const walk = async (dir: string, relPrefix: string) => {
      let items;
      try {
        items = await fs.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const item of items) {
        const rel = relPrefix ? path.posix.join(relPrefix, item.name) : item.name;
        const abs = path.join(dir, item.name);
        if (item.isDirectory()) {
          await walk(abs, rel);
        } else if (item.isFile()) {
          if (rel === 'index.json' || item.name.endsWith('.tmp')) continue;
          const st = await fs.stat(abs);
          const ext = path.posix.extname(item.name);
          const base = path.posix.basename(item.name, ext);
          const pageNum = Number(base);
          const slug = relPrefix || 'default';
          const key = Number.isInteger(pageNum) && pageNum > 0 ? `${slug}:${pageNum}` : rel;
          discovered.push({
            key,
            relativePath: rel,
            contentType: inferContentTypeFromExt(ext),
            sizeBytes: st.size,
            lastAccessedAt: Math.round(st.mtimeMs),
          });
        }
      }
    };

    await walk(this.cacheDir, '');
    discovered.sort((a, b) => a.lastAccessedAt - b.lastAccessedAt);
    this.entries.clear();
    this.totalSizeBytes = 0;
    for (const entry of discovered) {
      this.entries.set(entry.key, entry);
      this.totalSizeBytes += entry.sizeBytes;
      if (entry.lastAccessedAt > this.lastTimestamp) {
        this.lastTimestamp = entry.lastAccessedAt;
      }
    }
    await this.persistIndex();
  }

  private async persistIndex(): Promise<void> {
    const payload: DiskCacheIndexFile = {
      version: 1,
      entries: Array.from(this.entries.values()),
    };
    const tmpPath = `${this.indexPath}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmpPath, JSON.stringify(payload), 'utf8');
    await fs.rename(tmpPath, this.indexPath);
  }

  private async evictUntilWithinLimit(
    maxSizeBytes: number,
    protectedKey?: string
  ): Promise<number> {
    let evicted = 0;
    while (this.totalSizeBytes > maxSizeBytes && this.entries.size > 0) {
      let victim: MushafDiskCacheEntry | undefined;
      for (const entry of this.entries.values()) {
        if (entry.key !== protectedKey) {
          victim = entry;
          break;
        }
      }
      if (!victim) break;

      this.entries.delete(victim.key);
      this.totalSizeBytes = Math.max(0, this.totalSizeBytes - victim.sizeBytes);
      const absPath = path.join(this.cacheDir, victim.relativePath);
      await fs.unlink(absPath).catch(() => undefined);
      evicted += 1;
    }
    return evicted;
  }

  async get(key: string): Promise<{ bytes: Uint8Array; contentType: string } | null> {
    return this.withLock(async () => {
      await this.ensureLoaded();
      const entry = this.entries.get(key);
      if (!entry) return null;

      const absPath = path.join(this.cacheDir, entry.relativePath);
      try {
        const buf = await fs.readFile(absPath);
        const updated: MushafDiskCacheEntry = {
          ...entry,
          sizeBytes: buf.byteLength,
          lastAccessedAt: this.nextTimestamp(),
        };
        // Move to MRU end
        this.entries.delete(key);
        this.entries.set(key, updated);
        await this.persistIndex();
        return { bytes: new Uint8Array(buf), contentType: entry.contentType };
      } catch {
        this.entries.delete(key);
        this.totalSizeBytes = Math.max(0, this.totalSizeBytes - entry.sizeBytes);
        await this.persistIndex();
        return null;
      }
    });
  }

  async put(
    key: string,
    relativePath: string,
    contentType: string,
    bytes: Uint8Array,
    maxSizeBytes: number
  ): Promise<boolean> {
    if (!isSafeRelativePath(relativePath)) {
      throw new Error(`Unsafe cache relative path: ${relativePath}`);
    }

    return this.withLock(async () => {
      await this.ensureLoaded();

      if (maxSizeBytes <= 0 || bytes.byteLength > maxSizeBytes) {
        const existing = this.entries.get(key);
        if (existing) {
          this.entries.delete(key);
          this.totalSizeBytes = Math.max(0, this.totalSizeBytes - existing.sizeBytes);
          await fs.unlink(path.join(this.cacheDir, existing.relativePath)).catch(() => undefined);
          await this.persistIndex();
        }
        return false;
      }

      const targetPath = path.join(this.cacheDir, relativePath);
      await fs.mkdir(path.dirname(targetPath), { recursive: true });
      const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;
      await fs.writeFile(tmpPath, bytes);
      await fs.rename(tmpPath, targetPath);

      const existing = this.entries.get(key);
      if (existing) {
        this.totalSizeBytes = Math.max(0, this.totalSizeBytes - existing.sizeBytes);
        if (existing.relativePath !== relativePath) {
          await fs.unlink(path.join(this.cacheDir, existing.relativePath)).catch(() => undefined);
        }
        this.entries.delete(key);
      }

      const entry: MushafDiskCacheEntry = {
        key,
        relativePath,
        contentType,
        sizeBytes: bytes.byteLength,
        lastAccessedAt: this.nextTimestamp(),
      };
      this.entries.set(key, entry);
      this.totalSizeBytes += entry.sizeBytes;

      await this.evictUntilWithinLimit(maxSizeBytes, key);
      await this.persistIndex();
      return true;
    });
  }

  async enforceLimit(maxSizeBytes: number): Promise<MushafDiskCacheStats & { evictedCount: number }> {
    return this.withLock(async () => {
      await this.ensureLoaded();
      const evictedCount = await this.evictUntilWithinLimit(Math.max(0, maxSizeBytes));
      if (evictedCount > 0) {
        await this.persistIndex();
      }
      return {
        evictedCount,
        itemCount: this.entries.size,
        totalSizeBytes: this.totalSizeBytes,
      };
    });
  }

  async getStats(): Promise<MushafDiskCacheStats> {
    return this.withLock(async () => {
      await this.ensureLoaded();
      return {
        itemCount: this.entries.size,
        totalSizeBytes: this.totalSizeBytes,
      };
    });
  }

  async deleteByPrefix(slugPrefix: string): Promise<number> {
    const prefix = `${slugPrefix}:`;
    return this.withLock(async () => {
      await this.ensureLoaded();
      const matchingKeys: string[] = [];
      for (const key of this.entries.keys()) {
        if (key.startsWith(prefix)) {
          matchingKeys.push(key);
        }
      }
      if (matchingKeys.length === 0) return 0;
      for (const key of matchingKeys) {
        const entry = this.entries.get(key);
        if (!entry) continue;
        this.entries.delete(key);
        this.totalSizeBytes = Math.max(0, this.totalSizeBytes - entry.sizeBytes);
        await fs.unlink(path.join(this.cacheDir, entry.relativePath)).catch(() => undefined);
      }
      await fs.rm(path.join(this.cacheDir, slugPrefix), { recursive: true, force: true }).catch(() => undefined);
      await this.persistIndex();
      return matchingKeys.length;
    });
  }

  async clear(): Promise<MushafDiskCacheStats> {
    return this.withLock(async () => {
      this.entries.clear();
      this.totalSizeBytes = 0;
      await fs.rm(this.cacheDir, { recursive: true, force: true });
      await fs.mkdir(this.cacheDir, { recursive: true });
      this.loaded = true;
      await this.persistIndex();
      return { itemCount: 0, totalSizeBytes: 0 };
    });
  }
}
