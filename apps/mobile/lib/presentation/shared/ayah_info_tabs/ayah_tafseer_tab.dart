import 'package:flutter/material.dart';
import '../../../app/theme.dart';
import '../../../domain/content/providers.dart';
import '../grouped_picker_sheet.dart';
import '../mushaf_ui_pickers.dart';

/// Tafseer commentary tab inside [AyahInfoSheet].
class AyahTafseerTab extends StatelessWidget {
  final ScrollController scrollController;
  final String selectedTafseerId;
  final TafseerSource activeTafseer;
  final bool loading;
  final TafseerEntry? entry;
  final ValueChanged<String> onSelectTafseer;

  const AyahTafseerTab({
    super.key,
    required this.scrollController,
    required this.selectedTafseerId,
    required this.activeTafseer,
    required this.loading,
    required this.entry,
    required this.onSelectTafseer,
  });

  @override
  Widget build(BuildContext context) {
    final colors = context.shatibiColors;
    return ListView(
      controller: scrollController,
      padding: const EdgeInsets.all(16),
      children: [
        GroupedPickerButton<String>(
          label: 'مصدر التفسير',
          currentText: '${activeTafseer.title} (${activeTafseer.languageName})',
          selectedValue: selectedTafseerId,
          groups: buildTafseerPickerGroups(),
          onSelected: onSelectTafseer,
        ),
        const SizedBox(height: 14),
        if (loading)
          Center(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: CircularProgressIndicator(color: colors.primary),
            ),
          )
        else if (entry == null || entry!.text.trim().isEmpty)
          Text(
            'تعذّر جلب نصّ التفسير حالياً. تأكّد من اتصال الإنترنت.',
            style: TextStyle(color: colors.muted),
          )
        else
          SelectableText(
            entry!.text,
            textDirection: entry!.isRtl ? TextDirection.rtl : TextDirection.ltr,
            style: TextStyle(
              fontSize: 15.5,
              height: 1.85,
              color: colors.text,
            ),
          ),
      ],
    );
  }
}
