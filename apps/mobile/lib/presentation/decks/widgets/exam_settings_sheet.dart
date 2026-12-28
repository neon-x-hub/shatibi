import 'package:flutter/material.dart';
import '../../../app/theme.dart';
import '../../../domain/content/providers.dart';
import '../../shared/grouped_picker_sheet.dart';
import '../../shared/mushaf_ui_pickers.dart';

/// Shows the examination session settings modal (page fit, auto-reveal speed,
/// auto-recitation toggle, reciter, recitation speed, and repeat count).
Future<void> showExamPlayerSettingsSheet({
  required BuildContext context,
  required String mushafTitle,
  required List<Reciter> reciters,
  required String initialFitMode,
  required double initialRevealSpeed,
  required bool initialAutoPlayRecitation,
  required String initialReciterId,
  required double initialReciteSpeed,
  required int initialReciteRepeat,
  required ValueChanged<String> onFitModeChanged,
  required ValueChanged<double> onRevealSpeedChanged,
  required ValueChanged<bool> onAutoPlayChanged,
  required ValueChanged<String> onReciterChanged,
  required ValueChanged<double> onReciteSpeedChanged,
  required ValueChanged<int> onReciteRepeatChanged,
}) {
  final reciterGroups = buildReciterPickerGroups(reciters);
  var fitMode = initialFitMode;
  var revealSpeed = initialRevealSpeed;
  var autoPlayRecitation = initialAutoPlayRecitation;
  var reciterId = initialReciterId;
  var reciteSpeed = initialReciteSpeed;
  var reciteRepeat = initialReciteRepeat;

  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    backgroundColor: context.shatibiColors.surface,
    builder: (ctx) {
      final colors = ctx.shatibiColors;
      return StatefulBuilder(
        builder: (ctx, setSheetState) {
          final activeRec = resolveReciterById(reciters, reciterId);

          return Padding(
            padding: const EdgeInsets.fromLTRB(18, 4, 18, 28),
            child: ListView(
              shrinkWrap: true,
              children: [
                Text(
                  'إعدادات جلسة التسميع',
                  style: Theme.of(ctx).textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w800,
                        color: colors.primary,
                      ),
                ),
                const SizedBox(height: 14),
                GroupedPickerButton<String>(
                  label: 'حجم عرض الصفحة ($mushafTitle)',
                  currentText: mushafFitModeLabel(fitMode),
                  selectedValue:
                      fitMode == 'floating' ? 'floating' : 'fill_screen',
                  groups: buildMushafFitModeGroups(),
                  onSelected: (v) {
                    fitMode = v;
                    setSheetState(() {});
                    onFitModeChanged(v);
                  },
                ),
                Divider(height: 24, color: colors.border),
                Text(
                  'سرعة الكشف التلقائي (${revealSpeed.toStringAsFixed(2)}x)',
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
                const SizedBox(height: 6),
                Wrap(
                  spacing: 6,
                  children: [
                    for (final sp in const [0.5, 0.75, 1.0, 1.25, 1.5, 2.0])
                      ChoiceChip(
                        showCheckmark: false,
                        selectedColor: colors.primary,
                        backgroundColor: colors.elevated,
                        labelStyle: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: (revealSpeed - sp).abs() < 0.04
                              ? colors.onPrimary
                              : colors.text,
                        ),
                        label: Text('${sp}x'),
                        selected: (revealSpeed - sp).abs() < 0.04,
                        onSelected: (_) {
                          revealSpeed = sp;
                          setSheetState(() {});
                          onRevealSpeedChanged(sp);
                        },
                      ),
                  ],
                ),
                Divider(height: 24, color: colors.border),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('تشغيل التلاوة تلقائياً بعد كشف كل آية'),
                  value: autoPlayRecitation,
                  onChanged: (v) {
                    autoPlayRecitation = v;
                    setSheetState(() {});
                    onAutoPlayChanged(v);
                  },
                ),
                const SizedBox(height: 8),
                GroupedPickerButton<String>(
                  label: 'قارئ التلاوة التلقائية',
                  currentText:
                      '${activeRec.nameAr} • ${activeRec.riwayah.labelAr}',
                  selectedValue: reciterId,
                  groups: reciterGroups,
                  onSelected: (v) {
                    reciterId = v;
                    setSheetState(() {});
                    onReciterChanged(v);
                  },
                ),
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          const Text('سرعة التلاوة',
                              style: TextStyle(fontSize: 12.5)),
                          const SizedBox(height: 4),
                          Wrap(
                            spacing: 6,
                            children: [
                              for (final sp in const [0.75, 1.0, 1.25])
                                ChoiceChip(
                                  showCheckmark: false,
                                  selectedColor: colors.primary,
                                  backgroundColor: colors.elevated,
                                  labelStyle: TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w700,
                                    color: (reciteSpeed - sp).abs() < 0.04
                                        ? colors.onPrimary
                                        : colors.text,
                                  ),
                                  label: Text('${sp}x'),
                                  selected: (reciteSpeed - sp).abs() < 0.04,
                                  onSelected: (_) {
                                    reciteSpeed = sp;
                                    setSheetState(() {});
                                    onReciteSpeedChanged(sp);
                                  },
                                ),
                            ],
                          ),
                        ],
                      ),
                    ),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text('التكرار',
                            style: TextStyle(fontSize: 12.5)),
                        const SizedBox(height: 4),
                        Wrap(
                          spacing: 6,
                          children: [
                            for (final rep in const [1, 2, 3])
                              ChoiceChip(
                                showCheckmark: false,
                                selectedColor: colors.primary,
                                backgroundColor: colors.elevated,
                                labelStyle: TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w700,
                                  color: reciteRepeat == rep
                                      ? colors.onPrimary
                                      : colors.text,
                                ),
                                label: Text('${rep}x'),
                                selected: reciteRepeat == rep,
                                onSelected: (_) {
                                  reciteRepeat = rep;
                                  setSheetState(() {});
                                  onReciteRepeatChanged(rep);
                                },
                              ),
                          ],
                        ),
                      ],
                    ),
                  ],
                ),
              ],
            ),
          );
        },
      );
    },
  );
}
