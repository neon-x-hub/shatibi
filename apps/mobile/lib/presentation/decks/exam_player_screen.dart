import 'dart:async';
import 'package:flutter/material.dart';
import 'package:just_audio/just_audio.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:uuid/uuid.dart';
import '../../app/di.dart';
import '../../app/theme.dart';
import '../../application/deck_service.dart';
import '../../domain/content/providers.dart';
import '../../domain/deck/entities.dart';
import '../../domain/quran/mask_schema.dart';
import '../../domain/quran/types.dart';
import '../../domain/recitation/ayah_matcher.dart';
import '../../domain/recitation/tajweed_model.dart';
import '../../domain/scheduling/types.dart';
import '../../infrastructure/recitation/voice_ayah_controller.dart';
import '../mushafs/mushaf_page_canvas.dart';
import '../shared/ayah_info_sheet.dart';
import '../shared/grouped_picker_sheet.dart';
import '../shared/mushaf_ui_pickers.dart';
import '../shared/shatibi_shimmer.dart';

const _uuid = Uuid();

class ExamAyahStep {
  final int canonicalPage;
  final int ayahIndexOnPage;
  final int surah;
  final int ayah;
  final String surahNameAr;
  final AyahPortion portion;
  final double lineLengthUnits;

  String get ayahKey => '$surah:$ayah';

  const ExamAyahStep({
    required this.canonicalPage,
    required this.ayahIndexOnPage,
    required this.surah,
    required this.ayah,
    required this.surahNameAr,
    required this.portion,
    required this.lineLengthUnits,
  });
}

class ExamPlayerScreen extends StatefulWidget {
  final AppContainer container;
  final String deckId;
  final CustomStudyMode studyMode;
  final int? extraNew;
  final int? aheadDays;
  final int? fromHizb;
  final int? toHizb;

  const ExamPlayerScreen({
    super.key,
    required this.container,
    required this.deckId,
    this.studyMode = CustomStudyMode.planned,
    this.extraNew,
    this.aheadDays,
    this.fromHizb,
    this.toHizb,
  });

  @override
  State<ExamPlayerScreen> createState() => _ExamPlayerScreenState();
}

class _ExamPlayerScreenState extends State<ExamPlayerScreen> {
  final AudioPlayer _audioPlayer = AudioPlayer();
  late final VoiceAyahController _voiceController;
  final Map<int, Future<ResolvedPageVisual>> _pageFutures = {};
  PageController? _pageController;

  Deck? _deck;
  MushafRecord? _mushaf;
  DueQueueSummary? _queue;
  CardRecord? _activeCard;
  Map<ReviewRating, RatingPreview>? _ratingPreviews;
  List<ExamAyahStep> _steps = const [];
  final Map<String, String> _skeletonsByAyahKey = {};

  int _revealedCount = 0;
  int _currentMushafPage = 1;
  String? _activeRecitingAyahKey;
  String? _selectedAyahKey;

  bool _loading = true;
  bool _submitting = false;
  String? _errorMsg;

  String _fitMode = 'fill_screen';
  bool _autoRunning = false;
  double _revealSpeed = 1.0;

  bool _autoPlayRecitation = false;
  late String _reciterId;
  double _reciteSpeed = 1.0;
  int _reciteRepeat = 1;
  int _completedReciteRepeats = 0;
  bool _isRecitingAudio = false;
  ExamAyahStep? _currentlyRecitingStep;

  bool _voiceModeActive = false;
  Timer? _autoRevealTimer;

  int _cardStartMs = 0;
  String _idempotencyKey = '';

  @override
  void initState() {
    super.initState();
    final settings = widget.container.settings;
    _revealSpeed = settings.revealDefaults.speedMultiplier;
    _autoPlayRecitation = settings.autoPlayRecitationAfterReveal;
    _reciterId = settings.preferredReciterId;
    _reciteSpeed = settings.autoRecitationSpeed;
    _reciteRepeat = settings.autoRecitationRepeat;

    _voiceController = VoiceAyahController(
      dataRoot: widget.container.dataRoot,
    )..addListener(_onVoiceChanged);

    _audioPlayer.playerStateStream.listen((st) async {
      if (!mounted) return;
      if (st.processingState == ProcessingState.completed) {
        _completedReciteRepeats++;
        if (_currentlyRecitingStep != null &&
            _completedReciteRepeats < _reciteRepeat) {
          await _audioPlayer.seek(Duration.zero);
          await _audioPlayer.play();
          return;
        }
        _completedReciteRepeats = 0;
        _isRecitingAudio = false;
        _voiceController.setSpeakerPaused(false);
        setState(() => _activeRecitingAyahKey = null);
        if (_autoRunning && _revealedCount < _steps.length) {
          _scheduleNextAutoReveal();
        }
      }
    });
    _loadSession();
  }

  @override
  void dispose() {
    _autoRevealTimer?.cancel();
    _voiceController.removeListener(_onVoiceChanged);
    _voiceController.dispose();
    _audioPlayer.dispose();
    _pageController?.dispose();
    super.dispose();
  }

  void _onVoiceChanged() {
    if (mounted) setState(() {});
  }

  Future<void> _loadSession() async {
    _autoRevealTimer?.cancel();
    await _audioPlayer.stop();
    _voiceController.setSpeakerPaused(false);
    setState(() {
      _loading = true;
      _errorMsg = null;
      _autoRunning = false;
      _isRecitingAudio = false;
      _activeRecitingAyahKey = null;
      _selectedAyahKey = null;
      _pageFutures.clear();
    });

    try {
      final session = await widget.container.deckService.getNextSession(
        deckId: widget.deckId,
        mode: widget.studyMode,
        extraNew: widget.extraNew,
        aheadDays: widget.aheadDays,
        fromHizb: widget.fromHizb,
        toHizb: widget.toHizb,
      );

      final card = session.nextCard;
      final steps = card != null
          ? await _resolveCardSteps(session.mushaf, card.contentRef)
          : const <ExamAyahStep>[];
      await _precomputeVoiceSkeletons(session.mushaf, steps);

      final startPage = steps.isNotEmpty ? steps.first.canonicalPage : 1;

      _pageController?.dispose();
      _pageController = PageController(initialPage: startPage - 1);

      if (!mounted) return;
      setState(() {
        _deck = session.deck;
        _mushaf = session.mushaf;
        _fitMode =
            widget.container.settings.fitModeForMushaf(session.mushaf.id);
        _queue = session.queue;
        _activeCard = card;
        _ratingPreviews = session.ratingPreviews;
        _steps = steps;
        _revealedCount = 0;
        _currentMushafPage = startPage;
        _cardStartMs = DateTime.now().millisecondsSinceEpoch;
        _idempotencyKey = _uuid.v4();
        _loading = false;
      });
      _syncVoiceTarget();
    } catch (err) {
      if (!mounted) return;
      setState(() {
        _errorMsg = '$err';
        _loading = false;
      });
    }
  }

  Future<List<ExamAyahStep>> _resolveCardSteps(
    MushafRecord mushaf,
    QuranRangeRef range,
  ) async {
    final refService = widget.container.refService;
    await refService.ensureInitialized();
    final catalog = refService.getSurahCatalog(mushaf.numberingScheme);
    final expanded = refService.expandRange(range);
    final rawItems = range.ayahItems;

    final steps = <ExamAyahStep>[];
    for (int i = 0; i < expanded.length; i++) {
      final ref = expanded[i];
      final portion = (rawItems != null && i < rawItems.length)
          ? rawItems[i].portion
          : AyahPortion.full;
      final loc = await refService.resolveAyahInMushaf(mushaf.id, ref);
      if (loc == null) continue;
      for (final slice in loc.slices) {
        steps.add(ExamAyahStep(
          canonicalPage: slice.canonicalPage,
          ayahIndexOnPage: slice.ayahIndexOnPage,
          surah: loc.surah,
          ayah: loc.ayah,
          surahNameAr: catalog[loc.surah - 1].nameAr,
          portion: portion,
          lineLengthUnits: slice.lineLengthUnits,
        ));
      }
    }

    steps.sort((a, b) {
      final pgCmp = a.canonicalPage.compareTo(b.canonicalPage);
      return pgCmp != 0
          ? pgCmp
          : a.ayahIndexOnPage.compareTo(b.ayahIndexOnPage);
    });
    return steps;
  }

  Future<void> _precomputeVoiceSkeletons(
    MushafRecord mushaf,
    List<ExamAyahStep> steps,
  ) async {
    _skeletonsByAyahKey.clear();
    final mapping = mapMushafRiwayahToTajweedModel(mushaf.riwayah);
    for (final s in steps) {
      if (_skeletonsByAyahKey.containsKey(s.ayahKey)) continue;
      final kufiRefs = widget.container.refService.mapAyahBetweenSchemes(
        QualifiedAyahRef(
          scheme: mushaf.numberingScheme,
          surah: s.surah,
          ayah: s.ayah,
        ),
        AyahNumberingScheme.kufi,
      );
      if (kufiRefs.isEmpty) continue;
      final txt = await widget.container.refService
          .getAyahTextKufi(kufiRefs.first.surah, kufiRefs.first.ayah);
      if (txt != null && txt.isNotEmpty) {
        _skeletonsByAyahKey[s.ayahKey] =
            arabicAyahToSkeleton(txt, mapping.modelRiwayah);
      }
    }
  }

  void _syncVoiceTarget() {
    if (!_voiceModeActive ||
        _mushaf == null ||
        _revealedCount >= _steps.length) {
      return;
    }
    final nextStep = _steps[_revealedCount];
    final mapping = mapMushafRiwayahToTajweedModel(_mushaf!.riwayah);
    _voiceController.setTarget(
      riwayah: mapping.modelRiwayah,
      ayahKey: nextStep.ayahKey,
      expectedSkeleton: _skeletonsByAyahKey[nextStep.ayahKey] ?? '',
      onMatch: (matchedKey, _) {
        if (mounted &&
            _revealedCount < _steps.length &&
            _steps[_revealedCount].ayahKey == matchedKey) {
          _revealNext();
        }
      },
    );
  }

  Future<void> _toggleVoiceMode() async {
    if (_voiceModeActive) {
      await _voiceController.stopListening();
      setState(() => _voiceModeActive = false);
      return;
    }

    _stopAutoReveal();
    setState(() => _voiceModeActive = true);
    _syncVoiceTarget();
    await _voiceController.startListening();
    if (_voiceController.modelState == VoiceModelState.error && mounted) {
      setState(() => _voiceModeActive = false);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content:
              Text(_voiceController.errorMsg ?? 'تعذّر تفعيل التسميع الذكي'),
          backgroundColor: ShatibiColors.danger,
        ),
      );
    }
  }

  Future<ResolvedPageVisual> _getPageVisual(int page) {
    return _pageFutures.putIfAbsent(
      page,
      () => widget.container.assetProvider.resolvePageVisual(_mushaf!.id, page),
    );
  }

  void _jumpToMushafPage(int page) {
    final mushaf = _mushaf;
    if (mushaf == null) return;
    final clamped = page.clamp(1, mushaf.pageCount);
    setState(() => _currentMushafPage = clamped);
    _pageController?.animateToPage(
      clamped - 1,
      duration: const Duration(milliseconds: 280),
      curve: Curves.easeOut,
    );
  }

  Future<void> _playStepAudio(ExamAyahStep step) async {
    final mushaf = _mushaf;
    if (mushaf == null) return;
    try {
      final resolved =
          await widget.container.recitationProvider.resolveAyahAudio(
        _reciterId,
        QualifiedAyahRef(
          scheme: mushaf.numberingScheme,
          surah: step.surah,
          ayah: step.ayah,
        ),
        activeMushafRiwayah: mushaf.riwayah,
      );
      _completedReciteRepeats = 0;
      _currentlyRecitingStep = step;
      _isRecitingAudio = true;
      _voiceController.setSpeakerPaused(true);
      setState(() => _activeRecitingAyahKey = step.ayahKey);
      await _audioPlayer.setUrl(resolved.audioUrl);
      await _audioPlayer.setSpeed(_reciteSpeed);
      await _audioPlayer.play();
    } catch (_) {
      _isRecitingAudio = false;
      _voiceController.setSpeakerPaused(false);
      if (mounted) setState(() => _activeRecitingAyahKey = null);
    }
  }

  void _revealNext({bool triggeredByAuto = false}) {
    if (_revealedCount >= _steps.length) {
      _stopAutoReveal();
      return;
    }
    final step = _steps[_revealedCount];
    setState(() => _revealedCount++);

    if (_revealedCount < _steps.length) {
      _jumpToMushafPage(_steps[_revealedCount].canonicalPage);
    } else {
      _jumpToMushafPage(step.canonicalPage);
      _stopAutoReveal();
    }

    _syncVoiceTarget();

    if (_autoPlayRecitation) {
      _playStepAudio(step);
    }

    if (triggeredByAuto &&
        _autoRunning &&
        _revealedCount < _steps.length &&
        !_isRecitingAudio) {
      _scheduleNextAutoReveal();
    }
  }

  void _revealAll() {
    _stopAutoReveal();
    setState(() => _revealedCount = _steps.length);
  }

  void _resetReveal() {
    _stopAutoReveal();
    _audioPlayer.stop();
    _isRecitingAudio = false;
    _voiceController.setSpeakerPaused(false);
    final startPage = _steps.isNotEmpty ? _steps.first.canonicalPage : 1;
    setState(() {
      _revealedCount = 0;
      _activeRecitingAyahKey = null;
      _currentMushafPage = startPage;
    });
    _pageController?.jumpToPage(startPage - 1);
    _syncVoiceTarget();
  }

  void _toggleAutoReveal() {
    if (_autoRunning) {
      _stopAutoReveal();
      return;
    }
    if (_revealedCount >= _steps.length) {
      _resetReveal();
    }
    setState(() => _autoRunning = true);
    _scheduleNextAutoReveal();
  }

  void _stopAutoReveal() {
    _autoRevealTimer?.cancel();
    _autoRevealTimer = null;
    if (_autoRunning) setState(() => _autoRunning = false);
  }

  void _scheduleNextAutoReveal() {
    _autoRevealTimer?.cancel();
    if (_revealedCount >= _steps.length || _isRecitingAudio) {
      return;
    }
    final step = _steps[_revealedCount];
    final config = widget.container.settings.revealDefaults;
    final adjustedConfig = RevealDefaults(
      mode: config.mode,
      baseMs: config.baseMs,
      perLineMs: config.perLineMs,
      minMs: config.minMs,
      maxMs: config.maxMs,
      speedMultiplier: _revealSpeed,
    );
    final delayMs =
        computeAyahRevealDelayMs(step.lineLengthUnits, adjustedConfig);
    _autoRevealTimer = Timer(Duration(milliseconds: delayMs), () {
      if (mounted && _autoRunning) {
        _revealNext(triggeredByAuto: true);
      }
    });
  }

  Future<void> _grade(ReviewRating rating) async {
    final card = _activeCard;
    if (card == null || _submitting) return;
    _stopAutoReveal();
    await _audioPlayer.stop();
    await _voiceController.stopListening();

    setState(() => _submitting = true);
    try {
      final durationMs = DateTime.now().millisecondsSinceEpoch - _cardStartMs;
      await widget.container.deckService.gradeCard(
        deckId: widget.deckId,
        cardId: card.id,
        rating: rating,
        idempotencyKey: _idempotencyKey,
        revelationMode: (_autoRunning || _voiceModeActive) ? 'auto' : 'manual',
        durationMs: durationMs > 0 ? durationMs : null,
      );
      widget.container.notifyDataChanged();
      await _loadSession();
    } catch (err) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text('تعذّر حفظ التقييم: $err'),
          backgroundColor: ShatibiColors.danger,
        ),
      );
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _buryCurrentCard() async {
    if (_activeCard == null) return;
    await widget.container.deckService.buryCard(_activeCard!.id);
    widget.container.notifyDataChanged();
    await _loadSession();
  }

  Future<void> _suspendCurrentCard() async {
    if (_activeCard == null) return;
    await widget.container.deckService.suspendCard(_activeCard!.id);
    widget.container.notifyDataChanged();
    await _loadSession();
  }

  Map<String, ExamAyahRule> _buildMaskMapForPage(int page) {
    final map = <String, ExamAyahRule>{};
    for (int i = 0; i < _steps.length; i++) {
      final step = _steps[i];
      if (step.canonicalPage != page) continue;
      final status = i < _revealedCount
          ? ExamAyahMaskStatus.revealed
          : (i == _revealedCount
              ? ExamAyahMaskStatus.concealedNext
              : ExamAyahMaskStatus.concealed);
      map[step.ayahKey] = ExamAyahRule(portion: step.portion, status: status);
    }
    return map;
  }

  Set<String> _concealedAyahKeys() {
    final set = <String>{};
    for (int i = _revealedCount; i < _steps.length; i++) {
      set.add(_steps[i].ayahKey);
    }
    return set;
  }

  Future<void> _openAyahSheetForStep(CanonicalAyahMask ayah) async {
    if (_mushaf == null) return;
    final concealedKeys = _concealedAyahKeys();
    // Prevent opening panel on still-concealed card ayah
    if (concealedKeys.contains(ayah.ayahKey)) return;

    setState(() => _selectedAyahKey = ayah.ayahKey);
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      backgroundColor: ShatibiColors.surface,
      builder: (_) => AyahInfoSheet(
        container: widget.container,
        mushaf: _mushaf!,
        canonicalPage: _currentMushafPage,
        surahNumber: ayah.surahNumber,
        ayahNumber: ayah.ayahNumber,
        surahNameAr: ayah.surahNameAr,
        concealedAyahKeys: concealedKeys,
        onNavigateToPage: _jumpToMushafPage,
      ),
    );
    if (mounted) {
      setState(() => _selectedAyahKey = null);
    }
  }

  void _handleCanvasTap(CanonicalAyahMask ayah) {
    final idx = _steps.indexWhere((s) => s.ayahKey == ayah.ayahKey);
    if (idx >= _revealedCount) {
      if (idx == _revealedCount) {
        _revealNext();
      } else {
        setState(() => _revealedCount = idx + 1);
        _syncVoiceTarget();
      }
    }
  }

  void _persistSettingsPatch({
    String? fitMode,
    double? revealSpeed,
    bool? autoRecite,
    String? reciterId,
    double? reciteSpeed,
    int? reciteRepeat,
  }) {
    var next = widget.container.settings;
    if (fitMode != null && _mushaf != null) {
      next = next.withMushafFitMode(_mushaf!.id, fitMode);
    }
    next = next.copyWith(
      revealDefaults: revealSpeed != null
          ? RevealDefaults(
              mode: next.revealDefaults.mode,
              baseMs: next.revealDefaults.baseMs,
              perLineMs: next.revealDefaults.perLineMs,
              minMs: next.revealDefaults.minMs,
              maxMs: next.revealDefaults.maxMs,
              speedMultiplier: revealSpeed,
            )
          : next.revealDefaults,
      autoPlayRecitationAfterReveal:
          autoRecite ?? next.autoPlayRecitationAfterReveal,
      preferredReciterId: reciterId ?? next.preferredReciterId,
      autoRecitationSpeed: reciteSpeed ?? next.autoRecitationSpeed,
      autoRecitationRepeat: reciteRepeat ?? next.autoRecitationRepeat,
    );
    widget.container.updateSettings(next);
  }

  Future<void> _showPlayerSettingsSheet() async {
    final reciters = widget.container.recitationProvider.getReciters();
    final reciterGroups = buildReciterPickerGroups(reciters);

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      backgroundColor: ShatibiColors.surface,
      builder: (ctx) {
        return StatefulBuilder(
          builder: (ctx, setSheetState) {
            final activeRec = resolveReciterById(reciters, _reciterId);

            return Padding(
              padding: const EdgeInsets.fromLTRB(18, 4, 18, 28),
              child: ListView(
                shrinkWrap: true,
                children: [
                  Text(
                    'إعدادات جلسة التسميع',
                    style: Theme.of(ctx).textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w800,
                          color: ShatibiColors.primary,
                        ),
                  ),
                  const SizedBox(height: 14),

                  // 1. Per-Mushaf Fit Mode picker
                  GroupedPickerButton<String>(
                    label: 'حجم عرض الصفحة (${_mushaf?.title ?? ""})',
                    currentText: mushafFitModeLabel(_fitMode),
                    selectedValue:
                        _fitMode == 'floating' ? 'floating' : 'fill_screen',
                    groups: buildMushafFitModeGroups(),
                    onSelected: (v) {
                      setState(() => _fitMode = v);
                      setSheetState(() {});
                      _persistSettingsPatch(fitMode: v);
                    },
                  ),
                  const Divider(height: 24, color: ShatibiColors.border),

                  // 2. Auto-reveal speed
                  Text(
                    'سرعة الكشف التلقائي (${_revealSpeed.toStringAsFixed(2)}x)',
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 6,
                    children: [
                      for (final sp in const [0.5, 0.75, 1.0, 1.25, 1.5, 2.0])
                        ChoiceChip(
                          showCheckmark: false,
                          selectedColor: ShatibiColors.primary,
                          backgroundColor: ShatibiColors.surface,
                          labelStyle: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            color: (_revealSpeed - sp).abs() < 0.04
                                ? Colors.white
                                : ShatibiColors.text,
                          ),
                          label: Text('${sp}x'),
                          selected: (_revealSpeed - sp).abs() < 0.04,
                          onSelected: (_) {
                            setState(() => _revealSpeed = sp);
                            setSheetState(() {});
                            _persistSettingsPatch(revealSpeed: sp);
                          },
                        ),
                    ],
                  ),
                  const Divider(height: 24, color: ShatibiColors.border),

                  // 3. Auto-recitation settings
                  SwitchListTile(
                    contentPadding: EdgeInsets.zero,
                    title: const Text('تشغيل التلاوة تلقائياً بعد كشف كل آية'),
                    value: _autoPlayRecitation,
                    onChanged: (v) {
                      setState(() => _autoPlayRecitation = v);
                      setSheetState(() {});
                      _persistSettingsPatch(autoRecite: v);
                    },
                  ),
                  const SizedBox(height: 8),
                  GroupedPickerButton<String>(
                    label: 'قارئ التلاوة التلقائية',
                    currentText:
                        '${activeRec.nameAr} • ${activeRec.riwayah.labelAr}',
                    selectedValue: _reciterId,
                    groups: reciterGroups,
                    onSelected: (v) {
                      setState(() => _reciterId = v);
                      setSheetState(() {});
                      _persistSettingsPatch(reciterId: v);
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
                                    selectedColor: ShatibiColors.primary,
                                    backgroundColor: ShatibiColors.surface,
                                    labelStyle: TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.w700,
                                      color: (_reciteSpeed - sp).abs() < 0.04
                                          ? Colors.white
                                          : ShatibiColors.text,
                                    ),
                                    label: Text('${sp}x'),
                                    selected: (_reciteSpeed - sp).abs() < 0.04,
                                    onSelected: (_) {
                                      setState(() => _reciteSpeed = sp);
                                      setSheetState(() {});
                                      _persistSettingsPatch(reciteSpeed: sp);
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
                                  selectedColor: ShatibiColors.primary,
                                  backgroundColor: ShatibiColors.surface,
                                  labelStyle: TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w700,
                                    color: _reciteRepeat == rep
                                        ? Colors.white
                                        : ShatibiColors.text,
                                  ),
                                  label: Text('${rep}x'),
                                  selected: _reciteRepeat == rep,
                                  onSelected: (_) {
                                    setState(() => _reciteRepeat = rep);
                                    setSheetState(() {});
                                    _persistSettingsPatch(reciteRepeat: rep);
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

  Widget _buildVoiceStatusStrip() {
    final st = _voiceController.modelState;
    String statusMsg = '';
    if (st == VoiceModelState.downloading) {
      statusMsg =
          'جارٍ تنزيل نموذج التجويد (${_voiceController.downloadPercent}%)...';
    } else if (st == VoiceModelState.initializing ||
        st == VoiceModelState.checking) {
      statusMsg = 'جارٍ تهيئة الذكاء الاصطناعي المحلي...';
    } else if (_voiceController.listeningState ==
        VoiceListeningState.pausedSpeaker) {
      statusMsg = 'مُتوقف مؤقتاً أثناء سماع القارئ...';
    } else if (_voiceController.listeningState ==
        VoiceListeningState.analyzing) {
      statusMsg = 'جارٍ مطابقة التلاوة مع الآية...';
    } else if (_voiceController.listeningState ==
        VoiceListeningState.mismatch) {
      statusMsg = 'أعد تلاوة الآية بوضوح للمطابقة التلقائية';
    } else {
      statusMsg = 'اقرأ الآية المظلّلة بصوت واضح...';
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
      color: ShatibiColors.elevated,
      child: Row(
        children: [
          Icon(
            LucideIcons.mic,
            size: 16,
            color: _voiceController.listeningState == VoiceListeningState.speech
                ? ShatibiColors.accent
                : ShatibiColors.primary,
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  statusMsg,
                  style: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    color: ShatibiColors.text,
                  ),
                ),
                if (st == VoiceModelState.ready)
                  LinearProgressIndicator(
                    value: (_voiceController.ayahProgressPct / 100.0)
                        .clamp(0.0, 1.0),
                    minHeight: 3,
                    color: ShatibiColors.primary,
                    backgroundColor: ShatibiColors.borderSubtle,
                  ),
              ],
            ),
          ),
          if (_voiceController.ayahProgressPct > 0 &&
              st == VoiceModelState.ready)
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: Text(
                '${_voiceController.ayahProgressPct}%',
                style: const TextStyle(
                  fontSize: 11.5,
                  fontWeight: FontWeight.w800,
                  color: ShatibiColors.primary,
                ),
              ),
            ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) {
      return Scaffold(
        appBar: AppBar(title: const Text('التسميع')),
        body: const Center(
          child: CircularProgressIndicator(color: ShatibiColors.primary),
        ),
      );
    }

    if (_errorMsg != null) {
      return Scaffold(
        appBar: AppBar(title: const Text('التسميع')),
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(_errorMsg!, textAlign: TextAlign.center),
                const SizedBox(height: 12),
                FilledButton(
                  onPressed: _loadSession,
                  child: const Text('إعادة المحاولة'),
                ),
              ],
            ),
          ),
        ),
      );
    }

    if (_activeCard == null || _mushaf == null) {
      return Scaffold(
        appBar: AppBar(title: Text(_deck?.title ?? 'التسميع')),
        body: Center(
          child: Padding(
            padding: const EdgeInsets.all(24),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(
                  LucideIcons.check,
                  size: 56,
                  color: ShatibiColors.primary,
                ),
                const SizedBox(height: 16),
                Text(
                  'أتممت جميع البطاقات المستحقة في هذا الورد!',
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.titleMedium?.copyWith(
                        fontWeight: FontWeight.w800,
                      ),
                ),
                const SizedBox(height: 8),
                const Text(
                  'يمكنك العودة غداً أو بدء دراسة مخصّصة من صفحة تفاصيل الورد.',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: ShatibiColors.muted),
                ),
                const SizedBox(height: 20),
                FilledButton(
                  onPressed: () => Navigator.of(context).pop(),
                  child: const Text('العودة للأوراد'),
                ),
              ],
            ),
          ),
        ),
      );
    }

    final counts = _queue?.counts;
    final currentAyah = _revealedCount > 0 && _revealedCount <= _steps.length
        ? _steps[_revealedCount - 1]
        : (_steps.isNotEmpty ? _steps.first : null);
    final isAllRevealed = _revealedCount >= _steps.length;

    return Scaffold(
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text('${_activeCard!.ordinalLabel} • ص $_currentMushafPage'),
            if (counts != null)
              Text(
                'تعلّم ${counts.learning} • مراجعة ${counts.review} • جديد ${counts.newAvailable}',
                style: Theme.of(context).textTheme.bodySmall,
              ),
          ],
        ),
        actions: [
          IconButton(
            icon: const Icon(LucideIcons.sliders, size: 19),
            tooltip: 'إعدادات التسميع والكشف والتلاوة',
            onPressed: _showPlayerSettingsSheet,
          ),
          if (currentAyah != null)
            IconButton(
              icon: const Icon(LucideIcons.bookOpen, size: 19),
              tooltip: 'التفسير والمتشابهات',
              onPressed: () => _openAyahSheetForStep(
                CanonicalAyahMask(
                  ayahIndex: 0,
                  surahNumber: currentAyah.surah,
                  ayahNumber: currentAyah.ayah,
                  surahNameAr: currentAyah.surahNameAr,
                  surahNameEn: '',
                  ayahKey: currentAyah.ayahKey,
                  startLine: 1,
                  endLine: 1,
                  isContinuationToNextPage: false,
                  isContinuationFromPrevPage: false,
                  hasThumun: false,
                  lineLengthUnits: currentAyah.lineLengthUnits,
                  svgPath: '',
                  normalizedSvgPath: '',
                  segments: const [],
                ),
              ),
            ),
          PopupMenuButton<String>(
            icon: const Icon(LucideIcons.ellipsisVertical, size: 19),
            onSelected: (v) {
              if (v == 'reset') _resetReveal();
              if (v == 'bury') _buryCurrentCard();
              if (v == 'suspend') _suspendCurrentCard();
            },
            itemBuilder: (_) => const [
              PopupMenuItem(value: 'reset', child: Text('إعادة إخفاء البطاقة')),
              PopupMenuItem(value: 'bury', child: Text('دفن البطاقة لليوم')),
              PopupMenuItem(value: 'suspend', child: Text('تعليق البطاقة')),
            ],
          ),
        ],
      ),
      body: Column(
        children: [
          // Control strip
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
            decoration: const BoxDecoration(
              color: ShatibiColors.surface,
              border: Border(bottom: BorderSide(color: ShatibiColors.border)),
            ),
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  Text(
                    '$_revealedCount / ${_steps.length}',
                    style: const TextStyle(
                      fontWeight: FontWeight.w800,
                      color: ShatibiColors.primary,
                    ),
                  ),
                  const SizedBox(width: 8),
                  ActionChip(
                    avatar: Icon(
                      _autoRunning ? LucideIcons.pause : LucideIcons.play,
                      size: 15,
                      color:
                          _autoRunning ? Colors.white : ShatibiColors.primary,
                    ),
                    backgroundColor: _autoRunning
                        ? ShatibiColors.primary
                        : ShatibiColors.elevated,
                    labelStyle: TextStyle(
                      fontSize: 12,
                      color: _autoRunning ? Colors.white : ShatibiColors.text,
                    ),
                    label: Text(
                      _autoRunning
                          ? 'تلقائي (${_revealSpeed}x)'
                          : 'كشف تلقائي (${_revealSpeed}x)',
                    ),
                    onPressed: _toggleAutoReveal,
                  ),
                  const SizedBox(width: 6),
                  ActionChip(
                    avatar: Icon(
                      _voiceModeActive ? LucideIcons.mic : LucideIcons.micOff,
                      size: 15,
                      color: _voiceModeActive
                          ? Colors.white
                          : ShatibiColors.primary,
                    ),
                    backgroundColor: _voiceModeActive
                        ? ShatibiColors.primary
                        : ShatibiColors.elevated,
                    labelStyle: TextStyle(
                      fontSize: 12,
                      color:
                          _voiceModeActive ? Colors.white : ShatibiColors.text,
                    ),
                    label: const Text('تسميع ذكي (تجريبي)'),
                    onPressed: _toggleVoiceMode,
                  ),
                  const SizedBox(width: 6),
                  ActionChip(
                    avatar: Icon(
                      _autoPlayRecitation
                          ? LucideIcons.volume2
                          : LucideIcons.volumeX,
                      size: 15,
                    ),
                    label: const Text('تلاوة تلقائية'),
                    labelStyle: const TextStyle(fontSize: 12),
                    onPressed: () {
                      final next = !_autoPlayRecitation;
                      setState(() => _autoPlayRecitation = next);
                      _persistSettingsPatch(autoRecite: next);
                    },
                  ),
                  if (!isAllRevealed) ...[
                    const SizedBox(width: 4),
                    TextButton(
                      onPressed: _revealAll,
                      child: const Text('كشف الكل'),
                    ),
                  ],
                ],
              ),
            ),
          ),

          if (_voiceModeActive) _buildVoiceStatusStrip(),

          // Full Mushaf PageView (allows scrolling outside card scope!)
          Expanded(
            child: PageView.builder(
              controller: _pageController,
              itemCount: _mushaf!.pageCount,
              onPageChanged: (idx) =>
                  setState(() => _currentMushafPage = idx + 1),
              itemBuilder: (_, idx) {
                final pageNum = idx + 1;
                return FutureBuilder<ResolvedPageVisual>(
                  future: _getPageVisual(pageNum),
                  builder: (_, snap) {
                    if (!snap.hasData) {
                      return const Padding(
                        padding: EdgeInsets.all(10),
                        child: MushafPageShimmer(),
                      );
                    }
                    return Padding(
                      padding: _fitMode == 'fill_screen'
                          ? EdgeInsets.zero
                          : const EdgeInsets.all(8),
                      child: MushafPageCanvas(
                        visual: snap.data!,
                        isExamination: true,
                        gooeyMasks: true,
                        fitMode: _fitMode,
                        examinationMaskMap: _buildMaskMapForPage(pageNum),
                        selectedAyahKey: _selectedAyahKey,
                        activeRecitingAyahKey: _activeRecitingAyahKey,
                        onAyahTap: (ayah, _) => _handleCanvasTap(ayah),
                        onAyahHold: (ayah, _) => _openAyahSheetForStep(ayah),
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
              width: double.infinity,
              padding: const EdgeInsets.fromLTRB(12, 10, 12, 12),
              decoration: const BoxDecoration(
                color: ShatibiColors.surface,
                border: Border(top: BorderSide(color: ShatibiColors.border)),
              ),
              child: !isAllRevealed
                  ? SizedBox(
                      height: 48,
                      child: FilledButton.icon(
                        onPressed: () => _revealNext(),
                        icon: const Icon(LucideIcons.eye, size: 18),
                        label: const Text('كشف الآية التالية'),
                      ),
                    )
                  : Row(
                      children: [
                        for (final r in ReviewRating.values)
                          Expanded(
                            child: Padding(
                              padding:
                                  const EdgeInsets.symmetric(horizontal: 3),
                              child: _RatingButton(
                                rating: r,
                                intervalLabel:
                                    _ratingPreviews?[r]?.humanIntervalAr ?? '',
                                onTap: _submitting ? null : () => _grade(r),
                              ),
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

class _RatingButton extends StatelessWidget {
  final ReviewRating rating;
  final String intervalLabel;
  final VoidCallback? onTap;

  const _RatingButton({
    required this.rating,
    required this.intervalLabel,
    required this.onTap,
  });

  Color get _color {
    switch (rating) {
      case ReviewRating.again:
        return ShatibiColors.danger;
      case ReviewRating.hard:
        return ShatibiColors.warning;
      case ReviewRating.good:
        return ShatibiColors.primary;
      case ReviewRating.easy:
        return ShatibiColors.info;
    }
  }

  @override
  Widget build(BuildContext context) {
    return OutlinedButton(
      style: OutlinedButton.styleFrom(
        foregroundColor: _color,
        side: BorderSide(color: _color.withOpacity(0.55)),
        padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 4),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
      ),
      onPressed: onTap,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            rating.labelAr,
            style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 13),
          ),
          if (intervalLabel.isNotEmpty)
            Text(
              intervalLabel,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 10.5),
            ),
        ],
      ),
    );
  }
}
