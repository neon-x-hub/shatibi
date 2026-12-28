import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';
import 'package:path/path.dart' as p;

class MushafDiskCacheEntry {
  final String key;
  final String relativePath;
  final String contentType;
  final int sizeBytes;
  final int lastAccessedAt;

  const MushafDiskCacheEntry({
    required this.key,
    required this.relativePath,
    required this.contentType,
    required this.sizeBytes,
    required this.lastAccessedAt,
  });

  MushafDiskCacheEntry copyWith({int? sizeBytes, int? lastAccessedAt}) =>
      MushafDiskCacheEntry(
        key: key,
        relativePath: relativePath,
        contentType: contentType,
        sizeBytes: sizeBytes ?? this.sizeBytes,
        lastAccessedAt: lastAccessedAt ?? this.lastAccessedAt,
      );

  Map<String, dynamic> toJson() => {
        'key': key,
        'relativePath': relativePath,
        'contentType': contentType,
        'sizeBytes': sizeBytes,
        'lastAccessedAt': lastAccessedAt,
      };

  factory MushafDiskCacheEntry.fromJson(Map<String, dynamic> json) =>
      MushafDiskCacheEntry(
        key: json['key'] as String,
        relativePath: json['relativePath'] as String,
        contentType:
            (json['contentType'] as String?) ?? 'application/octet-stream',
        sizeBytes: (json['sizeBytes'] as num?)?.toInt() ?? 0,
        lastAccessedAt: (json['lastAccessedAt'] as num?)?.toInt() ?? 0,
      );
}

class MushafDiskCacheStats {
  final int itemCount;
  final int totalSizeBytes;

  const MushafDiskCacheStats({
    required this.itemCount,
    required this.totalSizeBytes,
  });
}

String _inferContentTypeFromExt(String ext) {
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

bool _isSafeRelativePath(String relPath) {
  if (relPath.isEmpty || relPath.startsWith('/') || relPath.startsWith('\\')) {
    return false;
  }
  final parts = relPath.replaceAll('\\', '/').split('/');
  return parts.every((seg) => seg.isNotEmpty && seg != '.' && seg != '..');
}

/// Bounded LRU disk cache for remotely hosted Mushaf page images/SVGs.
class MushafPageDiskCache {
  final String cacheDir;
  final String indexPath;

  final Map<String, MushafDiskCacheEntry> _entries = {};
  int _totalSizeBytes = 0;
  bool _loaded = false;
  int _lastTimestamp = 0;
  Future<void> _mutex = Future<void>.value();

  MushafPageDiskCache(String dataRoot)
      : cacheDir = p.join(dataRoot, 'cache', 'mushaf-pages'),
        indexPath = p.join(dataRoot, 'cache', 'mushaf-pages', 'index.json');

  Future<T> _withLock<T>(Future<T> Function() fn) {
    final completer = Completer<T>();
    _mutex = _mutex.then((_) async {
      try {
        completer.complete(await fn());
      } catch (e, st) {
        completer.completeError(e, st);
      }
    });
    return completer.future;
  }

  int _nextTimestamp() {
    final now = DateTime.now().millisecondsSinceEpoch;
    _lastTimestamp = now > _lastTimestamp ? now : _lastTimestamp + 1;
    return _lastTimestamp;
  }

  Future<void> _ensureLoaded() async {
    if (_loaded) return;
    await Directory(cacheDir).create(recursive: true);

    final indexFile = File(indexPath);
    if (await indexFile.exists()) {
      try {
        final raw = await indexFile.readAsString();
        final decoded = jsonDecode(raw);
        if (decoded is Map && decoded['entries'] is List) {
          final parsedEntries = (decoded['entries'] as List)
              .whereType<Map>()
              .map((m) =>
                  MushafDiskCacheEntry.fromJson(Map<String, dynamic>.from(m)))
              .toList()
            ..sort((a, b) => a.lastAccessedAt.compareTo(b.lastAccessedAt));

          for (final entry in parsedEntries) {
            if (entry.key.isEmpty || !_isSafeRelativePath(entry.relativePath)) {
              continue;
            }
            final f = File(p.join(cacheDir, entry.relativePath));
            if (await f.exists()) {
              final len = await f.length();
              _entries[entry.key] = entry.copyWith(sizeBytes: len);
              _totalSizeBytes += len;
              if (entry.lastAccessedAt > _lastTimestamp) {
                _lastTimestamp = entry.lastAccessedAt;
              }
            }
          }
          _loaded = true;
          return;
        }
      } catch (_) {
        // Fall back to scanning disk
      }
    }

    await _rebuildFromDisk();
    _loaded = true;
  }

  Future<void> _rebuildFromDisk() async {
    final discovered = <MushafDiskCacheEntry>[];
    final rootDir = Directory(cacheDir);
    if (await rootDir.exists()) {
      await for (final entity in rootDir.list(recursive: true)) {
        if (entity is! File) continue;
        final rel =
            p.relative(entity.path, from: cacheDir).replaceAll('\\', '/');
        final name = p.posix.basename(rel);
        if (rel == 'index.json' || name.endsWith('.tmp')) continue;
        final stat = await entity.stat();
        final ext = p.posix.extension(name);
        final base = p.posix.basenameWithoutExtension(name);
        final pageNum = int.tryParse(base);
        final dirPrefix = p.posix.dirname(rel);
        final slug = dirPrefix == '.' ? 'default' : dirPrefix;
        final key = pageNum != null && pageNum > 0 ? '$slug:$pageNum' : rel;
        discovered.add(
          MushafDiskCacheEntry(
            key: key,
            relativePath: rel,
            contentType: _inferContentTypeFromExt(ext),
            sizeBytes: stat.size,
            lastAccessedAt: stat.modified.millisecondsSinceEpoch,
          ),
        );
      }
    }

    discovered.sort((a, b) => a.lastAccessedAt.compareTo(b.lastAccessedAt));
    _entries.clear();
    _totalSizeBytes = 0;
    for (final entry in discovered) {
      _entries[entry.key] = entry;
      _totalSizeBytes += entry.sizeBytes;
      if (entry.lastAccessedAt > _lastTimestamp) {
        _lastTimestamp = entry.lastAccessedAt;
      }
    }
    await _persistIndex();
  }

  Future<void> _persistIndex() async {
    final payload = {
      'version': 1,
      'entries': _entries.values.map((e) => e.toJson()).toList(),
    };
    final tmpPath =
        '$indexPath.$pid.${DateTime.now().microsecondsSinceEpoch}.tmp';
    final tmpFile = File(tmpPath);
    await tmpFile.writeAsString(jsonEncode(payload));
    await tmpFile.rename(indexPath);
  }

  Future<int> _evictUntilWithinLimit(
    int maxSizeBytes, {
    String? protectedKey,
  }) async {
    int evicted = 0;
    while (_totalSizeBytes > maxSizeBytes && _entries.isNotEmpty) {
      MushafDiskCacheEntry? victim;
      for (final entry in _entries.values) {
        if (entry.key != protectedKey) {
          victim = entry;
          break;
        }
      }
      if (victim == null) break;

      _entries.remove(victim.key);
      _totalSizeBytes = math.max(0, _totalSizeBytes - victim.sizeBytes);
      final target = File(p.join(cacheDir, victim.relativePath));
      if (await target.exists()) {
        await target.delete().catchError((_) => target);
      }
      evicted += 1;
    }
    return evicted;
  }

  Future<({Uint8List bytes, String contentType})?> get(String key) {
    return _withLock(() async {
      await _ensureLoaded();
      final entry = _entries[key];
      if (entry == null) return null;

      final f = File(p.join(cacheDir, entry.relativePath));
      if (!await f.exists()) {
        _entries.remove(key);
        _totalSizeBytes = math.max(0, _totalSizeBytes - entry.sizeBytes);
        await _persistIndex();
        return null;
      }

      try {
        final bytes = await f.readAsBytes();
        final updated = entry.copyWith(
          sizeBytes: bytes.length,
          lastAccessedAt: _nextTimestamp(),
        );
        // Move to MRU tail
        _entries.remove(key);
        _entries[key] = updated;
        await _persistIndex();
        return (bytes: bytes, contentType: entry.contentType);
      } catch (_) {
        _entries.remove(key);
        _totalSizeBytes = math.max(0, _totalSizeBytes - entry.sizeBytes);
        await _persistIndex();
        return null;
      }
    });
  }

  Future<bool> put(
    String key,
    String relativePath,
    String contentType,
    Uint8List bytes,
    int maxSizeBytes,
  ) {
    if (!_isSafeRelativePath(relativePath)) {
      throw ArgumentError('Unsafe cache relative path: $relativePath');
    }

    return _withLock(() async {
      await _ensureLoaded();

      if (maxSizeBytes <= 0 || bytes.length > maxSizeBytes) {
        final existing = _entries.remove(key);
        if (existing != null) {
          _totalSizeBytes = math.max(0, _totalSizeBytes - existing.sizeBytes);
          final oldFile = File(p.join(cacheDir, existing.relativePath));
          if (await oldFile.exists()) {
            await oldFile.delete().catchError((_) => oldFile);
          }
          await _persistIndex();
        }
        return false;
      }

      final targetPath = p.join(cacheDir, relativePath);
      await Directory(p.dirname(targetPath)).create(recursive: true);
      final tmpFile =
          File('$targetPath.$pid.${DateTime.now().microsecondsSinceEpoch}.tmp');
      await tmpFile.writeAsBytes(bytes);
      await tmpFile.rename(targetPath);

      final existing = _entries.remove(key);
      if (existing != null) {
        _totalSizeBytes = math.max(0, _totalSizeBytes - existing.sizeBytes);
        if (existing.relativePath != relativePath) {
          final oldFile = File(p.join(cacheDir, existing.relativePath));
          if (await oldFile.exists()) {
            await oldFile.delete().catchError((_) => oldFile);
          }
        }
      }

      final entry = MushafDiskCacheEntry(
        key: key,
        relativePath: relativePath,
        contentType: contentType,
        sizeBytes: bytes.length,
        lastAccessedAt: _nextTimestamp(),
      );
      _entries[key] = entry;
      _totalSizeBytes += entry.sizeBytes;

      await _evictUntilWithinLimit(maxSizeBytes, protectedKey: key);
      await _persistIndex();
      return true;
    });
  }

  Future<({int evictedCount, int itemCount, int totalSizeBytes})> enforceLimit(
      int maxSizeBytes) {
    return _withLock(() async {
      await _ensureLoaded();
      final evictedCount =
          await _evictUntilWithinLimit(math.max(0, maxSizeBytes));
      if (evictedCount > 0) {
        await _persistIndex();
      }
      return (
        evictedCount: evictedCount,
        itemCount: _entries.length,
        totalSizeBytes: _totalSizeBytes,
      );
    });
  }

  Future<MushafDiskCacheStats> getStats() {
    return _withLock(() async {
      await _ensureLoaded();
      return MushafDiskCacheStats(
        itemCount: _entries.length,
        totalSizeBytes: _totalSizeBytes,
      );
    });
  }

  Future<int> deleteByPrefix(String slugPrefix) {
    final prefix = '$slugPrefix:';
    return _withLock(() async {
      await _ensureLoaded();
      final matching =
          _entries.keys.where((k) => k.startsWith(prefix)).toList();
      if (matching.isEmpty) return 0;
      for (final key in matching) {
        final entry = _entries.remove(key);
        if (entry == null) continue;
        _totalSizeBytes = math.max(0, _totalSizeBytes - entry.sizeBytes);
        final target = File(p.join(cacheDir, entry.relativePath));
        if (await target.exists()) {
          await target.delete().catchError((_) => target);
        }
      }
      final slugDir = Directory(p.join(cacheDir, slugPrefix));
      if (await slugDir.exists()) {
        await slugDir.delete(recursive: true).catchError((_) => slugDir);
      }
      await _persistIndex();
      return matching.length;
    });
  }

  Future<MushafDiskCacheStats> clear() {
    return _withLock(() async {
      _entries.clear();
      _totalSizeBytes = 0;
      final dir = Directory(cacheDir);
      if (await dir.exists()) {
        await dir.delete(recursive: true);
      }
      await dir.create(recursive: true);
      _loaded = true;
      await _persistIndex();
      return const MushafDiskCacheStats(itemCount: 0, totalSizeBytes: 0);
    });
  }
}
