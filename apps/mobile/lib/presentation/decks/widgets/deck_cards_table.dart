import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../../app/theme.dart';
import '../../../domain/deck/entities.dart';
import '../../shared/grouped_picker_sheet.dart';

/// Computes a card's active scheduling bucket taking suspension and burying into account.
String effectiveCardBucket(CardRecord card, int nowMs) {
  if (card.suspendedAt != null) return 'suspended';
  if (card.buriedUntil != null && card.buriedUntil! > nowMs) return 'buried';
  return card.schedulingState;
}

/// Formats a card's due timestamp in concise Arabic relative/date form.
String formatCardDueDateAr(CardRecord card, int nowMs) {
  final bucket = effectiveCardBucket(card, nowMs);
  if (bucket == 'suspended') return 'معلّقة';
  if (bucket == 'buried') return 'مدفونة';
  final dueAt = card.dueAt;
  if (dueAt == null) return 'غير مدروسة بعد';
  final diffMs = dueAt - nowMs;
  if (diffMs <= 0) return 'مستحقة الآن';
  final diffHours = diffMs / 3600000;
  if (diffHours < 24) {
    return 'بعد ${math.max(1, diffHours.round())} ساعة';
  }
  final dt = DateTime.fromMillisecondsSinceEpoch(dueAt);
  return '${dt.year}/${dt.month.toString().padLeft(2, '0')}/${dt.day.toString().padLeft(2, '0')}';
}

({String label, Color bg, Color fg}) cardSchedulingStyle(
  ShatibiThemePalette colors,
  CardRecord card,
  int nowMs,
) {
  switch (effectiveCardBucket(card, nowMs)) {
    case 'suspended':
      return (
        label: 'معلّقة',
        bg: colors.stateSuspended.withOpacity(0.18),
        fg: colors.stateSuspended,
      );
    case 'buried':
      return (
        label: 'مدفونة',
        bg: colors.stateBuried.withOpacity(0.20),
        fg: colors.isDark ? colors.stateBuried : const Color(0xFF8A661B),
      );
    case 'learning':
      return (
        label: 'قيد التعلّم',
        bg: colors.stateLearning.withOpacity(0.18),
        fg: colors.isDark ? colors.stateLearning : const Color(0xFFA35C14),
      );
    case 'relearning':
      return (
        label: 'إعادة تعلّم',
        bg: colors.stateRelearning.withOpacity(0.18),
        fg: colors.isDark ? colors.stateRelearning : colors.danger,
      );
    case 'young':
      return (
        label: 'حديثة',
        bg: colors.stateYoung.withOpacity(0.18),
        fg: colors.stateYoung,
      );
    case 'mature':
      return (
        label: 'متقنة',
        bg: colors.stateMature.withOpacity(0.18),
        fg: colors.stateMature,
      );
    default:
      return (
        label: 'جديدة',
        bg: colors.stateNew.withOpacity(0.18),
        fg: colors.stateNew,
      );
  }
}

/// Paginated, searchable, and filterable table card of all cards inside a deck.
class DeckCardsTableCard extends StatelessWidget {
  final List<CardRecord> filteredCards;
  final String unitSingularLabel;
  final int page;
  final int pageSize;
  final String bucketFilter;
  final ValueChanged<int> onPageChanged;
  final ValueChanged<int> onPageSizeChanged;
  final ValueChanged<String> onBucketFilterChanged;
  final ValueChanged<String> onSearchChanged;
  final Future<void> Function(CardRecord card, bool suspend) onToggleSuspend;

  const DeckCardsTableCard({
    super.key,
    required this.filteredCards,
    required this.unitSingularLabel,
    required this.page,
    required this.pageSize,
    required this.bucketFilter,
    required this.onPageChanged,
    required this.onPageSizeChanged,
    required this.onBucketFilterChanged,
    required this.onSearchChanged,
    required this.onToggleSuspend,
  });

  @override
  Widget build(BuildContext context) {
    final colors = context.shatibiColors;
    final now = DateTime.now().millisecondsSinceEpoch;
    final totalPages = math.max(1, (filteredCards.length / pageSize).ceil());
    final currentPage = page.clamp(1, totalPages);
    final startIdx = (currentPage - 1) * pageSize;
    final pagedCards = filteredCards.isEmpty
        ? const <CardRecord>[]
        : filteredCards.sublist(
            startIdx,
            math.min(startIdx + pageSize, filteredCards.length),
          );

    return Card(
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'جدول بطاقات الورد (${filteredCards.length})',
                            style: Theme.of(context)
                                .textTheme
                                .titleMedium
                                ?.copyWith(fontWeight: FontWeight.w800),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            'تصفّح المواضع ونطاق آياتها ومواعيد استحقاقها وحالاتها',
                            style: TextStyle(
                              fontSize: 12,
                              color: colors.muted,
                            ),
                          ),
                        ],
                      ),
                    ),
                    SizedBox(
                      width: 108,
                      child: GroupedPickerButton<int>(
                        label: 'لكل صفحة',
                        currentText: '$pageSize بطاقة',
                        selectedValue: pageSize,
                        groups: const [
                          PickerGroup(
                            options: [
                              PickerOption(value: 15, label: '١٥ بطاقة'),
                              PickerOption(value: 20, label: '٢٠ بطاقة'),
                              PickerOption(value: 50, label: '٥٠ بطاقة'),
                            ],
                          ),
                        ],
                        onSelected: onPageSizeChanged,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                TextField(
                  decoration: const InputDecoration(
                    hintText: 'بحث بالسورة، الحزب، أو الآية...',
                    prefixIcon: Icon(LucideIcons.search, size: 17),
                    isDense: true,
                  ),
                  onChanged: onSearchChanged,
                ),
                const SizedBox(height: 8),
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: Row(
                    children: [
                      for (final item in const [
                        ('all', 'الكل'),
                        ('new', 'جديدة'),
                        ('learning', 'تعلّم'),
                        ('young', 'حديثة'),
                        ('mature', 'متقنة'),
                        ('suspended', 'معلّقة'),
                      ])
                        Padding(
                          padding: const EdgeInsets.only(left: 6),
                          child: ChoiceChip(
                            showCheckmark: false,
                            selectedColor: colors.primary,
                            backgroundColor: colors.elevated,
                            labelStyle: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                              color: bucketFilter == item.$1
                                  ? colors.onPrimary
                                  : colors.text,
                            ),
                            label: Text(item.$2),
                            selected: bucketFilter == item.$1,
                            onSelected: (_) => onBucketFilterChanged(item.$1),
                          ),
                        ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          Divider(height: 1, color: colors.borderSubtle),
          if (pagedCards.isEmpty)
            Padding(
              padding: const EdgeInsets.all(28),
              child: Center(
                child: Text(
                  'لا توجد بطاقات تطابق معايير البحث أو التصفية المحدّدة.',
                  style: TextStyle(color: colors.muted),
                ),
              ),
            )
          else
            SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: ConstrainedBox(
                constraints: BoxConstraints(
                  minWidth: MediaQuery.of(context).size.width - 34,
                ),
                child: IntrinsicWidth(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const _TableHeader(),
                      for (int i = 0; i < pagedCards.length; i++)
                        _CardTableRow(
                          card: pagedCards[i],
                          nowMs: now,
                          unitSingularLabel: unitSingularLabel,
                          showBottomBorder: i < pagedCards.length - 1,
                          onToggleSuspend: onToggleSuspend,
                        ),
                    ],
                  ),
                ),
              ),
            ),
          if (totalPages > 1)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
              decoration: BoxDecoration(
                color: colors.bg,
                border: Border(
                  top: BorderSide(color: colors.borderSubtle),
                ),
              ),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  OutlinedButton(
                    style: OutlinedButton.styleFrom(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 12, vertical: 6),
                      minimumSize: const Size(0, 34),
                    ),
                    onPressed: currentPage > 1
                        ? () => onPageChanged(currentPage - 1)
                        : null,
                    child: const Text('السابق'),
                  ),
                  Text(
                    'صفحة $currentPage من $totalPages',
                    style: TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w700,
                      color: colors.text,
                    ),
                  ),
                  OutlinedButton(
                    style: OutlinedButton.styleFrom(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 12, vertical: 6),
                      minimumSize: const Size(0, 34),
                    ),
                    onPressed: currentPage < totalPages
                        ? () => onPageChanged(currentPage + 1)
                        : null,
                    child: const Text('التالي'),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

class _TableHeader extends StatelessWidget {
  const _TableHeader();

  @override
  Widget build(BuildContext context) {
    final colors = context.shatibiColors;
    final style = TextStyle(
      fontSize: 12,
      fontWeight: FontWeight.w700,
      color: colors.muted,
    );

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      decoration: BoxDecoration(
        color: colors.bg,
        border: Border(bottom: BorderSide(color: colors.border)),
      ),
      child: Row(
        children: [
          SizedBox(width: 112, child: Text('# / الموضع', style: style)),
          SizedBox(width: 168, child: Text('نطاق الآيات', style: style)),
          SizedBox(width: 82, child: Text('الحالة', style: style)),
          SizedBox(width: 96, child: Text('الاستحقاق', style: style)),
          SizedBox(width: 88, child: Text('الفاصل', style: style)),
          SizedBox(
            width: 48,
            child: Text('إجراء', textAlign: TextAlign.center, style: style),
          ),
        ],
      ),
    );
  }
}

class _CardTableRow extends StatelessWidget {
  final CardRecord card;
  final int nowMs;
  final String unitSingularLabel;
  final bool showBottomBorder;
  final Future<void> Function(CardRecord card, bool suspend) onToggleSuspend;

  const _CardTableRow({
    required this.card,
    required this.nowMs,
    required this.unitSingularLabel,
    required this.showBottomBorder,
    required this.onToggleSuspend,
  });

  @override
  Widget build(BuildContext context) {
    final colors = context.shatibiColors;
    final st = cardSchedulingStyle(colors, card, nowMs);
    final dueText = formatCardDueDateAr(card, nowMs);
    final label = card.contentRef.meta?.labelAr ??
        '${card.contentRef.start.surah}:${card.contentRef.start.ayah} – ${card.contentRef.end.surah}:${card.contentRef.end.ayah}';
    final opening = card.contentRef.meta?.openingSnippetAr;
    final isSuspended = card.suspendedAt != null;

    return Opacity(
      opacity: isSuspended ? 0.65 : 1.0,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
        decoration: BoxDecoration(
          border: showBottomBorder
              ? Border(
                  bottom: BorderSide(color: colors.borderSubtle),
                )
              : null,
        ),
        child: Row(
          children: [
            SizedBox(
              width: 112,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    card.ordinalLabel,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 13,
                      color: colors.primary,
                    ),
                  ),
                  Text(
                    '$unitSingularLabel ${card.partitionIndex + 1}',
                    style: TextStyle(
                      fontSize: 11,
                      color: colors.muted,
                    ),
                  ),
                ],
              ),
            ),
            SizedBox(
              width: 168,
              child: Padding(
                padding: const EdgeInsets.only(left: 8),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      label,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 12.5,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    if (opening != null && opening.isNotEmpty)
                      Text(
                        '﴿ $opening ... ﴾',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: 11.5,
                          color: colors.muted,
                        ),
                      ),
                  ],
                ),
              ),
            ),
            SizedBox(
              width: 82,
              child: Align(
                alignment: Alignment.centerRight,
                child: Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(
                    color: st.bg,
                    borderRadius: BorderRadius.circular(20),
                  ),
                  child: Text(
                    st.label,
                    style: TextStyle(
                      color: st.fg,
                      fontSize: 11,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ),
            ),
            SizedBox(
              width: 96,
              child: Text(
                dueText,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 12, color: colors.text),
              ),
            ),
            SizedBox(
              width: 88,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    '${card.intervalDays > 0 ? "${card.intervalDays} ي" : "—"} • ${card.reviewCount}',
                    style: TextStyle(
                      fontSize: 11.5,
                      color: colors.muted,
                    ),
                  ),
                  if (card.lapseCount > 0)
                    Text(
                      '${card.lapseCount} تعثّر',
                      style: TextStyle(
                        fontSize: 10.5,
                        color: colors.danger,
                      ),
                    ),
                ],
              ),
            ),
            SizedBox(
              width: 48,
              child: IconButton(
                padding: EdgeInsets.zero,
                constraints: const BoxConstraints(minWidth: 34, minHeight: 34),
                icon: Icon(
                  isSuspended
                      ? LucideIcons.playCircle
                      : LucideIcons.pauseCircle,
                  size: 18,
                  color: isSuspended ? colors.primary : colors.muted,
                ),
                tooltip: isSuspended ? 'إلغاء تعليق البطاقة' : 'تعليق البطاقة',
                onPressed: () => onToggleSuspend(card, !isSuspended),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
