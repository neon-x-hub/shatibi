import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:shared_preferences/shared_preferences.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';
import 'package:shatibi_mobile/app/di.dart';
import 'package:shatibi_mobile/app/theme.dart';
import 'package:shatibi_mobile/domain/quran/types.dart';
import 'package:shatibi_mobile/infrastructure/content/providers_impl.dart';
import 'package:shatibi_mobile/infrastructure/mushaf/fs_package_store.dart';
import 'package:shatibi_mobile/infrastructure/notifications/github_notifications_service.dart';
import 'package:shatibi_mobile/infrastructure/quran/static_reference_service.dart';
import 'package:shatibi_mobile/infrastructure/storage/sqlite_storage_provider.dart';
import 'package:shatibi_mobile/presentation/settings/settings_screen.dart';
import 'package:shatibi_mobile/presentation/shared/deck_explainer_modal.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  sqfliteFfiInit();

  group('Phase 3 & 4 providers, notifications, and settings UI', () {
    late Directory tempDir;
    late SqliteStorageProvider storage;
    late StaticQuranReferenceService refService;

    setUp(() async {
      SharedPreferences.setMockInitialValues({});
      tempDir = await Directory.systemTemp.createTemp('shatibi_p34_test_');
      storage = SqliteStorageProvider(
        location: tempDir.path,
        databaseFactoryInstance: databaseFactoryFfi,
      );
      await storage.init();
      refService = StaticQuranReferenceService(
        mushafRepo: storage.repositories.mushafs,
        packageStore: FileSystemMushafPackageStore(tempDir.path),
      );
      await refService.ensureInitialized();
    });

    tearDown(() async {
      await storage.close();
      if (await tempDir.exists()) {
        await tempDir.delete(recursive: true);
      }
    });

    test(
        'EveryAyahRecitationProvider, TafsirApiCdnProvider, and Mutashabihat work cleanly',
        () async {
      final reciterProvider = EveryAyahRecitationProvider(refService);
      final audio = await reciterProvider.resolveAyahAudio(
        'husary-hafs',
        const QualifiedAyahRef(
            scheme: AyahNumberingScheme.kufi, surah: 1, ayah: 1),
      );
      expect(audio.audioUrl,
          'https://everyayah.com/data/Husary_128kbps/001001.mp3');

      int cdnCalls = 0;
      final tafseer = TafsirApiCdnProvider(
        refService: refService,
        dataRoot: tempDir.path,
        httpClient: MockClient((_) async {
          cdnCalls++;
          return http.Response(
            jsonEncode({'text': 'تفسير تجريبي للآية الأولى'}),
            200,
            headers: {'content-type': 'application/json; charset=utf-8'},
          );
        }),
      );
      final sources = tafseer.getSources();
      expect(
        sources
            .map((s) => '${s.id}:${s.slug}:${s.languageCode}:${s.isRtl}')
            .toList(),
        [
          '38:ar-tafsir-muyassar:ar:true',
          '22:ar-tafsir-ibn-kathir:ar:true',
          '37:ar-tafsir-al-tabari:ar:true',
          '27:ar-tafsir-al-baghawi:ar:true',
          '308:ar-tafsir-as-saadi:ar:true',
          '24:ar-tafseer-al-saddi:ar:true',
          '251:ar-tafsir-al-mukhtasar:ar:true',
          '486:tafsir-ibn-uthaymeen:ar:true',
          '525:adwa-al-bayan:ar:true',
          '507:abu-bakr-jabir-al-jazairi:ar:true',
          '500:tafsir-ibn-al-qayyim:ar:true',
          '502:tafsir-ibn-abi-hatim:ar:true',
          '494:fath-al-qadir-al-shawkani:ar:true',
          '495:fath-al-bayan-li-al-qanuji:ar:true',
          '9006:ar-tafsir-abd-al-razzaq:ar:true',
          '9026:ar-tafsir-mujahid:ar:true',
          '9027:ar-tafsir-sufyan-al-thawri:ar:true',
          '35:en-tafisr-ibn-kathir:en:false',
          '266:en-tafsir-al-mukhtasar:en:false',
        ],
      );
      expect(
        sources.any((s) => s.id == '160' || s.languageCode == 'ur'),
        isFalse,
      );
      final entry1 = await tafseer.getTafseer(
        '38',
        const QualifiedAyahRef(
            scheme: AyahNumberingScheme.kufi, surah: 1, ayah: 1),
      );
      expect(entry1.text, 'تفسير تجريبي للآية الأولى');
      expect(cdnCalls, 1);

      // Second read comes from cache without another HTTP hit
      final entry2 = await tafseer.getTafseer(
        '38',
        const QualifiedAyahRef(
            scheme: AyahNumberingScheme.kufi, surah: 1, ayah: 1),
      );
      expect(entry2.text, 'تفسير تجريبي للآية الأولى');
      expect(cdnCalls, 1);

      final mutashabihat =
          ConfScoreMutashabihatProvider(refService: refService);
      final profile = await mutashabihat.getAyahProfile(
        const QualifiedAyahRef(
            scheme: AyahNumberingScheme.kufi, surah: 1, ayah: 1),
      );
      expect(profile, isNotNull);
      expect(profile!.surahNameAr, 'الفاتحة');
    });

    test(
        'GitHubNotificationsService tracks unread state and handles unreachable feed',
        () async {
      final svc = GitHubNotificationsService(
        httpClient: MockClient((_) async => http.Response(
              jsonEncode({
                'schemaVersion': 1,
                'generatedAt': '2026-12-24T00:00:00Z',
                'notifications': [
                  {
                    'id': 'mobile-release-1',
                    'kind': 'release',
                    'severity': 'info',
                    'targets': ['mobile'],
                    'version': '0.1.0',
                    'title': {'ar': 'إطلاق نسخة الجوال'},
                    'body': {'ar': 'أهلاً بكم'},
                    'publishedAt': '2026-12-24T00:00:00Z',
                  }
                ],
              }),
              200,
              headers: {'content-type': 'application/json; charset=utf-8'},
            )),
      );
      await svc.refresh();
      expect(svc.status, NotificationsFetchStatus.ready);
      expect(svc.items.length, 1);
      expect(svc.hasUnread, isTrue);

      await svc.markAllAsSeen();
      expect(svc.hasUnread, isFalse);

      final offlineSvc = GitHubNotificationsService(
        httpClient: MockClient((_) async => http.Response('err', 503)),
      );
      await offlineSvc.refresh();
      expect(offlineSvc.status, NotificationsFetchStatus.unreachable);
    });

    testWidgets(
        'SettingsScreen renders language, disk cache controls, and open-source notice',
        (WidgetTester tester) async {
      final container = await tester.runAsync(
        () => AppContainer.initialize(
          customDataRoot: tempDir.path,
          databaseFactoryInstance: databaseFactoryFfi,
          seedBuiltInMushafs: false,
        ),
      );
      expect(container, isNotNull);

      await tester.pumpWidget(
        MaterialApp(
          locale: const Locale('ar'),
          supportedLocales: const [Locale('ar')],
          localizationsDelegates: const [
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          theme: buildShatibiTheme(),
          home: Scaffold(
            body: SettingsScreen(container: container!),
          ),
        ),
      );
      await tester.runAsync(
        () => Future<void>.delayed(const Duration(milliseconds: 50)),
      );
      await tester.pumpAndSettle();

      expect(find.text('اللغة والواجهة'), findsOneWidget);
      expect(find.text('تخزين صفحات المصاحف على الجهاز'), findsOneWidget);
      await tester.scrollUntilVisible(
        find.text('عن منصة الإمام الشاطبي'),
        300,
      );
      expect(find.text('عن منصة الإمام الشاطبي'), findsOneWidget);

      await tester.runAsync(() => container.disposeContainer());
    });

    testWidgets(
        'DeckExplainerTriggerButton opens explainer modal with all 4 sections',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          locale: const Locale('ar'),
          supportedLocales: const [Locale('ar')],
          localizationsDelegates: const [
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          theme: buildShatibiTheme(),
          home: const Scaffold(
            body: Center(
              child: DeckExplainerTriggerButton(
                variant: DeckExplainerTriggerVariant.banner,
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      await tester.tap(find.text('كيف يعمل؟'));
      await tester.pumpAndSettle();

      expect(find.text('كيف يعمل نظام الأوراد والمراجعة؟'), findsOneWidget);
      expect(find.text('١. خيارات تقسيم مرنة'), findsOneWidget);
      expect(find.text('فهمت، لنبدأ'), findsOneWidget);

      await tester.tap(find.byTooltip('إغلاق الشرح'));
      await tester.pumpAndSettle();
      expect(find.text('كيف يعمل نظام الأوراد والمراجعة؟'), findsNothing);
    });

    testWidgets(
        'DeckExplainerTriggerVariant.bannerIcon opens explainer modal via tooltip icon',
        (WidgetTester tester) async {
      await tester.pumpWidget(
        MaterialApp(
          locale: const Locale('ar'),
          supportedLocales: const [Locale('ar')],
          localizationsDelegates: const [
            GlobalMaterialLocalizations.delegate,
            GlobalWidgetsLocalizations.delegate,
            GlobalCupertinoLocalizations.delegate,
          ],
          theme: buildShatibiTheme(),
          home: const Scaffold(
            body: Center(
              child: DeckExplainerTriggerButton(
                variant: DeckExplainerTriggerVariant.bannerIcon,
              ),
            ),
          ),
        ),
      );
      await tester.pumpAndSettle();

      expect(find.text('كيف يعمل؟'), findsNothing);
      await tester.tap(find.byTooltip('كيف يعمل؟'));
      await tester.pumpAndSettle();

      expect(find.text('كيف يعمل نظام الأوراد والمراجعة؟'), findsOneWidget);
      await tester.tap(find.byTooltip('إغلاق الشرح'));
      await tester.pumpAndSettle();
      expect(find.text('كيف يعمل نظام الأوراد والمراجعة؟'), findsNothing);
    });
  });
}
