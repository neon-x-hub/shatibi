import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../app/di.dart';
import '../../app/theme.dart';
import '../../domain/deck/entities.dart';
import 'exam_player_screen.dart';

class DeckStatsScreen extends StatefulWidget {
  final AppContainer container;
  final String deckId;

  const DeckStatsScreen({
    super.key,
    required this.container,
    required this.deckId,
  });

  @override
  State<DeckStatsScreen> createState() => _DeckStatsScreenState();
}

class _DeckStatsScreenState extends State<DeckStatsScreen> {
  static const _bucketsOrder = [
    'new',
    'learning',
    'relearning',
    'young',
    'mature',
    'suspended',
    'buried',
  ];

  static const _bucketLabels = <String, String>{
    'new': 'جديدة',
    'learning': 'قيد التعلّم',
    'relearning': 'إعادة تعلّم',
    'young': 'حديثة',
    'mature': 'متقنة',
    'suspended': 'معلّقة',
    'buried': 'مدفونة',
  };

  Map<String, Color> _bucketColorsFor(ShatibiThemePalette colors) => {
        'new': colors.stateNew,
        'learning': colors.stateLearning,
        'relearning': colors.stateRelearning,
        'young': colors.stateYoung,
        'mature': colors.stateMature,
        'suspended': colors.stateSuspended,
        'buried': colors.stateBuried,
      };

  static const _heatmapColorsLight = <Color>[
    Color(0xFFEFE7D8),
    Color(0xFFC6DEC9),
    Color(0xFF7FB08E),
    Color(0xFF3B7255),
    Color(0xFF144E35),
  ];

  static const _heatmapColorsDark = <Color>[
    Color(0xFF1A1C18),
    Color(0xFF163B2A),
    Color(0xFF1E5C40),
    Color(0xFF288D60),
    Color(0xFF33C888),
  ];

  Deck? _deck;
  MushafRecord? _mushaf;
  List<CardRecord> _suspendedCards = const [];
  ({
    String studyDayKey,
    int todayNewLearnedCount,
    int todayReviewsCount,
    int todayStudyDurationMs,
    int totalCards,
    int reviewedCards,
    int totalReviews,
    double retentionRatePct,
    Map<String, int> bucketCounts,
    Map<String, double> bucketPercentages,
    List<({String dateKey, int dueCount, int overdueBacklogCount})> futureDue,
    List<
        ({
          String dateKey,
          int reviewCount,
          int intensityLevel
        })> activityCalendar,
  })? _stats;

  int _forecastDays = 30;
  String? _selectedHeatmapLabel;
  bool _loading = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    final deck = await widget.container.repos.decks.findById(widget.deckId);
    if (deck == null) {
      if (mounted) Navigator.of(context).pop();
      return;
    }
    final mushaf = await widget.container.repos.mushafs.findById(deck.mushafId);
    final allCards = await widget.container.repos.cards.findByDeckId(deck.id);
    final stats = await widget.container.deckService.getDetailedDeckStats(
      deck.id,
      forecastDays: _forecastDays,
    );
    if (!mounted) return;
    setState(() {
      _deck = deck;
      _mushaf = mushaf;
      _suspendedCards = allCards.where((c) => c.suspendedAt != null).toList();
      _stats = stats;
      _loading = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.shatibiColors;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final heatmapColors = isDark ? _heatmapColorsDark : _heatmapColorsLight;
    final bucketColors = _bucketColorsFor(colors);

    if (_loading || _deck == null || _stats == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('إحصائيات الورد')),
        body: Center(
          child: CircularProgressIndicator(color: colors.primary),
        ),
      );
    }

    final deck = _deck!;
    final stats = _stats!;
    final unit = getDeckUnitLabels(deck.partitioningConfig);
    final minutesToday = (stats.todayStudyDurationMs / 60000).round();
    final maxForecast = stats.futureDue.fold<int>(
      1,
      (m, e) => math.max(m, e.dueCount),
    );

    // Group 365 days into weekly columns for heatmap
    final weeks =
        <List<({String dateKey, int reviewCount, int intensityLevel})>>[];
    for (int i = 0; i < stats.activityCalendar.length; i += 7) {
      final end = math.min(i + 7, stats.activityCalendar.length);
      weeks.add(stats.activityCalendar.sublist(i, end));
    }

    return Scaffold(
      appBar: AppBar(
        title: Text('إحصائيات «${deck.title}»'),
        actions: [
          TextButton.icon(
            onPressed: () async {
              await Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => ExamPlayerScreen(
                    container: widget.container,
                    deckId: deck.id,
                  ),
                ),
              );
              await _load();
            },
            icon: const Icon(LucideIcons.play, size: 17),
            label: const Text('تسميع'),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        color: colors.primary,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 36),
          children: [
            Text(
              '${_mushaf != null ? "${_mushaf!.title} • " : ""}اليوم الدراسي: ${stats.studyDayKey}',
              style: Theme.of(context).textTheme.bodySmall,
            ),
            const SizedBox(height: 12),

            // 1. Today KPI grid
            GridView.count(
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              crossAxisCount: 2,
              childAspectRatio: 1.98,
              crossAxisSpacing: 10,
              mainAxisSpacing: 10,
              children: [
                _KpiCard(
                  icon: LucideIcons.trendingUp,
                  color: colors.stateNew,
                  title: '${unit.plural} جديدة اليوم',
                  value: '${stats.todayNewLearnedCount}',
                  subtitle: 'السقف اليومي: ${deck.dailyNewLimit}',
                ),
                _KpiCard(
                  icon: LucideIcons.flame,
                  color: colors.primary,
                  title: 'مراجعات اليوم',
                  value: '${stats.todayReviewsCount}',
                  subtitle: 'الإجمالي: ${stats.totalReviews} مراجعة',
                ),
                _KpiCard(
                  icon: LucideIcons.clock,
                  color: colors.accent,
                  title: 'زمن التسميع اليوم',
                  value: '$minutesToday د',
                  subtitle: 'نسبة الثبات: ${stats.retentionRatePct.round()}%',
                ),
                _KpiCard(
                  icon: LucideIcons.layers,
                  color: colors.secondary,
                  title: 'إجمالي ${unit.definitePlural}',
                  value: '${stats.totalCards}',
                  subtitle: 'المدروسة: ${stats.reviewedCards}',
                ),
              ],
            ),
            const SizedBox(height: 16),

            // 2. Future Due Forecast
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            'توقعات المراجعات القادمة',
                            style: Theme.of(context)
                                .textTheme
                                .titleMedium
                                ?.copyWith(fontWeight: FontWeight.w800),
                          ),
                        ),
                        Container(
                          decoration: BoxDecoration(
                            color: colors.surface,
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(color: colors.border),
                          ),
                          clipBehavior: Clip.antiAlias,
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              for (final opt in const [
                                (14, '١٤ي'),
                                (30, '٣٠ي'),
                                (60, '٦٠ي'),
                              ])
                                InkWell(
                                  onTap: () {
                                    if (_forecastDays == opt.$1) return;
                                    setState(() => _forecastDays = opt.$1);
                                    _load();
                                  },
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 11,
                                      vertical: 7,
                                    ),
                                    decoration: BoxDecoration(
                                      color: _forecastDays == opt.$1
                                          ? colors.primary
                                          : colors.surface,
                                    ),
                                    child: Text(
                                      opt.$2,
                                      style: TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w700,
                                        color: _forecastDays == opt.$1
                                            ? colors.onPrimary
                                            : colors.text,
                                      ),
                                    ),
                                  ),
                                ),
                            ],
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 14),
                    Container(
                      height: 162,
                      padding: const EdgeInsets.fromLTRB(8, 10, 8, 6),
                      decoration: BoxDecoration(
                        color: colors.bg,
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: colors.borderSubtle),
                      ),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.end,
                        children: [
                          for (int i = 0; i < stats.futureDue.length; i++)
                            Expanded(
                              child: Padding(
                                padding:
                                    const EdgeInsets.symmetric(horizontal: 0.7),
                                child: Tooltip(
                                  message:
                                      '${stats.futureDue[i].dateKey}: ${stats.futureDue[i].dueCount} مستحقة',
                                  child: Column(
                                    mainAxisAlignment: MainAxisAlignment.end,
                                    children: [
                                      if (stats.futureDue[i].dueCount > 0 &&
                                          stats.futureDue.length <= 30)
                                        Padding(
                                          padding:
                                              const EdgeInsets.only(bottom: 2),
                                          child: FittedBox(
                                            fit: BoxFit.scaleDown,
                                            child: Text(
                                              '${stats.futureDue[i].dueCount}',
                                              style: TextStyle(
                                                fontSize: 9.5,
                                                fontWeight: FontWeight.w700,
                                                color: colors.muted,
                                              ),
                                            ),
                                          ),
                                        ),
                                      Expanded(
                                        child: Align(
                                          alignment: Alignment.bottomCenter,
                                          child: FractionallySizedBox(
                                            heightFactor:
                                                stats.futureDue[i].dueCount == 0
                                                    ? 0.04
                                                    : (stats.futureDue[i]
                                                                .dueCount /
                                                            maxForecast)
                                                        .clamp(0.08, 1.0),
                                            alignment: Alignment.bottomCenter,
                                            child: Container(
                                              decoration: BoxDecoration(
                                                color: stats.futureDue[i]
                                                            .dueCount ==
                                                        0
                                                    ? colors.elevated
                                                    : (i == 0
                                                        ? colors.accent
                                                        : colors.primary),
                                                borderRadius:
                                                    BorderRadius.circular(3),
                                              ),
                                            ),
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 6),
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        Text(
                          'اليوم (${stats.futureDue.first.dateKey})',
                          style: Theme.of(context).textTheme.bodySmall,
                        ),
                        Text(
                          stats.futureDue.last.dateKey,
                          style: Theme.of(context).textTheme.bodySmall,
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 16),

            // 3. 7-Bucket Distribution Donut + Table
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'توزيع حالات البطاقات (١٠٠٪)',
                      style: Theme.of(context)
                          .textTheme
                          .titleMedium
                          ?.copyWith(fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 14),
                    Row(
                      children: [
                        SizedBox(
                          width: 132,
                          height: 132,
                          child: CustomPaint(
                            painter: _DonutPainter(
                              slices: [
                                for (final b in _bucketsOrder)
                                  if ((stats.bucketCounts[b] ?? 0) > 0)
                                    (
                                      count: stats.bucketCounts[b]!,
                                      color: bucketColors[b]!,
                                    ),
                              ],
                              total: stats.totalCards,
                              trackColor: colors.elevated,
                            ),
                            child: Center(
                              child: Column(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Text(
                                    '${stats.totalCards}',
                                    style: TextStyle(
                                      fontSize: 20,
                                      fontWeight: FontWeight.w800,
                                      color: colors.text,
                                    ),
                                  ),
                                  Text(
                                    unit.singular,
                                    style: TextStyle(
                                      fontSize: 11.5,
                                      color: colors.muted,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                        const SizedBox(width: 16),
                        Expanded(
                          child: Column(
                            children: [
                              for (final b in _bucketsOrder)
                                Padding(
                                  padding:
                                      const EdgeInsets.symmetric(vertical: 3),
                                  child: Row(
                                    children: [
                                      Container(
                                        width: 10,
                                        height: 10,
                                        decoration: BoxDecoration(
                                          color: bucketColors[b],
                                          borderRadius:
                                              BorderRadius.circular(3),
                                        ),
                                      ),
                                      const SizedBox(width: 8),
                                      Expanded(
                                        child: Text(
                                          _bucketLabels[b]!,
                                          style:
                                              const TextStyle(fontSize: 12.5),
                                        ),
                                      ),
                                      Text(
                                        '${stats.bucketCounts[b] ?? 0}',
                                        style: const TextStyle(
                                            fontWeight: FontWeight.w700,
                                            fontSize: 12.5),
                                      ),
                                      const SizedBox(width: 8),
                                      SizedBox(
                                        width: 44,
                                        child: Text(
                                          '${(stats.bucketPercentages[b] ?? 0).toStringAsFixed(1)}%',
                                          textAlign: TextAlign.end,
                                          style: TextStyle(
                                              fontSize: 11.5,
                                              color: colors.muted),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 16),

            // 4. 365-day Annual Activity Heatmap
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'سجل المواظبة والنشاط السنوي (٣٦٥ يوماً)',
                      style: Theme.of(context)
                          .textTheme
                          .titleMedium
                          ?.copyWith(fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      _selectedHeatmapLabel ??
                          'اضغط على أي مربع لعرض تفاصيل اليوم',
                      style: TextStyle(
                        fontSize: 12.5,
                        color: colors.primary,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const SizedBox(height: 10),
                    Directionality(
                      textDirection: TextDirection.ltr,
                      child: SingleChildScrollView(
                        scrollDirection: Axis.horizontal,
                        reverse: true,
                        child: Container(
                          padding: const EdgeInsets.all(10),
                          decoration: BoxDecoration(
                            color: colors.bg,
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(color: colors.borderSubtle),
                          ),
                          child: Row(
                            children: [
                              for (final week in weeks)
                                Padding(
                                  padding: const EdgeInsets.only(right: 3),
                                  child: Column(
                                    children: [
                                      for (final day in week)
                                        GestureDetector(
                                          onTap: () {
                                            setState(() {
                                              _selectedHeatmapLabel =
                                                  '${day.dateKey}: ${day.reviewCount} مراجعة مكتملة';
                                            });
                                          },
                                          child: Container(
                                            width: 12,
                                            height: 12,
                                            margin: const EdgeInsets.only(
                                                bottom: 3),
                                            decoration: BoxDecoration(
                                              color: heatmapColors[
                                                  day.intensityLevel],
                                              borderRadius:
                                                  BorderRadius.circular(3),
                                            ),
                                          ),
                                        ),
                                    ],
                                  ),
                                ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),

            // 5. Suspended cards reactivation
            if (_suspendedCards.isNotEmpty) ...[
              const SizedBox(height: 16),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'البطاقات المعلّقة (${_suspendedCards.length})',
                        style: Theme.of(context)
                            .textTheme
                            .titleMedium
                            ?.copyWith(fontWeight: FontWeight.w800),
                      ),
                      const SizedBox(height: 8),
                      for (final c in _suspendedCards)
                        ListTile(
                          contentPadding: EdgeInsets.zero,
                          title: Text(c.ordinalLabel,
                              style:
                                  const TextStyle(fontWeight: FontWeight.w700)),
                          subtitle: c.contentRef.meta?.labelAr != null
                              ? Text(c.contentRef.meta!.labelAr!)
                              : null,
                          trailing: OutlinedButton.icon(
                            onPressed: () async {
                              await widget.container.deckService
                                  .suspendCard(c.id, suspend: false);
                              widget.container.notifyDataChanged();
                              await _load();
                            },
                            icon: const Icon(LucideIcons.rotateCcw, size: 17),
                            label: const Text('إعادة تفعيل'),
                          ),
                        ),
                    ],
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class _KpiCard extends StatelessWidget {
  final IconData icon;
  final Color color;
  final String title;
  final String value;
  final String subtitle;

  const _KpiCard({
    required this.icon,
    required this.color,
    required this.title,
    required this.value,
    required this.subtitle,
  });

  @override
  Widget build(BuildContext context) {
    final colors = context.shatibiColors;
    return Card(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Row(
              children: [
                Icon(icon, size: 15, color: color),
                const SizedBox(width: 6),
                Expanded(
                  child: Text(
                    title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 11.5,
                      color: colors.muted,
                    ),
                  ),
                ),
              ],
            ),
            Text(
              value,
              style: TextStyle(
                fontSize: 20,
                fontWeight: FontWeight.w800,
                color: color,
                height: 1.15,
              ),
            ),
            Text(
              subtitle,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 10.5, color: colors.muted),
            ),
          ],
        ),
      ),
    );
  }
}

class _DonutPainter extends CustomPainter {
  final List<({int count, Color color})> slices;
  final int total;
  final Color trackColor;

  const _DonutPainter({
    required this.slices,
    required this.total,
    required this.trackColor,
  });

  @override
  void paint(Canvas canvas, Size size) {
    final center = Offset(size.width / 2, size.height / 2);
    final radius = (math.min(size.width, size.height) - 22) / 2;
    const stroke = 18.0;

    canvas.drawCircle(
      center,
      radius,
      Paint()
        ..color = trackColor
        ..style = PaintingStyle.stroke
        ..strokeWidth = stroke,
    );

    if (total <= 0) return;
    double startAngle = -math.pi / 2;
    for (final s in slices) {
      final sweep = (s.count / total) * math.pi * 2;
      canvas.drawArc(
        Rect.fromCircle(center: center, radius: radius),
        startAngle,
        sweep,
        false,
        Paint()
          ..color = s.color
          ..style = PaintingStyle.stroke
          ..strokeWidth = stroke
          ..strokeCap = StrokeCap.butt,
      );
      startAngle += sweep;
    }
  }

  @override
  bool shouldRepaint(covariant _DonutPainter old) =>
      old.total != total ||
      old.slices != slices ||
      old.trackColor != trackColor;
}
