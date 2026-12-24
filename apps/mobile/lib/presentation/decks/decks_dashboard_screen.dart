import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;
import 'dart:typed_data';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import '../../app/di.dart';
import '../../app/theme.dart';
import '../../application/deck_export_codec.dart';
import '../../application/deck_service.dart';
import '../../domain/common/errors.dart';
import '../../domain/deck/entities.dart';
import '../shared/deck_explainer_modal.dart';
import '../shared/due_count_box.dart';
import '../shared/mushaf_cover_thumb.dart';
import 'deck_detail_screen.dart';
import 'deck_stats_screen.dart';
import 'deck_wizard_screen.dart';
import 'exam_player_screen.dart';

class DecksDashboardScreen extends StatefulWidget {
  final AppContainer container;

  const DecksDashboardScreen({super.key, required this.container});

  @override
  State<DecksDashboardScreen> createState() => _DecksDashboardScreenState();
}

class _DecksDashboardScreenState extends State<DecksDashboardScreen> {
  static const int _pageSize = 6;

  List<DeckSummaryItem> _items = const [];
  final Map<String, Uint8List?> _coverCache = {};
  int _streak = 0;
  bool _studiedToday = false;
  bool _loading = true;
  String _searchQuery = '';
  int _page = 1;

  @override
  void initState() {
    super.initState();
    widget.container.addListener(_onUpdate);
    _load();
  }

  @override
  void dispose() {
    widget.container.removeListener(_onUpdate);
    super.dispose();
  }

  void _onUpdate() {
    if (mounted) _load();
  }

  Future<void> _load() async {
    final summaries =
        await widget.container.deckService.listDecksWithSummaries();
    final streakInfo =
        await widget.container.deckService.getGlobalDailyStreak();
    for (final s in summaries) {
      final slug = s.mushaf?.slug;
      if (slug != null && !_coverCache.containsKey(slug)) {
        _coverCache[slug] =
            await widget.container.packageStore.readCoverImage(slug);
      }
    }
    if (!mounted) return;
    setState(() {
      _items = summaries;
      _streak = streakInfo.currentStreak;
      _studiedToday = streakInfo.studiedToday;
      _loading = false;
    });
  }

  Future<void> _importShatibiBundle() async {
    final result = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: const ['shatibi', 'json'],
      withData: true,
    );
    if (result == null || result.files.isEmpty) return;

    final file = result.files.first;
    final bytes = file.bytes ??
        (file.path != null ? await File(file.path!).readAsBytes() : null);
    if (bytes == null) return;

    try {
      final raw = jsonDecode(utf8.decode(bytes));
      final bundle = decodeDeckExportBundle(raw);
      final imported =
          await widget.container.deckService.importDeckBundle(bundle);
      widget.container.notifyDataChanged();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('تم استيراد الورد "${imported.title}".')),
      );
    } on DomainError catch (err) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(err.message),
          backgroundColor: ShatibiColors.danger,
        ),
      );
    } catch (err) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('تعذّر قراءة ملف الورد: $err'),
          backgroundColor: ShatibiColors.danger,
        ),
      );
    }
  }

  Future<void> _exportDeck(Deck deck) async {
    try {
      final bundle =
          await widget.container.deckService.exportDeckBundle(deck.id);
      final encoded = encodeDeckExportBundle(bundle);
      final tempDir = await getTemporaryDirectory();
      final safeName = deck.title
          .replaceAll(RegExp(r'[^\w\u0600-\u06FF-]+'), '_')
          .replaceAll(RegExp(r'_+'), '_');
      final file = File(p.join(
        tempDir.path,
        '${safeName.isEmpty ? "shatibi_deck" : safeName}.shatibi',
      ));
      await file.writeAsString(jsonEncode(encoded));
      await Share.shareXFiles(
        [XFile(file.path)],
        subject: 'ورد ${deck.title} — منصة الإمام الشاطبي',
      );
    } catch (err) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('تعذّر تصدير الورد: $err'),
          backgroundColor: ShatibiColors.danger,
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Center(
        child: CircularProgressIndicator(color: ShatibiColors.primary),
      );
    }

    final filtered = _items.where((it) {
      if (_searchQuery.trim().isNotEmpty) {
        final q = _searchQuery.trim().toLowerCase();
        return it.deck.title.toLowerCase().contains(q) ||
            (it.mushaf?.title.toLowerCase().contains(q) ?? false);
      }
      return true;
    }).toList();

    final totalPages = math.max(1, (filtered.length / _pageSize).ceil());
    final currentPage = _page.clamp(1, totalPages);
    final start = (currentPage - 1) * _pageSize;
    final pageItems = filtered.isEmpty
        ? const <DeckSummaryItem>[]
        : filtered.sublist(start, math.min(start + _pageSize, filtered.length));

    final dueReviewsTotal = _items.fold<int>(
      0,
      (s, it) => s + it.dueCounts.learning + it.dueCounts.review,
    );
    final newTodayTotal = _items.fold<int>(
      0,
      (s, it) => s + it.dueCounts.newAvailable,
    );

    return Scaffold(
      backgroundColor: Colors.transparent,
      floatingActionButton: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.end,
        children: [
          FloatingActionButton.extended(
            heroTag: 'import_deck_fab',
            backgroundColor: ShatibiColors.surface,
            foregroundColor: ShatibiColors.primary,
            elevation: 2,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(10),
              side: const BorderSide(color: ShatibiColors.border),
            ),
            onPressed: _importShatibiBundle,
            icon: const Icon(LucideIcons.fileUp, size: 17),
            label: const Text('استيراد ورد'),
          ),
          const SizedBox(height: 10),
          FloatingActionButton.extended(
            heroTag: 'create_deck_fab',
            onPressed: () async {
              final created = await Navigator.of(context).push<bool>(
                MaterialPageRoute<bool>(
                  builder: (_) => DeckWizardScreen(container: widget.container),
                ),
              );
              if (created == true) await _load();
            },
            icon: const Icon(LucideIcons.folderPlus, size: 18),
            label: const Text('ورد جديد'),
          ),
        ],
      ),
      body: RefreshIndicator(
        onRefresh: _load,
        color: ShatibiColors.primary,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 140),
          children: [
            // Web-parity gradient hero banner
            Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(16),
                gradient: const LinearGradient(
                  begin: Alignment.topRight,
                  end: Alignment.bottomLeft,
                  colors: [
                    Color(0xFF144E35),
                    Color(0xFF1E6346),
                    Color(0xFF2B7556),
                  ],
                ),
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: Text(
                          'لوحة الأوراد والمراجعة اليومية',
                          style: TextStyle(
                            color: ShatibiColors.surface,
                            fontSize: 22,
                            fontWeight: FontWeight.w800,
                            height: 1.25,
                          ),
                        ),
                      ),
                      SizedBox(width: 10),
                      DeckExplainerTriggerButton(
                        variant: DeckExplainerTriggerVariant.bannerIcon,
                      ),
                    ],
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      _HeroStatBox(
                        label: 'مراجعات اليوم',
                        value: '$dueReviewsTotal',
                      ),
                      const SizedBox(width: 8),
                      _HeroStatBox(
                        label: 'بطاقات جديدة',
                        value: '$newTodayTotal',
                        valueColor: const Color(0xFFF0CE7E),
                      ),
                      const SizedBox(width: 8),
                      _HeroStatBox(
                        label: 'المواظبة',
                        value: '$_streak ي',
                        icon: LucideIcons.flame,
                        iconColor: _studiedToday
                            ? const Color(0xFFF0CE7E)
                            : Colors.white60,
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),

            // Search bar (no category/mutoon filter — all decks are Quran)
            TextField(
              decoration: const InputDecoration(
                hintText: 'ابحث في الأوراد...',
                prefixIcon: Icon(LucideIcons.search, size: 18),
                isDense: true,
              ),
              onChanged: (v) => setState(() {
                _searchQuery = v;
                _page = 1;
              }),
            ),
            const SizedBox(height: 14),

            if (pageItems.isEmpty)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 48),
                child: Column(
                  children: [
                    const Icon(
                      LucideIcons.bookOpen,
                      size: 48,
                      color: ShatibiColors.accent,
                    ),
                    const SizedBox(height: 12),
                    Text(
                      _items.isEmpty
                          ? 'لا توجد أوراد حفظ بعد — ابدأ بإنشاء وردك القرآني الأول.'
                          : 'لا توجد أوراد تطابق معايير البحث الحالية.',
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                        color: ShatibiColors.muted,
                        height: 1.6,
                      ),
                    ),
                  ],
                ),
              )
            else ...[
              for (final item in pageItems)
                Padding(
                  padding: const EdgeInsets.only(bottom: 14),
                  child: _WebParityDeckCard(
                    item: item,
                    coverBytes: item.mushaf != null
                        ? _coverCache[item.mushaf!.slug]
                        : null,
                    onPlay: () async {
                      await Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => ExamPlayerScreen(
                            container: widget.container,
                            deckId: item.deck.id,
                          ),
                        ),
                      );
                      await _load();
                    },
                    onOpenDetails: () async {
                      await Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => DeckDetailScreen(
                            container: widget.container,
                            deckId: item.deck.id,
                          ),
                        ),
                      );
                      await _load();
                    },
                    onOpenStats: () async {
                      await Navigator.of(context).push(
                        MaterialPageRoute<void>(
                          builder: (_) => DeckStatsScreen(
                            container: widget.container,
                            deckId: item.deck.id,
                          ),
                        ),
                      );
                      await _load();
                    },
                    onExport: () => _exportDeck(item.deck),
                  ),
                ),
              if (totalPages > 1)
                Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    OutlinedButton.icon(
                      onPressed: currentPage > 1
                          ? () => setState(() => _page = currentPage - 1)
                          : null,
                      icon: const Icon(LucideIcons.chevronRight, size: 16),
                      label: const Text('السابق'),
                    ),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 14),
                      child: Text(
                        'صفحة $currentPage من $totalPages',
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                    ),
                    OutlinedButton.icon(
                      onPressed: currentPage < totalPages
                          ? () => setState(() => _page = currentPage + 1)
                          : null,
                      icon: const Icon(LucideIcons.chevronLeft, size: 16),
                      label: const Text('التالي'),
                    ),
                  ],
                ),
            ],
          ],
        ),
      ),
    );
  }
}

class _HeroStatBox extends StatelessWidget {
  final String label;
  final String value;
  final Color valueColor;
  final IconData? icon;
  final Color? iconColor;

  const _HeroStatBox({
    required this.label,
    required this.value,
    this.valueColor = Colors.white,
    this.icon,
    this.iconColor,
  });

  @override
  Widget build(BuildContext context) {
    return Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
        decoration: BoxDecoration(
          color: Colors.white.withOpacity(0.11),
          borderRadius: BorderRadius.circular(10),
          border: Border.all(color: Colors.white.withOpacity(0.18)),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                if (icon != null) ...[
                  Icon(icon, size: 13, color: iconColor),
                  const SizedBox(width: 4),
                ],
                Expanded(
                  child: Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(color: Colors.white70, fontSize: 11),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 3),
            Text(
              value,
              style: TextStyle(
                color: valueColor,
                fontSize: 18,
                fontWeight: FontWeight.w800,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _WebParityDeckCard extends StatelessWidget {
  final DeckSummaryItem item;
  final Uint8List? coverBytes;
  final VoidCallback onPlay;
  final VoidCallback onOpenDetails;
  final VoidCallback onOpenStats;
  final VoidCallback onExport;

  const _WebParityDeckCard({
    required this.item,
    required this.coverBytes,
    required this.onPlay,
    required this.onOpenDetails,
    required this.onOpenStats,
    required this.onExport,
  });

  String _lastReviewedLabel() {
    if (item.studiedToday) return 'آخر تسميع: اليوم';
    if (item.lastReviewedAt == null) return 'لم يُسمَّع بعد';
    final diffDays =
        ((DateTime.now().millisecondsSinceEpoch - item.lastReviewedAt!) /
                86400000)
            .floor();
    if (diffDays <= 1) return 'آخر تسميع: أمس';
    if (diffDays <= 10) return 'آخر تسميع: منذ $diffDays أيام';
    return 'مُسمَّع سابقاً';
  }

  @override
  Widget build(BuildContext context) {
    final labels = getDeckUnitLabels(item.deck.partitioningConfig);
    final dueTotal = item.dueCounts.learning +
        item.dueCounts.review +
        item.dueCounts.newAvailable;
    final learnedCount = (item.stateBreakdown['young'] ?? 0) +
        (item.stateBreakdown['mature'] ?? 0);
    final total = item.deck.totalCards;
    final pct = total > 0 ? ((learnedCount / total) * 100).round() : 0;

    return Card(
      child: InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: onOpenDetails,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              // Top row: Mushaf cover + title/badges + quick actions
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  if (item.mushaf != null) ...[
                    MushafCoverThumb(
                      mushaf: item.mushaf!,
                      coverBytes: coverBytes,
                      width: 54,
                      height: 78,
                    ),
                    const SizedBox(width: 12),
                  ],
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Wrap(
                          spacing: 6,
                          runSpacing: 4,
                          children: [
                            if (item.mushaf != null)
                              Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 8, vertical: 2),
                                decoration: BoxDecoration(
                                  color: ShatibiColors.elevated,
                                  borderRadius: BorderRadius.circular(14),
                                  border:
                                      Border.all(color: ShatibiColors.border),
                                ),
                                child: Text(
                                  item.mushaf!.title,
                                  style: const TextStyle(
                                    fontSize: 11,
                                    fontWeight: FontWeight.w600,
                                    color: ShatibiColors.primary,
                                  ),
                                ),
                              ),
                            Container(
                              padding: const EdgeInsets.symmetric(
                                  horizontal: 8, vertical: 2),
                              decoration: BoxDecoration(
                                color: item.studiedToday
                                    ? ShatibiColors.successSoft
                                    : ShatibiColors.bg,
                                borderRadius: BorderRadius.circular(14),
                              ),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(
                                    LucideIcons.clock,
                                    size: 11,
                                    color: item.studiedToday
                                        ? ShatibiColors.success
                                        : ShatibiColors.muted,
                                  ),
                                  const SizedBox(width: 4),
                                  Text(
                                    _lastReviewedLabel(),
                                    style: TextStyle(
                                      fontSize: 11,
                                      color: item.studiedToday
                                          ? ShatibiColors.success
                                          : ShatibiColors.muted,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 6),
                        Text(
                          item.deck.title,
                          style: const TextStyle(
                            fontSize: 19.5,
                            fontWeight: FontWeight.w800,
                            color: ShatibiColors.text,
                            height: 1.25,
                          ),
                        ),
                        if (item.deck.description != null &&
                            item.deck.description!.isNotEmpty) ...[
                          const SizedBox(height: 2),
                          Text(
                            item.deck.description!,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: Theme.of(context).textTheme.bodySmall,
                          ),
                        ],
                      ],
                    ),
                  ),
                  IconButton(
                    icon: const Icon(LucideIcons.download,
                        size: 17, color: ShatibiColors.muted),
                    tooltip: 'تصدير (.shatibi)',
                    onPressed: onExport,
                  ),
                ],
              ),
              const SizedBox(height: 12),

              // Mastery Progress Box (matches web)
              Container(
                padding:
                    const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                decoration: BoxDecoration(
                  color: ShatibiColors.bg,
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: ShatibiColors.borderSubtle),
                ),
                child: Column(
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.spaceBetween,
                      children: [
                        const Text(
                          'تقدّم الحفظ',
                          style: TextStyle(
                            fontSize: 12.5,
                            color: ShatibiColors.muted,
                          ),
                        ),
                        Text(
                          '$learnedCount / $total ${labels.singular} ($pct%)',
                          style: const TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w700,
                            color: ShatibiColors.primary,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(999),
                      child: LinearProgressIndicator(
                        value: (pct / 100.0).clamp(0.0, 1.0),
                        minHeight: 7,
                        color: ShatibiColors.primary,
                        backgroundColor: ShatibiColors.elevated,
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 10),

              // 3-Column Due Grid (matches web)
              Row(
                children: [
                  DueCountBox(
                    label: 'جديد اليوم',
                    value: item.dueCounts.newAvailable,
                    color: ShatibiColors.stateNew,
                  ),
                  const SizedBox(width: 8),
                  DueCountBox(
                    label: 'قيد التثبيت',
                    value: item.dueCounts.learning,
                    color: ShatibiColors.stateLearning,
                  ),
                  const SizedBox(width: 8),
                  DueCountBox(
                    label: 'مراجعة مستحقة',
                    value: item.dueCounts.review,
                    color: ShatibiColors.primary,
                  ),
                ],
              ),
              const SizedBox(height: 12),

              // Actions Row (identical button radii)
              Row(
                children: [
                  Expanded(
                    child: FilledButton.icon(
                      onPressed: onPlay,
                      icon: const Icon(LucideIcons.play, size: 16),
                      label: Text(
                        dueTotal > 0
                            ? 'ابدأ التسميع ($dueTotal)'
                            : 'مراجعة وتسميع',
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  OutlinedButton.icon(
                    onPressed: onOpenStats,
                    icon: const Icon(LucideIcons.barChart, size: 16),
                    label: const Text('الإحصائيات'),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}
