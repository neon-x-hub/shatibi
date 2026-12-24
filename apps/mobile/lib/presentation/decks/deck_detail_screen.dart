import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import '../../app/di.dart';
import '../../app/theme.dart';
import '../../application/deck_export_codec.dart';
import '../../application/deck_service.dart';
import '../../domain/deck/entities.dart';
import '../../domain/scheduling/types.dart';
import 'deck_stats_screen.dart';
import 'exam_player_screen.dart';
import 'widgets/deck_cards_table.dart';
import 'widgets/deck_study_cards.dart';

class DeckDetailScreen extends StatefulWidget {
  final AppContainer container;
  final String deckId;

  const DeckDetailScreen({
    super.key,
    required this.container,
    required this.deckId,
  });

  @override
  State<DeckDetailScreen> createState() => _DeckDetailScreenState();
}

class _DeckDetailScreenState extends State<DeckDetailScreen> {
  Deck? _deck;
  MushafRecord? _mushaf;
  List<CardRecord> _cards = const [];
  DueQueueCounts _plannedCounts = const DueQueueCounts(
    learning: 0,
    review: 0,
    newAvailable: 0,
    newIntroducedToday: 0,
  );
  bool _loading = true;

  // Custom study builder state (matches web /decks/[id])
  CustomStudyMode _customMode = CustomStudyMode.extraNew;
  int _extraNewCount = 3;
  int _aheadDays = 3;
  int _fromHizb = 1;
  int _toHizb = 5;

  // Paginated Cards Browser state
  int _page = 1;
  int _pageSize = 20;
  String _bucketFilter = 'all';
  String _searchQuery = '';

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final deck = await widget.container.repos.decks.findById(widget.deckId);
    if (deck == null) {
      if (mounted) Navigator.of(context).pop();
      return;
    }
    final mushaf = await widget.container.repos.mushafs.findById(deck.mushafId);
    final cards = await widget.container.repos.cards.findByDeckId(deck.id);
    final session = await widget.container.deckService.getNextSession(
      deckId: deck.id,
      mode: CustomStudyMode.planned,
    );
    if (!mounted) return;
    setState(() {
      _deck = deck;
      _mushaf = mushaf;
      _cards = cards;
      _plannedCounts = session.queue.counts;
      _loading = false;
    });
  }

  Future<void> _exportDeck() async {
    final deck = _deck;
    if (deck == null) return;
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
      await Share.shareXFiles([XFile(file.path)], subject: deck.title);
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

  Future<void> _deleteDeck() async {
    final deck = _deck;
    if (deck == null) return;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('حذف الورد'),
        content: Text(
          'هل أنت متأكد من حذف "${deck.title}" وجميع بطاقاته وسجلات مراجعته؟',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('إلغاء'),
          ),
          FilledButton(
            style:
                FilledButton.styleFrom(backgroundColor: ShatibiColors.danger),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('حذف'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    await widget.container.deckService.deleteDeck(deck.id);
    widget.container.notifyDataChanged();
    if (mounted) Navigator.of(context).pop();
  }

  Future<void> _openExam(
    CustomStudyMode mode, {
    int? extraNew,
    int? aheadDays,
    int? fromHizb,
    int? toHizb,
  }) async {
    await Navigator.of(context).push(
      MaterialPageRoute<void>(
        builder: (_) => ExamPlayerScreen(
          container: widget.container,
          deckId: widget.deckId,
          studyMode: mode,
          extraNew: extraNew,
          aheadDays: aheadDays,
          fromHizb: fromHizb,
          toHizb: toHizb,
        ),
      ),
    );
    await _load();
  }

  @override
  Widget build(BuildContext context) {
    if (_loading || _deck == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('تفاصيل الورد')),
        body: const Center(
          child: CircularProgressIndicator(color: ShatibiColors.primary),
        ),
      );
    }

    final deck = _deck!;
    final labels = getDeckUnitLabels(deck.partitioningConfig);
    final now = DateTime.now().millisecondsSinceEpoch;
    final horizon30d = now + 30 * 86400000;

    bool isActive(CardRecord c) =>
        c.suspendedAt == null &&
        (c.buriedUntil == null || c.buriedUntil! <= now);

    final activeCards = _cards.where(isActive).toList();
    final remainingUnseenNew = activeCards
        .where((c) => c.schedulingState == 'new' && c.reviewCount == 0)
        .length;
    final ahead30dCount = activeCards
        .where((c) => c.dueAt != null && c.dueAt! <= horizon30d)
        .length;
    final lapsedCount = activeCards
        .where((c) => c.lapseCount > 0 || c.schedulingState == 'relearning')
        .length;

    final filteredCards = _cards.where((c) {
      if (_bucketFilter != 'all' &&
          effectiveCardBucket(c, now) != _bucketFilter) {
        return false;
      }
      if (_searchQuery.trim().isNotEmpty) {
        final q = _searchQuery.trim().toLowerCase();
        final lbl = (c.contentRef.meta?.labelAr ?? '').toLowerCase();
        return c.ordinalLabel.toLowerCase().contains(q) || lbl.contains(q);
      }
      return true;
    }).toList();

    return Scaffold(
      appBar: AppBar(
        title: Text(deck.title),
        actions: [
          IconButton(
            icon: const Icon(LucideIcons.barChart, size: 20),
            tooltip: 'صفحة الإحصائيات المفصّلة',
            onPressed: () {
              Navigator.of(context).push(
                MaterialPageRoute<void>(
                  builder: (_) => DeckStatsScreen(
                    container: widget.container,
                    deckId: deck.id,
                  ),
                ),
              );
            },
          ),
          IconButton(
            icon: const Icon(LucideIcons.share, size: 20),
            tooltip: 'تصدير (.shatibi)',
            onPressed: _exportDeck,
          ),
          IconButton(
            icon: const Icon(LucideIcons.trash2, size: 20),
            tooltip: 'حذف الورد',
            onPressed: _deleteDeck,
          ),
        ],
      ),
      body: ListView(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 36),
        children: [
          if (_mushaf != null ||
              (deck.description != null && deck.description!.isNotEmpty)) ...[
            Wrap(
              spacing: 8,
              runSpacing: 6,
              children: [
                if (_mushaf != null)
                  _HeaderBadgePill(
                    text:
                        '${_mushaf!.title} • ${_mushaf!.riwayah.labelAr.split(' ').first}',
                    textColor: ShatibiColors.primary,
                  ),
                _HeaderBadgePill(
                  text:
                      'السقف اليومي: ${deck.dailyNewLimit} ${labels.singular}/يوم',
                  textColor: ShatibiColors.text,
                ),
              ],
            ),
            if (deck.description != null && deck.description!.isNotEmpty) ...[
              const SizedBox(height: 6),
              Text(
                deck.description!,
                style:
                    const TextStyle(fontSize: 13.5, color: ShatibiColors.muted),
              ),
            ],
            const SizedBox(height: 12),
          ],
          PlannedStudyCard(
            dailyNewLimit: deck.dailyNewLimit,
            counts: _plannedCounts,
            onStartPlanned: () => _openExam(CustomStudyMode.planned),
          ),
          const SizedBox(height: 16),
          CustomStudyCard(
            mode: _customMode,
            extraNewCount: _extraNewCount,
            aheadDays: _aheadDays,
            fromHizb: _fromHizb,
            toHizb: _toHizb,
            remainingUnseenNew: remainingUnseenNew,
            ahead30dCount: ahead30dCount,
            lapsedCount: lapsedCount,
            totalActiveCards: activeCards.length,
            onModeChanged: (m) => setState(() => _customMode = m),
            onExtraNewChanged: (v) => setState(() => _extraNewCount = v),
            onAheadDaysChanged: (v) => setState(() => _aheadDays = v),
            onFromHizbChanged: (v) => setState(() {
              _fromHizb = v;
              if (_toHizb < v) _toHizb = v;
            }),
            onToHizbChanged: (v) => setState(() {
              _toHizb = v;
              if (_fromHizb > v) _fromHizb = v;
            }),
            onStartCustom: () => _openExam(
              _customMode,
              extraNew: _extraNewCount,
              aheadDays: _aheadDays,
              fromHizb: _fromHizb,
              toHizb: _toHizb,
            ),
          ),
          const SizedBox(height: 18),
          DeckCardsTableCard(
            filteredCards: filteredCards,
            unitSingularLabel: labels.singular,
            page: _page,
            pageSize: _pageSize,
            bucketFilter: _bucketFilter,
            onPageChanged: (p) => setState(() => _page = p),
            onPageSizeChanged: (ps) => setState(() {
              _pageSize = ps;
              _page = 1;
            }),
            onBucketFilterChanged: (b) => setState(() {
              _bucketFilter = b;
              _page = 1;
            }),
            onSearchChanged: (q) => setState(() {
              _searchQuery = q;
              _page = 1;
            }),
            onToggleSuspend: (card, suspend) async {
              await widget.container.deckService.suspendCard(
                card.id,
                suspend: suspend,
              );
              await _load();
            },
          ),
        ],
      ),
    );
  }
}

class _HeaderBadgePill extends StatelessWidget {
  final String text;
  final Color textColor;

  const _HeaderBadgePill({required this.text, required this.textColor});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: ShatibiColors.elevated,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: ShatibiColors.border),
      ),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 12,
          fontWeight: FontWeight.w700,
          color: textColor,
        ),
      ),
    );
  }
}
