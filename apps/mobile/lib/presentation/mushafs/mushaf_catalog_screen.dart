import 'dart:io';
import 'dart:typed_data';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../app/di.dart';
import '../../app/theme.dart';
import '../../domain/common/errors.dart';
import '../../domain/deck/entities.dart';
import '../../infrastructure/mushaf/release_downloader.dart';
import '../decks/deck_wizard_screen.dart';
import '../shared/mushaf_cover_thumb.dart';
import 'mushaf_reader_screen.dart';

String _formatBytesAr(int bytes) {
  if (bytes <= 0) return '';
  if (bytes < 1024 * 1024) return '${(bytes / 1024).toStringAsFixed(0)} ك.ب';
  return '${(bytes / (1024 * 1024)).toStringAsFixed(1)} م.ب';
}

class MushafCatalogScreen extends StatefulWidget {
  final AppContainer container;

  const MushafCatalogScreen({super.key, required this.container});

  @override
  State<MushafCatalogScreen> createState() => _MushafCatalogScreenState();
}

class _MushafCatalogScreenState extends State<MushafCatalogScreen> {
  List<MushafRecord> _mushafs = const [];
  Map<String, int> _dependentDeckCounts = const {};
  final Map<String, Uint8List?> _coverCache = {};
  bool _loading = true;
  bool _importing = false;

  @override
  void initState() {
    super.initState();
    widget.container.addListener(_onContainerUpdate);
    widget.container.releaseDownloader.addListener(_onDownloadProgress);
    _load();
  }

  @override
  void dispose() {
    widget.container.releaseDownloader.removeListener(_onDownloadProgress);
    widget.container.removeListener(_onContainerUpdate);
    super.dispose();
  }

  void _onContainerUpdate() {
    if (mounted) _load();
  }

  void _onDownloadProgress() {
    if (mounted) setState(() {});
  }

  Future<void> _load() async {
    final list = await widget.container.repos.mushafs.findAll();
    final decks = await widget.container.repos.decks.findAll();
    final counts = <String, int>{};
    for (final d in decks) {
      counts[d.mushafId] = (counts[d.mushafId] ?? 0) + 1;
    }
    for (final m in list) {
      if (!_coverCache.containsKey(m.slug)) {
        _coverCache[m.slug] =
            await widget.container.packageStore.readCoverImage(m.slug);
      }
    }
    if (!mounted) return;
    setState(() {
      _mushafs = list;
      _dependentDeckCounts = counts;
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
      final colors = context.shatibiColors;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(err.message),
          backgroundColor: colors.danger,
        ),
      );
    } catch (err) {
      if (!mounted) return;
      final colors = context.shatibiColors;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('تعذّر استيراد حزمة المصحف: $err'),
          backgroundColor: colors.danger,
        ),
      );
    } finally {
      if (mounted) setState(() => _importing = false);
    }
  }

  Future<void> _startFullDownload(MushafRecord m) async {
    try {
      await widget.container.releaseDownloader.startDownload(m.id);
    } on DomainError catch (err) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
            content: Text(err.message),
            backgroundColor: context.shatibiColors.danger),
      );
    } catch (err) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
            content: Text('تعذّر بدء التحميل: $err'),
            backgroundColor: context.shatibiColors.danger),
      );
    }
  }

  Future<void> _deleteOfflinePages(MushafRecord m) async {
    try {
      await widget.container.releaseDownloader.deleteDownloadedPages(m.id);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
              'تم حذف الصفحات المحمّلة من "${m.title}" مع الإبقاء على المصحف.'),
        ),
      );
    } on DomainError catch (err) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
            content: Text(err.message),
            backgroundColor: context.shatibiColors.danger),
      );
    }
  }

  Future<void> _confirmDeleteMushaf(MushafRecord m) async {
    final dependentCount = _dependentDeckCounts[m.id] ?? 0;
    bool cascadeChecked = false;

    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDialogState) {
          final colors = context.shatibiColors;
          return AlertDialog(
            title: const Text('تأكيد حذف المصحف'),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  'هل تريد حذف "${m.title}" وجميع ملفاته وعلاماته المرجعية من المكتبة؟',
                ),
                if (dependentCount > 0) ...[
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: colors.dangerSoft,
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'تحذير: يوجد $dependentCount ورد حفظ مرتبط بهذا المصحف.',
                          style: TextStyle(
                            color: colors.danger,
                            fontWeight: FontWeight.w700,
                            fontSize: 13,
                          ),
                        ),
                        CheckboxListTile(
                          contentPadding: EdgeInsets.zero,
                          dense: true,
                          value: cascadeChecked,
                          activeColor: colors.danger,
                          onChanged: (v) =>
                              setDialogState(() => cascadeChecked = v == true),
                          title: Text(
                            'احذف المصحف وجميع الأوراد المرتبطة به أيضاً',
                            style:
                                TextStyle(fontSize: 12.5, color: colors.text),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ],
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(ctx, false),
                child: const Text('إلغاء'),
              ),
              FilledButton(
                style: FilledButton.styleFrom(
                  backgroundColor: colors.danger,
                  foregroundColor: colors.onPrimary,
                ),
                onPressed: (dependentCount > 0 && !cascadeChecked)
                    ? null
                    : () => Navigator.pop(ctx, true),
                child: const Text('تأكيد الحذف'),
              ),
            ],
          );
        },
      ),
    );

    if (confirmed != true) return;
    try {
      await widget.container.releaseDownloader
          .deleteMushaf(m.id, forceCascade: dependentCount > 0);
      _coverCache.remove(m.slug);
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('تم حذف "${m.title}" بنجاح.')),
      );
    } on DomainError catch (err) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
            content: Text(err.message),
            backgroundColor: context.shatibiColors.danger),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.shatibiColors;
    if (_loading) {
      return Center(
        child: CircularProgressIndicator(color: colors.primary),
      );
    }

    return Scaffold(
      backgroundColor: Colors.transparent,
      floatingActionButton: FloatingActionButton.extended(
        heroTag: 'import_mushaf_fab',
        onPressed: _importing ? null : _importZip,
        icon: _importing
            ? SizedBox(
                width: 18,
                height: 18,
                child: CircularProgressIndicator(
                    strokeWidth: 2, color: colors.onPrimary),
              )
            : const Icon(LucideIcons.upload, size: 18),
        label: Text(_importing ? 'جارٍ الاستيراد...' : 'استيراد مصحف (.zip)'),
      ),
      body: _mushafs.isEmpty
          ? Center(
              child: Text(
                'لا توجد مصاحف مسجّلة حالياً.',
                style: TextStyle(color: colors.muted),
              ),
            )
          : ListView.separated(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 92),
              itemCount: _mushafs.length,
              separatorBuilder: (_, __) => const SizedBox(height: 14),
              itemBuilder: (context, idx) {
                final m = _mushafs[idx];
                final calligrapher = m.attribution?['calligrapher'] as String?;
                final dl = widget.container.releaseDownloader.getProgress(m.id);
                final isDownloading = dl != null && dl.isActive;
                final isDownloadedComplete = m.pagesDelivery == 'local' ||
                    m.localPagesStatus == 'complete';
                final canDownloadFull = m.pagesDelivery == 'remote' &&
                    !isDownloadedComplete &&
                    m.release != null &&
                    m.release!.url.isNotEmpty;
                final canDeleteOffline =
                    m.pagesDelivery == 'remote' && isDownloadedComplete;
                final dlPercent = isDownloading
                    ? (dl.phase == MushafDownloadPhase.extracting &&
                            dl.totalPages > 0
                        ? (dl.extractedPages / dl.totalPages).clamp(0.0, 1.0)
                        : (dl.totalBytes > 0
                            ? (dl.receivedBytes / dl.totalBytes).clamp(0.0, 1.0)
                            : 0.0))
                    : 0.0;

                return Card(
                  clipBehavior: Clip.antiAlias,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Container(
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(
                          gradient: LinearGradient(
                            begin: Alignment.topRight,
                            end: Alignment.bottomLeft,
                            colors: [colors.surface, colors.bg],
                          ),
                          border: Border(
                            bottom: BorderSide(color: colors.borderSubtle),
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
                                  Row(
                                    children: [
                                      Expanded(
                                        child: Align(
                                          alignment:
                                              AlignmentDirectional.centerStart,
                                          child: _MetaPill(
                                            label: m.pagesDelivery == 'local'
                                                ? 'صفحات محلية مدمجة'
                                                : isDownloadedComplete
                                                    ? 'محمّل بالكامل (دون إنترنت)'
                                                    : 'صفحات مستضافة سحابياً',
                                            highlight: !isDownloadedComplete,
                                            success: isDownloadedComplete &&
                                                m.pagesDelivery == 'remote',
                                          ),
                                        ),
                                      ),
                                      PopupMenuButton<String>(
                                        icon: Icon(
                                          LucideIcons.ellipsisVertical,
                                          size: 18,
                                          color: colors.muted,
                                        ),
                                        onSelected: (action) {
                                          if (action == 'download') {
                                            _startFullDownload(m);
                                          } else if (action == 'delete_pages') {
                                            _deleteOfflinePages(m);
                                          } else if (action ==
                                              'delete_mushaf') {
                                            _confirmDeleteMushaf(m);
                                          }
                                        },
                                        itemBuilder: (_) => [
                                          if (canDownloadFull && !isDownloading)
                                            PopupMenuItem(
                                              value: 'download',
                                              child: Text(
                                                'تحميل كامل (${_formatBytesAr(m.release!.size)})',
                                              ),
                                            ),
                                          if (canDeleteOffline &&
                                              !isDownloading)
                                            const PopupMenuItem(
                                              value: 'delete_pages',
                                              child:
                                                  Text('حذف الصفحات المحمّلة'),
                                            ),
                                          PopupMenuItem(
                                            value: 'delete_mushaf',
                                            child: Text(
                                              'حذف المصحف',
                                              style: TextStyle(
                                                  color: colors.danger),
                                            ),
                                          ),
                                        ],
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 4),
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
                                      if (m.pagesDelivery == 'remote' &&
                                          (m.release?.size ?? 0) > 0)
                                        _MetaPill(
                                          label: _formatBytesAr(
                                            isDownloadedComplete &&
                                                    m.localPagesSizeBytes > 0
                                                ? m.localPagesSizeBytes
                                                : m.release!.size,
                                          ),
                                        ),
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
                            if (isDownloading) ...[
                              Container(
                                padding: const EdgeInsets.all(10),
                                margin: const EdgeInsets.only(bottom: 10),
                                decoration: BoxDecoration(
                                  color: colors.bg,
                                  borderRadius: BorderRadius.circular(10),
                                  border:
                                      Border.all(color: colors.borderSubtle),
                                ),
                                child: Column(
                                  crossAxisAlignment:
                                      CrossAxisAlignment.stretch,
                                  children: [
                                    Row(
                                      mainAxisAlignment:
                                          MainAxisAlignment.spaceBetween,
                                      children: [
                                        Expanded(
                                          child: Text(
                                            dl.phase ==
                                                    MushafDownloadPhase
                                                        .extracting
                                                ? 'جارٍ فك الضغط (${dl.extractedPages} / ${dl.totalPages})'
                                                : dl.phase ==
                                                        MushafDownloadPhase
                                                            .verifying
                                                    ? 'جارٍ التحقق من الصفحات...'
                                                    : 'جارٍ التحميل... ${_formatBytesAr(dl.receivedBytes)}${dl.totalBytes > 0 ? ' / ${_formatBytesAr(dl.totalBytes)}' : ''}',
                                            style: const TextStyle(
                                              fontSize: 12,
                                              fontWeight: FontWeight.w700,
                                            ),
                                          ),
                                        ),
                                        Text(
                                          '${(dlPercent * 100).round()}%',
                                          style: const TextStyle(
                                            fontSize: 12,
                                            fontWeight: FontWeight.w700,
                                          ),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 6),
                                    LinearProgressIndicator(
                                      value: dlPercent > 0 ? dlPercent : null,
                                      color: colors.primary,
                                      backgroundColor: colors.elevated,
                                    ),
                                    Align(
                                      alignment: AlignmentDirectional.centerEnd,
                                      child: TextButton(
                                        onPressed: () => widget
                                            .container.releaseDownloader
                                            .cancelDownload(m.id),
                                        style: TextButton.styleFrom(
                                          foregroundColor: colors.danger,
                                        ),
                                        child: const Text('إلغاء التحميل'),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ] else if (dl?.phase == MushafDownloadPhase.error &&
                                dl?.errorMessage != null) ...[
                              Padding(
                                padding: const EdgeInsets.only(bottom: 10),
                                child: Text(
                                  dl!.errorMessage!,
                                  style: TextStyle(
                                    color: colors.danger,
                                    fontSize: 12.5,
                                  ),
                                ),
                              ),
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
                            if (!isDownloading && canDownloadFull) ...[
                              const SizedBox(height: 8),
                              SizedBox(
                                width: double.infinity,
                                child: OutlinedButton.icon(
                                  onPressed: () => _startFullDownload(m),
                                  icon: const Icon(LucideIcons.download,
                                      size: 16),
                                  label: Text(
                                    'تحميل كامل للاستخدام دون إنترنت${m.release!.size > 0 ? ' (${_formatBytesAr(m.release!.size)})' : ''}',
                                  ),
                                ),
                              ),
                            ],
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
  final bool success;

  const _MetaPill({
    required this.label,
    this.highlight = false,
    this.success = false,
  });

  @override
  Widget build(BuildContext context) {
    final colors = context.shatibiColors;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 3.5),
      decoration: BoxDecoration(
        color: success
            ? colors.successSoft
            : highlight
                ? colors.accentSoft
                : colors.elevated,
        borderRadius: BorderRadius.circular(18),
        border: Border.all(color: colors.border),
      ),
      child: Text(
        label,
        style: TextStyle(
          fontSize: 11,
          fontWeight: FontWeight.w600,
          color: success
              ? colors.success
              : highlight
                  ? colors.text
                  : colors.primary,
        ),
      ),
    );
  }
}
