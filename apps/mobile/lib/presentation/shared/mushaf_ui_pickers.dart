import '../../domain/content/providers.dart';
import '../../domain/quran/types.dart';
import '../../infrastructure/content/providers_impl.dart';
import 'grouped_picker_sheet.dart';

/// Canonical display label for a Mushaf page display mode (`fill_screen` | `floating`).
String mushafFitModeLabel(String mode) {
  return mode == 'floating'
      ? 'صفحة متوازنة (الحفاظ على الأبعاد)'
      : 'ملء الشاشة (١٠٠٪ عرض + ارتفاع)';
}

/// Option groups for choosing between full-screen stretch and aspect-preserved Mushaf framing.
List<PickerGroup<String>> buildMushafFitModeGroups({bool detailed = false}) {
  return [
    PickerGroup(
      options: [
        PickerOption(
          value: 'fill_screen',
          label: detailed
              ? 'ملء الشاشة بالكامل (عرض + ارتفاع ١٠٠٪)'
              : 'ملء الشاشة (١٠٠٪ عرض + ارتفاع)',
          subtitle: detailed
              ? 'يملأ المساحة المتاحة كاملة على الشاشة (الافتراضي)'
              : null,
        ),
        PickerOption(
          value: 'floating',
          label: 'صفحة متوازنة (الحفاظ على الأبعاد)',
          subtitle: detailed ? 'يحافظ على التناسب الأصلي لصفحة المصحف' : null,
        ),
      ],
    ),
  ];
}

/// Groups reciters by their Qiraah/Riwayah for grouped selector sheets.
List<PickerGroup<String>> buildReciterPickerGroups(List<Reciter> reciters) {
  final byRiwayah = <QiraahRiwayah, List<PickerOption<String>>>{};
  for (final reciter in reciters) {
    (byRiwayah[reciter.riwayah] ??= []).add(
      PickerOption(
        value: reciter.id,
        label: reciter.nameAr,
        subtitle: reciter.nameEn,
      ),
    );
  }
  return [
    for (final entry in byRiwayah.entries)
      PickerGroup(groupTitle: entry.key.labelAr, options: entry.value),
  ];
}

/// Finds a reciter by ID, falling back to the first available reciter.
Reciter resolveReciterById(List<Reciter> reciters, String reciterId) {
  return reciters.firstWhere(
    (r) => r.id == reciterId,
    orElse: () => reciters.first,
  );
}

/// Groups built-in tafseer sources by language name.
List<PickerGroup<String>> buildTafseerPickerGroups() {
  final byLang = <String, List<PickerOption<String>>>{};
  for (final source in builtInTafseerSources) {
    (byLang[source.languageName] ??= []).add(
      PickerOption(
        value: source.id,
        label: source.title,
        subtitle: source.author,
      ),
    );
  }
  return [
    for (final entry in byLang.entries)
      PickerGroup(groupTitle: 'اللغة: ${entry.key}', options: entry.value),
  ];
}

/// Finds a tafseer source by ID, falling back to the first built-in source.
TafseerSource resolveTafseerById(String tafseerId) {
  return builtInTafseerSources.firstWhere(
    (source) => source.id == tafseerId,
    orElse: () => builtInTafseerSources.first,
  );
}
