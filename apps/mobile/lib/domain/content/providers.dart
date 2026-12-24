import 'dart:typed_data';
import '../quran/mask_schema.dart';
import '../quran/types.dart';

class ResolvedPageVisual {
  final String mushafId;
  final int canonicalPage;
  final CanonicalMushafPageMask mask;
  final String? localFilePath;
  final String? remoteUrl;
  final Uint8List? cachedBytes;
  final String
      contentType; // image/svg+xml | image/png | image/webp | image/jpeg

  const ResolvedPageVisual({
    required this.mushafId,
    required this.canonicalPage,
    required this.mask,
    this.localFilePath,
    this.remoteUrl,
    this.cachedBytes,
    this.contentType = 'image/svg+xml',
  });
}

class TafseerSource {
  final String id;
  final String slug;
  final String title;
  final String? author;
  final String languageCode;
  final String languageName;
  final bool isRtl;
  final AyahNumberingScheme nativeScheme;

  const TafseerSource({
    required this.id,
    required this.slug,
    required this.title,
    this.author,
    required this.languageCode,
    required this.languageName,
    required this.isRtl,
    required this.nativeScheme,
  });
}

class TafseerEntry {
  final String sourceId;
  final String languageCode;
  final bool isRtl;
  final QualifiedAyahRef requestedRef;
  final List<QualifiedAyahRef> resolvedRefs;
  final String text;

  const TafseerEntry({
    required this.sourceId,
    required this.languageCode,
    required this.isRtl,
    required this.requestedRef,
    required this.resolvedRefs,
    required this.text,
  });
}

class Reciter {
  final String id;
  final String nameAr;
  final String? nameEn;
  final QiraahRiwayah riwayah;
  final AyahNumberingScheme nativeScheme;
  final String urlTemplate;

  const Reciter({
    required this.id,
    required this.nameAr,
    this.nameEn,
    required this.riwayah,
    required this.nativeScheme,
    required this.urlTemplate,
  });
}

class ResolvedAyahAudio {
  final String audioUrl;
  final bool isRiwayahExactMatch;
  final QualifiedAyahRef resolvedRef;

  const ResolvedAyahAudio({
    required this.audioUrl,
    required this.isRiwayahExactMatch,
    required this.resolvedRef,
  });
}

class ConfusableCompetitor {
  final QualifiedAyahRef ref;
  final String surahNameAr;
  final String textAr;
  final double similarityScore;
  final List<String> sharedNgrams;
  final int? canonicalPageInMushaf;

  const ConfusableCompetitor({
    required this.ref,
    required this.surahNameAr,
    required this.textAr,
    required this.similarityScore,
    required this.sharedNgrams,
    this.canonicalPageInMushaf,
  });
}

class AyahMutashabihatProfile {
  final QualifiedAyahRef ref;
  final String surahNameAr;
  final String textAr;
  final double confusabilityScore;
  final String tier; // low | moderate | high | extreme
  final List<ConfusableCompetitor> competitors;

  const AyahMutashabihatProfile({
    required this.ref,
    required this.surahNameAr,
    required this.textAr,
    required this.confusabilityScore,
    required this.tier,
    required this.competitors,
  });
}

abstract class MushafAssetProvider {
  Future<ResolvedPageVisual> resolvePageVisual(
    String mushafId,
    int canonicalPage,
  );
}

abstract class TafseerProvider {
  List<TafseerSource> getSources();
  Future<TafseerEntry> getTafseer(String sourceId, QualifiedAyahRef ref);
}

abstract class RecitationProvider {
  List<Reciter> getReciters();
  Future<ResolvedAyahAudio> resolveAyahAudio(
    String reciterId,
    QualifiedAyahRef ref,
  );
}

abstract class MutashabihatProvider {
  Future<AyahMutashabihatProfile?> getAyahProfile(
    QualifiedAyahRef ref, {
    String? mushafId,
  });
}
