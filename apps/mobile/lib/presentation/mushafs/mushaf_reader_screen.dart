import 'dart:async';
import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:uuid/uuid.dart';
import '../../app/di.dart';
import '../../app/theme.dart';
import '../../domain/content/providers.dart';
import '../../domain/deck/entities.dart';
import '../../domain/quran/mask_schema.dart';
import '../../infrastructure/quran/static_reference_service.dart';
import '../shared/ayah_info_sheet.dart';
import '../shared/grouped_picker_sheet.dart';
import '../shared/mushaf_ui_pickers.dart';
import '../shared/shatibi_shimmer.dart';
import 'mushaf_page_canvas.dart';

const _uuid = Uuid();

class MushafReaderScreen extends StatefulWidget {
  final AppContainer container;
  final MushafRecord mushaf;
  final int? initialPage;

  const MushafReaderScreen({
    super.key,
    required this.container,
    required this.mushaf,
    this.initialPage,
  });

  @override
  State<MushafReaderScreen> createState() => _MushafReaderScreenState();
}

class _MushafReaderScreenState extends State<MushafReaderScreen> {
  late final PageController _pageController;
  final TransformationController _transformController =
      TransformationController();

  late int _currentPage;
  late String _fitMode; // per-mushaf persisted: 'fill_screen' | 'floating'
  bool _isZoomed = false;
  String? _selectedAyahKey;
  MushafNavIndex? _navIndex;
  List<MushafBookmark> _bookmarks = const [];
  final Map<int, Future<ResolvedPageVisual>> _pageFutures = {};
  Timer? _savePageTimer;

  bool _searchOpen = false;
  final TextEditingController _searchController = TextEditingController();
  Timer? _searchDebounce;
  bool _searching = false;
  List<MushafSearchResult> _searchResults = const [];
  int _searchTotalMatches = 0;

  @override
  void initState() {
    super.initState();
    final savedPage =
        widget.container.settings.lastPageForMushaf(widget.mushaf.id);
    _currentPage =
        (widget.initialPage ?? savedPage).clamp(1, widget.mushaf.pageCount);
    _fitMode = widget.container.settings.fitModeForMushaf(widget.mushaf.id);
    _pageController = PageController(initialPage: _currentPage - 1);
    _transformController.addListener(_onTransformChanged);
    _loadMeta();
  }

  void _scheduleSaveLastPage(int page) {
    _savePageTimer?.cancel();
    _savePageTimer = Timer(const Duration(milliseconds: 350), () {
      _persistLastPageNow(page);
    });
  }

  void _persistLastPageNow(int page) {
    final current = widget.container.settings;
    if (current.lastPageForMushaf(widget.mushaf.id) == page) return;
    unawaited(
      widget.container.updateSettings(
        current.withMushafLastPage(widget.mushaf.id, page),
        notify: false,
      ),
    );
  }

  @override
  void dispose() {
    _savePageTimer?.cancel();
    _searchDebounce?.cancel();
    _searchController.dispose();
    _persistLastPageNow(_currentPage);
    _transformController.removeListener(_onTransformChanged);
    _transformController.dispose();
    _pageController.dispose();
    super.dispose();
  }

  void _onSearchQueryChanged(String value) {
    _searchDebounce?.cancel();
    final trimmed = value.trim();
    if (trimmed.isEmpty) {
      setState(() {
        _searching = false;
        _searchResults = const [];
        _searchTotalMatches = 0;
      });
      return;
    }
    setState(() => _searching = true);
    _searchDebounce = Timer(const Duration(milliseconds: 180), () async {
      final res = await widget.container.refService
          .searchInMushaf(widget.mushaf.id, trimmed, limit: 30);
      if (!mounted || _searchController.text.trim() != trimmed) return;
      setState(() {
        _searching = false;
        _searchResults = res.results;
        _searchTotalMatches = res.totalMatches;
      });
    });
  }

  void _closeSearch() {
    setState(() {
      _searchOpen = false;
      _searching = false;
      _searchResults = const [];
      _searchTotalMatches = 0;
    });
    _searchController.clear();
  }

  void _onTransformChanged() {
    final scale = _transformController.value.getMaxScaleOnAxis();
    final zoomed = scale > 1.03;
    if (zoomed != _isZoomed) {
      setState(() => _isZoomed = zoomed);
    }
  }

  Future<void> _loadMeta() async {
    final nav = await widget.container.getMushafNavIndex(widget.mushaf.id);
    final bms =
        await widget.container.repos.bookmarks.findByMushafId(widget.mushaf.id);
    if (!mounted) return;
    setState(() {
      _navIndex = nav;
      _bookmarks = bms;
    });
  }

  Future<ResolvedPageVisual> _getPageVisual(int page) {
    return _pageFutures.putIfAbsent(
      page,
      () => widget.container.assetProvider
          .resolvePageVisual(widget.mushaf.id, page),
    );
  }

  void _goToPage(int page, {String? highlightAyahKey}) {
    final clamped = page.clamp(1, widget.mushaf.pageCount);
    _transformController.value = Matrix4.identity();
    setState(() {
      _currentPage = clamped;
      _selectedAyahKey = highlightAyahKey;
    });
    _pageController.jumpToPage(clamped - 1);
    _scheduleSaveLastPage(clamped);
  }

  Future<void> _savePageBookmark([String? label]) async {
    final cleanLabel = label?.trim();
    await widget.container.repos.bookmarks.create(MushafBookmark(
      id: _uuid.v4(),
      mushafId: widget.mushaf.id,
      kind: 'page',
      canonicalPage: _currentPage,
      label: (cleanLabel != null && cleanLabel.isNotEmpty)
          ? cleanLabel
          : 'صفحة $_currentPage',
      createdAt: DateTime.now().millisecondsSinceEpoch,
    ));
    await _loadMeta();
  }

  Future<void> _togglePageBookmarkQuick() async {
    final existing = _bookmarks
        .where((b) => b.kind == 'page' && b.canonicalPage == _currentPage)
        .firstOrNull;
    if (existing != null) {
      await widget.container.repos.bookmarks.delete(existing.id);
      await _loadMeta();
    } else {
      await _savePageBookmark();
    }
  }

  Future<void> _saveAyahBookmark(CanonicalAyahMask ayah,
      [String? label]) async {
    final cleanLabel = label?.trim();
    await widget.container.repos.bookmarks.create(MushafBookmark(
      id: _uuid.v4(),
      mushafId: widget.mushaf.id,
      kind: 'ayah',
      canonicalPage: _currentPage,
      surah: ayah.surahNumber,
      ayah: ayah.ayahNumber,
      surahNameAr: ayah.surahNameAr,
      label: (cleanLabel != null && cleanLabel.isNotEmpty)
          ? cleanLabel
          : '${ayah.surahNameAr} (${ayah.ayahNumber})',
      createdAt: DateTime.now().millisecondsSinceEpoch,
    ));
    await _loadMeta();
  }

  Future<void> _removeAyahBookmark(CanonicalAyahMask ayah) async {
    final existing = _bookmarks
        .where((b) =>
            b.kind == 'ayah' &&
            b.surah == ayah.surahNumber &&
            b.ayah == ayah.ayahNumber)
        .firstOrNull;
    if (existing != null) {
      await widget.container.repos.bookmarks.delete(existing.id);
      await _loadMeta();
    }
  }

  Future<void> _openAyahSheet(CanonicalAyahMask ayah) async {
    setState(() => _selectedAyahKey = ayah.ayahKey);
    final isBookmarked = _bookmarks.any((b) =>
        b.kind == 'ayah' &&
        b.surah == ayah.surahNumber &&
        b.ayah == ayah.ayahNumber);

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      backgroundColor: context.shatibiColors.surface,
      builder: (_) => AyahInfoSheet(
        container: widget.container,
        mushaf: widget.mushaf,
        canonicalPage: _currentPage,
        surahNumber: ayah.surahNumber,
        ayahNumber: ayah.ayahNumber,
        surahNameAr: ayah.surahNameAr,
        showBookmarkToggle: true,
        isBookmarked: isBookmarked,
        onSaveBookmark: (label) => _saveAyahBookmark(ayah, label),
        onRemoveBookmark: () => _removeAyahBookmark(ayah),
        onNavigateToPage: _goToPage,
      ),
    );
    if (mounted) {
      setState(() => _selectedAyahKey = null);
    }
  }

  Future<void> _selectFitMode() async {
    final chosen = await showGroupedPickerSheet<String>(
      context: context,
      title: 'وضع عرض الصفحة (${widget.mushaf.title})',
      selectedValue: _fitMode,
      groups: buildMushafFitModeGroups(detailed: true),
    );
    if (chosen == null || !mounted) return;
    _transformController.value = Matrix4.identity();
    setState(() => _fitMode = chosen);
    await widget.container.updateSettings(
      widget.container.settings.withMushafFitMode(widget.mushaf.id, chosen),
    );
  }

  Future<void> _showNavigationSheet() async {
    final nav = _navIndex;
    if (nav == null) return;
    final pageCtrl = TextEditingController(text: '$_currentPage');
    final bmNoteCtrl = TextEditingController();

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      backgroundColor: context.shatibiColors.surface,
      builder: (ctx) {
        final colors = ctx.shatibiColors;
        return StatefulBuilder(builder: (ctx, setSheetState) {
          return DefaultTabController(
            length: 3,
            child: SizedBox(
              height: MediaQuery.of(ctx).size.height * 0.75,
              child: Column(
                children: [
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    child: Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: pageCtrl,
                            keyboardType: TextInputType.number,
                            decoration: InputDecoration(
                              labelText:
                                  'انتقل إلى صفحة (١ - ${widget.mushaf.pageCount})',
                              isDense: true,
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        FilledButton(
                          onPressed: () {
                            final p = int.tryParse(pageCtrl.text.trim());
                            Navigator.pop(ctx);
                            if (p != null) _goToPage(p);
                          },
                          child: const Text('انتقال'),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 8),
                  TabBar(
                    labelColor: colors.primary,
                    indicatorColor: colors.primary,
                    tabs: const [
                      Tab(text: 'السور'),
                      Tab(text: 'الأحزاب'),
                      Tab(text: 'العلامات'),
                    ],
                  ),
                  Expanded(
                    child: TabBarView(
                      children: [
                        ListView.builder(
                          itemCount: nav.surahs.length,
                          itemBuilder: (_, idx) {
                            final s = nav.surahs[idx];
                            final page = nav.surahStartPages[s.number] ?? 1;
                            return ListTile(
                              leading: CircleAvatar(
                                radius: 15,
                                backgroundColor: colors.elevated,
                                child: Text(
                                  '${s.number}',
                                  style: TextStyle(
                                    fontSize: 12,
                                    color: colors.primary,
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              ),
                              title: Text('سورة ${s.nameAr}'),
                              subtitle: Text('${s.ayahCount} آية'),
                              trailing: Text('ص $page'),
                              onTap: () {
                                Navigator.pop(ctx);
                                _goToPage(page);
                              },
                            );
                          },
                        ),
                        ListView.builder(
                          itemCount: nav.hizbs.length,
                          itemBuilder: (_, idx) {
                            final h = nav.hizbs[idx];
                            return ListTile(
                              title: Text(h.labelAr),
                              subtitle: Text('الجزء ${h.juz}'),
                              trailing: Text('ص ${h.canonicalPage}'),
                              onTap: () {
                                Navigator.pop(ctx);
                                _goToPage(h.canonicalPage);
                              },
                            );
                          },
                        ),
                        ListView(
                          padding: const EdgeInsets.all(14),
                          children: [
                            Container(
                              padding: const EdgeInsets.all(12),
                              decoration: BoxDecoration(
                                color: colors.elevated,
                                borderRadius: BorderRadius.circular(12),
                                border: Border.all(color: colors.border),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  TextField(
                                    controller: bmNoteCtrl,
                                    maxLength: 60,
                                    decoration: const InputDecoration(
                                      labelText: 'وصف العلامة (اختياري)',
                                      hintText: 'مثال: موضع التوقف اليومي',
                                      isDense: true,
                                    ),
                                  ),
                                  const SizedBox(height: 6),
                                  FilledButton.icon(
                                    onPressed: () async {
                                      await _savePageBookmark(bmNoteCtrl.text);
                                      bmNoteCtrl.clear();
                                      setSheetState(() {});
                                    },
                                    icon: const Icon(LucideIcons.bookmarkPlus,
                                        size: 16),
                                    label:
                                        Text('حفظ علامة للصفحة $_currentPage'),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(height: 12),
                            if (_bookmarks.isEmpty)
                              Padding(
                                padding:
                                    const EdgeInsets.symmetric(vertical: 28),
                                child: Text(
                                  'لا توجد علامات مرجعية محفوظة لهذا المصحف.\nيمكنك الضغط مطوّلاً على أي آية لحفظها بوصف مخصّص.',
                                  textAlign: TextAlign.center,
                                  style: TextStyle(color: colors.muted),
                                ),
                              )
                            else
                              for (final bm in _bookmarks)
                                Card(
                                  margin: const EdgeInsets.only(bottom: 8),
                                  child: ListTile(
                                    leading: Icon(
                                      bm.kind == 'ayah'
                                          ? LucideIcons.bookmarkCheck
                                          : LucideIcons.bookmark,
                                      size: 20,
                                      color: colors.accent,
                                    ),
                                    title: Text(
                                      bm.label ?? 'صفحة ${bm.canonicalPage}',
                                      style: const TextStyle(
                                          fontWeight: FontWeight.w700),
                                    ),
                                    subtitle: Text(
                                      bm.kind == 'ayah' &&
                                              bm.surahNameAr != null
                                          ? 'سورة ${bm.surahNameAr} الآية ${bm.ayah} • ص ${bm.canonicalPage}'
                                          : 'صفحة ${bm.canonicalPage}',
                                    ),
                                    trailing: IconButton(
                                      icon: const Icon(LucideIcons.trash2,
                                          size: 18),
                                      onPressed: () async {
                                        await widget.container.repos.bookmarks
                                            .delete(bm.id);
                                        await _loadMeta();
                                        setSheetState(() {});
                                      },
                                    ),
                                    onTap: () {
                                      Navigator.pop(ctx);
                                      _goToPage(bm.canonicalPage);
                                    },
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
          );
        });
      },
    );
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.shatibiColors;
    final isPageBookmarked = _bookmarks
        .any((b) => b.kind == 'page' && b.canonicalPage == _currentPage);
    final bookmarkedKeys = _bookmarks
        .where((b) =>
            b.kind == 'ayah' &&
            b.canonicalPage == _currentPage &&
            b.surah != null &&
            b.ayah != null)
        .map((b) => '${b.surah}:${b.ayah}')
        .toSet();

    return Scaffold(
      resizeToAvoidBottomInset: false,
      appBar: AppBar(
        title: _searchOpen
            ? TextField(
                controller: _searchController,
                autofocus: true,
                textInputAction: TextInputAction.search,
                onChanged: _onSearchQueryChanged,
                decoration: InputDecoration(
                  hintText: 'ابحث في الآيات أو السور أو 2:255...',
                  isDense: true,
                  contentPadding:
                      const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  suffixIcon: _searchController.text.isNotEmpty
                      ? IconButton(
                          icon: const Icon(LucideIcons.x, size: 16),
                          onPressed: () {
                            _searchController.clear();
                            _onSearchQueryChanged('');
                          },
                        )
                      : null,
                ),
              )
            : Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    widget.mushaf.title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                  Text(
                    'صفحة $_currentPage من ${widget.mushaf.pageCount} • اضغط مطوّلاً على الآية للتفسير',
                    style: Theme.of(context).textTheme.bodySmall,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ],
              ),
        actions: _searchOpen
            ? [
                IconButton(
                  icon: const Icon(LucideIcons.x, size: 20),
                  tooltip: 'إغلاق البحث',
                  onPressed: _closeSearch,
                ),
              ]
            : [
                IconButton(
                  icon: const Icon(LucideIcons.search, size: 20),
                  tooltip: 'البحث في المصحف',
                  onPressed: () => setState(() => _searchOpen = true),
                ),
                IconButton(
                  icon: Icon(
                    _fitMode == 'fill_screen'
                        ? LucideIcons.maximize
                        : LucideIcons.scan,
                    size: 20,
                  ),
                  tooltip: 'وضع عرض الصفحة',
                  onPressed: _selectFitMode,
                ),
                IconButton(
                  icon: Icon(
                    isPageBookmarked
                        ? LucideIcons.bookmarkCheck
                        : LucideIcons.bookmark,
                    size: 20,
                    color: isPageBookmarked ? colors.accent : null,
                  ),
                  tooltip: 'علامة سريعة للصفحة',
                  onPressed: _togglePageBookmarkQuick,
                ),
                IconButton(
                  icon: const Icon(LucideIcons.bookOpen, size: 20),
                  tooltip: 'فهرس السور والأحزاب والعلامات',
                  onPressed: _showNavigationSheet,
                ),
              ],
      ),
      body: Stack(
        children: [
          Column(
            children: [
              Expanded(
                child: PageView.builder(
                  controller: _pageController,
                  physics: _isZoomed
                      ? const NeverScrollableScrollPhysics()
                      : const PageScrollPhysics(),
                  itemCount: widget.mushaf.pageCount,
                  onPageChanged: (index) {
                    final nextPage = index + 1;
                    _transformController.value = Matrix4.identity();
                    setState(() {
                      _currentPage = nextPage;
                      _selectedAyahKey = null;
                    });
                    _scheduleSaveLastPage(nextPage);
                  },
                  itemBuilder: (context, index) {
                    final pageNum = index + 1;
                    return FutureBuilder<ResolvedPageVisual>(
                      future: _getPageVisual(pageNum),
                      builder: (context, snapshot) {
                        if (snapshot.connectionState != ConnectionState.done) {
                          return const Padding(
                            padding: EdgeInsets.all(10),
                            child: MushafPageShimmer(),
                          );
                        }
                        if (snapshot.hasError || !snapshot.hasData) {
                          return Center(
                            child: Padding(
                              padding: const EdgeInsets.all(24),
                              child: Text(
                                'تعذّر عرض صفحة $pageNum.\n${snapshot.error ?? ""}',
                                textAlign: TextAlign.center,
                                style: TextStyle(color: colors.muted),
                              ),
                            ),
                          );
                        }
                        return Padding(
                          padding: _fitMode == 'fill_screen'
                              ? EdgeInsets.zero
                              : const EdgeInsets.all(8),
                          child: InteractiveViewer(
                            transformationController: _transformController,
                            minScale: 1.0,
                            maxScale: 3.5,
                            panEnabled: _isZoomed,
                            child: MushafPageCanvas(
                              visual: snapshot.data!,
                              fitMode: _fitMode,
                              bookmarkedAyahKeys: bookmarkedKeys,
                              selectedAyahKey: _selectedAyahKey,
                              onAyahHold: (ayah, _) => _openAyahSheet(ayah),
                            ),
                          ),
                        );
                      },
                    );
                  },
                ),
              ),
              SafeArea(
                top: false,
                child: Container(
                  padding:
                      const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                  decoration: BoxDecoration(
                    color: colors.surface,
                    border: Border(top: BorderSide(color: colors.border)),
                  ),
                  child: Row(
                    children: [
                      IconButton(
                        icon: const Icon(LucideIcons.chevronRight, size: 20),
                        tooltip: 'الصفحة السابقة',
                        onPressed: _currentPage > 1
                            ? () => _goToPage(_currentPage - 1)
                            : null,
                      ),
                      Expanded(
                        child: Slider(
                          value: _currentPage.toDouble(),
                          min: 1,
                          max: widget.mushaf.pageCount.toDouble(),
                          divisions: widget.mushaf.pageCount > 1
                              ? widget.mushaf.pageCount - 1
                              : 1,
                          activeColor: colors.primary,
                          onChanged: (v) => _goToPage(v.round()),
                        ),
                      ),
                      IconButton(
                        icon: const Icon(LucideIcons.chevronLeft, size: 20),
                        tooltip: 'الصفحة التالية',
                        onPressed: _currentPage < widget.mushaf.pageCount
                            ? () => _goToPage(_currentPage + 1)
                            : null,
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
          if (_searchOpen && _searchController.text.trim().isNotEmpty)
            Positioned.fill(
              child: Material(
                color: colors.bg.withOpacity(0.96),
                child: Column(
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 16, vertical: 8),
                      decoration: BoxDecoration(
                        color: colors.surface,
                        border: Border(
                            bottom: BorderSide(color: colors.borderSubtle)),
                      ),
                      child: Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            'نتائج البحث',
                            style: TextStyle(
                              fontWeight: FontWeight.w700,
                              color: colors.primary,
                            ),
                          ),
                          Text(
                            '$_searchTotalMatches نتيجة',
                            style: TextStyle(fontSize: 12, color: colors.muted),
                          ),
                        ],
                      ),
                    ),
                    Expanded(
                      child: _searching
                          ? Center(
                              child: CircularProgressIndicator(
                                  color: colors.primary),
                            )
                          : _searchResults.isEmpty
                              ? Center(
                                  child: Text(
                                    'لم يُعثر على نتائج مطابقة.',
                                    style: TextStyle(color: colors.muted),
                                  ),
                                )
                              : ListView.separated(
                                  padding: EdgeInsets.fromLTRB(
                                    12,
                                    12,
                                    12,
                                    12 + MediaQuery.viewInsetsOf(context).bottom,
                                  ),
                                  itemCount: _searchResults.length,
                                  separatorBuilder: (_, __) =>
                                      const SizedBox(height: 6),
                                  itemBuilder: (_, idx) {
                                    final res = _searchResults[idx];
                                    final title = res.matchType == 'page'
                                        ? res.surahNameAr
                                        : res.matchType == 'surah'
                                            ? 'سورة ${res.surahNameAr}'
                                            : 'سورة ${res.surahNameAr} • الآية ${res.ayah}';
                                    return Card(
                                      child: ListTile(
                                        title: Row(
                                          mainAxisAlignment:
                                              MainAxisAlignment.spaceBetween,
                                          children: [
                                            Text(
                                              title,
                                              style: TextStyle(
                                                fontWeight: FontWeight.w700,
                                                fontSize: 14,
                                                color: colors.primary,
                                              ),
                                            ),
                                            Container(
                                              padding:
                                                  const EdgeInsets.symmetric(
                                                      horizontal: 8,
                                                      vertical: 2),
                                              decoration: BoxDecoration(
                                                color: colors.elevated,
                                                borderRadius:
                                                    BorderRadius.circular(12),
                                              ),
                                              child: Text(
                                                'ص ${res.canonicalPage}',
                                                style: TextStyle(
                                                  fontSize: 11.5,
                                                  fontWeight: FontWeight.w700,
                                                  color: colors.text,
                                                ),
                                              ),
                                            ),
                                          ],
                                        ),
                                        subtitle: Padding(
                                          padding:
                                              const EdgeInsets.only(top: 4),
                                          child: Text(
                                            res.textAr,
                                            maxLines: 2,
                                            overflow: TextOverflow.ellipsis,
                                            style: TextStyle(
                                              fontSize: 13.5,
                                              color: colors.text,
                                            ),
                                          ),
                                        ),
                                        onTap: () {
                                          final highlight =
                                              (res.matchType == 'ayah' ||
                                                      res.matchType ==
                                                          'reference')
                                                  ? '${res.surah}:${res.ayah}'
                                                  : null;
                                          _closeSearch();
                                          _goToPage(
                                            res.canonicalPage,
                                            highlightAyahKey: highlight,
                                          );
                                        },
                                      ),
                                    );
                                  },
                                ),
                    ),
                  ],
                ),
              ),
            ),
        ],
      ),
    );
  }
}
