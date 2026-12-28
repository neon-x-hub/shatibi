import 'dart:typed_data';
import '../deck/entities.dart';
import '../quran/mask_schema.dart';
import '../quran/types.dart';
import '../scheduling/types.dart';

class ShatibiDataHeader {
  final String app;
  final int schemaVersion;
  final String storageMedium;
  final int createdAt;
  final int updatedAt;

  const ShatibiDataHeader({
    this.app = 'shatibi',
    this.schemaVersion = 1,
    required this.storageMedium,
    required this.createdAt,
    required this.updatedAt,
  });

  Map<String, dynamic> toJson() => {
        'app': app,
        'schemaVersion': schemaVersion,
        'storageMedium': storageMedium,
        'createdAt': createdAt,
        'updatedAt': updatedAt,
      };
}

class MushafPageSummaryEntry {
  final int canonicalPage;
  final List<int> surahs;
  final String? firstAyahKey;
  final String? lastAyahKey;
  final int ayahsCount;
  final bool hasThumun;

  const MushafPageSummaryEntry({
    required this.canonicalPage,
    required this.surahs,
    this.firstAyahKey,
    this.lastAyahKey,
    this.ayahsCount = 0,
    this.hasThumun = false,
  });

  Map<String, dynamic> toJson() => {
        'canonicalPage': canonicalPage,
        'surahs': surahs,
        'firstAyahKey': firstAyahKey,
        'lastAyahKey': lastAyahKey,
        'ayahsCount': ayahsCount,
        'hasThumun': hasThumun,
      };

  factory MushafPageSummaryEntry.fromJson(Map<String, dynamic> json) =>
      MushafPageSummaryEntry(
        canonicalPage: (json['canonicalPage'] as num).toInt(),
        surahs: ((json['surahs'] as List?) ?? const [])
            .map((e) => (e as num).toInt())
            .toList(),
        firstAyahKey: json['firstAyahKey'] as String?,
        lastAyahKey: json['lastAyahKey'] as String?,
        ayahsCount: (json['ayahsCount'] as num?)?.toInt() ?? 0,
        hasThumun: json['hasThumun'] == true,
      );
}

abstract class DeckRepository {
  Future<Deck> create(Deck deck);
  Future<Deck?> findById(String id);
  Future<List<Deck>> findAll();
  Future<Deck?> update(Deck deck);
  Future<bool> delete(String id);
}

abstract class CardRepository {
  Future<List<CardRecord>> bulkCreate(List<CardRecord> cards);
  Future<CardRecord?> findById(String id);
  Future<List<CardRecord>> findByDeckId(String deckId);
  Future<CardRecord?> update(CardRecord card);
  Future<int> deleteByDeckId(String deckId);
}

abstract class ReviewRepository {
  Future<ReviewEvent> create(ReviewEvent event);
  Future<List<ReviewEvent>> bulkCreate(List<ReviewEvent> events);
  Future<ReviewEvent?> findByIdempotencyKey(
      String deckId, String idempotencyKey);
  Future<List<ReviewEvent>> findByDeckId(String deckId,
      {int? fromMs, int? toMs});
  Future<List<ReviewEvent>> findByStudyDay(String deckId, String studyDayKey);
  Future<int> deleteByDeckId(String deckId);
}

abstract class MushafRepository {
  Future<MushafRecord> create(MushafRecord record);
  Future<MushafRecord?> findById(String id);
  Future<MushafRecord?> findBySlug(String slug);
  Future<List<MushafRecord>> findAll();
  Future<MushafRecord?> update(MushafRecord record);
  Future<bool> delete(String id);
}

abstract class TagRepository {
  Future<TagRecord> create({required String name, required String color});
  Future<List<TagRecord>> findAll();
  Future<List<TagRecord>> findByIds(List<String> ids);
  Future<bool> delete(String id);
}

abstract class UserSettingsRepository {
  Future<UserSettings> get();
  Future<UserSettings> save(UserSettings next);
}

abstract class MushafBookmarkRepository {
  Future<MushafBookmark> create(MushafBookmark bookmark);
  Future<MushafBookmark?> findById(String id);
  Future<List<MushafBookmark>> findByMushafId(String mushafId);
  Future<bool> delete(String id);
  Future<int> deleteByMushafId(String mushafId);
}

class RepositoryBundle {
  final DeckRepository decks;
  final CardRepository cards;
  final ReviewRepository reviews;
  final MushafRepository mushafs;
  final MushafBookmarkRepository bookmarks;
  final TagRepository tags;
  final UserSettingsRepository settings;

  const RepositoryBundle({
    required this.decks,
    required this.cards,
    required this.reviews,
    required this.mushafs,
    required this.bookmarks,
    required this.tags,
    required this.settings,
  });
}

abstract class MushafPackageStore {
  Future<MushafZipManifest?> getManifest(String slug);
  Future<CanonicalMushafPageMask> getMask(String slug, int canonicalPage);
  Future<List<MushafPageSummaryEntry>> getPageSummary(String slug);
  Future<Map<String, List<MushafAyahSlice>>> getSurahAyahMap(String slug);
  Future<Map<String, RemotePagePointer>> getRemoteUrls(String slug);
  Future<Uint8List?> readCoverImage(String slug);
  Future<({String filePath, String contentType})?> resolveLocalPageFile(
      String slug, int canonicalPage);
  Future<List<({int canonicalPage, String filePath, int sizeBytes})>>
      listLocalPageFiles(String slug);
  Future<int> deleteLocalPageFiles(String slug);
  Future<void> deletePackage(String slug);
  Future<void> updateManifestAndPointers({
    required String slug,
    required MushafZipManifest manifest,
    Map<String, RemotePagePointer>? remotePointers,
    Uint8List? coverBytes,
  });
  Future<void> writePackage({
    required String slug,
    required MushafZipManifest manifest,
    required List<CanonicalMushafPageMask> enrichedPages,
    required Map<String, List<MushafAyahSlice>> surahAyahMap,
    required List<MushafPageSummaryEntry> pageSummaries,
    Map<String, RemotePagePointer>? remotePointers,
    List<({int canonicalPage, String ext, Uint8List bytes})>? localPageFiles,
    Uint8List? coverBytes,
  });
}

abstract class StorageProvider {
  String get medium;
  String get location;
  RepositoryBundle get repositories;

  Future<ShatibiDataHeader> init();
  Future<void> close();
}
