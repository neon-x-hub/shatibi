import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../../app/theme.dart';
import '../../../domain/content/providers.dart';

/// Mutashabihat similarity profile tab inside [AyahInfoSheet].
class AyahMutashabihatTab extends StatelessWidget {
  final ScrollController scrollController;
  final bool loading;
  final AyahMutashabihatProfile? profile;
  final Set<String>? concealedAyahKeys;
  final void Function(int page)? onNavigateToPage;

  const AyahMutashabihatTab({
    super.key,
    required this.scrollController,
    required this.loading,
    required this.profile,
    this.concealedAyahKeys,
    this.onNavigateToPage,
  });

  ({String label, Color color}) _tierBadge(
    ShatibiThemePalette colors,
    String tier,
  ) {
    switch (tier) {
      case 'extreme':
        return (label: 'تشابه شديد جداً', color: colors.danger);
      case 'high':
        return (label: 'تشابه مرتفع', color: colors.warning);
      case 'moderate':
        return (label: 'تشابه متوسط', color: colors.accent);
      default:
        return (label: 'تشابه منخفض', color: colors.secondary);
    }
  }

  String _stripTashkeel(String s) {
    return s
        .replaceAll(
            RegExp(r'[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]'),
            '')
        .replaceAll(RegExp(r'[أإآٱ]'), 'ا')
        .replaceAll('ى', 'ي')
        .trim();
  }

  Widget _buildHighlightedAyahText(
    ShatibiThemePalette colors,
    String textAr,
    List<String> sharedNgrams,
  ) {
    if (sharedNgrams.isEmpty) {
      return Text(
        '﴿ $textAr ﴾',
        style: TextStyle(
          fontSize: 15,
          height: 1.85,
          color: colors.text,
        ),
      );
    }
    final ngTokens = <String>{};
    for (final ng in sharedNgrams) {
      for (final w in _stripTashkeel(ng).split(RegExp(r'\s+'))) {
        if (w.length >= 2) ngTokens.add(w);
      }
    }
    final words = textAr.split(RegExp(r'\s+'));
    return Text.rich(
      TextSpan(
        style: TextStyle(
          fontSize: 15,
          height: 1.85,
          color: colors.text,
        ),
        children: [
          const TextSpan(text: '﴿ '),
          for (int i = 0; i < words.length; i++) ...[
            TextSpan(
              text: words[i],
              style: ngTokens.contains(_stripTashkeel(words[i]))
                  ? TextStyle(
                      backgroundColor: colors.accentSoft,
                      fontWeight: FontWeight.w800,
                      color: colors.primary,
                    )
                  : null,
            ),
            if (i < words.length - 1) const TextSpan(text: ' '),
          ],
          const TextSpan(text: ' ﴾'),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.shatibiColors;
    if (loading) {
      return Center(
        child: CircularProgressIndicator(color: colors.primary),
      );
    }
    if (profile == null) {
      return Center(
        child: Text(
          'لا تتوفر بيانات متشابهات.',
          style: TextStyle(color: colors.muted),
        ),
      );
    }

    final prof = profile!;
    final badge = _tierBadge(colors, prof.tier);

    return ListView(
      controller: scrollController,
      padding: const EdgeInsets.all(16),
      children: [
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          decoration: BoxDecoration(
            color: colors.bg,
            borderRadius: BorderRadius.circular(10),
            border: Border.all(color: colors.borderSubtle),
          ),
          child: Row(
            children: [
              Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'مؤشر التشابه اللفظي D(A)',
                    style: TextStyle(
                      fontSize: 11.5,
                      color: colors.muted,
                    ),
                  ),
                  Text(
                    prof.confusabilityScore.toStringAsFixed(1),
                    style: TextStyle(
                      fontSize: 18,
                      fontWeight: FontWeight.w800,
                      color: colors.primary,
                    ),
                  ),
                ],
              ),
              const Spacer(),
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                decoration: BoxDecoration(
                  color: badge.color.withOpacity(0.14),
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: badge.color.withOpacity(0.45)),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(LucideIcons.gitCompareArrows,
                        size: 14, color: badge.color),
                    const SizedBox(width: 6),
                    Text(
                      badge.label,
                      style: TextStyle(
                        color: badge.color,
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        if (prof.competitors.isEmpty)
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: colors.bg,
              borderRadius: BorderRadius.circular(10),
            ),
            child: Text(
              'لا توجد آيات أخرى تشترك مع هذه الآية في تراكيب لفظية متشابهة (آية منفردة).',
              textAlign: TextAlign.center,
              style: TextStyle(color: colors.muted),
            ),
          )
        else
          for (final c in prof.competitors)
            Builder(builder: (ctx) {
              final compKey = '${c.ref.surah}:${c.ref.ayah}';
              final isConcealedInExam =
                  concealedAyahKeys?.contains(compKey) ?? false;
              return Card(
                color: colors.bg,
                margin: const EdgeInsets.only(bottom: 10),
                child: Padding(
                  padding: const EdgeInsets.all(13),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              'سورة ${c.surahNameAr} • الآية ${c.ref.ayah}',
                              style: TextStyle(
                                fontWeight: FontWeight.w700,
                                color: colors.primary,
                              ),
                            ),
                          ),
                          Text(
                            'التقارب: ${c.similarityScore.toStringAsFixed(0)}',
                            style: TextStyle(
                              fontSize: 11.5,
                              color: colors.muted,
                            ),
                          ),
                          if (c.canonicalPageInMushaf != null &&
                              onNavigateToPage != null &&
                              !isConcealedInExam) ...[
                            const SizedBox(width: 8),
                            OutlinedButton.icon(
                              style: OutlinedButton.styleFrom(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 8, vertical: 4),
                                minimumSize: const Size(0, 28),
                              ),
                              onPressed: () {
                                Navigator.pop(ctx);
                                onNavigateToPage!(c.canonicalPageInMushaf!);
                              },
                              icon: const Icon(LucideIcons.externalLink,
                                  size: 13),
                              label: Text(
                                'ص ${c.canonicalPageInMushaf}',
                                style: const TextStyle(fontSize: 11.5),
                              ),
                            ),
                          ],
                        ],
                      ),
                      const SizedBox(height: 8),
                      if (isConcealedInExam)
                        Text(
                          '(نص الآية مخفي لأنها تقع ضمن الجزء غير المكشوف من بطاقة الاختبار الحالية)',
                          style: TextStyle(
                            fontSize: 13,
                            color: colors.muted,
                            fontStyle: FontStyle.italic,
                          ),
                        )
                      else ...[
                        _buildHighlightedAyahText(
                          colors,
                          c.textAr,
                          c.sharedNgrams,
                        ),
                        if (c.sharedNgrams.isNotEmpty) ...[
                          const SizedBox(height: 8),
                          Wrap(
                            spacing: 6,
                            runSpacing: 6,
                            children: [
                              for (final ng in c.sharedNgrams.take(5))
                                Container(
                                  padding: const EdgeInsets.symmetric(
                                      horizontal: 8, vertical: 3),
                                  decoration: BoxDecoration(
                                    color: colors.accentSoft,
                                    borderRadius: BorderRadius.circular(6),
                                  ),
                                  child: Text(
                                    '«$ng»',
                                    style: TextStyle(
                                      fontSize: 11.5,
                                      fontWeight: FontWeight.w700,
                                      color: colors.text,
                                    ),
                                  ),
                                ),
                            ],
                          ),
                        ],
                      ],
                    ],
                  ),
                ),
              );
            }),
      ],
    );
  }
}
