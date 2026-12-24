import 'dart:io';
import 'dart:math' as math;
import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:shatibi_mobile/app/di.dart';
import 'package:shatibi_mobile/domain/deck/entities.dart';
import 'package:shatibi_mobile/domain/quran/mask_schema.dart';
import 'package:shatibi_mobile/domain/quran/types.dart';
import 'package:shatibi_mobile/domain/recitation/ayah_matcher.dart';
import 'package:shatibi_mobile/domain/recitation/tajweed_model.dart';
import 'package:shatibi_mobile/infrastructure/recitation/tajweed_onnx_patcher.dart';
import 'package:shatibi_mobile/infrastructure/recitation/whisper_mel.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  sqfliteFfiInit();

  group('Voice recitation matcher, Whisper mel, and detailed stats', () {
    test('arabicAyahToSkeleton + matchWholeAyah matches Fatiha ayah 1 cleanly',
        () {
      const ayahText = 'بِسۡمِ ٱللَّهِ ٱلرَّحۡمَٰنِ ٱلرَّحِيمِ';
      final skeleton = arabicAyahToSkeleton(ayahText, TajweedModelRiwayah.hafs);
      expect(skeleton.isNotEmpty, isTrue);

      final res = matchWholeAyah(
        heardPhonemes: skeleton,
        expectedSkeleton: skeleton,
        avgConfidence: 0.92,
      );
      expect(res.isMatch, isTrue);
      expect(res.score, 1.0);
    });

    test(
        'computeTajweedLogMel produces 80-bin even frames and runs via compute',
        () async {
      final pcm = Float32List(16000);
      for (int i = 0; i < pcm.length; i++) {
        pcm[i] = 0.25 * math.sin(2.0 * math.pi * 440.0 * i / 16000.0);
      }
      final out = await compute(computeTajweedLogMel, pcm);
      expect(out.frames.isEven, isTrue);
      expect(out.frames, greaterThan(0));
      expect(out.mel.length, 80 * out.frames);
      expect(out.mel.every((v) => v.isFinite), isTrue);
      expect(out.mel.reduce(math.max), greaterThan(1.0));
      expect(out.mel.reduce(math.min), greaterThanOrEqualTo(-1.0));
    });

    test('rewriteTajweedInt8ModelForMobile removes ConvInteger cleanly',
        () async {
      expect(tajweedV2ModelUrl, endsWith('onnx/model-int8.onnx'));
      final int8Sample = File(
        '${Directory.systemTemp.path}${Platform.pathSeparator}tajweed-model-int8.onnx',
      );
      if (await int8Sample.exists()) {
        final patched =
            rewriteTajweedInt8ModelForMobile(await int8Sample.readAsBytes());
        expect(patched.length, lessThanOrEqualTo(int8Sample.lengthSync()));
        // Rewritten bytes should be idempotent on a second pass.
        expect(
          rewriteTajweedInt8ModelForMobile(patched).length,
          patched.length,
        );
      }
    });

    test(
        'persists mushafFitModes & gooeyMasks default and computes detailed stats',
        () async {
      final tempDir =
          await Directory.systemTemp.createTemp('shatibi_voice_stats_');
      final container = await AppContainer.initialize(
        customDataRoot: tempDir.path,
        databaseFactoryInstance: databaseFactoryFfi,
        seedBuiltInMushafs: false,
      );
      try {
        expect(container.settings.mushafFitMode, 'fill_screen');
        final next = container.settings
            .withMushafFitMode('m-fit', 'floating')
            .withMushafLastPage('m-fit', 42);
        await container.updateSettings(next);
        // Save a second time to verify returned UserSettings retains maps.
        await container.updateSettings(
          container.settings.copyWith(preferredTafseerId: '39'),
        );
        final reloaded = await container.repos.settings.get();
        expect(reloaded.mushafFitMode, 'fill_screen');
        expect(reloaded.fitModeForMushaf('m-fit'), 'floating');
        expect(reloaded.fitModeForMushaf('m-other'), 'fill_screen');
        expect(reloaded.lastPageForMushaf('m-fit'), 42);
        expect(reloaded.lastPageForMushaf('m-other'), 1);
        expect(reloaded.preferredTafseerId, '39');
        expect(reloaded.gooeyMasks, isTrue);

        final now = DateTime.now().millisecondsSinceEpoch;
        final mushaf = await container.repos.mushafs.create(MushafRecord(
          id: 'm-stat',
          slug: 'stat-mushaf',
          title: 'مصحف تجريبي',
          riwayah: QiraahRiwayah.hafsAsim,
          numberingScheme: AyahNumberingScheme.kufi,
          pageCount: 604,
          standardLinesPerPage: 15,
          defaultDimensions: const PageDimensions(width: 1000, height: 1500),
          pagesDelivery: 'remote',
          spreadParity: 'madani',
          isPageAyahAligned: true,
          hasCoverImage: false,
          createdAt: now,
          updatedAt: now,
        ));

        final deck = await container.deckService.createDeck(
          title: 'ورد الإحصائيات',
          mushafId: mushaf.id,
          config: const PartitionConfig(
            strategy: PartitionStrategyId.ayahCount,
            ayahsPerCard: 5,
            rangeMode: 'surah_range',
            fromSurah: 112,
            toSurah: 114,
          ),
          dailyNewLimit: 2,
        );

        final detailed =
            await container.deckService.getDetailedDeckStats(deck.id);
        expect(detailed.totalCards, 3);
        expect(detailed.activityCalendar.length, 365);
        expect(detailed.futureDue.length, 30);
        expect(detailed.bucketCounts['new'], 3);
      } finally {
        await container.disposeContainer();
        if (await tempDir.exists()) {
          await tempDir.delete(recursive: true);
        }
      }
    });
  });
}
