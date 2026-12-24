import 'dart:math' as math;
import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../../app/theme.dart';
import '../../../application/deck_service.dart';
import '../../../domain/scheduling/types.dart';
import '../../shared/due_count_box.dart';
import '../../shared/grouped_picker_sheet.dart';

/// Displays the daily planned FSRS study card summary and launch button.
class PlannedStudyCard extends StatelessWidget {
  final int dailyNewLimit;
  final DueQueueCounts counts;
  final VoidCallback onStartPlanned;

  const PlannedStudyCard({
    super.key,
    required this.dailyNewLimit,
    required this.counts,
    required this.onStartPlanned,
  });

  @override
  Widget build(BuildContext context) {
    final totalPlannedToday =
        counts.learning + counts.review + counts.newAvailable;

    return Card(
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(height: 4, color: ShatibiColors.primary),
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Expanded(
                      child: Text(
                        'الدراسة المخطّطة لليوم',
                        style: TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.w800,
                          color: ShatibiColors.primary,
                        ),
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 10, vertical: 3),
                      decoration: BoxDecoration(
                        color: ShatibiColors.elevated,
                        borderRadius: BorderRadius.circular(20),
                        border: Border.all(color: ShatibiColors.border),
                      ),
                      child: const Text(
                        'الجدول المعتاد',
                        style: TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w700,
                          color: ShatibiColors.primary,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Text(
                  'ادرس حصتك اليومية المجدولة تلقائياً وفق خوارزمية التكرار المتباعد وسقف الحفظ اليومي المحدّد ($dailyNewLimit بطاقات جديدة).',
                  style: const TextStyle(
                    fontSize: 13,
                    height: 1.55,
                    color: ShatibiColors.muted,
                  ),
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    DueCountBox(
                      label: 'جديد متاح اليوم',
                      value: counts.newAvailable,
                      color: ShatibiColors.stateNew,
                      bordered: true,
                      valueFontSize: 22,
                      padding: const EdgeInsets.symmetric(
                          vertical: 10, horizontal: 6),
                      borderRadius: 10,
                    ),
                    const SizedBox(width: 8),
                    DueCountBox(
                      label: 'قيد التثبيت',
                      value: counts.learning,
                      color: ShatibiColors.stateLearning,
                      bordered: true,
                      valueFontSize: 22,
                      padding: const EdgeInsets.symmetric(
                          vertical: 10, horizontal: 6),
                      borderRadius: 10,
                    ),
                    const SizedBox(width: 8),
                    DueCountBox(
                      label: 'مراجعة مستحقة',
                      value: counts.review,
                      color: ShatibiColors.primary,
                      bordered: true,
                      valueFontSize: 22,
                      padding: const EdgeInsets.symmetric(
                          vertical: 10, horizontal: 6),
                      borderRadius: 10,
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                if (totalPlannedToday > 0)
                  SizedBox(
                    width: double.infinity,
                    height: 46,
                    child: FilledButton.icon(
                      onPressed: onStartPlanned,
                      icon: const Icon(LucideIcons.play, size: 17),
                      label: Text(
                        'بدء الدراسة المخطّطة ($totalPlannedToday بطاقة)',
                      ),
                    ),
                  )
                else
                  Container(
                    width: double.infinity,
                    padding: const EdgeInsets.symmetric(
                        horizontal: 14, vertical: 12),
                    decoration: BoxDecoration(
                      color: ShatibiColors.successSoft,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: const Text(
                      'أتممت حصة اليوم المخطّطة بالكامل! يمكنك بدء جلسة دراسة مخصّصة من البطاقة المجاورة في أي وقت.',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w700,
                        color: ShatibiColors.success,
                        height: 1.45,
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Interactive custom-study builder card supporting extra new, ahead, lapsed, and hizb cram sessions.
class CustomStudyCard extends StatelessWidget {
  final CustomStudyMode mode;
  final int extraNewCount;
  final int aheadDays;
  final int fromHizb;
  final int toHizb;
  final int remainingUnseenNew;
  final int ahead30dCount;
  final int lapsedCount;
  final int totalActiveCards;
  final ValueChanged<CustomStudyMode> onModeChanged;
  final ValueChanged<int> onExtraNewChanged;
  final ValueChanged<int> onAheadDaysChanged;
  final ValueChanged<int> onFromHizbChanged;
  final ValueChanged<int> onToHizbChanged;
  final VoidCallback onStartCustom;

  const CustomStudyCard({
    super.key,
    required this.mode,
    required this.extraNewCount,
    required this.aheadDays,
    required this.fromHizb,
    required this.toHizb,
    required this.remainingUnseenNew,
    required this.ahead30dCount,
    required this.lapsedCount,
    required this.totalActiveCards,
    required this.onModeChanged,
    required this.onExtraNewChanged,
    required this.onAheadDaysChanged,
    required this.onFromHizbChanged,
    required this.onToHizbChanged,
    required this.onStartCustom,
  });

  bool get _canLaunch =>
      (mode == CustomStudyMode.extraNew && remainingUnseenNew > 0) ||
      (mode == CustomStudyMode.reviewAhead && ahead30dCount > 0) ||
      (mode == CustomStudyMode.lapsed && lapsedCount > 0) ||
      (mode == CustomStudyMode.hizbCram && totalActiveCards > 0);

  @override
  Widget build(BuildContext context) {
    return Card(
      clipBehavior: Clip.antiAlias,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(height: 4, color: ShatibiColors.accent),
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    const Expanded(
                      child: Text(
                        'دراسة مخصّصة لهذا اليوم',
                        style: TextStyle(
                          fontSize: 18,
                          fontWeight: FontWeight.w800,
                          color: ShatibiColors.text,
                        ),
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 10, vertical: 3),
                      decoration: BoxDecoration(
                        color: ShatibiColors.accentSoft,
                        borderRadius: BorderRadius.circular(20),
                      ),
                      child: const Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Icon(LucideIcons.sparkles,
                              size: 12, color: ShatibiColors.text),
                          SizedBox(width: 4),
                          Text(
                            'متاحة دائماً',
                            style: TextStyle(
                              fontSize: 11.5,
                              fontWeight: FontWeight.w700,
                              color: ShatibiColors.text,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                const Text(
                  'خصّص جلسة إضافية لزيادة ورد اليوم، المراجعة الاستباقية لأيام قادمة، أو تثبيت الأحزاب حتى بعد إتمام حصتك اليومية.',
                  style: TextStyle(
                    fontSize: 13,
                    height: 1.55,
                    color: ShatibiColors.muted,
                  ),
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: _CustomModePill(
                        label: 'زيادة البطاقات الجديدة',
                        icon: LucideIcons.plus,
                        selected: mode == CustomStudyMode.extraNew,
                        onTap: () => onModeChanged(CustomStudyMode.extraNew),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: _CustomModePill(
                        label: 'مراجعة استباقية لأيام قادمة',
                        icon: LucideIcons.clock,
                        selected: mode == CustomStudyMode.reviewAhead,
                        onTap: () => onModeChanged(CustomStudyMode.reviewAhead),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Row(
                  children: [
                    Expanded(
                      child: _CustomModePill(
                        label: 'مراجعة البطاقات المتعثّرة',
                        icon: LucideIcons.flame,
                        selected: mode == CustomStudyMode.lapsed,
                        onTap: () => onModeChanged(CustomStudyMode.lapsed),
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: _CustomModePill(
                        label: 'تسميع نطاق أحزاب محدّد',
                        icon: LucideIcons.bookOpen,
                        selected: mode == CustomStudyMode.hizbCram,
                        onTap: () => onModeChanged(CustomStudyMode.hizbCram),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Container(
                  width: double.infinity,
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: ShatibiColors.bg,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: ShatibiColors.borderSubtle),
                  ),
                  child: _buildModeControls(),
                ),
                const SizedBox(height: 14),
                SizedBox(
                  width: double.infinity,
                  height: 46,
                  child: FilledButton.icon(
                    style: FilledButton.styleFrom(
                      backgroundColor: ShatibiColors.accent,
                      foregroundColor: ShatibiColors.text,
                      disabledBackgroundColor:
                          ShatibiColors.accent.withOpacity(0.42),
                      disabledForegroundColor:
                          ShatibiColors.text.withOpacity(0.55),
                    ),
                    onPressed: _canLaunch ? onStartCustom : null,
                    icon: const Icon(LucideIcons.sparkles, size: 17),
                    label: Text(
                      _canLaunch
                          ? 'بدء جلسة الدراسة المخصّصة الآن'
                          : 'لا توجد بطاقات متوفرة لهذا الخيار حالياً',
                    ),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _buildModeControls() {
    switch (mode) {
      case CustomStudyMode.extraNew:
        final maxExtra = math.max(1, remainingUnseenNew);
        return Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'عدد البطاقات الجديدة الإضافية لهذه الجلسة:',
                    style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    'المتبقي غير المدروس في الورد: $remainingUnseenNew بطاقة',
                    style: const TextStyle(
                      fontSize: 11.5,
                      color: ShatibiColors.muted,
                    ),
                  ),
                ],
              ),
            ),
            _StepperBadge(
              value: extraNewCount.clamp(1, maxExtra),
              min: 1,
              max: maxExtra,
              onChanged: onExtraNewChanged,
            ),
          ],
        );
      case CustomStudyMode.reviewAhead:
        return Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'تقديم مراجعة المستحقة خلال (أيام):',
                    style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    'البطاقات المجدولة خلال ٣٠ يوماً قادمة: $ahead30dCount بطاقة',
                    style: const TextStyle(
                      fontSize: 11.5,
                      color: ShatibiColors.muted,
                    ),
                  ),
                ],
              ),
            ),
            _StepperBadge(
              value: aheadDays,
              min: 1,
              max: 60,
              onChanged: onAheadDaysChanged,
            ),
          ],
        );
      case CustomStudyMode.lapsed:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'تركيز على المواضع التي سبق التعثّر فيها',
              style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
            ),
            const SizedBox(height: 2),
            Text(
              'عدد البطاقات المتعثّرة المتوفرة حالياً: $lapsedCount بطاقة.',
              style: const TextStyle(fontSize: 12, color: ShatibiColors.muted),
            ),
          ],
        );
      case CustomStudyMode.hizbCram:
        final hizbGroups = [
          PickerGroup<int>(
            options: List.generate(
              60,
              (i) => PickerOption(value: i + 1, label: 'الحزب ${i + 1}'),
            ),
          ),
        ];
        return Row(
          children: [
            Expanded(
              child: GroupedPickerButton<int>(
                label: 'من الحزب',
                currentText: 'الحزب $fromHizb',
                selectedValue: fromHizb,
                groups: hizbGroups,
                onSelected: onFromHizbChanged,
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: GroupedPickerButton<int>(
                label: 'إلى الحزب',
                currentText: 'الحزب $toHizb',
                selectedValue: toHizb,
                groups: hizbGroups,
                onSelected: onToHizbChanged,
              ),
            ),
          ],
        );
      case CustomStudyMode.planned:
        return const SizedBox.shrink();
    }
  }
}

class _CustomModePill extends StatelessWidget {
  final String label;
  final IconData icon;
  final bool selected;
  final VoidCallback onTap;

  const _CustomModePill({
    required this.label,
    required this.icon,
    required this.selected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(8),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 9),
        decoration: BoxDecoration(
          color: selected ? ShatibiColors.elevated : ShatibiColors.bg,
          borderRadius: BorderRadius.circular(8),
          border: Border.all(
            color: selected ? ShatibiColors.primary : ShatibiColors.border,
            width: selected ? 1.5 : 1.0,
          ),
        ),
        child: Row(
          children: [
            Icon(
              icon,
              size: 14,
              color: selected ? ShatibiColors.primary : ShatibiColors.text,
            ),
            const SizedBox(width: 6),
            Expanded(
              child: Text(
                label,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
                  color: selected ? ShatibiColors.primary : ShatibiColors.text,
                  height: 1.25,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _StepperBadge extends StatelessWidget {
  final int value;
  final int min;
  final int max;
  final ValueChanged<int> onChanged;

  const _StepperBadge({
    required this.value,
    required this.min,
    required this.max,
    required this.onChanged,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        IconButton(
          icon: const Icon(LucideIcons.circleMinus, size: 20),
          onPressed: value > min ? () => onChanged(value - 1) : null,
        ),
        Container(
          constraints: const BoxConstraints(minWidth: 34),
          alignment: Alignment.center,
          child: Text(
            '$value',
            style: const TextStyle(
              fontWeight: FontWeight.w800,
              fontSize: 15,
              color: ShatibiColors.text,
            ),
          ),
        ),
        IconButton(
          icon: const Icon(LucideIcons.circlePlus, size: 20),
          onPressed: value < max ? () => onChanged(value + 1) : null,
        ),
      ],
    );
  }
}
