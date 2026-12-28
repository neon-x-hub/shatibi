import 'dart:async';
import 'dart:typed_data';
import 'package:http/http.dart' as http;
import '../../domain/common/errors.dart';
import '../../domain/content/providers.dart';
import '../../domain/quran/mask_schema.dart';
import '../../domain/storage/provider.dart';
import 'disk_cache.dart';

({String contentType, String ext}) _inferImageMeta(
  String url,
  String? headerContentType,
) {
  final cleanHeader =
      headerContentType?.split(';').first.trim().toLowerCase() ?? '';
  if (cleanHeader == 'image/svg+xml' || cleanHeader.contains('svg')) {
    return (contentType: 'image/svg+xml', ext: '.svg');
  }
  if (cleanHeader == 'image/png') {
    return (contentType: 'image/png', ext: '.png');
  }
  if (cleanHeader == 'image/webp') {
    return (contentType: 'image/webp', ext: '.webp');
  }
  if (cleanHeader == 'image/jpeg' || cleanHeader == 'image/jpg') {
    return (contentType: 'image/jpeg', ext: '.jpg');
  }

  final pathLower = url.split('?').first.toLowerCase();
  if (pathLower.endsWith('.svg')) {
    return (contentType: 'image/svg+xml', ext: '.svg');
  }
  if (pathLower.endsWith('.webp')) {
    return (contentType: 'image/webp', ext: '.webp');
  }
  if (pathLower.endsWith('.jpg') || pathLower.endsWith('.jpeg')) {
    return (contentType: 'image/jpeg', ext: '.jpg');
  }
  return (contentType: 'image/png', ext: '.png');
}

class FileSystemMushafAssetProvider implements MushafAssetProvider {
  final MushafRepository _mushafRepo;
  final MushafPackageStore _packageStore;
  final UserSettingsRepository? _settingsRepo;
  final MushafPageDiskCache? _diskCache;
  final http.Client _httpClient;

  final Map<String, Future<({Uint8List bytes, String contentType, String ext})>>
      _inFlightFetches = {};

  FileSystemMushafAssetProvider({
    required MushafRepository mushafRepo,
    required MushafPackageStore packageStore,
    UserSettingsRepository? settingsRepo,
    MushafPageDiskCache? diskCache,
    http.Client? httpClient,
  })  : _mushafRepo = mushafRepo,
        _packageStore = packageStore,
        _settingsRepo = settingsRepo,
        _diskCache = diskCache,
        _httpClient = httpClient ?? http.Client();

  Future<({bool enabled, int maxSizeBytes})> _isDiskCacheEnabled() async {
    if (_diskCache == null || _settingsRepo == null) {
      return (enabled: false, maxSizeBytes: 0);
    }
    final settings = await _settingsRepo.get();
    if (settings.mushafCache.mode != 'capped') {
      return (enabled: false, maxSizeBytes: 0);
    }
    final maxSizeMb = settings.mushafCache.maxSizeMb.clamp(1, 10240);
    return (enabled: true, maxSizeBytes: maxSizeMb * 1024 * 1024);
  }

  Future<({Uint8List bytes, String contentType, String ext})> _fetchRemoteBytes(
    String cacheKey,
    RemotePagePointer ptr,
  ) {
    final existing = _inFlightFetches[cacheKey];
    if (existing != null) return existing;

    final future = () async {
      final candidates = [
        ptr.url,
        if (ptr.fallbackUrl != null && ptr.fallbackUrl!.isNotEmpty)
          ptr.fallbackUrl!,
      ];
      Object? lastErr;
      for (final candidateUrl in candidates) {
        try {
          final res = await _httpClient
              .get(Uri.parse(candidateUrl))
              .timeout(const Duration(seconds: 20));
          if (res.statusCode < 200 || res.statusCode >= 300) {
            lastErr =
                Exception('HTTP ${res.statusCode} fetching $candidateUrl');
            continue;
          }
          final meta =
              _inferImageMeta(candidateUrl, res.headers['content-type']);
          return (
            bytes: res.bodyBytes,
            contentType: meta.contentType,
            ext: meta.ext,
          );
        } catch (err) {
          lastErr = err;
        }
      }
      throw lastErr ??
          Exception('Failed to fetch remote mushaf page $cacheKey');
    }();

    _inFlightFetches[cacheKey] = future;
    return future.whenComplete(() => _inFlightFetches.remove(cacheKey));
  }

  @override
  Future<ResolvedPageVisual> resolvePageVisual(
    String mushafId,
    int canonicalPage,
  ) async {
    final mushaf = await _mushafRepo.findById(mushafId);
    if (mushaf == null) throw NotFoundError('Mushaf', mushafId);

    final clampedPage = canonicalPage.clamp(1, mushaf.pageCount);
    final mask = await _packageStore.getMask(mushaf.slug, clampedPage);
    final padded = clampedPage.toString().padLeft(4, '0');

    // Local-first: serve bundled or downloaded offline page files before disk cache / network
    final localFile =
        await _packageStore.resolveLocalPageFile(mushaf.slug, clampedPage);
    if (localFile != null) {
      return ResolvedPageVisual(
        mushafId: mushaf.id,
        canonicalPage: clampedPage,
        mask: mask,
        localFilePath: localFile.filePath,
        contentType: localFile.contentType,
      );
    }

    if (mushaf.pagesDelivery == 'remote') {
      final ptrMap = await _packageStore.getRemoteUrls(mushaf.slug);
      final ptr = ptrMap['$clampedPage'];
      if (ptr == null || ptr.url.isEmpty) {
        throw NotFoundError('MushafPageImage', '${mushaf.slug}:$clampedPage');
      }

      final cacheKey = '${mushaf.slug}:$clampedPage';
      final cacheState = await _isDiskCacheEnabled();
      final meta = _inferImageMeta(ptr.url, null);

      if (!cacheState.enabled || _diskCache == null) {
        return ResolvedPageVisual(
          mushafId: mushaf.id,
          canonicalPage: clampedPage,
          mask: mask,
          remoteUrl: ptr.url,
          contentType: meta.contentType,
        );
      }

      final hit = await _diskCache.get(cacheKey);
      if (hit != null) {
        return ResolvedPageVisual(
          mushafId: mushaf.id,
          canonicalPage: clampedPage,
          mask: mask,
          remoteUrl: ptr.url,
          cachedBytes: hit.bytes,
          contentType: hit.contentType,
        );
      }

      final fetched = await _fetchRemoteBytes(cacheKey, ptr);
      await _diskCache.put(
        cacheKey,
        '${mushaf.slug}/$padded${fetched.ext}',
        fetched.contentType,
        fetched.bytes,
        cacheState.maxSizeBytes,
      );

      return ResolvedPageVisual(
        mushafId: mushaf.id,
        canonicalPage: clampedPage,
        mask: mask,
        remoteUrl: ptr.url,
        cachedBytes: fetched.bytes,
        contentType: fetched.contentType,
      );
    }

    throw NotFoundError('MushafPageImage', '${mushaf.slug}:$clampedPage');
  }
}
