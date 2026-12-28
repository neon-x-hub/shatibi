import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:video_player/video_player.dart';
import '../../app/theme.dart';

enum DeckExplainerTriggerVariant { banner, bannerIcon, secondary }

class DeckExplainerTriggerButton extends StatelessWidget {
  final DeckExplainerTriggerVariant variant;
  final String label;

  const DeckExplainerTriggerButton({
    super.key,
    this.variant = DeckExplainerTriggerVariant.secondary,
    this.label = 'كيف يعمل؟',
  });

  @override
  Widget build(BuildContext context) {
    if (variant == DeckExplainerTriggerVariant.bannerIcon) {
      return Tooltip(
        message: label,
        child: Material(
          color: const Color(0x29FBF9F4),
          borderRadius: BorderRadius.circular(10),
          child: InkWell(
            borderRadius: BorderRadius.circular(10),
            onTap: () => showDeckExplainerModal(context),
            child: Container(
              width: 36,
              height: 36,
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: const Color(0x47FBF9F4)),
              ),
              alignment: Alignment.center,
              child: const Icon(
                LucideIcons.circleQuestionMark,
                size: 18,
                color: Color(0xFFFBF9F4),
              ),
            ),
          ),
        ),
      );
    }

    if (variant == DeckExplainerTriggerVariant.banner) {
      return Material(
        color: const Color(0x29FBF9F4),
        borderRadius: BorderRadius.circular(10),
        child: InkWell(
          borderRadius: BorderRadius.circular(10),
          onTap: () => showDeckExplainerModal(context),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 7),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: const Color(0x47FBF9F4)),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.center,
              children: [
                const Icon(
                  LucideIcons.circleQuestionMark,
                  size: 15,
                  color: Color(0xFFFBF9F4),
                ),
                const SizedBox(width: 6),
                Text(
                  label,
                  style: const TextStyle(
                    fontSize: 12.5,
                    height: 1.15,
                    fontWeight: FontWeight.w700,
                    color: Color(0xFFFBF9F4),
                  ),
                ),
              ],
            ),
          ),
        ),
      );
    }

    return OutlinedButton.icon(
      style: OutlinedButton.styleFrom(
        minimumSize: const Size(0, 36),
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
        textStyle: const TextStyle(
          fontFamily: 'TheYearofTheCamel',
          fontSize: 13,
          fontWeight: FontWeight.w700,
        ),
      ),
      onPressed: () => showDeckExplainerModal(context),
      icon: const Icon(LucideIcons.circleQuestionMark, size: 15),
      label: Text(label),
    );
  }
}

Future<void> showDeckExplainerModal(BuildContext context) {
  final colors = context.shatibiColors;
  return showDialog<void>(
    context: context,
    barrierColor:
        colors.isDark ? const Color(0x99000000) : const Color(0x80123325),
    builder: (ctx) => const _DeckExplainerDialog(),
  );
}

class _DeckExplainerDialog extends StatelessWidget {
  const _DeckExplainerDialog();

  @override
  Widget build(BuildContext context) {
    final colors = context.shatibiColors;
    final screenH = MediaQuery.of(context).size.height;

    return Dialog(
      backgroundColor: colors.surface,
      insetPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 24),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(color: colors.border),
      ),
      clipBehavior: Clip.antiAlias,
      child: ConstrainedBox(
        constraints: BoxConstraints(
          maxWidth: 640,
          maxHeight: screenH * 0.88,
        ),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            // Header
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
              decoration: BoxDecoration(
                color: colors.bg,
                border: Border(
                  bottom: BorderSide(color: colors.border),
                ),
              ),
              child: Row(
                children: [
                  Icon(
                    LucideIcons.sparkles,
                    size: 17,
                    color: colors.accent,
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      'كيف يعمل نظام الأوراد والمراجعة؟',
                      style: TextStyle(
                        fontSize: 16.5,
                        fontWeight: FontWeight.w800,
                        color: colors.primary,
                      ),
                    ),
                  ),
                  IconButton(
                    padding: EdgeInsets.zero,
                    constraints:
                        const BoxConstraints(minWidth: 32, minHeight: 32),
                    icon: const Icon(LucideIcons.x, size: 18),
                    tooltip: 'إغلاق الشرح',
                    onPressed: () => Navigator.of(context).pop(),
                  ),
                ],
              ),
            ),

            // Scrollable Body
            Flexible(
              child: SingleChildScrollView(
                padding: const EdgeInsets.all(16),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    // Auto-playing, muted, looping, control-free WebM explainer
                    Container(
                      decoration: BoxDecoration(
                        color: colors.bg,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(color: colors.border),
                      ),
                      clipBehavior: Clip.antiAlias,
                      child: const AspectRatio(
                        aspectRatio: 16 / 9,
                        child: _ExplainerWebmLoop(),
                      ),
                    ),
                    const SizedBox(height: 14),

                    Text.rich(
                      TextSpan(
                        style: TextStyle(
                          fontSize: 14,
                          color: colors.text,
                          height: 1.75,
                        ),
                        children: const [
                          TextSpan(text: 'يحوّل '),
                          TextSpan(
                            text: 'الشاطبي',
                            style: TextStyle(fontWeight: FontWeight.w800),
                          ),
                          TextSpan(
                            text:
                                ' مصحفك المفضّل إلى أوراد حفظٍ ذكية تعتمد على التكرار المتباعد (FSRS) دون مغادرة رسم المصحف:',
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 12),

                    const _ExplainerStepCard(
                      title: '١. خيارات تقسيم مرنة',
                      body:
                          'اختر تقسيم وردك إلى أثمان ورش، أو أرباع/أحزاب/أجزاء حفص، أو عدد ثابت من الآيات، أو صفحات المصحف.',
                    ),
                    const SizedBox(height: 8),
                    const _ExplainerStepCard(
                      title: '٢. قناع الإخفاء والتسميع',
                      body:
                          'أثناء التسميع تُغطّى آيات الثُمُن بقناعٍ أخضر، وتنكشف آيةً بعد آية لتختبر حفظك من الذاكرة البصرية للمصحف.',
                    ),
                    const SizedBox(height: 8),
                    const _ExplainerStepCard(
                      title: '٣. جدولة ذكية للمراجعة',
                      body:
                          'تتحكم في عدد الأثمان الجديدة يومياً، وبعد التقييم (إعادة، صعب، جيد، سهل) يحدد المحرك موعد المراجعة التالي قبل النسيان.',
                    ),
                    const SizedBox(height: 8),
                    const _ExplainerStepCard(
                      title: '٤. التفسير والتلاوة والمتشابهات',
                      body:
                          'عند كشف أي آية يمكنك النقر عليها لقراءة التفسير، سماع التلاوة بالرواية المناسبة، ومراجعة مواضع المتشابهات.',
                    ),
                  ],
                ),
              ),
            ),

            // Footer
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
              decoration: BoxDecoration(
                color: colors.surface,
                border: Border(
                  top: BorderSide(color: colors.borderSubtle),
                ),
              ),
              child: Align(
                alignment: AlignmentDirectional.centerEnd,
                child: FilledButton(
                  style: FilledButton.styleFrom(
                    minimumSize: const Size(0, 38),
                    padding: const EdgeInsets.symmetric(
                      horizontal: 18,
                      vertical: 8,
                    ),
                  ),
                  onPressed: () => Navigator.of(context).pop(),
                  child: const Text('فهمت، لنبدأ'),
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _ExplainerWebmLoop extends StatefulWidget {
  const _ExplainerWebmLoop();

  @override
  State<_ExplainerWebmLoop> createState() => _ExplainerWebmLoopState();
}

class _ExplainerWebmLoopState extends State<_ExplainerWebmLoop> {
  VideoPlayerController? _controller;
  bool _ready = false;
  bool _unavailable = false;

  @override
  void initState() {
    super.initState();
    _initVideo();
  }

  Future<void> _initVideo() async {
    try {
      final ctrl = VideoPlayerController.asset(
        'assets/brand/explainer.webm',
        videoPlayerOptions: VideoPlayerOptions(mixWithOthers: true),
      );
      _controller = ctrl;
      await ctrl.initialize();
      await ctrl.setVolume(0.0);
      await ctrl.setLooping(true);
      await ctrl.play();
      if (!mounted) return;
      setState(() => _ready = true);
    } catch (_) {
      if (mounted) {
        setState(() => _unavailable = true);
      }
    }
  }

  @override
  void dispose() {
    _controller?.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.shatibiColors;
    final ctrl = _controller;
    if (_unavailable) {
      return Center(
        child: Icon(
          LucideIcons.playCircle,
          size: 36,
          color: colors.muted,
        ),
      );
    }
    if (!_ready || ctrl == null || !ctrl.value.isInitialized) {
      return Center(
        child: SizedBox(
          width: 24,
          height: 24,
          child: CircularProgressIndicator(
            strokeWidth: 2,
            color: colors.primary,
          ),
        ),
      );
    }

    final size = ctrl.value.size;
    return IgnorePointer(
      child: FittedBox(
        fit: BoxFit.contain,
        child: SizedBox(
          width: size.width > 0 ? size.width : 1280,
          height: size.height > 0 ? size.height : 720,
          child: VideoPlayer(ctrl),
        ),
      ),
    );
  }
}

class _ExplainerStepCard extends StatelessWidget {
  final String title;
  final String body;

  const _ExplainerStepCard({
    required this.title,
    required this.body,
  });

  @override
  Widget build(BuildContext context) {
    final colors = context.shatibiColors;
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
      decoration: BoxDecoration(
        color: colors.bg,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: colors.borderSubtle),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: TextStyle(
              fontWeight: FontWeight.w800,
              fontSize: 13.5,
              color: colors.primary,
            ),
          ),
          const SizedBox(height: 3),
          Text(
            body,
            style: TextStyle(
              fontSize: 13,
              color: colors.muted,
              height: 1.6,
            ),
          ),
        ],
      ),
    );
  }
}
