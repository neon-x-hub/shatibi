import 'dart:math' as math;
import 'tajweed_model.dart';

const _fatha = '\u064e';
const _damma = '\u064f';
const _kasra = '\u0650';
const _fathatan = '\u064b';
const _dammatan = '\u064c';
const _kasratan = '\u064d';
const _shadda = '\u0651';
const _sukun = '\u0652';
const _kuficSukun = '\u06e1';
const _daggerAlif = '\u0670';
const _madda = '\u0653';
const _wasl = '\u0671';
const _silentRound = '\u06df';
const _silentRect = '\u06e0';
const _lowMeem = '\u06ed';
const _smallMeem = '\u06e2';
const _smallWaw = '\u06e5';
const _smallYaaSila = '\u06e6';
const _smallYaa = '\u06e7';
const _smallNoon = '\u06e8';

const _sunLetters = 'تثدذرزسشصضطظلن';
final _quranAnnotationMarks = RegExp(
    r'[\u0610-\u061a\u06d6-\u06dc\u06de\u06e3\u06e4\u06e9-\u06ec\u0640\ufd3e\ufd3f]');

const _muqattaatDisassembly = <String, String>{
  'الم': 'الف لام ميم',
  'المص': 'الف لام ميم صاد',
  'الر': 'الف لام را',
  'المر': 'الف لام ميم را',
  'كهيعص': 'كاف ها يا عين صاد',
  'طه': 'طا ها',
  'طسم': 'طا سين ميم',
  'طس': 'طا سين',
  'يس': 'يا سين',
  'ص': 'صاد',
  'حم': 'حا ميم',
  'عسق': 'عين سين قاف',
  'ق': 'قاف',
  'ن': 'نون',
};

String _collapseRepeats(String input) {
  final out = StringBuffer();
  String prev = '';
  for (int i = 0; i < input.length; i++) {
    final ch = input[i];
    if (ch != prev) {
      out.write(ch);
      prev = ch;
    }
  }
  return out.toString();
}

String normalizeQpsOutputToSkeleton(String qpsHeard) {
  final out = StringBuffer();
  for (int i = 0; i < qpsHeard.length; i++) {
    final ch = qpsHeard[i];
    if (ch == 'َ' ||
        ch == 'ُ' ||
        ch == 'ِ' ||
        ch == '۪' ||
        ch == 'ڇ' ||
        ch == 'ۜ' ||
        ch == 'ؙ' ||
        ch == ' ') {
      continue;
    }
    if (ch == 'ۥ') {
      out.write('و');
    } else if (ch == 'ۦ') {
      out.write('ي');
    } else if (ch == 'ـ') {
      out.write('ا');
    } else if (ch == 'ٲ') {
      out.write('ء');
    } else if (ch == 'ں') {
      out.write('ن');
    } else if (ch == '۾') {
      out.write('م');
    } else {
      out.write(ch);
    }
  }
  return _collapseRepeats(out.toString());
}

String? _expandMuqattaatWord(String rawWord) {
  final plain = rawWord
      .replaceAll(_quranAnnotationMarks, '')
      .replaceAll(RegExp(r'[\u064b-\u065f\u0670\u06df-\u06ed]'), '')
      .replaceAll('ٱ', 'ا');
  return _muqattaatDisassembly[plain];
}

String arabicAyahToSkeleton(
  String textAr, [
  TajweedModelRiwayah riwayah = TajweedModelRiwayah.hafs,
]) {
  final rawWords = textAr
      .replaceAll(_quranAnnotationMarks, '')
      .trim()
      .split(RegExp(r'\s+'))
      .where((w) => w.isNotEmpty)
      .toList();

  if (rawWords.isEmpty) return '';

  final expandedWords = <String>[];
  for (final w in rawWords) {
    final muq = _expandMuqattaatWord(w);
    if (muq != null) {
      expandedWords.addAll(muq.split(' '));
    } else {
      expandedWords.add(w);
    }
  }

  final processedWords = <String>[];
  final wordCanIdghamOrIqlab = <bool>[];

  for (int wIdx = 0; wIdx < expandedWords.length; wIdx++) {
    var w = expandedWords[wIdx];

    w = w
        .replaceAll(_kuficSukun, _sukun)
        .replaceAll('آ', 'ءَا')
        .replaceAll('أ$_madda', 'ءَا');

    w = w.replaceAllMapped(
      RegExp(
          '(^|[وفبكل]$_fatha?$_kasra?)$_wasl?ل$_shadda?$_fatha?ل$_shadda?$_fatha'
          'ه'),
      (m) => '${m.group(1) ?? ''}لاه',
    );

    final hasNoonSakinTail =
        RegExp('ن($_sukun|$_lowMeem|$_smallMeem)?\$').hasMatch(w) &&
            !RegExp('ن[$_fatha$_damma$_kasra$_shadda]\$').hasMatch(w);
    final hasTanweenTail =
        RegExp('[$_fathatan$_dammatan$_kasratan][$_lowMeem$_smallMeem]?[اى]?\$')
            .hasMatch(w);

    w = w
        .replaceAll(RegExp('[اوى]$_silentRound'), '')
        .replaceAll(RegExp('ا$_silentRect'), '')
        .replaceAllMapped(
          RegExp('($_damma?و$_madda?)ا\$'),
          (m) => m.group(1) ?? '',
        );

    w = w
        .replaceAll('و$_daggerAlif', 'ا')
        .replaceAll('ى$_daggerAlif', 'ا')
        .replaceAll(_daggerAlif, 'ا')
        .replaceAll(_smallWaw, 'و')
        .replaceAll(RegExp('[$_smallYaaSila$_smallYaa]'), 'ي')
        .replaceAll(_smallNoon, 'ن');

    if (riwayah == TajweedModelRiwayah.warsh) {
      w = w
          .replaceAll(RegExp('$_fatha[أإؤئء]$_sukun'), '$_fatha' 'ا')
          .replaceAll(RegExp('$_damma[أإؤئء]$_sukun'), '$_damma' 'و')
          .replaceAll(RegExp('$_kasra[أإؤئء]$_sukun'), '$_kasra' 'ي');
    }

    w = w.replaceAll(RegExp('[أإؤئ]'), 'ء');

    if (wIdx == 0 && w.startsWith(_wasl)) {
      w = 'ء${w.substring(1)}';
    } else {
      if (w.startsWith(_wasl) && processedWords.isNotEmpty) {
        final prevRaw = expandedWords[wIdx - 1];
        final prevEndsInVoweledWawOrYaa =
            RegExp('[وي][$_fatha$_damma$_kasra]\$').hasMatch(prevRaw);
        if (!prevEndsInVoweledWawOrYaa) {
          processedWords[processedWords.length - 1] =
              processedWords.last.replaceAll(RegExp('[اوي]\$'), '');
        }
      }
      w = w.replaceAll(_wasl, '');
    }

    if (riwayah == TajweedModelRiwayah.warsh &&
        wIdx > 0 &&
        w.startsWith('ء') &&
        processedWords.isNotEmpty) {
      final prevRaw = expandedWords[wIdx - 1];
      final prevTailStripped =
          prevRaw.replaceAll(RegExp('[$_sukun$_kuficSukun]\$'), '');
      final endsInSakinConsonant = (prevRaw.endsWith(_sukun) ||
              prevRaw.endsWith(_kuficSukun) ||
              RegExp('[ًٌٍ]\$').hasMatch(prevRaw) ||
              RegExp('[لند]\$').hasMatch(prevTailStripped)) &&
          !RegExp('[$_fatha$_damma$_kasra]\$').hasMatch(prevRaw);
      if (endsInSakinConsonant) {
        w = w.substring(1);
      }
    }

    if (riwayah == TajweedModelRiwayah.warsh) {
      w = w.replaceAll(RegExp('ل$_sukun?ء'), 'ل');
    }

    w = w.replaceAll(RegExp('[$_madda$_shadda$_lowMeem$_smallMeem]'), '');

    w = w.replaceAllMapped(
      RegExp('(^|ء|[وفبكل][$_fatha$_kasra]?)ل[$_sukun]?([$_sunLetters])'),
      (m) => '${m.group(1) ?? ''}${m.group(2) ?? ''}',
    );

    final isLastWord = wIdx == expandedWords.length - 1;
    w = w
        .replaceAll(_fathatan, isLastWord ? 'ا' : 'ن')
        .replaceAll(RegExp('[$_dammatan$_kasratan]'), isLastWord ? '' : 'ن')
        .replaceAll(RegExp('[$_fatha$_damma$_kasra$_sukun]'), '')
        .replaceAll('ى', 'ي');

    if (isLastWord) {
      w = w.replaceAll(RegExp('ة\$'), 'ه').replaceAll('ة', 'ت');
    } else {
      w = w.replaceAll('ة', 'ت');
    }

    processedWords.add(w);
    wordCanIdghamOrIqlab
        .add(hasNoonSakinTail || (!isLastWord && hasTanweenTail));
  }

  for (int i = 0; i < processedWords.length - 1; i++) {
    if (!wordCanIdghamOrIqlab[i]) continue;
    final cur = processedWords[i];
    final next = processedWords[i + 1];
    if (cur.isEmpty || next.isEmpty) continue;
    final nextFirst = next[0];
    if (cur.endsWith('ن')) {
      if (nextFirst == 'ب') {
        processedWords[i] = '${cur.substring(0, cur.length - 1)}م';
      } else if ('لريو'.contains(nextFirst)) {
        processedWords[i] = cur.substring(0, cur.length - 1);
      }
    }
  }

  return _collapseRepeats(processedWords.join(''));
}

double _softMatchCost(String a, String b) {
  if (a == b) return 0.0;
  if ((a == 'ء' && b == 'ا') || (a == 'ا' && b == 'ء')) return 0.25;
  if ((a == 'ه' && b == 'ت') || (a == 'ت' && b == 'ه')) return 0.3;
  if ((a == 'ن' && b == 'م') || (a == 'م' && b == 'ن')) return 0.35;
  if ((a == 'ا' && b == 'ي') || (a == 'ي' && b == 'ا')) return 0.55;
  return 1.0;
}

class AyahMatchResult {
  final bool isMatch;
  final double score;
  final double tailScore;
  final double progressRatio;
  final int matchedHeardEndIndex;
  final String expectedSkeleton;
  final String heardSkeleton;

  const AyahMatchResult({
    required this.isMatch,
    required this.score,
    required this.tailScore,
    required this.progressRatio,
    required this.matchedHeardEndIndex,
    required this.expectedSkeleton,
    required this.heardSkeleton,
  });
}

AyahMatchResult matchWholeAyah({
  required String heardPhonemes,
  required String expectedSkeleton,
  double? avgConfidence,
}) {
  final heardSkeleton = normalizeQpsOutputToSkeleton(heardPhonemes);
  final n = expectedSkeleton.length;
  final m = heardSkeleton.length;

  if (n == 0 || m == 0) {
    return AyahMatchResult(
      isMatch: false,
      score: 0,
      tailScore: 0,
      progressRatio: 0,
      matchedHeardEndIndex: 0,
      expectedSkeleton: expectedSkeleton,
      heardSkeleton: heardSkeleton,
    );
  }

  final stride = m + 1;
  final dp = List<double>.filled((n + 1) * stride, 0.0);
  final startCol = List<int>.filled((n + 1) * stride, 0);
  final backPtr = List<int>.filled((n + 1) * stride, 0);

  for (int j = 0; j <= m; j++) {
    startCol[j] = j;
  }

  for (int i = 1; i <= n; i++) {
    final rowOff = i * stride;
    final prevOff = (i - 1) * stride;
    dp[rowOff] = i.toDouble();
    backPtr[rowOff] = 1;

    final expChar = expectedSkeleton[i - 1];
    for (int j = 1; j <= m; j++) {
      final heardChar = heardSkeleton[j - 1];
      final subCost = dp[prevOff + j - 1] + _softMatchCost(expChar, heardChar);
      final delCost = dp[prevOff + j] + 1.0;
      final insCost = dp[rowOff + j - 1] + 1.0;

      if (subCost <= delCost && subCost <= insCost) {
        dp[rowOff + j] = subCost;
        startCol[rowOff + j] = startCol[prevOff + j - 1];
        backPtr[rowOff + j] = 0;
      } else if (delCost <= insCost) {
        dp[rowOff + j] = delCost;
        startCol[rowOff + j] = startCol[prevOff + j];
        backPtr[rowOff + j] = 1;
      } else {
        dp[rowOff + j] = insCost;
        startCol[rowOff + j] = startCol[rowOff + j - 1];
        backPtr[rowOff + j] = 2;
      }
    }
  }

  double bestFullCost = double.infinity;
  int bestEndJ = 0;
  int bestStartJ = 0;
  final lastRowOff = n * stride;

  for (int j = 1; j <= m; j++) {
    final cost = dp[lastRowOff + j];
    if (cost < bestFullCost) {
      bestFullCost = cost;
      bestEndJ = j;
      bestStartJ = startCol[lastRowOff + j];
    }
  }

  final fullScore = math.max(0.0, 1.0 - bestFullCost / n);
  final tailLen = math.min(6, math.max(2, (n * 0.2).round()));
  final tailStartRow = math.max(0, n - tailLen);
  int curI = n;
  int curJ = bestEndJ;

  while (curI > tailStartRow && curJ > 0) {
    final op = backPtr[curI * stride + curJ];
    if (op == 0) {
      curI--;
      curJ--;
    } else if (op == 1) {
      curI--;
    } else {
      curJ--;
    }
  }
  final tailStartCost = dp[curI * stride + curJ];
  final tailCost = math.max(0.0, bestFullCost - tailStartCost);
  final tailScore = math.max(0.0, 1.0 - tailCost / tailLen);

  final spanLen = bestEndJ - bestStartJ;
  final lengthRatio = spanLen / n;
  final hasReasonableSpan = lengthRatio >= 0.7 && lengthRatio <= 1.75;

  int bestPrefixRow = 0;
  for (int i = 1; i <= n; i++) {
    double rowMin = double.infinity;
    final off = i * stride;
    for (int j = 1; j <= m; j++) {
      if (dp[off + j] < rowMin) rowMin = dp[off + j];
    }
    if (1.0 - rowMin / i >= 0.65) bestPrefixRow = i;
  }
  final progressRatio = math.min(1.0, bestPrefixRow / n);

  final threshold = n <= 6 ? 0.78 : (n <= 12 ? 0.74 : 0.72);
  final tailThreshold = n <= 6 ? 0.7 : 0.65;
  final confidenceOk = avgConfidence == null || avgConfidence >= 0.28;

  final isMatch = hasReasonableSpan &&
      confidenceOk &&
      fullScore >= threshold &&
      tailScore >= tailThreshold;

  return AyahMatchResult(
    isMatch: isMatch,
    score: (fullScore * 1000).round() / 1000.0,
    tailScore: (tailScore * 1000).round() / 1000.0,
    progressRatio: isMatch ? 1.0 : (progressRatio * 1000).round() / 1000.0,
    matchedHeardEndIndex: bestEndJ,
    expectedSkeleton: expectedSkeleton,
    heardSkeleton: heardSkeleton,
  );
}
