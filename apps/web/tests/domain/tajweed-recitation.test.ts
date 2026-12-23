import { describe, expect, it } from 'vitest';
import {
  decodeTajweedCtcLogprobs,
  mapMushafRiwayahToTajweedModel,
  TAJWEED_V2_PHONEMES,
} from '@/domain/recitation/tajweed-model';
import {
  arabicAyahToSkeleton,
  extractAyahPortionText,
  matchWholeAyah,
  normalizeQpsOutputToSkeleton,
} from '@/domain/recitation/ayah-matcher';

describe('Hisnlabs/tajweed-v2 Domain Decoder & Whole-Ayah Matcher', () => {
  it('maps Mushaf QiraahRiwayah automatically to Hafs (0) or Warsh (1)', () => {
    expect(mapMushafRiwayahToTajweedModel('warsh_azraq')).toEqual({
      modelRiwayah: 'warsh',
      riwayaIndex: 1,
      isExactSupported: true,
    });
    expect(mapMushafRiwayahToTajweedModel('warsh_asbahani')).toEqual({
      modelRiwayah: 'warsh',
      riwayaIndex: 1,
      isExactSupported: true,
    });
    expect(mapMushafRiwayahToTajweedModel('hafs_asim')).toEqual({
      modelRiwayah: 'hafs',
      riwayaIndex: 0,
      isExactSupported: true,
    });
    expect(mapMushafRiwayahToTajweedModel('qalun_nafi')).toEqual({
      modelRiwayah: 'hafs',
      riwayaIndex: 0,
      isExactSupported: false,
    });
  });

  it('decodes CTC logprobs by collapsing repeats and skipping blank=0', () => {
    const numClasses = TAJWEED_V2_PHONEMES.length + 1;
    const qafIdx = TAJWEED_V2_PHONEMES.indexOf('ق') + 1;
    const dammaIdx = TAJWEED_V2_PHONEMES.indexOf('ُ') + 1;
    const lamIdx = TAJWEED_V2_PHONEMES.indexOf('ل') + 1;

    // Sequence of frame argmax IDs: [0, qaf, qaf, damma, 0, lam] -> "قُل"
    const frameIds = [0, qafIdx, qafIdx, dammaIdx, 0, lamIdx];
    const logprobs = new Float32Array(frameIds.length * numClasses).fill(-10);
    frameIds.forEach((id, t) => {
      logprobs[t * numClasses + id] = Math.log(0.95);
    });

    const decoded = decodeTajweedCtcLogprobs(logprobs, frameIds.length, numClasses);
    expect(decoded.heardPhonemes).toBe('قُل');
    expect(decoded.nonBlankCount).toBe(3);
    expect(decoded.avgConfidence).toBeCloseTo(0.95, 2);
  });

  it('normalizes QPS output and Uthmani text for both Hafs and Warsh (Ibdal, Naql, Muqattaat)', () => {
    const warshBaqarah4 =
      'وَٱلَّذِينَ يُؤۡمِنُونَ بِمَآ أُنزِلَ إِلَيۡكَ وَمَآ أُنزِلَ مِن قَبۡلِكَ وَبِٱلۡأٓخِرَةِ هُمۡ يُوقِنُونَ';

    const skelWarsh = arabicAyahToSkeleton(warshBaqarah4, 'warsh');
    const skelHafs = arabicAyahToSkeleton(warshBaqarah4, 'hafs');
    expect(skelWarsh).toContain('يومنون');
    expect(skelWarsh).toContain('وبلاخرتهميوقنون');
    expect(skelHafs).toContain('يءمنون');
    expect(skelHafs).toContain('وبلءاخرتهميوقنون');

    const heardWarsh = normalizeQpsOutputToSkeleton(
      'وَللَذِۦۦنَيُۥۥمِنُۥۥنَبِمَااااءُںںںزِلَءِلَيكَوَمَااااءُںںںزِلَمِںںںقَبڇلِكَوَبِلَااخِرَتِهُميُۥۥقِنُۥۥن'
    );
    expect(heardWarsh).toBe(skelWarsh);

    // Muqatta'at Alif-Lam-Mim
    expect(arabicAyahToSkeleton('الٓمٓ', 'warsh')).toBe('الفلاميم');
  });

  it('extracts split-ayah first_part / second_part using boundary snippets', () => {
    const fullText =
      'ثُمَّ أَنتُمۡ هَٰٓؤُلَآءِ تَقۡتُلُونَ أَنفُسَكُمۡ وَتُخۡرِجُونَ فَرِيقٗا مِّنكُم مِّن دِيَٰرِهِمۡ تَظَٰهَرُونَ عَلَيۡهِم بِٱلۡإِثۡمِ وَٱلۡعُدۡوَٰنِ وَإِن يَأۡتُوكُمۡ أُسَٰرَىٰ تُفَٰدُوهُمۡ وَهُوَ مُحَرَّمٌ عَلَيۡكُمۡ إِخۡرَاجُهُمۡ';

    const firstPart = extractAyahPortionText({
      fullTextAr: fullText,
      portion: 'first_part',
      boundarySnippetAr: 'تَظَاهَرُونَ عَلَيْهِم بِالْإِثْمِ وَالْعُدْوَانِ',
    });
    const secondPart = extractAyahPortionText({
      fullTextAr: fullText,
      portion: 'second_part',
      boundarySnippetAr: 'وَإِن يَأْتُوكُمْ أُسَارَىٰ تُفَادُوهُمْ',
    });

    expect(firstPart).toContain('تَظَٰهَرُونَ');
    expect(firstPart).not.toContain('تُفَٰدُوهُمۡ');
    expect(secondPart).toContain('وَإِن يَأۡتُوكُمۡ');
    expect(secondPart).not.toContain('تَقۡتُلُونَ');
  });

  it('matches whole ayahs accurately, ignores leading Basmala, and tracks partial progress', () => {
    const expectedMuqattaat = arabicAyahToSkeleton('الٓمٓ', 'warsh');
    const matchedWithBasmala = matchWholeAyah({
      heardPhonemes: 'بِسمِللَااهِررَحمَاانِررَحِۦۦمءَلِفلَااااممممِۦۦۦۦم',
      expectedSkeleton: expectedMuqattaat,
      avgConfidence: 0.96,
    });
    expect(matchedWithBasmala.isMatch).toBe(true);
    expect(matchedWithBasmala.score).toBeGreaterThan(0.9);

    // Partial progress (first half only) should NOT prematurely reveal the whole ayah
    const ayah2_4 = arabicAyahToSkeleton(
      'وَٱلَّذِينَ يُؤۡمِنُونَ بِمَآ أُنزِلَ إِلَيۡكَ وَمَآ أُنزِلَ مِن قَبۡلِكَ وَبِٱلۡأٓخِرَةِ هُمۡ يُوقِنُونَ',
      'warsh'
    );
    const partial = matchWholeAyah({
      heardPhonemes: 'وَللَذِۦۦنَيُۥۥمِنُۥۥنَبِمَااااءُںںںزِلَءِلَيكَ',
      expectedSkeleton: ayah2_4,
      avgConfidence: 0.95,
    });
    expect(partial.isMatch).toBe(false);
    expect(partial.progressRatio).toBeGreaterThan(0.35);

    // Partial progress (75% of the ayah, stopping before the final words "هُمۡ يُوقِنُونَ")
    // MUST NOT prematurely reveal the whole ayah!
    const almostDone = matchWholeAyah({
      heardPhonemes: 'وَللَذِۦۦنَيُۥۥمِنُۥۥنَبِمَااااءُںںںزِلَءِلَيكَوَمَااااءُںںںزِلَمِںںںقَبڇلِكَوَبِلَااخِرَتِ',
      expectedSkeleton: ayah2_4,
      avgConfidence: 0.96,
    });
    expect(almostDone.isMatch).toBe(false);
    expect(almostDone.tailScore).toBeLessThan(0.5);

    // Wrong verse should fail to match
    const wrong = matchWholeAyah({
      heardPhonemes: 'قُلهُوَللَااهُءَحَدڇ',
      expectedSkeleton: arabicAyahToSkeleton('ٱللَّهُ ٱلصَّمَدُ', 'hafs'),
      avgConfidence: 0.96,
    });
    expect(wrong.isMatch).toBe(false);
  });
});
