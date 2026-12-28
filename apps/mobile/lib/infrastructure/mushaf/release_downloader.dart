import 'dart:async';
import 'dart:io';
import 'package:archive/archive_io.dart';
import 'package:crypto/crypto.dart';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;
import 'package:path/path.dart' as p;
import '../../domain/common/errors.dart';
import '../../domain/storage/provider.dart';
import 'disk_cache.dart';

enum MushafDownloadPhase {
  idle,
  downloading,
  extracting,
  verifying,
  complete,
  error,
  cancelled,
}

class MushafDownloadProgress {
  final String mushafId;
  final String slug;
  final MushafDownloadPhase phase;
  final int receivedBytes;
  final int totalBytes;
  final int extractedPages;
  final int totalPages;
  final String? errorMessage;
  final int updatedAt;

  const MushafDownloadProgress({
    required this.mushafId,
    required this.slug,
    required this.phase,
    required this.receivedBytes,
    required this.totalBytes,
    required this.extractedPages,
    required this.totalPages,
    this.errorMessage,
    required this.updatedAt,
  });

  bool get isActive =>
      phase == MushafDownloadPhase.downloading ||
      phase == MushafDownloadPhase.extracting ||
      phase == MushafDownloadPhase.verifying;
}

class _ActiveJobControl {
  bool cancelled = false;
  http.Client? client;
}

const _validImageExts = {'.png', '.webp', '.jpg', '.jpeg', '.svg'};

bool _isSafeImageArchiveEntry(String entryPath) {
  if (entryPath.isEmpty ||
      entryPath.startsWith('/') ||
      entryPath.startsWith('\\')) {
    return false;
  }
  final norm = entryPath.replaceAll('\\', '/');
  if (norm.startsWith('__MACOSX/') || norm.endsWith('/')) return false;
  if (norm.split('/').any((seg) => seg == '..')) return false;
  final base = p.posix.basename(norm).toLowerCase();
  return !base.startsWith('._') &&
      _validImageExts.contains(p.posix.extension(base));
}

String _urlBasename(String rawUrl) {
  final clean = rawUrl.split('?').first.split('#').first;
  return p.posix.basename(clean).toLowerCase();
}

class MushafReleaseDownloader extends ChangeNotifier {
  final String dataRoot;
  final MushafRepository mushafRepo;
  final MushafPackageStore packageStore;
  final MushafPageDiskCache diskCache;
  final DeckRepository deckRepo;
  final CardRepository cardRepo;
  final ReviewRepository reviewRepo;
  final MushafBookmarkRepository bookmarkRepo;
  final http.Client Function() _clientFactory;
  final VoidCallback? onLibraryChanged;

  final Map<String, MushafDownloadProgress> _jobs = {};
  final Map<String, _ActiveJobControl> _controls = {};

  MushafReleaseDownloader({
    required this.dataRoot,
    required this.mushafRepo,
    required this.packageStore,
    required this.diskCache,
    required this.deckRepo,
    required this.cardRepo,
    required this.reviewRepo,
    required this.bookmarkRepo,
    http.Client Function()? clientFactory,
    this.onLibraryChanged,
  }) : _clientFactory = clientFactory ?? http.Client.new;

  MushafDownloadProgress? getProgress(String mushafId) => _jobs[mushafId];

  void _emit(MushafDownloadProgress progress) {
    _jobs[progress.mushafId] = progress;
    notifyListeners();
  }

  Future<MushafDownloadProgress> startDownload(String mushafId) async {
    final mushaf = await mushafRepo.findById(mushafId);
    if (mushaf == null) throw NotFoundError('Mushaf', mushafId);

    final existing = _jobs[mushafId];
    if (existing != null && existing.isActive) {
      return existing;
    }

    if (mushaf.pagesDelivery == 'local' ||
        mushaf.localPagesStatus == 'complete') {
      final done = MushafDownloadProgress(
        mushafId: mushafId,
        slug: mushaf.slug,
        phase: MushafDownloadPhase.complete,
        receivedBytes: mushaf.localPagesSizeBytes,
        totalBytes: mushaf.localPagesSizeBytes,
        extractedPages: mushaf.pageCount,
        totalPages: mushaf.pageCount,
        updatedAt: DateTime.now().millisecondsSinceEpoch,
      );
      _emit(done);
      return done;
    }

    final release = mushaf.release;
    if (release == null ||
        release.url.isEmpty ||
        !RegExp(r'^https?://', caseSensitive: false).hasMatch(release.url)) {
      throw const ValidationError(
        'MISSING_RELEASE_URL',
        'لا يتوفر رابط حزمة تحميل كامل لهذا المصحف في بياناته الوصفية.',
      );
    }

    final control = _ActiveJobControl();
    _controls[mushafId] = control;

    final initial = MushafDownloadProgress(
      mushafId: mushafId,
      slug: mushaf.slug,
      phase: MushafDownloadPhase.downloading,
      receivedBytes: 0,
      totalBytes: release.size,
      extractedPages: 0,
      totalPages: mushaf.pageCount,
      updatedAt: DateTime.now().millisecondsSinceEpoch,
    );
    _emit(initial);
    await mushafRepo.update(mushaf.copyWith(localPagesStatus: 'downloading'));

    unawaited(_runDownloadTask(
      mushafId: mushaf.id,
      slug: mushaf.slug,
      pageCount: mushaf.pageCount,
      releaseUrl: release.url,
      expectedSize: release.size,
      control: control,
    ));

    return initial;
  }

  Future<void> _runDownloadTask({
    required String mushafId,
    required String slug,
    required int pageCount,
    required String releaseUrl,
    required int expectedSize,
    required _ActiveJobControl control,
  }) async {
    final pagesDir = p.join(dataRoot, 'mushafs', slug, 'pages');
    final tmpZipFile = File(p.join(pagesDir, '.release-download.zip.tmp'));
    final stagingDir = Directory(p.join(pagesDir, '.staging'));
    final client = _clientFactory();
    control.client = client;

    try {
      await Directory(pagesDir).create(recursive: true);
      final req = http.Request('GET', Uri.parse(releaseUrl));
      final streamed =
          await client.send(req).timeout(const Duration(seconds: 30));
      if (streamed.statusCode < 200 || streamed.statusCode >= 300) {
        throw Exception(
            'HTTP ${streamed.statusCode} أثناء تحميل حزمة المصحف');
      }

      final totalBytes = (streamed.contentLength ?? 0) > 0
          ? streamed.contentLength!
          : expectedSize;
      int receivedBytes = 0;

      final sink = tmpZipFile.openWrite();
      try {
        await for (final chunk in streamed.stream) {
          if (control.cancelled) {
            throw const _DownloadCancelledException();
          }
          sink.add(chunk);
          receivedBytes += chunk.length;
          _emit(MushafDownloadProgress(
            mushafId: mushafId,
            slug: slug,
            phase: MushafDownloadPhase.downloading,
            receivedBytes: receivedBytes,
            totalBytes: totalBytes > receivedBytes ? totalBytes : receivedBytes,
            extractedPages: 0,
            totalPages: pageCount,
            updatedAt: DateTime.now().millisecondsSinceEpoch,
          ));
        }
        await sink.flush();
      } finally {
        await sink.close();
      }

      if (control.cancelled) throw const _DownloadCancelledException();

      _emit(MushafDownloadProgress(
        mushafId: mushafId,
        slug: slug,
        phase: MushafDownloadPhase.extracting,
        receivedBytes: receivedBytes,
        totalBytes: totalBytes > receivedBytes ? totalBytes : receivedBytes,
        extractedPages: 0,
        totalPages: pageCount,
        updatedAt: DateTime.now().millisecondsSinceEpoch,
      ));

      final pointers = await packageStore.getRemoteUrls(slug);
      final byBasename = <String, ({int canonicalPage, String? sha256})>{};
      for (int pNum = 1; pNum <= pageCount; pNum++) {
        final ptr = pointers['$pNum'];
        if (ptr == null) continue;
        if (ptr.url.isNotEmpty) {
          byBasename[_urlBasename(ptr.url)] =
              (canonicalPage: pNum, sha256: ptr.sha256);
        }
        if (ptr.fallbackUrl != null && ptr.fallbackUrl!.isNotEmpty) {
          byBasename[_urlBasename(ptr.fallbackUrl!)] =
              (canonicalPage: pNum, sha256: ptr.sha256);
        }
      }

      if (await stagingDir.exists()) {
        await stagingDir.delete(recursive: true);
      }
      await stagingDir.create(recursive: true);

      final inputStream = InputFileStream(tmpZipFile.path);
      int matchedCount = 0;
      int totalExtractedBytes = 0;
      final matchedPages = <int, ({String ext, String stagedPath})>{};

      try {
        final archive = ZipDecoder().decodeBuffer(inputStream, verify: false);
        for (final entry in archive.files) {
          if (control.cancelled) throw const _DownloadCancelledException();
          if (!entry.isFile) continue;
          if (!_isSafeImageArchiveEntry(entry.name)) continue;

          final base =
              p.posix.basename(entry.name.replaceAll('\\', '/')).toLowerCase();
          final ext = p.posix.extension(base).isNotEmpty
              ? p.posix.extension(base)
              : '.png';

          int? targetPage;
          String? expectedSha;

          final ptrMatch = byBasename[base];
          if (ptrMatch != null) {
            targetPage = ptrMatch.canonicalPage;
            expectedSha = ptrMatch.sha256;
          } else {
            final numMatch = RegExp(r'(\d+)\.[a-z0-9]+$').firstMatch(base);
            if (numMatch != null) {
              final num = int.tryParse(numMatch.group(1)!);
              if (num != null &&
                  num >= 1 &&
                  num <= pageCount &&
                  !matchedPages.containsKey(num)) {
                targetPage = num;
                expectedSha = pointers['$num']?.sha256;
              }
            }
          }

          if (targetPage == null || matchedPages.containsKey(targetPage)) {
            continue;
          }

          final bytes = entry.content as List<int>;
          if (expectedSha != null && expectedSha.isNotEmpty) {
            final actualSha = sha256.convert(bytes).toString().toLowerCase();
            if (actualSha != expectedSha.toLowerCase()) {
              throw Exception(
                  'فشل التحقق من سلامة الصفحة $targetPage (SHA-256 mismatch).');
            }
          }

          final fileName = '${targetPage.toString().padLeft(4, '0')}$ext';
          final stagedPath = p.join(stagingDir.path, fileName);
          await File(stagedPath).writeAsBytes(bytes, flush: true);
          matchedPages[targetPage] = (ext: ext, stagedPath: stagedPath);
          totalExtractedBytes += bytes.length;
          matchedCount++;

          if (matchedCount % 25 == 0 || matchedCount == pageCount) {
            _emit(MushafDownloadProgress(
              mushafId: mushafId,
              slug: slug,
              phase: MushafDownloadPhase.extracting,
              receivedBytes: receivedBytes,
              totalBytes:
                  totalBytes > receivedBytes ? totalBytes : receivedBytes,
              extractedPages: matchedCount,
              totalPages: pageCount,
              updatedAt: DateTime.now().millisecondsSinceEpoch,
            ));
          }
        }
      } finally {
        await inputStream.close();
      }

      if (matchedPages.length < pageCount) {
        throw Exception(
            'الأرشيف غير مكتمل: استُخرجت ${matchedPages.length} صفحة من أصل $pageCount.');
      }

      _emit(MushafDownloadProgress(
        mushafId: mushafId,
        slug: slug,
        phase: MushafDownloadPhase.verifying,
        receivedBytes: receivedBytes,
        totalBytes: totalBytes > receivedBytes ? totalBytes : receivedBytes,
        extractedPages: pageCount,
        totalPages: pageCount,
        updatedAt: DateTime.now().millisecondsSinceEpoch,
      ));

      await packageStore.deleteLocalPageFiles(slug);
      for (int pNum = 1; pNum <= pageCount; pNum++) {
        final item = matchedPages[pNum]!;
        final finalName = '${pNum.toString().padLeft(4, '0')}${item.ext}';
        await File(item.stagedPath).rename(p.join(pagesDir, finalName));
      }

      if (await stagingDir.exists()) {
        await stagingDir.delete(recursive: true).catchError((_) => stagingDir);
      }
      if (await tmpZipFile.exists()) {
        await tmpZipFile.delete().catchError((_) => tmpZipFile);
      }
      await diskCache.deleteByPrefix(slug);

      final now = DateTime.now().millisecondsSinceEpoch;
      final existingMushaf = await mushafRepo.findById(mushafId);
      if (existingMushaf != null) {
        await mushafRepo.update(existingMushaf.copyWith(
          localPagesStatus: 'complete',
          localPagesCount: pageCount,
          localPagesSizeBytes: totalExtractedBytes,
          downloadedAt: now,
        ));
      }

      _emit(MushafDownloadProgress(
        mushafId: mushafId,
        slug: slug,
        phase: MushafDownloadPhase.complete,
        receivedBytes: receivedBytes,
        totalBytes: totalBytes > receivedBytes ? totalBytes : receivedBytes,
        extractedPages: pageCount,
        totalPages: pageCount,
        updatedAt: now,
      ));
      onLibraryChanged?.call();
    } catch (err) {
      if (await stagingDir.exists()) {
        await stagingDir.delete(recursive: true).catchError((_) => stagingDir);
      }
      if (await tmpZipFile.exists()) {
        await tmpZipFile.delete().catchError((_) => tmpZipFile);
      }

      final existingMushaf = await mushafRepo.findById(mushafId);
      if (existingMushaf != null) {
        await mushafRepo.update(existingMushaf.copyWith(
          localPagesStatus: 'none',
          localPagesCount: 0,
          localPagesSizeBytes: 0,
          clearDownloadedAt: true,
        ));
      }

      final isCancelled =
          control.cancelled || err is _DownloadCancelledException;
      final prev = _jobs[mushafId];
      _emit(MushafDownloadProgress(
        mushafId: mushafId,
        slug: slug,
        phase: isCancelled
            ? MushafDownloadPhase.cancelled
            : MushafDownloadPhase.error,
        receivedBytes: prev?.receivedBytes ?? 0,
        totalBytes: prev?.totalBytes ?? expectedSize,
        extractedPages: 0,
        totalPages: pageCount,
        errorMessage: isCancelled ? 'تم إلغاء التحميل.' : '$err',
        updatedAt: DateTime.now().millisecondsSinceEpoch,
      ));
      onLibraryChanged?.call();
    } finally {
      client.close();
      _controls.remove(mushafId);
    }
  }

  Future<void> cancelDownload(String mushafId) async {
    final control = _controls[mushafId];
    if (control != null) {
      control.cancelled = true;
      control.client?.close();
    }
  }

  Future<int> deleteDownloadedPages(String mushafId) async {
    final mushaf = await mushafRepo.findById(mushafId);
    if (mushaf == null) throw NotFoundError('Mushaf', mushafId);
    if (mushaf.pagesDelivery == 'local') {
      throw const ValidationError(
        'CANNOT_DELETE_LOCAL_MUSHAF_PAGES',
        'صفحات هذا المصحف مدمجة محلياً ولا تتوفر نسخة سحابية بديلة.',
      );
    }

    await cancelDownload(mushafId);
    final removed = await packageStore.deleteLocalPageFiles(mushaf.slug);
    await diskCache.deleteByPrefix(mushaf.slug);
    await mushafRepo.update(mushaf.copyWith(
      localPagesStatus: 'none',
      localPagesCount: 0,
      localPagesSizeBytes: 0,
      clearDownloadedAt: true,
    ));
    _jobs.remove(mushafId);
    notifyListeners();
    onLibraryChanged?.call();
    return removed;
  }

  Future<({bool deleted, int deletedDecksCount})> deleteMushaf(
    String mushafId, {
    bool forceCascade = false,
  }) async {
    final mushaf = await mushafRepo.findById(mushafId);
    if (mushaf == null) throw NotFoundError('Mushaf', mushafId);

    final allDecks = await deckRepo.findAll();
    final dependentDecks =
        allDecks.where((d) => d.mushafId == mushafId).toList();
    if (dependentDecks.isNotEmpty && !forceCascade) {
      throw ValidationError(
        'MUSHAF_HAS_DEPENDENT_DECKS',
        'لا يمكن حذف هذا المصحف لأنه مرتبط بـ ${dependentDecks.length} ورد حفظ.',
        dependentDecks.map((d) => {'id': d.id, 'title': d.title}).toList(),
      );
    }

    await cancelDownload(mushafId);
    for (final deck in dependentDecks) {
      await reviewRepo.deleteByDeckId(deck.id);
      await cardRepo.deleteByDeckId(deck.id);
      await deckRepo.delete(deck.id);
    }

    await bookmarkRepo.deleteByMushafId(mushafId);
    await diskCache.deleteByPrefix(mushaf.slug);
    await packageStore.deletePackage(mushaf.slug);
    final deleted = await mushafRepo.delete(mushafId);
    _jobs.remove(mushafId);
    notifyListeners();
    onLibraryChanged?.call();
    return (deleted: deleted, deletedDecksCount: dependentDecks.length);
  }
}

class _DownloadCancelledException implements Exception {
  const _DownloadCancelledException();
}
