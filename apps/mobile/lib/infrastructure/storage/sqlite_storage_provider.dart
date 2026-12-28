import 'dart:convert';
import 'dart:io';
import 'package:path/path.dart' as p;
import 'package:sqflite/sqflite.dart';
import 'package:uuid/uuid.dart';
import '../../domain/deck/entities.dart';
import '../../domain/quran/mask_schema.dart';
import '../../domain/quran/types.dart';
import '../../domain/scheduling/types.dart';
import '../../domain/storage/provider.dart';

const _uuid = Uuid();

class SqliteStorageProvider implements StorageProvider {
  @override
  final String medium = 'sqlite';

  @override
  final String location;

  final DatabaseFactory _databaseFactory;
  Database? _db;
  RepositoryBundle? _repositories;

  SqliteStorageProvider({
    required this.location,
    DatabaseFactory? databaseFactoryInstance,
  }) : _databaseFactory = databaseFactoryInstance ?? databaseFactory;

  @override
  RepositoryBundle get repositories {
    final bundle = _repositories;
    if (bundle == null) {
      throw StateError(
          'SqliteStorageProvider not initialized. Call init() first.');
    }
    return bundle;
  }

  @override
  Future<ShatibiDataHeader> init() async {
    await Directory(location).create(recursive: true);
    final dbDir = p.join(location, 'db');
    await Directory(dbDir).create(recursive: true);

    final dbPath = p.join(dbDir, 'shatibi.sqlite');
    _db = await _databaseFactory.openDatabase(
      dbPath,
      options: OpenDatabaseOptions(
        version: 2,
        onConfigure: (db) async {
          await db.execute('PRAGMA foreign_keys = ON');
        },
        onCreate: (db, version) async {
          await db.execute('''
            CREATE TABLE mushafs (
              id TEXT PRIMARY KEY,
              slug TEXT NOT NULL UNIQUE,
              schema_version TEXT NOT NULL DEFAULT '1.0',
              title TEXT NOT NULL,
              title_en TEXT,
              description TEXT,
              attribution_json TEXT,
              riwayah TEXT NOT NULL,
              numbering_scheme TEXT NOT NULL,
              page_count INTEGER NOT NULL,
              standard_lines_per_page INTEGER NOT NULL,
              default_width REAL NOT NULL,
              default_height REAL NOT NULL,
              pages_delivery TEXT NOT NULL,
              release_url TEXT,
              release_size_bytes INTEGER,
              local_pages_status TEXT NOT NULL DEFAULT 'none',
              local_pages_count INTEGER NOT NULL DEFAULT 0,
              local_pages_size_bytes INTEGER NOT NULL DEFAULT 0,
              downloaded_at INTEGER,
              spread_parity TEXT NOT NULL,
              is_page_ayah_aligned INTEGER NOT NULL,
              has_cover_image INTEGER NOT NULL,
              created_at INTEGER NOT NULL,
              updated_at INTEGER NOT NULL
            )
          ''');

          await db.execute('''
            CREATE TABLE decks (
              id TEXT PRIMARY KEY,
              title TEXT NOT NULL,
              description TEXT,
              category TEXT NOT NULL,
              mushaf_id TEXT NOT NULL,
              partitioning_strategy TEXT NOT NULL,
              partitioning_config_json TEXT NOT NULL,
              daily_new_limit INTEGER NOT NULL,
              tag_ids_json TEXT NOT NULL,
              total_cards INTEGER NOT NULL,
              created_at INTEGER NOT NULL,
              updated_at INTEGER NOT NULL
            )
          ''');

          await db.execute('''
            CREATE TABLE cards (
              id TEXT PRIMARY KEY,
              deck_id TEXT NOT NULL,
              partition_index INTEGER NOT NULL,
              ordinal_label TEXT NOT NULL,
              content_ref_json TEXT NOT NULL,
              scheduling_state TEXT NOT NULL,
              due_at INTEGER,
              last_reviewed_at INTEGER,
              interval_days INTEGER NOT NULL,
              review_count INTEGER NOT NULL,
              lapse_count INTEGER NOT NULL,
              algorithm_state_json TEXT NOT NULL,
              suspended_at INTEGER,
              buried_until INTEGER,
              created_at INTEGER NOT NULL,
              updated_at INTEGER NOT NULL
            )
          ''');
          await db.execute(
              'CREATE INDEX idx_cards_deck_idx ON cards(deck_id, partition_index)');

          await db.execute('''
            CREATE TABLE reviews (
              id TEXT PRIMARY KEY,
              idempotency_key TEXT NOT NULL,
              card_id TEXT NOT NULL,
              deck_id TEXT NOT NULL,
              rating TEXT NOT NULL,
              reviewed_at INTEGER NOT NULL,
              study_day_key TEXT NOT NULL,
              duration_ms INTEGER,
              revelation_mode TEXT NOT NULL,
              previous_state TEXT NOT NULL,
              resulting_state TEXT NOT NULL,
              previous_interval_days INTEGER NOT NULL,
              next_interval_days INTEGER NOT NULL,
              previous_due_at INTEGER,
              next_due_at INTEGER NOT NULL,
              scheduling_engine_id TEXT NOT NULL
            )
          ''');
          await db.execute(
              'CREATE INDEX idx_reviews_deck_idem ON reviews(deck_id, idempotency_key)');
          await db.execute(
              'CREATE INDEX idx_reviews_deck_day ON reviews(deck_id, study_day_key)');

          await db.execute('''
            CREATE TABLE tags (
              id TEXT PRIMARY KEY,
              name TEXT NOT NULL,
              color TEXT NOT NULL,
              created_at INTEGER NOT NULL
            )
          ''');

          await db.execute('''
            CREATE TABLE mushaf_bookmarks (
              id TEXT PRIMARY KEY,
              mushaf_id TEXT NOT NULL,
              kind TEXT NOT NULL,
              canonical_page INTEGER NOT NULL,
              surah INTEGER,
              ayah INTEGER,
              surah_name_ar TEXT,
              label TEXT,
              created_at INTEGER NOT NULL
            )
          ''');
          await db.execute(
              'CREATE INDEX idx_bookmarks_mushaf ON mushaf_bookmarks(mushaf_id)');

          await db.execute('''
            CREATE TABLE settings (
              id TEXT PRIMARY KEY,
              payload_json TEXT NOT NULL,
              updated_at INTEGER NOT NULL
            )
          ''');
        },
        onUpgrade: (db, oldVersion, newVersion) async {
          if (oldVersion < 2) {
            final cols = await db.rawQuery('PRAGMA table_info(mushafs)');
            final existingCols =
                cols.map((c) => c['name']?.toString() ?? '').toSet();
            Future<void> addColIfMissing(String name, String ddl) async {
              if (!existingCols.contains(name)) {
                await db.execute('ALTER TABLE mushafs ADD COLUMN $ddl');
              }
            }

            await addColIfMissing(
                'schema_version', "schema_version TEXT NOT NULL DEFAULT '1.0'");
            await addColIfMissing('release_url', 'release_url TEXT');
            await addColIfMissing(
                'release_size_bytes', 'release_size_bytes INTEGER');
            await addColIfMissing('local_pages_status',
                "local_pages_status TEXT NOT NULL DEFAULT 'none'");
            await addColIfMissing('local_pages_count',
                'local_pages_count INTEGER NOT NULL DEFAULT 0');
            await addColIfMissing('local_pages_size_bytes',
                'local_pages_size_bytes INTEGER NOT NULL DEFAULT 0');
            await addColIfMissing('downloaded_at', 'downloaded_at INTEGER');

            await db.execute(
              "UPDATE mushafs SET local_pages_status = 'complete', local_pages_count = page_count WHERE pages_delivery = 'local'",
            );
          }
        },
      ),
    );

    final db = _db!;
    _repositories = RepositoryBundle(
      decks: _SqliteDeckRepository(db),
      cards: _SqliteCardRepository(db),
      reviews: _SqliteReviewRepository(db),
      mushafs: _SqliteMushafRepository(db),
      bookmarks: _SqliteBookmarkRepository(db),
      tags: _SqliteTagRepository(db),
      settings: _SqliteSettingsRepository(db),
    );

    final now = DateTime.now().millisecondsSinceEpoch;
    final headerPath = p.join(location, 'shatibi.data.json');
    var createdAt = now;
    final headerFile = File(headerPath);
    if (await headerFile.exists()) {
      try {
        final existing =
            jsonDecode(await headerFile.readAsString()) as Map<String, dynamic>;
        if (existing['createdAt'] is num) {
          createdAt = (existing['createdAt'] as num).toInt();
        }
      } catch (_) {}
    }

    final header = ShatibiDataHeader(
      storageMedium: medium,
      createdAt: createdAt,
      updatedAt: now,
    );
    await headerFile.writeAsString(jsonEncode(header.toJson()));
    return header;
  }

  @override
  Future<void> close() async {
    await _db?.close();
    _db = null;
    _repositories = null;
  }
}

class _SqliteDeckRepository implements DeckRepository {
  final Database _db;
  _SqliteDeckRepository(this._db);

  Deck _fromRow(Map<String, Object?> row) {
    final cfgMap = jsonDecode(row['partitioning_config_json'] as String)
        as Map<String, dynamic>;
    final tagIds = (jsonDecode(row['tag_ids_json'] as String) as List)
        .map((e) => e.toString())
        .toList();
    return Deck(
      id: row['id'] as String,
      title: row['title'] as String,
      description: row['description'] as String?,
      category: row['category'] as String,
      mushafId: row['mushaf_id'] as String,
      partitioningStrategy:
          PartitionStrategyId.fromWire(row['partitioning_strategy'] as String?),
      partitioningConfig: PartitionConfig.fromJson(cfgMap),
      dailyNewLimit: (row['daily_new_limit'] as num).toInt(),
      tagIds: tagIds,
      totalCards: (row['total_cards'] as num).toInt(),
      createdAt: (row['created_at'] as num).toInt(),
      updatedAt: (row['updated_at'] as num).toInt(),
    );
  }

  @override
  Future<Deck> create(Deck deck) async {
    final now = DateTime.now().millisecondsSinceEpoch;
    final id = deck.id.isNotEmpty ? deck.id : _uuid.v4();
    final created = Deck(
      id: id,
      title: deck.title,
      description: deck.description,
      category: deck.category,
      mushafId: deck.mushafId,
      partitioningStrategy: deck.partitioningStrategy,
      partitioningConfig: deck.partitioningConfig,
      dailyNewLimit: deck.dailyNewLimit,
      tagIds: deck.tagIds,
      totalCards: deck.totalCards,
      createdAt: deck.createdAt > 0 ? deck.createdAt : now,
      updatedAt: deck.updatedAt > 0 ? deck.updatedAt : now,
    );
    await _db.insert('decks', {
      'id': created.id,
      'title': created.title,
      'description': created.description,
      'category': created.category,
      'mushaf_id': created.mushafId,
      'partitioning_strategy': created.partitioningStrategy.wire,
      'partitioning_config_json':
          jsonEncode(created.partitioningConfig.toJson()),
      'daily_new_limit': created.dailyNewLimit,
      'tag_ids_json': jsonEncode(created.tagIds),
      'total_cards': created.totalCards,
      'created_at': created.createdAt,
      'updated_at': created.updatedAt,
    });
    return created;
  }

  @override
  Future<Deck?> findById(String id) async {
    final rows =
        await _db.query('decks', where: 'id = ?', whereArgs: [id], limit: 1);
    return rows.isEmpty ? null : _fromRow(rows.first);
  }

  @override
  Future<List<Deck>> findAll() async {
    final rows = await _db.query('decks', orderBy: 'updated_at DESC');
    return rows.map(_fromRow).toList();
  }

  @override
  Future<Deck?> update(Deck deck) async {
    final now = DateTime.now().millisecondsSinceEpoch;
    final next = Deck(
      id: deck.id,
      title: deck.title,
      description: deck.description,
      category: deck.category,
      mushafId: deck.mushafId,
      partitioningStrategy: deck.partitioningStrategy,
      partitioningConfig: deck.partitioningConfig,
      dailyNewLimit: deck.dailyNewLimit,
      tagIds: deck.tagIds,
      totalCards: deck.totalCards,
      createdAt: deck.createdAt,
      updatedAt: now,
    );
    final count = await _db.update(
      'decks',
      {
        'title': next.title,
        'description': next.description,
        'daily_new_limit': next.dailyNewLimit,
        'tag_ids_json': jsonEncode(next.tagIds),
        'total_cards': next.totalCards,
        'updated_at': next.updatedAt,
      },
      where: 'id = ?',
      whereArgs: [next.id],
    );
    return count > 0 ? next : null;
  }

  @override
  Future<bool> delete(String id) async {
    final count = await _db.delete('decks', where: 'id = ?', whereArgs: [id]);
    return count > 0;
  }
}

class _SqliteCardRepository implements CardRepository {
  final Database _db;
  _SqliteCardRepository(this._db);

  CardRecord _fromRow(Map<String, Object?> row) => CardRecord(
        id: row['id'] as String,
        deckId: row['deck_id'] as String,
        partitionIndex: (row['partition_index'] as num).toInt(),
        ordinalLabel: row['ordinal_label'] as String,
        contentRef: QuranRangeRef.fromJson(
            jsonDecode(row['content_ref_json'] as String)
                as Map<String, dynamic>),
        schedulingState: row['scheduling_state'] as String,
        dueAt: (row['due_at'] as num?)?.toInt(),
        lastReviewedAt: (row['last_reviewed_at'] as num?)?.toInt(),
        intervalDays: (row['interval_days'] as num).toInt(),
        reviewCount: (row['review_count'] as num).toInt(),
        lapseCount: (row['lapse_count'] as num).toInt(),
        algorithmState: jsonDecode(row['algorithm_state_json'] as String)
            as Map<String, dynamic>,
        suspendedAt: (row['suspended_at'] as num?)?.toInt(),
        buriedUntil: (row['buried_until'] as num?)?.toInt(),
        createdAt: (row['created_at'] as num).toInt(),
        updatedAt: (row['updated_at'] as num).toInt(),
      );

  Map<String, Object?> _toRow(CardRecord c) => {
        'id': c.id,
        'deck_id': c.deckId,
        'partition_index': c.partitionIndex,
        'ordinal_label': c.ordinalLabel,
        'content_ref_json': jsonEncode(c.contentRef.toJson()),
        'scheduling_state': c.schedulingState,
        'due_at': c.dueAt,
        'last_reviewed_at': c.lastReviewedAt,
        'interval_days': c.intervalDays,
        'review_count': c.reviewCount,
        'lapse_count': c.lapseCount,
        'algorithm_state_json': jsonEncode(c.algorithmState),
        'suspended_at': c.suspendedAt,
        'buried_until': c.buriedUntil,
        'created_at': c.createdAt,
        'updated_at': c.updatedAt,
      };

  @override
  Future<List<CardRecord>> bulkCreate(List<CardRecord> cards) async {
    if (cards.isEmpty) return [];
    final now = DateTime.now().millisecondsSinceEpoch;
    final out = <CardRecord>[];
    await _db.transaction((txn) async {
      final batch = txn.batch();
      for (final c in cards) {
        final item = CardRecord(
          id: c.id.isNotEmpty ? c.id : _uuid.v4(),
          deckId: c.deckId,
          partitionIndex: c.partitionIndex,
          ordinalLabel: c.ordinalLabel,
          contentRef: c.contentRef,
          schedulingState: c.schedulingState,
          dueAt: c.dueAt,
          lastReviewedAt: c.lastReviewedAt,
          intervalDays: c.intervalDays,
          reviewCount: c.reviewCount,
          lapseCount: c.lapseCount,
          algorithmState: c.algorithmState,
          suspendedAt: c.suspendedAt,
          buriedUntil: c.buriedUntil,
          createdAt: c.createdAt > 0 ? c.createdAt : now,
          updatedAt: c.updatedAt > 0 ? c.updatedAt : now,
        );
        out.add(item);
        batch.insert('cards', _toRow(item));
      }
      await batch.commit(noResult: true);
    });
    return out;
  }

  @override
  Future<CardRecord?> findById(String id) async {
    final rows =
        await _db.query('cards', where: 'id = ?', whereArgs: [id], limit: 1);
    return rows.isEmpty ? null : _fromRow(rows.first);
  }

  @override
  Future<List<CardRecord>> findByDeckId(String deckId) async {
    final rows = await _db.query(
      'cards',
      where: 'deck_id = ?',
      whereArgs: [deckId],
      orderBy: 'partition_index ASC',
    );
    return rows.map(_fromRow).toList();
  }

  @override
  Future<CardRecord?> update(CardRecord card) async {
    final count = await _db.update(
      'cards',
      _toRow(card),
      where: 'id = ?',
      whereArgs: [card.id],
    );
    return count > 0 ? card : null;
  }

  @override
  Future<int> deleteByDeckId(String deckId) async {
    return _db.delete('cards', where: 'deck_id = ?', whereArgs: [deckId]);
  }
}

class _SqliteReviewRepository implements ReviewRepository {
  final Database _db;
  _SqliteReviewRepository(this._db);

  ReviewEvent _fromRow(Map<String, Object?> row) => ReviewEvent(
        id: row['id'] as String,
        idempotencyKey: row['idempotency_key'] as String,
        cardId: row['card_id'] as String,
        deckId: row['deck_id'] as String,
        rating: ReviewRating.fromWire(row['rating'] as String?),
        reviewedAt: (row['reviewed_at'] as num).toInt(),
        studyDayKey: row['study_day_key'] as String,
        durationMs: (row['duration_ms'] as num?)?.toInt(),
        revelationMode: row['revelation_mode'] as String,
        previousState: row['previous_state'] as String,
        resultingState: row['resulting_state'] as String,
        previousIntervalDays: (row['previous_interval_days'] as num).toInt(),
        nextIntervalDays: (row['next_interval_days'] as num).toInt(),
        previousDueAt: (row['previous_due_at'] as num?)?.toInt(),
        nextDueAt: (row['next_due_at'] as num).toInt(),
        schedulingEngineId: row['scheduling_engine_id'] as String,
      );

  Map<String, Object?> _toRow(ReviewEvent ev) => {
        'id': ev.id,
        'idempotency_key': ev.idempotencyKey,
        'card_id': ev.cardId,
        'deck_id': ev.deckId,
        'rating': ev.rating.wire,
        'reviewed_at': ev.reviewedAt,
        'study_day_key': ev.studyDayKey,
        'duration_ms': ev.durationMs,
        'revelation_mode': ev.revelationMode,
        'previous_state': ev.previousState,
        'resulting_state': ev.resultingState,
        'previous_interval_days': ev.previousIntervalDays,
        'next_interval_days': ev.nextIntervalDays,
        'previous_due_at': ev.previousDueAt,
        'next_due_at': ev.nextDueAt,
        'scheduling_engine_id': ev.schedulingEngineId,
      };

  @override
  Future<ReviewEvent> create(ReviewEvent event) async {
    final created = ReviewEvent(
      id: event.id.isNotEmpty ? event.id : _uuid.v4(),
      idempotencyKey: event.idempotencyKey,
      cardId: event.cardId,
      deckId: event.deckId,
      rating: event.rating,
      reviewedAt: event.reviewedAt,
      studyDayKey: event.studyDayKey,
      durationMs: event.durationMs,
      revelationMode: event.revelationMode,
      previousState: event.previousState,
      resultingState: event.resultingState,
      previousIntervalDays: event.previousIntervalDays,
      nextIntervalDays: event.nextIntervalDays,
      previousDueAt: event.previousDueAt,
      nextDueAt: event.nextDueAt,
      schedulingEngineId: event.schedulingEngineId,
    );
    await _db.insert('reviews', _toRow(created));
    return created;
  }

  @override
  Future<List<ReviewEvent>> bulkCreate(List<ReviewEvent> events) async {
    if (events.isEmpty) return [];
    final out = <ReviewEvent>[];
    await _db.transaction((txn) async {
      final batch = txn.batch();
      for (final ev in events) {
        final created = ReviewEvent(
          id: ev.id.isNotEmpty ? ev.id : _uuid.v4(),
          idempotencyKey: ev.idempotencyKey,
          cardId: ev.cardId,
          deckId: ev.deckId,
          rating: ev.rating,
          reviewedAt: ev.reviewedAt,
          studyDayKey: ev.studyDayKey,
          durationMs: ev.durationMs,
          revelationMode: ev.revelationMode,
          previousState: ev.previousState,
          resultingState: ev.resultingState,
          previousIntervalDays: ev.previousIntervalDays,
          nextIntervalDays: ev.nextIntervalDays,
          previousDueAt: ev.previousDueAt,
          nextDueAt: ev.nextDueAt,
          schedulingEngineId: ev.schedulingEngineId,
        );
        out.add(created);
        batch.insert('reviews', _toRow(created));
      }
      await batch.commit(noResult: true);
    });
    return out;
  }

  @override
  Future<ReviewEvent?> findByIdempotencyKey(
      String deckId, String idempotencyKey) async {
    final rows = await _db.query(
      'reviews',
      where: 'deck_id = ? AND idempotency_key = ?',
      whereArgs: [deckId, idempotencyKey],
      orderBy: 'reviewed_at DESC',
      limit: 1,
    );
    return rows.isEmpty ? null : _fromRow(rows.first);
  }

  @override
  Future<List<ReviewEvent>> findByDeckId(String deckId,
      {int? fromMs, int? toMs}) async {
    final whereParts = <String>['deck_id = ?'];
    final args = <Object>[deckId];
    if (fromMs != null) {
      whereParts.add('reviewed_at >= ?');
      args.add(fromMs);
    }
    if (toMs != null) {
      whereParts.add('reviewed_at <= ?');
      args.add(toMs);
    }
    final rows = await _db.query(
      'reviews',
      where: whereParts.join(' AND '),
      whereArgs: args,
      orderBy: 'reviewed_at ASC',
    );
    return rows.map(_fromRow).toList();
  }

  @override
  Future<List<ReviewEvent>> findByStudyDay(
      String deckId, String studyDayKey) async {
    final rows = await _db.query(
      'reviews',
      where: 'deck_id = ? AND study_day_key = ?',
      whereArgs: [deckId, studyDayKey],
      orderBy: 'reviewed_at ASC',
    );
    return rows.map(_fromRow).toList();
  }

  @override
  Future<int> deleteByDeckId(String deckId) async {
    return _db.delete('reviews', where: 'deck_id = ?', whereArgs: [deckId]);
  }
}

class _SqliteMushafRepository implements MushafRepository {
  final Database _db;
  _SqliteMushafRepository(this._db);

  MushafRecord _fromRow(Map<String, Object?> row) {
    final releaseUrl = row['release_url'] as String?;
    final releaseSize = (row['release_size_bytes'] as num?)?.toInt() ?? 0;
    final pagesDelivery = row['pages_delivery'] as String;
    final rawStatus = row['local_pages_status'] as String?;
    final status = (rawStatus == 'complete' ||
            rawStatus == 'downloading' ||
            rawStatus == 'none')
        ? rawStatus!
        : (pagesDelivery == 'local' ? 'complete' : 'none');

    return MushafRecord(
      id: row['id'] as String,
      slug: row['slug'] as String,
      schemaVersion: (row['schema_version'] as String?) ?? '1.0',
      title: row['title'] as String,
      titleEn: row['title_en'] as String?,
      description: row['description'] as String?,
      attribution: row['attribution_json'] != null
          ? jsonDecode(row['attribution_json'] as String)
              as Map<String, dynamic>
          : null,
      riwayah: QiraahRiwayah.fromWire(row['riwayah'] as String?),
      numberingScheme:
          AyahNumberingScheme.fromWire(row['numbering_scheme'] as String?),
      pageCount: (row['page_count'] as num).toInt(),
      standardLinesPerPage: (row['standard_lines_per_page'] as num).toInt(),
      defaultDimensions: PageDimensions(
        width: (row['default_width'] as num).toDouble(),
        height: (row['default_height'] as num).toDouble(),
      ),
      pagesDelivery: pagesDelivery,
      release: (releaseUrl != null && releaseUrl.isNotEmpty)
          ? MushafReleaseInfo(url: releaseUrl, size: releaseSize)
          : null,
      localPagesStatus: status,
      localPagesCount: (row['local_pages_count'] as num?)?.toInt() ?? 0,
      localPagesSizeBytes:
          (row['local_pages_size_bytes'] as num?)?.toInt() ?? 0,
      downloadedAt: (row['downloaded_at'] as num?)?.toInt(),
      spreadParity: row['spread_parity'] as String,
      isPageAyahAligned: (row['is_page_ayah_aligned'] as num) == 1,
      hasCoverImage: (row['has_cover_image'] as num) == 1,
      createdAt: (row['created_at'] as num).toInt(),
      updatedAt: (row['updated_at'] as num).toInt(),
    );
  }

  @override
  Future<MushafRecord> create(MushafRecord record) async {
    final now = DateTime.now().millisecondsSinceEpoch;
    final created = MushafRecord(
      id: record.id.isNotEmpty ? record.id : _uuid.v4(),
      slug: record.slug,
      schemaVersion: record.schemaVersion,
      title: record.title,
      titleEn: record.titleEn,
      description: record.description,
      attribution: record.attribution,
      riwayah: record.riwayah,
      numberingScheme: record.numberingScheme,
      pageCount: record.pageCount,
      standardLinesPerPage: record.standardLinesPerPage,
      defaultDimensions: record.defaultDimensions,
      pagesDelivery: record.pagesDelivery,
      release: record.release,
      localPagesStatus: record.localPagesStatus,
      localPagesCount: record.localPagesCount,
      localPagesSizeBytes: record.localPagesSizeBytes,
      downloadedAt: record.downloadedAt,
      spreadParity: record.spreadParity,
      isPageAyahAligned: record.isPageAyahAligned,
      hasCoverImage: record.hasCoverImage,
      createdAt: record.createdAt > 0 ? record.createdAt : now,
      updatedAt: record.updatedAt > 0 ? record.updatedAt : now,
    );
    await _db.insert('mushafs', {
      'id': created.id,
      'slug': created.slug,
      'schema_version': created.schemaVersion,
      'title': created.title,
      'title_en': created.titleEn,
      'description': created.description,
      'attribution_json':
          created.attribution != null ? jsonEncode(created.attribution) : null,
      'riwayah': created.riwayah.wire,
      'numbering_scheme': created.numberingScheme.wire,
      'page_count': created.pageCount,
      'standard_lines_per_page': created.standardLinesPerPage,
      'default_width': created.defaultDimensions.width,
      'default_height': created.defaultDimensions.height,
      'pages_delivery': created.pagesDelivery,
      'release_url': created.release?.url,
      'release_size_bytes': created.release?.size,
      'local_pages_status': created.localPagesStatus,
      'local_pages_count': created.localPagesCount,
      'local_pages_size_bytes': created.localPagesSizeBytes,
      'downloaded_at': created.downloadedAt,
      'spread_parity': created.spreadParity,
      'is_page_ayah_aligned': created.isPageAyahAligned ? 1 : 0,
      'has_cover_image': created.hasCoverImage ? 1 : 0,
      'created_at': created.createdAt,
      'updated_at': created.updatedAt,
    });
    return created;
  }

  @override
  Future<MushafRecord?> findById(String id) async {
    final rows =
        await _db.query('mushafs', where: 'id = ?', whereArgs: [id], limit: 1);
    return rows.isEmpty ? null : _fromRow(rows.first);
  }

  @override
  Future<MushafRecord?> findBySlug(String slug) async {
    final rows = await _db.query('mushafs',
        where: 'slug = ?', whereArgs: [slug], limit: 1);
    return rows.isEmpty ? null : _fromRow(rows.first);
  }

  @override
  Future<List<MushafRecord>> findAll() async {
    final rows = await _db.query('mushafs', orderBy: 'created_at ASC');
    return rows.map(_fromRow).toList();
  }

  @override
  Future<MushafRecord?> update(MushafRecord record) async {
    final now = DateTime.now().millisecondsSinceEpoch;
    final updated = record.copyWith(updatedAt: now);
    final count = await _db.update(
      'mushafs',
      {
        'schema_version': updated.schemaVersion,
        'title': updated.title,
        'title_en': updated.titleEn,
        'description': updated.description,
        'attribution_json': updated.attribution != null
            ? jsonEncode(updated.attribution)
            : null,
        'release_url': updated.release?.url,
        'release_size_bytes': updated.release?.size,
        'local_pages_status': updated.localPagesStatus,
        'local_pages_count': updated.localPagesCount,
        'local_pages_size_bytes': updated.localPagesSizeBytes,
        'downloaded_at': updated.downloadedAt,
        'has_cover_image': updated.hasCoverImage ? 1 : 0,
        'updated_at': updated.updatedAt,
      },
      where: 'id = ?',
      whereArgs: [updated.id],
    );
    return count > 0 ? updated : null;
  }

  @override
  Future<bool> delete(String id) async {
    final count = await _db.delete('mushafs', where: 'id = ?', whereArgs: [id]);
    return count > 0;
  }
}

class _SqliteTagRepository implements TagRepository {
  final Database _db;
  _SqliteTagRepository(this._db);

  TagRecord _fromRow(Map<String, Object?> row) => TagRecord(
        id: row['id'] as String,
        name: row['name'] as String,
        color: row['color'] as String,
        createdAt: (row['created_at'] as num).toInt(),
      );

  @override
  Future<TagRecord> create(
      {required String name, required String color}) async {
    final clean = name.trim();
    final existing = await findAll();
    for (final t in existing) {
      if (t.name.trim().toLowerCase() == clean.toLowerCase()) return t;
    }
    final created = TagRecord(
      id: _uuid.v4(),
      name: clean,
      color: color,
      createdAt: DateTime.now().millisecondsSinceEpoch,
    );
    await _db.insert('tags', {
      'id': created.id,
      'name': created.name,
      'color': created.color,
      'created_at': created.createdAt,
    });
    return created;
  }

  @override
  Future<List<TagRecord>> findAll() async {
    final rows = await _db.query('tags', orderBy: 'name ASC');
    return rows.map(_fromRow).toList();
  }

  @override
  Future<List<TagRecord>> findByIds(List<String> ids) async {
    if (ids.isEmpty) return [];
    final placeholders = List.filled(ids.length, '?').join(',');
    final rows = await _db.query(
      'tags',
      where: 'id IN ($placeholders)',
      whereArgs: ids,
    );
    return rows.map(_fromRow).toList();
  }

  @override
  Future<bool> delete(String id) async {
    final count = await _db.delete('tags', where: 'id = ?', whereArgs: [id]);
    return count > 0;
  }
}

class _SqliteBookmarkRepository implements MushafBookmarkRepository {
  final Database _db;
  _SqliteBookmarkRepository(this._db);

  MushafBookmark _fromRow(Map<String, Object?> row) => MushafBookmark(
        id: row['id'] as String,
        mushafId: row['mushaf_id'] as String,
        kind: row['kind'] as String,
        canonicalPage: (row['canonical_page'] as num).toInt(),
        surah: (row['surah'] as num?)?.toInt(),
        ayah: (row['ayah'] as num?)?.toInt(),
        surahNameAr: row['surah_name_ar'] as String?,
        label: row['label'] as String?,
        createdAt: (row['created_at'] as num).toInt(),
      );

  @override
  Future<MushafBookmark> create(MushafBookmark bookmark) async {
    final cleanLabel = bookmark.label?.trim();
    final existing = await findByMushafId(bookmark.mushafId);
    for (final b in existing) {
      if (b.kind == bookmark.kind &&
          b.canonicalPage == bookmark.canonicalPage &&
          (bookmark.kind == 'page' ||
              (b.surah == bookmark.surah && b.ayah == bookmark.ayah))) {
        if (cleanLabel != null &&
            cleanLabel.isNotEmpty &&
            cleanLabel != b.label) {
          await _db.update(
            'mushaf_bookmarks',
            {'label': cleanLabel},
            where: 'id = ?',
            whereArgs: [b.id],
          );
          return MushafBookmark(
            id: b.id,
            mushafId: b.mushafId,
            kind: b.kind,
            canonicalPage: b.canonicalPage,
            surah: b.surah,
            ayah: b.ayah,
            surahNameAr: b.surahNameAr,
            label: cleanLabel,
            createdAt: b.createdAt,
          );
        }
        return b;
      }
    }

    final created = MushafBookmark(
      id: bookmark.id.isNotEmpty ? bookmark.id : _uuid.v4(),
      mushafId: bookmark.mushafId,
      kind: bookmark.kind,
      canonicalPage: bookmark.canonicalPage,
      surah: bookmark.surah,
      ayah: bookmark.ayah,
      surahNameAr: bookmark.surahNameAr,
      label: (cleanLabel != null && cleanLabel.isNotEmpty) ? cleanLabel : null,
      createdAt: DateTime.now().millisecondsSinceEpoch,
    );
    await _db.insert('mushaf_bookmarks', {
      'id': created.id,
      'mushaf_id': created.mushafId,
      'kind': created.kind,
      'canonical_page': created.canonicalPage,
      'surah': created.surah,
      'ayah': created.ayah,
      'surah_name_ar': created.surahNameAr,
      'label': created.label,
      'created_at': created.createdAt,
    });
    return created;
  }

  @override
  Future<MushafBookmark?> findById(String id) async {
    final rows = await _db.query('mushaf_bookmarks',
        where: 'id = ?', whereArgs: [id], limit: 1);
    return rows.isEmpty ? null : _fromRow(rows.first);
  }

  @override
  Future<List<MushafBookmark>> findByMushafId(String mushafId) async {
    final rows = await _db.query(
      'mushaf_bookmarks',
      where: 'mushaf_id = ?',
      whereArgs: [mushafId],
      orderBy: 'created_at DESC',
    );
    return rows.map(_fromRow).toList();
  }

  @override
  Future<bool> delete(String id) async {
    final count =
        await _db.delete('mushaf_bookmarks', where: 'id = ?', whereArgs: [id]);
    return count > 0;
  }

  @override
  Future<int> deleteByMushafId(String mushafId) async {
    return _db.delete('mushaf_bookmarks',
        where: 'mushaf_id = ?', whereArgs: [mushafId]);
  }
}

class _SqliteSettingsRepository implements UserSettingsRepository {
  final Database _db;
  _SqliteSettingsRepository(this._db);

  static const _singletonId = 'default_settings';

  Map<String, dynamic> _toPayload(UserSettings s) => {
        'language': s.language,
        'themeMode': s.themeMode,
        'hasSeededBuiltInMushafs': s.hasSeededBuiltInMushafs,
        'mushafCache': s.mushafCache.toJson(),
        'timezone': s.timezone,
        'dayRolloverHour': s.dayRolloverHour,
        'revealDefaults': s.revealDefaults.toJson(),
        'preferredTafseerId': s.preferredTafseerId,
        'preferredReciterId': s.preferredReciterId,
        'autoPlayRecitationAfterReveal': s.autoPlayRecitationAfterReveal,
        'autoRecitationSpeed': s.autoRecitationSpeed,
        'autoRecitationVolume': s.autoRecitationVolume,
        'autoRecitationRepeat': s.autoRecitationRepeat,
        'mushafFitMode': s.mushafFitMode,
        'mushafFitModes': s.mushafFitModes,
        'mushafLastPages': s.mushafLastPages,
        'gooeyMasks': s.gooeyMasks,
        'experimentalVoiceReveal': s.experimentalVoiceReveal,
      };

  UserSettings _fromPayload(
      String id, Map<String, dynamic> json, int updatedAt) {
    final fitRaw = json['mushafFitMode'] as String?;
    final fitMode = fitRaw == 'floating' ? 'floating' : 'fill_screen';
    final rawModes = json['mushafFitModes'];
    final fitModes = <String, String>{};
    if (rawModes is Map) {
      for (final entry in rawModes.entries) {
        final v = entry.value?.toString();
        if (v == 'floating' || v == 'fit_width' || v == 'fill_screen') {
          fitModes[entry.key.toString()] =
              v == 'floating' ? 'floating' : 'fill_screen';
        }
      }
    }
    final rawLastPages = json['mushafLastPages'];
    final lastPages = <String, int>{};
    if (rawLastPages is Map) {
      for (final entry in rawLastPages.entries) {
        final val = entry.value;
        if (val is num && val.toInt() >= 1) {
          lastPages[entry.key.toString()] = val.toInt();
        }
      }
    }
    final rawTheme = json['themeMode'] as String?;
    final themeMode =
        (rawTheme == 'dark' || rawTheme == 'system' || rawTheme == 'light')
            ? rawTheme!
            : 'light';

    return UserSettings(
      id: id,
      language: (json['language'] as String?) ?? 'ar',
      themeMode: themeMode,
      hasSeededBuiltInMushafs: json['hasSeededBuiltInMushafs'] == true,
      mushafCache: json['mushafCache'] is Map
          ? MushafDiskCacheSettings.fromJson(
              Map<String, dynamic>.from(json['mushafCache'] as Map))
          : const MushafDiskCacheSettings(),
      timezone: (json['timezone'] as String?) ?? 'Africa/Algiers',
      dayRolloverHour: (json['dayRolloverHour'] as num?)?.toInt() ?? 4,
      revealDefaults: json['revealDefaults'] is Map
          ? RevealDefaults.fromJson(
              Map<String, dynamic>.from(json['revealDefaults'] as Map))
          : const RevealDefaults(),
      preferredTafseerId: (json['preferredTafseerId'] as String?) ?? '38',
      preferredReciterId:
          (json['preferredReciterId'] as String?) ?? 'yassin-al-jazaery-warsh',
      autoPlayRecitationAfterReveal:
          json['autoPlayRecitationAfterReveal'] == true,
      autoRecitationSpeed:
          (json['autoRecitationSpeed'] as num?)?.toDouble() ?? 1.0,
      autoRecitationVolume:
          (json['autoRecitationVolume'] as num?)?.toDouble() ?? 1.0,
      autoRecitationRepeat:
          ((json['autoRecitationRepeat'] as num?)?.toInt() ?? 1).clamp(1, 3),
      mushafFitMode: fitMode,
      mushafFitModes: fitModes,
      mushafLastPages: lastPages,
      gooeyMasks: true,
      experimentalVoiceReveal: json['experimentalVoiceReveal'] == true,
      updatedAt: updatedAt,
    );
  }

  @override
  Future<UserSettings> get() async {
    final rows = await _db.query('settings', limit: 1);
    if (rows.isNotEmpty) {
      final row = rows.first;
      final payload =
          jsonDecode(row['payload_json'] as String) as Map<String, dynamic>;
      return _fromPayload(
        row['id'] as String,
        payload,
        (row['updated_at'] as num).toInt(),
      );
    }

    final defaults = UserSettings(
      id: _singletonId,
      updatedAt: DateTime.now().millisecondsSinceEpoch,
    );
    await _db.insert('settings', {
      'id': defaults.id,
      'payload_json': jsonEncode(_toPayload(defaults)),
      'updated_at': defaults.updatedAt,
    });
    return defaults;
  }

  @override
  Future<UserSettings> save(UserSettings next) async {
    final current = await get();
    final now = DateTime.now().millisecondsSinceEpoch;
    final saved = next.copyWith(updatedAt: now);
    await _db.update(
      'settings',
      {
        'payload_json': jsonEncode(_toPayload(saved)),
        'updated_at': now,
      },
      where: 'id = ?',
      whereArgs: [current.id],
    );
    return saved.copyWith(id: current.id, updatedAt: now);
  }
}
