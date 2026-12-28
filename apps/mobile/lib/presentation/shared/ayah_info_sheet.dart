import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:just_audio/just_audio.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../app/di.dart';
import '../../app/theme.dart';
import '../../domain/content/providers.dart';
import '../../domain/deck/entities.dart';
import '../../domain/quran/types.dart';
import 'ayah_info_tabs/ayah_mutashabihat_tab.dart';
import 'ayah_info_tabs/ayah_tafseer_tab.dart';
import 'ayah_info_tabs/ayah_tilawah_tab.dart';
import 'mushaf_ui_pickers.dart';

class AyahInfoSheet extends StatefulWidget {
  final AppContainer container;
  final MushafRecord mushaf;
  final int canonicalPage;
  final int surahNumber;
  final int ayahNumber;
  final String surahNameAr;
  final Set<String>? concealedAyahKeys;
  final bool showBookmarkToggle;
  final bool isBookmarked;
  final Future<void> Function(String? label)? onSaveBookmark;
  final Future<void> Function()? onRemoveBookmark;
  final void Function(int page)? onNavigateToPage;

  const AyahInfoSheet({
    super.key,
    required this.container,
    required this.mushaf,
    required this.canonicalPage,
    required this.surahNumber,
    required this.ayahNumber,
    required this.surahNameAr,
    this.concealedAyahKeys,
    this.showBookmarkToggle = false,
    this.isBookmarked = false,
    this.onSaveBookmark,
    this.onRemoveBookmark,
    this.onNavigateToPage,
  });

  @override
  State<AyahInfoSheet> createState() => _AyahInfoSheetState();
}

class _AyahInfoSheetState extends State<AyahInfoSheet> {
  final AudioPlayer _audioPlayer = AudioPlayer();
  late String _tafseerId;
  late String _reciterId;

  String? _ayahTextKufi;
  bool _copied = false;
  TafseerEntry? _tafseer;
  AyahMutashabihatProfile? _mutashabihat;
  bool _loadingTafseer = true;
  bool _loadingMutashabihat = true;

  bool _playingAudio = false;
  bool _bufferingAudio = false;
  bool _muted = false;
  double _playbackSpeed = 1.0;
  int _repeatTarget = 1; // 1 | 3 | 5 | 0 (infinite)
  int _completedRepeats = 0;
  Duration _position = Duration.zero;
  Duration _duration = Duration.zero;

  late bool _bookmarked;

  @override
  void initState() {
    super.initState();
    _bookmarked = widget.isBookmarked;
    _tafseerId = widget.container.settings.preferredTafseerId;
    _reciterId = widget.container.settings.preferredReciterId;
    _playbackSpeed = widget.container.settings.autoRecitationSpeed;

    _audioPlayer.positionStream.listen((pos) {
      if (mounted) setState(() => _position = pos);
    });
    _audioPlayer.durationStream.listen((dur) {
      if (mounted && dur != null) setState(() => _duration = dur);
    });
    _audioPlayer.playerStateStream.listen((state) async {
      if (!mounted) return;
      final isBuf = state.processingState == ProcessingState.loading ||
          state.processingState == ProcessingState.buffering;
      if (state.processingState == ProcessingState.completed) {
        _completedRepeats++;
        if (_repeatTarget == 0 || _completedRepeats < _repeatTarget) {
          await _audioPlayer.seek(Duration.zero);
          await _audioPlayer.play();
          return;
        }
        _completedRepeats = 0;
        if (mounted) {
          setState(() {
            _playingAudio = false;
            _bufferingAudio = false;
          });
        }
        return;
      }
      final playing = state.playing;
      if (playing != _playingAudio || isBuf != _bufferingAudio) {
        setState(() {
          _playingAudio = playing;
          _bufferingAudio = isBuf;
        });
      }
    });
    _loadAll();
  }

  @override
  void dispose() {
    _audioPlayer.dispose();
    super.dispose();
  }

  QualifiedAyahRef get _ref => QualifiedAyahRef(
        scheme: widget.mushaf.numberingScheme,
        surah: widget.surahNumber,
        ayah: widget.ayahNumber,
      );

  Future<void> _loadAll() async {
    final kufiRefs = widget.container.refService
        .mapAyahBetweenSchemes(_ref, AyahNumberingScheme.kufi);
    if (kufiRefs.isNotEmpty) {
      final text = await widget.container.refService
          .getAyahTextKufi(kufiRefs.first.surah, kufiRefs.first.ayah);
      if (mounted) setState(() => _ayahTextKufi = text);
    }
    await Future.wait([_loadTafseer(), _loadMutashabihat()]);
  }

  Future<void> _loadTafseer() async {
    setState(() => _loadingTafseer = true);
    final entry =
        await widget.container.tafseerProvider.getTafseer(_tafseerId, _ref);
    if (!mounted) return;
    setState(() {
      _tafseer = entry;
      _loadingTafseer = false;
    });
  }

  Future<void> _loadMutashabihat() async {
    setState(() => _loadingMutashabihat = true);
    final prof = await widget.container.mutashabihatProvider
        .getAyahProfile(_ref, mushafId: widget.mushaf.id);
    if (!mounted) return;
    setState(() {
      _mutashabihat = prof;
      _loadingMutashabihat = false;
    });
  }

  Future<void> _copyAyahText() async {
    final text = _ayahTextKufi;
    if (text == null || text.isEmpty) return;
    await Clipboard.setData(ClipboardData(text: text));
    if (!mounted) return;
    setState(() => _copied = true);
    Future.delayed(const Duration(seconds: 2), () {
      if (mounted) setState(() => _copied = false);
    });
  }

  Future<void> _togglePlay() async {
    if (_playingAudio) {
      await _audioPlayer.pause();
      return;
    }
    try {
      setState(() => _bufferingAudio = true);
      final resolved =
          await widget.container.recitationProvider.resolveAyahAudio(
        _reciterId,
        _ref,
        activeMushafRiwayah: widget.mushaf.riwayah,
      );
      _completedRepeats = 0;
      await _audioPlayer.setUrl(resolved.audioUrl);
      await _audioPlayer.setSpeed(_playbackSpeed);
      await _audioPlayer.setVolume(_muted ? 0.0 : 1.0);
      await _audioPlayer.play();
    } catch (err) {
      if (!mounted) return;
      setState(() => _bufferingAudio = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('تعذّر تشغيل التلاوة: $err'),
          backgroundColor: context.shatibiColors.danger,
        ),
      );
    }
  }

  Future<void> _promptBookmarkDialog() async {
    if (_bookmarked) {
      await widget.onRemoveBookmark?.call();
      if (mounted) setState(() => _bookmarked = false);
      return;
    }
    final ctrl = TextEditingController();
    final saved = await showDialog<bool>(
      context: context,
      builder: (dCtx) => AlertDialog(
        title: const Text('حفظ علامة للآية'),
        content: TextField(
          controller: ctrl,
          maxLength: 60,
          decoration: const InputDecoration(
            labelText: 'ملاحظة أو وصف (اختياري)',
            hintText: 'مثال: موضع مراجعة متشابه',
          ),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(dCtx, false),
            child: const Text('إلغاء'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(dCtx, true),
            child: const Text('حفظ العلامة'),
          ),
        ],
      ),
    );
    if (saved == true) {
      await widget.onSaveBookmark?.call(ctrl.text.trim());
      if (mounted) setState(() => _bookmarked = true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final reciters = widget.container.recitationProvider.getReciters();
    final activeReciter = resolveReciterById(reciters, _reciterId);
    final activeTafseer = resolveTafseerById(_tafseerId);

    return DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.76,
      minChildSize: 0.45,
      maxChildSize: 0.94,
      builder: (ctx, scrollCtrl) {
        final colors = ctx.shatibiColors;
        return DefaultTabController(
          length: 3,
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 4, 16, 8),
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'سورة ${widget.surahNameAr} — الآية ${widget.ayahNumber}',
                            style:
                                Theme.of(ctx).textTheme.titleMedium?.copyWith(
                                      fontWeight: FontWeight.w800,
                                      color: colors.primary,
                                    ),
                          ),
                          Text(
                            'الصفحة ${widget.canonicalPage}',
                            style: Theme.of(ctx).textTheme.bodySmall,
                          ),
                        ],
                      ),
                    ),
                    if (widget.showBookmarkToggle) ...[
                      if (!_bookmarked)
                        IconButton(
                          icon: Icon(LucideIcons.bookmarkPlus,
                              size: 19, color: colors.primary),
                          tooltip: 'علامة سريعة',
                          onPressed: () async {
                            await widget.onSaveBookmark?.call(null);
                            if (mounted) setState(() => _bookmarked = true);
                          },
                        ),
                      IconButton(
                        icon: Icon(
                          _bookmarked
                              ? LucideIcons.bookmarkCheck
                              : LucideIcons.penLine,
                          size: 19,
                          color: _bookmarked ? colors.accent : colors.muted,
                        ),
                        tooltip:
                            _bookmarked ? 'إزالة العلامة' : 'حفظ علامة مع وصف',
                        onPressed: _promptBookmarkDialog,
                      ),
                    ],
                  ],
                ),
              ),
              if (_ayahTextKufi != null)
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: Container(
                    width: double.infinity,
                    padding: const EdgeInsets.fromLTRB(12, 12, 12, 6),
                    decoration: BoxDecoration(
                      color: colors.elevated,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: colors.border),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(
                          '﴿ $_ayahTextKufi ﴾',
                          style: TextStyle(
                            fontSize: 17,
                            height: 1.8,
                            color: colors.text,
                          ),
                        ),
                        Align(
                          alignment: Alignment.bottomLeft,
                          child: InkWell(
                            borderRadius: BorderRadius.circular(8),
                            onTap: _copyAyahText,
                            child: Padding(
                              padding: const EdgeInsets.symmetric(
                                  horizontal: 6, vertical: 4),
                              child: Row(
                                mainAxisSize: MainAxisSize.min,
                                children: [
                                  Icon(
                                    _copied
                                        ? LucideIcons.check
                                        : LucideIcons.copy,
                                    size: 14,
                                    color:
                                        _copied ? colors.success : colors.muted,
                                  ),
                                  const SizedBox(width: 4),
                                  Text(
                                    _copied ? 'نُسخت' : 'نسخ',
                                    style: TextStyle(
                                      fontSize: 11.5,
                                      fontWeight: FontWeight.w600,
                                      color: _copied
                                          ? colors.success
                                          : colors.muted,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              const SizedBox(height: 8),
              TabBar(
                labelColor: colors.primary,
                unselectedLabelColor: colors.muted,
                indicatorColor: colors.primary,
                dividerColor: colors.borderSubtle,
                tabs: const [
                  Tab(text: 'التفسير'),
                  Tab(text: 'التلاوة'),
                  Tab(text: 'المتشابهات'),
                ],
              ),
              Expanded(
                child: TabBarView(
                  children: [
                    AyahTafseerTab(
                      scrollController: scrollCtrl,
                      selectedTafseerId: _tafseerId,
                      activeTafseer: activeTafseer,
                      loading: _loadingTafseer,
                      entry: _tafseer,
                      onSelectTafseer: (val) async {
                        setState(() => _tafseerId = val);
                        await widget.container.updateSettings(
                          widget.container.settings
                              .copyWith(preferredTafseerId: val),
                        );
                        await _loadTafseer();
                      },
                    ),
                    AyahTilawahTab(
                      scrollController: scrollCtrl,
                      reciters: reciters,
                      activeReciter: activeReciter,
                      selectedReciterId: _reciterId,
                      playingAudio: _playingAudio,
                      bufferingAudio: _bufferingAudio,
                      muted: _muted,
                      playbackSpeed: _playbackSpeed,
                      repeatTarget: _repeatTarget,
                      position: _position,
                      duration: _duration,
                      onSelectReciter: (val) async {
                        await _audioPlayer.stop();
                        setState(() => _reciterId = val);
                        await widget.container.updateSettings(
                          widget.container.settings
                              .copyWith(preferredReciterId: val),
                        );
                      },
                      onTogglePlay: _togglePlay,
                      onRestart: () async {
                        _completedRepeats = 0;
                        await _audioPlayer.seek(Duration.zero);
                        if (!_playingAudio) await _togglePlay();
                      },
                      onToggleMute: () async {
                        final next = !_muted;
                        await _audioPlayer.setVolume(next ? 0.0 : 1.0);
                        setState(() => _muted = next);
                      },
                      onSeek: (pos) => _audioPlayer.seek(pos),
                      onSelectSpeed: (sp) async {
                        setState(() => _playbackSpeed = sp);
                        await _audioPlayer.setSpeed(sp);
                      },
                      onCycleRepeat: () {
                        const seq = [1, 3, 5, 0];
                        final idx = seq.indexOf(_repeatTarget);
                        setState(() {
                          _repeatTarget = seq[(idx + 1) % seq.length];
                          _completedRepeats = 0;
                        });
                      },
                    ),
                    AyahMutashabihatTab(
                      scrollController: scrollCtrl,
                      loading: _loadingMutashabihat,
                      profile: _mutashabihat,
                      concealedAyahKeys: widget.concealedAyahKeys,
                      onNavigateToPage: widget.onNavigateToPage,
                    ),
                  ],
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}
