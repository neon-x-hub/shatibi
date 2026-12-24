import 'dart:io';
import 'dart:typed_data';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../app/di.dart';
import '../../app/theme.dart';
import '../../domain/common/errors.dart';
import '../../domain/deck/entities.dart';
import '../decks/deck_wizard_screen.dart';
import '../shared/mushaf_cover_thumb.dart';
import 'mushaf_reader_screen.dart';

class MushafCatalogScreen extends StatefulWidget {
  final AppContainer container;

  const MushafCatalogScreen({super.key, required this.container});

  @override
  State<MushafCatalogScreen> createState() => _MushafCatalogScreenState();
}

class _MushafCatalogScreenState extends State<MushafCatalogScreen> {
  List<MushafRecord> _mushafs = const [];
  final Map<String, Uint8List?> _coverCache = {};
  bool _loading = true;
  bool _importing = false;

  @override
  void initState() {
    super.initState();
    widget.container.addListener(_onContainerUpdate);
    _load();
  }

  @override
  void dispose() {
    widget.container.removeListener(_onContainerUpdate);
    super.dispose();
  }

  void _onContainerUpdate() {
    if (mounted) _load();
  }

  Future<void> _load() async {
    final list = await widget.container.repos.mushafs.findAll();
    for (final m in list) {
      if (!_coverCache.containsKey(m.slug)) {
        _coverCache[m.slug] =
            await widget.container.packageStore.readCoverImage(m.slug);
      }
    }
    if (!mounted) return;
    setState(() {
      _mushafs = list;
      _loading = false;
    });
  }

  Future<void> _importZip() async {
    final result = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: const ['zip'],
      withData: true,
    );
    if (result == null || result.files.isEmpty) return;

    final file = result.files.first;
    final bytes = file.bytes ??
        (file.path != null ? await File(file.path!).readAsBytes() : null);
    if (bytes == null) return;

    setState(() => _importing = true);
    try {
      final imported = await widget.container.zipImporter.importZipBytes(bytes);
      widget.container.notifyDataChanged();
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('تم استيراد "${imported.mushaf.title}" بنجاح.'),
        ),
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
          content: Text('تعذّر استيراد حزمة المصحف: $err'),
          backgroundColor: ShatibiColors.danger,
        ),
      );
    } finally {
      if (mounted) setState(() => _importing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return const Center(
        child: CircularProgressIndicator(color: ShatibiColors.primary),
      );
    }

    return Scaffold(
      backgroundColor: Colors.transparent,
      floatingActionButton: FloatingActionButton.extended(
        heroTag: 'import_mushaf_fab',
        onPressed: _importing ? null : _importZip,
        icon: _importing
            ? const SizedBox(
                width: 18,
                height: 18,
                child: CircularProgressIndicator(
                    strokeWidth: 2, color: Colors.white),
              )
            : const Icon(LucideIcons.upload, size: 18),
        label: Text(_importing ? 'جارٍ الاستيراد...' : 'استيراد مصحف (.zip)'),
      ),
      body: _mushafs.isEmpty
          ? const Center(
              child: Text(
                'لا توجد مصاحف مسجّلة حالياً.',
                style: TextStyle(color: ShatibiColors.muted),
              ),
            )
          : ListView.separated(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 92),
              itemCount: _mushafs.length,
              separatorBuilder: (_, __) => const SizedBox(height: 14),
              itemBuilder: (context, idx) {
                final m = _mushafs[idx];
                final calligrapher = m.attribution?['calligrapher'] as String?;

                return Card(
                  clipBehavior: Clip.antiAlias,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Container(
                        padding: const EdgeInsets.all(14),
                        decoration: const BoxDecoration(
                          gradient: LinearGradient(
                            begin: Alignment.topRight,
                            end: Alignment.bottomLeft,
                            colors: [ShatibiColors.surface, ShatibiColors.bg],
                          ),
                          border: Border(
                            bottom:
                                BorderSide(color: ShatibiColors.borderSubtle),
                          ),
                        ),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            MushafCoverThumb(
                              mushaf: m,
                              coverBytes: _coverCache[m.slug],
                              width: 78,
                              height: 114,
                            ),
                            const SizedBox(width: 14),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  _MetaPill(
                                    label: m.pagesDelivery == 'remote'
                                        ? 'صفحات مستضافة سحابياً'
                                        : 'صفحات محلية بالكامل',
                                    highlight: m.pagesDelivery == 'remote',
                                  ),
                                  const SizedBox(height: 6),
                                  Text(
                                    m.title,
                                    style: Theme.of(context)
                                        .textTheme
                                        .titleMedium
                                        ?.copyWith(fontWeight: FontWeight.w800),
                                  ),
                                  if (calligrapher != null &&
                                      calligrapher.trim().isNotEmpty) ...[
                                    const SizedBox(height: 2),
                                    Text(
                                      'خطّاط الطبعة: $calligrapher',
                                      style:
                                          Theme.of(context).textTheme.bodySmall,
                                    ),
                                  ],
                                  const SizedBox(height: 8),
                                  Wrap(
                                    spacing: 6,
                                    runSpacing: 6,
                                    children: [
                                      _MetaPill(label: m.riwayah.labelAr),
                                      _MetaPill(label: '${m.pageCount} صفحة'),
                                      _MetaPill(
                                          label: m.numberingScheme.labelAr),
                                    ],
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                      Padding(
                        padding: const EdgeInsets.all(14),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            if (m.description != null &&
                                m.description!.trim().isNotEmpty) ...[
                              Text(
                                m.description!,
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: Theme.of(context).textTheme.bodyMedium,
                              ),
                              const SizedBox(height: 12),
                            ],
                            Row(
                              children: [
                                Expanded(
                                  child: FilledButton.icon(
                                    onPressed: () {
                                      Navigator.of(context).push(
                                        MaterialPageRoute<void>(
                                          builder: (_) => MushafReaderScreen(
                                            container: widget.container,
                                            mushaf: m,
                                          ),
                                        ),
                                      );
                                    },
                                    icon: const Icon(LucideIcons.bookOpen,
                                        size: 17),
                                    label: const Text('تصفّح المصحف'),
                                  ),
                                ),
                                const SizedBox(width: 8),
                                OutlinedButton(
                                  onPressed: () {
                                    Navigator.of(context).push(
                                      MaterialPageRoute<void>(
                                        builder: (_) => DeckWizardScreen(
                                          container: widget.container,
                                          initialMushafId: m.id,
                                        ),
                                      ),
                                    );
                                  },
                                  child: const Text('إنشاء ورد'),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                );
              },
            ),
    );
  }
}

class _MetaPill extends StatelessWidget {
  final String label;
  final bool highlight;

  const _MetaPill({required this.label, this.highlight = false});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3.5),
      decoration: BoxDecoration(
        color: highlight ? ShatibiColors.accentSoft : ShatibiColors.elevated,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: ShatibiColors.border),
      ),
      child: Text(
        label,
        style: TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w600,
          color: highlight ? ShatibiColors.text : ShatibiColors.primary,
        ),
      ),
    );
  }
}
