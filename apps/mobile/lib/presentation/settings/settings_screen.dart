import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:url_launcher/url_launcher.dart';
import '../../app/di.dart';
import '../../app/theme.dart';
import '../../domain/deck/entities.dart';
import '../../infrastructure/mushaf/disk_cache.dart';
import '../../infrastructure/notifications/github_notifications_service.dart';
import '../shared/grouped_picker_sheet.dart';
import '../shared/mushaf_ui_pickers.dart';

class SettingsScreen extends StatefulWidget {
  final AppContainer container;

  const SettingsScreen({super.key, required this.container});

  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  MushafDiskCacheStats? _cacheStats;
  bool _clearing = false;

  @override
  void initState() {
    super.initState();
    widget.container.addListener(_onUpdate);
    _loadStats();
  }

  @override
  void dispose() {
    widget.container.removeListener(_onUpdate);
    super.dispose();
  }

  void _onUpdate() {
    if (mounted) _loadStats();
  }

  Future<void> _loadStats() async {
    final stats = await widget.container.diskCache.getStats();
    if (!mounted) return;
    setState(() => _cacheStats = stats);
  }

  String _formatBytes(int bytes) {
    if (bytes < 1024) return '$bytes ب';
    if (bytes < 1024 * 1024) {
      return '${(bytes / 1024).toStringAsFixed(1)} ك.ب';
    }
    return '${(bytes / (1024 * 1024)).toStringAsFixed(2)} م.ب';
  }

  @override
  Widget build(BuildContext context) {
    final settings = widget.container.settings;
    final reciters = widget.container.recitationProvider.getReciters();
    final colors = context.shatibiColors;
    final themeLabel = switch (settings.themeMode) {
      'dark' => 'الوضع الداكن',
      'system' => 'تلقائي حسب النظام',
      _ => 'الوضع الفاتح',
    };

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 36),
      children: [
        // 1. Language & Theme
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'اللغة والواجهة',
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w800,
                      ),
                ),
                const SizedBox(height: 10),
                GroupedPickerButton<String>(
                  label: 'مظهر التطبيق',
                  currentText: themeLabel,
                  selectedValue: settings.themeMode,
                  groups: const [
                    PickerGroup(
                      options: [
                        PickerOption(value: 'light', label: 'الوضع الفاتح'),
                        PickerOption(value: 'dark', label: 'الوضع الداكن'),
                        PickerOption(
                            value: 'system', label: 'تلقائي حسب النظام'),
                      ],
                    ),
                  ],
                  onSelected: (val) {
                    widget.container.updateSettings(
                      settings.copyWith(themeMode: val),
                    );
                  },
                ),
                const SizedBox(height: 12),
                GroupedPickerButton<String>(
                  label: 'لغة التطبيق',
                  currentText: 'العربية',
                  selectedValue: settings.language,
                  groups: const [
                    PickerGroup(
                      options: [PickerOption(value: 'ar', label: 'العربية')],
                    ),
                  ],
                  onSelected: (_) {},
                ),
                const SizedBox(height: 8),
                Text(
                  'العربية هي اللغة المتاحة حالياً، وسيتم دعم لغات إضافية لاحقاً عند فصل نصوص الواجهة.',
                  style: TextStyle(color: colors.muted, fontSize: 12.5),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),

        // 2. Mushaf Disk Cache
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'تخزين صفحات المصاحف على الجهاز',
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w800,
                      ),
                ),
                const SizedBox(height: 6),
                Text(
                  'تُحفظ الصفحة عند طلبها لتصفح أسرع ودون إنترنت، وتُحذف الصفحات الأقدم تلقائياً عند تجاوز السقف المحدّد.',
                  style: TextStyle(color: colors.muted, fontSize: 12.5),
                ),
                const SizedBox(height: 12),
                RadioListTile<String>(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('معطّل (تحميل مباشر عند التصفح)'),
                  value: 'disabled',
                  groupValue: settings.mushafCache.mode,
                  onChanged: (v) {
                    if (v == null) return;
                    widget.container.updateSettings(settings.copyWith(
                      mushafCache: MushafDiskCacheSettings(
                        mode: v,
                        maxSizeMb: settings.mushafCache.maxSizeMb,
                      ),
                    ));
                  },
                ),
                RadioListTile<String>(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('تخزين بسقف محدّد'),
                  value: 'capped',
                  groupValue: settings.mushafCache.mode,
                  onChanged: (v) {
                    if (v == null) return;
                    widget.container.updateSettings(settings.copyWith(
                      mushafCache: MushafDiskCacheSettings(
                        mode: v,
                        maxSizeMb: settings.mushafCache.maxSizeMb,
                      ),
                    ));
                  },
                ),
                if (settings.mushafCache.mode == 'capped') ...[
                  const SizedBox(height: 8),
                  GroupedPickerButton<int>(
                    label: 'الحدّ الأقصى للمساحة',
                    currentText: '${settings.mushafCache.maxSizeMb} ميجابايت',
                    selectedValue: [50, 100, 250, 500, 1000]
                            .contains(settings.mushafCache.maxSizeMb)
                        ? settings.mushafCache.maxSizeMb
                        : 250,
                    groups: const [
                      PickerGroup(
                        options: [
                          PickerOption(value: 50, label: '٥٠ ميجابايت'),
                          PickerOption(value: 100, label: '١٠٠ ميجابايت'),
                          PickerOption(value: 250, label: '٢٥٠ ميجابايت'),
                          PickerOption(value: 500, label: '٥٠٠ ميجابايت'),
                          PickerOption(value: 1000, label: '١٠٠٠ ميجابايت'),
                        ],
                      ),
                    ],
                    onSelected: (val) {
                      widget.container.updateSettings(settings.copyWith(
                        mushafCache: MushafDiskCacheSettings(
                          mode: 'capped',
                          maxSizeMb: val,
                        ),
                      ));
                    },
                  ),
                ],
                const SizedBox(height: 12),
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        _cacheStats == null
                            ? 'جارٍ الحساب...'
                            : 'المستخدم حالياً: ${_cacheStats!.itemCount} صفحة (${_formatBytes(_cacheStats!.totalSizeBytes)})',
                        style: TextStyle(fontSize: 12.5, color: colors.muted),
                      ),
                    ),
                    TextButton.icon(
                      onPressed: _clearing
                          ? null
                          : () async {
                              final messenger = ScaffoldMessenger.of(context);
                              setState(() => _clearing = true);
                              await widget.container.diskCache.clear();
                              await _loadStats();
                              if (mounted) {
                                setState(() => _clearing = false);
                                messenger.showSnackBar(
                                  const SnackBar(
                                    content:
                                        Text('تم مسح ذاكرة المصاحف المؤقتة.'),
                                  ),
                                );
                              }
                            },
                      icon: const Icon(LucideIcons.trash2, size: 18),
                      label: const Text('مسح الذاكرة'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),

        // 3. Examination & Recitation Defaults
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'تفضيلات التسميع والتلاوة',
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w800,
                      ),
                ),
                const SizedBox(height: 12),
                GroupedPickerButton<String>(
                  label: 'حجم عرض صفحة المصحف',
                  currentText: mushafFitModeLabel(settings.mushafFitMode),
                  selectedValue: settings.mushafFitMode == 'floating'
                      ? 'floating'
                      : 'fill_screen',
                  groups: buildMushafFitModeGroups(),
                  onSelected: (val) {
                    widget.container.updateSettings(
                      settings.copyWith(mushafFitMode: val),
                    );
                  },
                ),
                const SizedBox(height: 12),
                Builder(builder: (_) {
                  final activeRec = resolveReciterById(
                    reciters,
                    settings.preferredReciterId,
                  );
                  return GroupedPickerButton<String>(
                    label: 'القارئ الافتراضي (حسب الرواية)',
                    currentText: activeRec.nameAr,
                    selectedValue: settings.preferredReciterId,
                    groups: buildReciterPickerGroups(reciters),
                    onSelected: (val) {
                      widget.container.updateSettings(
                        settings.copyWith(preferredReciterId: val),
                      );
                    },
                  );
                }),
                const SizedBox(height: 12),
                Builder(builder: (_) {
                  final activeTaf =
                      resolveTafseerById(settings.preferredTafseerId);
                  return GroupedPickerButton<String>(
                    label: 'التفسير الافتراضي (حسب اللغة)',
                    currentText:
                        '${activeTaf.title} (${activeTaf.languageName})',
                    selectedValue: settings.preferredTafseerId,
                    groups: buildTafseerPickerGroups(),
                    onSelected: (val) {
                      widget.container.updateSettings(
                        settings.copyWith(preferredTafseerId: val),
                      );
                    },
                  );
                }),
                const SizedBox(height: 8),
                SwitchListTile(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('تشغيل التلاوة تلقائياً بعد كشف الآية'),
                  value: settings.autoPlayRecitationAfterReveal,
                  onChanged: (val) {
                    widget.container.updateSettings(
                      settings.copyWith(autoPlayRecitationAfterReveal: val),
                    );
                  },
                ),
                const SizedBox(height: 4),
                GroupedPickerButton<int>(
                  label: 'بداية اليوم الدراسي (الساعة)',
                  currentText: settings.dayRolloverHour == 0
                      ? 'منتصف الليل (٠٠:٠٠)'
                      : 'الساعة ${settings.dayRolloverHour}:٠٠ صباحاً',
                  selectedValue: settings.dayRolloverHour.clamp(0, 8),
                  groups: [
                    PickerGroup(
                      options: List.generate(
                        9,
                        (h) => PickerOption(
                          value: h,
                          label: h == 0
                              ? 'منتصف الليل (٠٠:٠٠)'
                              : 'الساعة $h:٠٠ صباحاً',
                        ),
                      ),
                    ),
                  ],
                  onSelected: (val) {
                    widget.container.updateSettings(
                      settings.copyWith(dayRolloverHour: val),
                    );
                  },
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),

        // 4. Open source note & GitHub link
        Card(
          color: colors.elevated,
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Icon(LucideIcons.heart, color: colors.primary),
                    const SizedBox(width: 8),
                    Text(
                      'عن منصة الإمام الشاطبي',
                      style: Theme.of(context).textTheme.titleMedium?.copyWith(
                            fontWeight: FontWeight.w800,
                          ),
                    ),
                  ],
                ),
                const SizedBox(height: 8),
                Text(
                  'منصة الإمام الشاطبي برمجية مجانية للاستخدام الشخصي وغير التجاري في خدمة كتاب الله الكريم، تُتاح شيفرتها المصدرية للاطلاع والدراسة والتطوير غير التجاري بموجب رخصة الاستخدام الشخصي والتوزيع غير التجاري (PUNCDL 1.0).',
                  style: TextStyle(
                    fontSize: 13.5,
                    height: 1.7,
                    color: colors.text,
                  ),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    OutlinedButton.icon(
                      onPressed: () {
                        launchUrl(
                          Uri.parse('https://github.com/neon-x-hub/shatibi'),
                          mode: LaunchMode.externalApplication,
                        );
                      },
                      icon: const Icon(LucideIcons.code, size: 18),
                      label: const Text('الشيفرة المصدرية على GitHub'),
                    ),
                    const Spacer(),
                    Text(
                      'v$mobileAppVersion',
                      style: TextStyle(color: colors.muted, fontSize: 12),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}
