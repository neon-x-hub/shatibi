import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:just_audio/just_audio.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../app/di.dart';
import '../../app/theme.dart';
import '../../domain/content/providers.dart';
import '../../domain/deck/entities.dart';
import '../../domain/quran/types.dart';
import 'grouped_picker_sheet.dart';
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
          backgroundColor: ShatibiColors.danger,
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

  ({String label, Color color}) _tierBadge(String tier) {
    switch (tier) {
      case 'extreme':
        return (label: 'تشابه شديد جداً', color: ShatibiColors.danger);
      case 'high':
        return (label: 'تشابه مرتفع', color: ShatibiColors.warning);
      case 'moderate':
        return (label: 'تشابه متوسط', color: ShatibiColors.accent);
      default:
        return (label: 'تشابه منخفض', color: ShatibiColors.secondary);
    }
  }

  String _formatDuration(Duration d) {
    final total = d.inSeconds;
    final mins = total ~/ 60;
    final secs = (total % 60).toString().padLeft(2, '0');
    return '$mins:$secs';
  }

  String _stripTashkeel(String s) {
    return s
        .replaceAll(
            RegExp(r'[\u0610-\u061a\u064b-\u065f\u0670\u06d6-\u06ed\u0640]'),
            '')
        .replaceAll(RegExp(r'[أإآٱ]'), 'ا')
        .replaceAll('ى', 'ي')
        .trim();
  }

  Widget _buildHighlightedAyahText(String textAr, List<String> sharedNgrams) {
    if (sharedNgrams.isEmpty) {
      return Text(
        '﴿ $textAr ﴾',
        style: const TextStyle(
          fontSize: 15,
          height: 1.85,
          color: ShatibiColors.text,
        ),
      );
    }
    final ngTokens = <String>{};
    for (final ng in sharedNgrams) {
      for (final w in _stripTashkeel(ng).split(RegExp(r'\s+'))) {
        if (w.length >= 2) ngTokens.add(w);
      }
    }
    final words = textAr.split(RegExp(r'\s+'));
    return Text.rich(
      TextSpan(
        style: const TextStyle(
          fontSize: 15,
          height: 1.85,
          color: ShatibiColors.text,
        ),
        children: [
          const TextSpan(text: '﴿ '),
          for (int i = 0; i < words.length; i++) ...[
            TextSpan(
              text: words[i],
              style: ngTokens.contains(_stripTashkeel(words[i]))
                  ? const TextStyle(
                      backgroundColor: ShatibiColors.accentSoft,
                      fontWeight: FontWeight.w800,
                      color: ShatibiColors.primary,
                    )
                  : null,
            ),
            if (i < words.length - 1) const TextSpan(text: ' '),
          ],
          const TextSpan(text: ' ﴾'),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final reciters = widget.container.recitationProvider.getReciters();
    final activeReciter = resolveReciterById(reciters, _reciterId);
    final activeTafseer = resolveTafseerById(_tafseerId);
    final maxMs = _duration.inMilliseconds > 0
        ? _duration.inMilliseconds.toDouble()
        : 1.0;

    return DraggableScrollableSheet(
      expand: false,
      initialChildSize: 0.76,
      minChildSize: 0.45,
      maxChildSize: 0.94,
      builder: (ctx, scrollCtrl) {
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
                                      color: ShatibiColors.primary,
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
                          icon: const Icon(LucideIcons.bookmarkPlus,
                              size: 19, color: ShatibiColors.primary),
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
                          color: _bookmarked
                              ? ShatibiColors.accent
                              : ShatibiColors.muted,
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
                      color: ShatibiColors.elevated,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: ShatibiColors.border),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text(
                          '﴿ $_ayahTextKufi ﴾',
                          style: const TextStyle(
                            fontSize: 17,
                            height: 1.8,
                            color: ShatibiColors.text,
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
                                    color: _copied
                                        ? ShatibiColors.success
                                        : ShatibiColors.muted,
                                  ),
                                  const SizedBox(width: 4),
                                  Text(
                                    _copied ? 'نُسخت' : 'نسخ',
                                    style: TextStyle(
                                      fontSize: 11.5,
                                      fontWeight: FontWeight.w600,
                                      color: _copied
                                          ? ShatibiColors.success
                                          : ShatibiColors.muted,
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
              const TabBar(
                labelColor: ShatibiColors.primary,
                indicatorColor: ShatibiColors.primary,
                tabs: [
                  Tab(text: 'التفسير'),
                  Tab(text: 'التلاوة'),
                  Tab(text: 'المتشابهات'),
                ],
              ),
              Expanded(
                child: TabBarView(
                  children: [
                    // Tab 1: Tafseer grouped by language
                    ListView(
                      controller: scrollCtrl,
                      padding: const EdgeInsets.all(16),
                      children: [
                        GroupedPickerButton<String>(
                          label: 'مصدر التفسير',
                          currentText:
                              '${activeTafseer.title} (${activeTafseer.languageName})',
                          selectedValue: _tafseerId,
                          groups: buildTafseerPickerGroups(),
                          onSelected: (val) async {
                            setState(() => _tafseerId = val);
                            await widget.container.updateSettings(
                              widget.container.settings
                                  .copyWith(preferredTafseerId: val),
                            );
                            await _loadTafseer();
                          },
                        ),
                        const SizedBox(height: 14),
                        if (_loadingTafseer)
                          const Center(
                            child: Padding(
                              padding: EdgeInsets.all(24),
                              child: CircularProgressIndicator(
                                  color: ShatibiColors.primary),
                            ),
                          )
                        else if (_tafseer == null ||
                            _tafseer!.text.trim().isEmpty)
                          const Text(
                            'تعذّر جلب نصّ التفسير حالياً. تأكّد من اتصال الإنترنت.',
                            style: TextStyle(color: ShatibiColors.muted),
                          )
                        else
                          SelectableText(
                            _tafseer!.text,
                            textDirection: _tafseer!.isRtl
                                ? TextDirection.rtl
                                : TextDirection.ltr,
                            style: const TextStyle(
                              fontSize: 15.5,
                              height: 1.85,
                              color: ShatibiColors.text,
                            ),
                          ),
                      ],
                    ),

                    // Tab 2: Tilawah player with Riwayah-grouped reciters, speed, repetition
                    ListView(
                      controller: scrollCtrl,
                      padding: const EdgeInsets.all(16),
                      children: [
                        GroupedPickerButton<String>(
                          label: 'القارئ (مُرتّب حسب الرواية)',
                          currentText:
                              '${activeReciter.nameAr} • ${activeReciter.riwayah.labelAr}',
                          selectedValue: _reciterId,
                          groups: buildReciterPickerGroups(reciters),
                          onSelected: (val) async {
                            await _audioPlayer.stop();
                            setState(() => _reciterId = val);
                            await widget.container.updateSettings(
                              widget.container.settings
                                  .copyWith(preferredReciterId: val),
                            );
                          },
                        ),
                        const SizedBox(height: 16),
                        Card(
                          color: ShatibiColors.elevated,
                          child: Padding(
                            padding: const EdgeInsets.all(14),
                            child: Column(
                              children: [
                                Row(
                                  children: [
                                    FilledButton.icon(
                                      onPressed: _togglePlay,
                                      icon: _bufferingAudio
                                          ? const SizedBox(
                                              width: 16,
                                              height: 16,
                                              child: CircularProgressIndicator(
                                                strokeWidth: 2,
                                                color: Colors.white,
                                              ),
                                            )
                                          : Icon(
                                              _playingAudio
                                                  ? LucideIcons.pause
                                                  : LucideIcons.play,
                                              size: 16,
                                            ),
                                      label: Text(_playingAudio
                                          ? 'إيقاف مؤقت'
                                          : 'استماع'),
                                    ),
                                    const SizedBox(width: 8),
                                    IconButton(
                                      icon: const Icon(LucideIcons.rotateCcw,
                                          size: 18),
                                      tooltip: 'إعادة من البداية',
                                      onPressed: () async {
                                        _completedRepeats = 0;
                                        await _audioPlayer.seek(Duration.zero);
                                        if (!_playingAudio) {
                                          await _togglePlay();
                                        }
                                      },
                                    ),
                                    IconButton(
                                      icon: Icon(
                                        _muted
                                            ? LucideIcons.volumeX
                                            : LucideIcons.volume2,
                                        size: 19,
                                      ),
                                      tooltip: _muted ? 'إلغاء الكتم' : 'كتم',
                                      onPressed: () async {
                                        final next = !_muted;
                                        await _audioPlayer
                                            .setVolume(next ? 0.0 : 1.0);
                                        setState(() => _muted = next);
                                      },
                                    ),
                                    const Spacer(),
                                    Text(
                                      '${_formatDuration(_position)} / ${_formatDuration(_duration)}',
                                      style: const TextStyle(
                                        fontSize: 12,
                                        color: ShatibiColors.muted,
                                      ),
                                    ),
                                  ],
                                ),
                                Slider(
                                  value: _position.inMilliseconds
                                      .toDouble()
                                      .clamp(0.0, maxMs),
                                  min: 0.0,
                                  max: maxMs,
                                  activeColor: ShatibiColors.primary,
                                  onChanged: (v) async {
                                    await _audioPlayer.seek(
                                      Duration(milliseconds: v.round()),
                                    );
                                  },
                                ),
                                Row(
                                  children: [
                                    const Text(
                                      'السرعة:',
                                      style: TextStyle(
                                          fontSize: 12.5,
                                          color: ShatibiColors.muted),
                                    ),
                                    const SizedBox(width: 6),
                                    for (final sp in const [0.75, 1.0, 1.25])
                                      Padding(
                                        padding: const EdgeInsets.only(left: 4),
                                        child: ChoiceChip(
                                          showCheckmark: false,
                                          selectedColor: ShatibiColors.primary,
                                          backgroundColor:
                                              ShatibiColors.surface,
                                          labelStyle: TextStyle(
                                            fontSize: 12,
                                            fontWeight: FontWeight.w700,
                                            color: (_playbackSpeed - sp).abs() <
                                                    0.05
                                                ? Colors.white
                                                : ShatibiColors.text,
                                          ),
                                          label: Text('${sp}x'),
                                          selected:
                                              (_playbackSpeed - sp).abs() <
                                                  0.05,
                                          onSelected: (_) async {
                                            setState(() => _playbackSpeed = sp);
                                            await _audioPlayer.setSpeed(sp);
                                          },
                                        ),
                                      ),
                                    const Spacer(),
                                    ActionChip(
                                      avatar: const Icon(LucideIcons.repeat,
                                          size: 15),
                                      label: Text(_repeatTarget == 0
                                          ? 'مستمر'
                                          : _repeatTarget == 1
                                              ? 'مرة'
                                              : '${_repeatTarget}x'),
                                      onPressed: () {
                                        const seq = [1, 3, 5, 0];
                                        final idx = seq.indexOf(_repeatTarget);
                                        setState(() {
                                          _repeatTarget =
                                              seq[(idx + 1) % seq.length];
                                          _completedRepeats = 0;
                                        });
                                      },
                                    ),
                                  ],
                                ),
                              ],
                            ),
                          ),
                        ),
                      ],
                    ),

                    // Tab 3: Mutashabihat with D(A) score + sharedNgrams slots & highlighting
                    _loadingMutashabihat
                        ? const Center(
                            child: CircularProgressIndicator(
                                color: ShatibiColors.primary),
                          )
                        : _mutashabihat == null
                            ? const Center(
                                child: Text(
                                  'لا تتوفر بيانات متشابهات.',
                                  style: TextStyle(color: ShatibiColors.muted),
                                ),
                              )
                            : ListView(
                                controller: scrollCtrl,
                                padding: const EdgeInsets.all(16),
                                children: [
                                  // D(A) Score + Tier Header matching web
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                        horizontal: 14, vertical: 10),
                                    decoration: BoxDecoration(
                                      color: ShatibiColors.bg,
                                      borderRadius: BorderRadius.circular(10),
                                      border: Border.all(
                                          color: ShatibiColors.borderSubtle),
                                    ),
                                    child: Row(
                                      children: [
                                        Column(
                                          crossAxisAlignment:
                                              CrossAxisAlignment.start,
                                          children: [
                                            const Text(
                                              'مؤشر التشابه اللفظي D(A)',
                                              style: TextStyle(
                                                fontSize: 11.5,
                                                color: ShatibiColors.muted,
                                              ),
                                            ),
                                            Text(
                                              _mutashabihat!.confusabilityScore
                                                  .toStringAsFixed(1),
                                              style: const TextStyle(
                                                fontSize: 18,
                                                fontWeight: FontWeight.w800,
                                                color: ShatibiColors.primary,
                                              ),
                                            ),
                                          ],
                                        ),
                                        const Spacer(),
                                        Builder(builder: (_) {
                                          final badge =
                                              _tierBadge(_mutashabihat!.tier);
                                          return Container(
                                            padding: const EdgeInsets.symmetric(
                                                horizontal: 10, vertical: 5),
                                            decoration: BoxDecoration(
                                              color:
                                                  badge.color.withOpacity(0.1),
                                              borderRadius:
                                                  BorderRadius.circular(16),
                                              border: Border.all(
                                                  color: badge.color
                                                      .withOpacity(0.45)),
                                            ),
                                            child: Row(
                                              mainAxisSize: MainAxisSize.min,
                                              children: [
                                                Icon(
                                                    LucideIcons
                                                        .gitCompareArrows,
                                                    size: 14,
                                                    color: badge.color),
                                                const SizedBox(width: 6),
                                                Text(
                                                  badge.label,
                                                  style: TextStyle(
                                                    color: badge.color,
                                                    fontSize: 12,
                                                    fontWeight: FontWeight.w700,
                                                  ),
                                                ),
                                              ],
                                            ),
                                          );
                                        }),
                                      ],
                                    ),
                                  ),
                                  const SizedBox(height: 12),

                                  if (_mutashabihat!.competitors.isEmpty)
                                    Container(
                                      padding: const EdgeInsets.all(16),
                                      decoration: BoxDecoration(
                                        color: ShatibiColors.bg,
                                        borderRadius: BorderRadius.circular(10),
                                      ),
                                      child: const Text(
                                        'لا توجد آيات أخرى تشترك مع هذه الآية في تراكيب لفظية متشابهة (آية منفردة).',
                                        textAlign: TextAlign.center,
                                        style: TextStyle(
                                            color: ShatibiColors.muted),
                                      ),
                                    )
                                  else
                                    for (final c in _mutashabihat!.competitors)
                                      Builder(builder: (_) {
                                        final compKey =
                                            '${c.ref.surah}:${c.ref.ayah}';
                                        final isConcealedInExam = widget
                                                .concealedAyahKeys
                                                ?.contains(compKey) ??
                                            false;
                                        return Card(
                                          color: ShatibiColors.bg,
                                          margin:
                                              const EdgeInsets.only(bottom: 10),
                                          child: Padding(
                                            padding: const EdgeInsets.all(13),
                                            child: Column(
                                              crossAxisAlignment:
                                                  CrossAxisAlignment.start,
                                              children: [
                                                Row(
                                                  children: [
                                                    Expanded(
                                                      child: Text(
                                                        'سورة ${c.surahNameAr} • الآية ${c.ref.ayah}',
                                                        style: const TextStyle(
                                                          fontWeight:
                                                              FontWeight.w700,
                                                          color: ShatibiColors
                                                              .primary,
                                                        ),
                                                      ),
                                                    ),
                                                    Text(
                                                      'التقارب: ${c.similarityScore.toStringAsFixed(0)}',
                                                      style: const TextStyle(
                                                        fontSize: 11.5,
                                                        color:
                                                            ShatibiColors.muted,
                                                      ),
                                                    ),
                                                    if (c.canonicalPageInMushaf !=
                                                            null &&
                                                        widget.onNavigateToPage !=
                                                            null &&
                                                        !isConcealedInExam) ...[
                                                      const SizedBox(width: 8),
                                                      OutlinedButton.icon(
                                                        style: OutlinedButton
                                                            .styleFrom(
                                                          padding:
                                                              const EdgeInsets
                                                                  .symmetric(
                                                                  horizontal: 8,
                                                                  vertical: 4),
                                                          minimumSize:
                                                              const Size(0, 28),
                                                        ),
                                                        onPressed: () {
                                                          Navigator.pop(ctx);
                                                          widget.onNavigateToPage!(
                                                              c.canonicalPageInMushaf!);
                                                        },
                                                        icon: const Icon(
                                                          LucideIcons
                                                              .externalLink,
                                                          size: 13,
                                                        ),
                                                        label: Text(
                                                          'ص ${c.canonicalPageInMushaf}',
                                                          style:
                                                              const TextStyle(
                                                                  fontSize:
                                                                      11.5),
                                                        ),
                                                      ),
                                                    ],
                                                  ],
                                                ),
                                                const SizedBox(height: 8),
                                                if (isConcealedInExam)
                                                  const Text(
                                                    '(نص الآية مخفي لأنها تقع ضمن الجزء غير المكشوف من بطاقة الاختبار الحالية)',
                                                    style: TextStyle(
                                                      fontSize: 13,
                                                      color:
                                                          ShatibiColors.muted,
                                                      fontStyle:
                                                          FontStyle.italic,
                                                    ),
                                                  )
                                                else ...[
                                                  _buildHighlightedAyahText(
                                                      c.textAr, c.sharedNgrams),
                                                  if (c.sharedNgrams
                                                      .isNotEmpty) ...[
                                                    const SizedBox(height: 8),
                                                    Wrap(
                                                      spacing: 6,
                                                      runSpacing: 6,
                                                      children: [
                                                        for (final ng in c
                                                            .sharedNgrams
                                                            .take(5))
                                                          Container(
                                                            padding:
                                                                const EdgeInsets
                                                                    .symmetric(
                                                                    horizontal:
                                                                        8,
                                                                    vertical:
                                                                        3),
                                                            decoration:
                                                                BoxDecoration(
                                                              color: ShatibiColors
                                                                  .accentSoft,
                                                              borderRadius:
                                                                  BorderRadius
                                                                      .circular(
                                                                          6),
                                                            ),
                                                            child: Text(
                                                              '«$ng»',
                                                              style:
                                                                  const TextStyle(
                                                                fontSize: 11.5,
                                                                fontWeight:
                                                                    FontWeight
                                                                        .w700,
                                                                color:
                                                                    ShatibiColors
                                                                        .text,
                                                              ),
                                                            ),
                                                          ),
                                                      ],
                                                    ),
                                                  ],
                                                ],
                                              ],
                                            ),
                                          ),
                                        );
                                      }),
                                ],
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
