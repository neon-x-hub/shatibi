import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../../app/theme.dart';
import '../../../domain/scheduling/types.dart';
import '../../../infrastructure/recitation/voice_ayah_controller.dart';

/// Top control strip inside the examination player (progress counter, auto-reveal,
/// smart voice mode, auto-recitation toggle, and reveal-all action).
class ExamControlStrip extends StatelessWidget {
  final int revealedCount;
  final int totalSteps;
  final bool autoRunning;
  final double revealSpeed;
  final bool voiceModeActive;
  final bool autoPlayRecitation;
  final bool isAllRevealed;
  final VoidCallback onToggleAutoReveal;
  final VoidCallback onToggleVoiceMode;
  final VoidCallback onToggleAutoPlayRecitation;
  final VoidCallback onRevealAll;

  const ExamControlStrip({
    super.key,
    required this.revealedCount,
    required this.totalSteps,
    required this.autoRunning,
    required this.revealSpeed,
    required this.voiceModeActive,
    required this.autoPlayRecitation,
    required this.isAllRevealed,
    required this.onToggleAutoReveal,
    required this.onToggleVoiceMode,
    required this.onToggleAutoPlayRecitation,
    required this.onRevealAll,
  });

  @override
  Widget build(BuildContext context) {
    final colors = context.shatibiColors;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      decoration: BoxDecoration(
        color: colors.surface,
        border: Border(bottom: BorderSide(color: colors.border)),
      ),
      child: SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Row(
          children: [
            Text(
              '$revealedCount / $totalSteps',
              style: TextStyle(
                fontWeight: FontWeight.w800,
                color: colors.primary,
              ),
            ),
            const SizedBox(width: 8),
            ActionChip(
              avatar: Icon(
                autoRunning ? LucideIcons.pause : LucideIcons.play,
                size: 15,
                color: autoRunning ? colors.onPrimary : colors.primary,
              ),
              backgroundColor: autoRunning ? colors.primary : colors.elevated,
              labelStyle: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: autoRunning ? colors.onPrimary : colors.text,
              ),
              label: Text(
                autoRunning
                    ? 'تلقائي (${revealSpeed}x)'
                    : 'كشف تلقائي (${revealSpeed}x)',
              ),
              onPressed: onToggleAutoReveal,
            ),
            const SizedBox(width: 6),
            ActionChip(
              avatar: Icon(
                voiceModeActive ? LucideIcons.mic : LucideIcons.micOff,
                size: 15,
                color: voiceModeActive ? colors.onPrimary : colors.primary,
              ),
              backgroundColor:
                  voiceModeActive ? colors.primary : colors.elevated,
              labelStyle: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: voiceModeActive ? colors.onPrimary : colors.text,
              ),
              label: const Text('تسميع ذكي (تجريبي)'),
              onPressed: onToggleVoiceMode,
            ),
            const SizedBox(width: 6),
            ActionChip(
              avatar: Icon(
                autoPlayRecitation ? LucideIcons.volume2 : LucideIcons.volumeX,
                size: 15,
                color: autoPlayRecitation ? colors.onPrimary : colors.primary,
              ),
              backgroundColor:
                  autoPlayRecitation ? colors.primary : colors.elevated,
              labelStyle: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: autoPlayRecitation ? colors.onPrimary : colors.text,
              ),
              label: const Text('تلاوة تلقائية'),
              onPressed: onToggleAutoPlayRecitation,
            ),
            if (!isAllRevealed) ...[
              const SizedBox(width: 4),
              TextButton(
                onPressed: onRevealAll,
                child: const Text('كشف الكل'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// Live status bar for on-device smart voice recitation matching.
class ExamVoiceStatusStrip extends StatelessWidget {
  final VoiceAyahController controller;

  const ExamVoiceStatusStrip({super.key, required this.controller});

  @override
  Widget build(BuildContext context) {
    final colors = context.shatibiColors;
    final st = controller.modelState;
    String statusMsg = '';
    if (st == VoiceModelState.downloading) {
      statusMsg =
          'جارٍ تنزيل نموذج التجويد (${controller.downloadPercent}%)...';
    } else if (st == VoiceModelState.initializing ||
        st == VoiceModelState.checking) {
      statusMsg = 'جارٍ تهيئة الذكاء الاصطناعي المحلي...';
    } else if (controller.listeningState == VoiceListeningState.pausedSpeaker) {
      statusMsg = 'مُتوقف مؤقتاً أثناء سماع القارئ...';
    } else if (controller.listeningState == VoiceListeningState.analyzing) {
      statusMsg = 'جارٍ مطابقة التلاوة مع الآية...';
    } else if (controller.listeningState == VoiceListeningState.mismatch) {
      statusMsg = 'أعد تلاوة الآية بوضوح للمطابقة التلقائية';
    } else {
      statusMsg = 'اقرأ الآية المظلّلة بصوت واضح...';
    }

    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
      color: colors.elevated,
      child: Row(
        children: [
          Icon(
            LucideIcons.mic,
            size: 16,
            color: controller.listeningState == VoiceListeningState.speech
                ? colors.accent
                : colors.primary,
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  statusMsg,
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                    color: colors.text,
                  ),
                ),
                if (st == VoiceModelState.ready)
                  LinearProgressIndicator(
                    value: (controller.ayahProgressPct / 100.0).clamp(0.0, 1.0),
                    minHeight: 3,
                    color: colors.primary,
                    backgroundColor: colors.borderSubtle,
                  ),
              ],
            ),
          ),
          if (controller.ayahProgressPct > 0 && st == VoiceModelState.ready)
            Padding(
              padding: const EdgeInsets.only(right: 8),
              child: Text(
                '${controller.ayahProgressPct}%',
                style: TextStyle(
                  fontSize: 11.5,
                  fontWeight: FontWeight.w800,
                  color: colors.primary,
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// Bottom action dock showing either "Reveal Next Ayah" or the 4 FSRS rating buttons.
class ExamBottomActionBar extends StatelessWidget {
  final bool isAllRevealed;
  final bool submitting;
  final Map<ReviewRating, RatingPreview>? ratingPreviews;
  final VoidCallback onRevealNext;
  final ValueChanged<ReviewRating> onGrade;

  const ExamBottomActionBar({
    super.key,
    required this.isAllRevealed,
    required this.submitting,
    required this.ratingPreviews,
    required this.onRevealNext,
    required this.onGrade,
  });

  @override
  Widget build(BuildContext context) {
    final colors = context.shatibiColors;
    return SafeArea(
      top: false,
      child: Container(
        width: double.infinity,
        padding: const EdgeInsets.fromLTRB(12, 10, 12, 12),
        decoration: BoxDecoration(
          color: colors.surface,
          border: Border(top: BorderSide(color: colors.border)),
        ),
        child: !isAllRevealed
            ? SizedBox(
                height: 48,
                child: FilledButton.icon(
                  onPressed: onRevealNext,
                  icon: const Icon(LucideIcons.eye, size: 18),
                  label: const Text('كشف الآية التالية'),
                ),
              )
            : Row(
                children: [
                  for (final r in ReviewRating.values)
                    Expanded(
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 3),
                        child: _ExamRatingButton(
                          rating: r,
                          intervalLabel:
                              ratingPreviews?[r]?.humanIntervalAr ?? '',
                          onTap: submitting ? null : () => onGrade(r),
                        ),
                      ),
                    ),
                ],
              ),
      ),
    );
  }
}

class _ExamRatingButton extends StatelessWidget {
  final ReviewRating rating;
  final String intervalLabel;
  final VoidCallback? onTap;

  const _ExamRatingButton({
    required this.rating,
    required this.intervalLabel,
    required this.onTap,
  });

  Color _colorFor(ShatibiThemePalette colors) {
    switch (rating) {
      case ReviewRating.again:
        return colors.danger;
      case ReviewRating.hard:
        return colors.warning;
      case ReviewRating.good:
        return colors.primary;
      case ReviewRating.easy:
        return colors.info;
    }
  }

  @override
  Widget build(BuildContext context) {
    final color = _colorFor(context.shatibiColors);
    return OutlinedButton(
      style: OutlinedButton.styleFrom(
        foregroundColor: color,
        side: BorderSide(color: color.withOpacity(0.55)),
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
