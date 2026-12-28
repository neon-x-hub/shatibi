import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../../app/theme.dart';
import '../../../domain/content/providers.dart';
import '../grouped_picker_sheet.dart';
import '../mushaf_ui_pickers.dart';

/// Audio recitation tab inside [AyahInfoSheet] with riwayah-grouped reciters,
/// seek slider, playback speed pills, and repeat count controls.
class AyahTilawahTab extends StatelessWidget {
  final ScrollController scrollController;
  final List<Reciter> reciters;
  final Reciter activeReciter;
  final String selectedReciterId;
  final bool playingAudio;
  final bool bufferingAudio;
  final bool muted;
  final double playbackSpeed;
  final int repeatTarget;
  final Duration position;
  final Duration duration;
  final ValueChanged<String> onSelectReciter;
  final VoidCallback onTogglePlay;
  final VoidCallback onRestart;
  final VoidCallback onToggleMute;
  final ValueChanged<Duration> onSeek;
  final ValueChanged<double> onSelectSpeed;
  final VoidCallback onCycleRepeat;

  const AyahTilawahTab({
    super.key,
    required this.scrollController,
    required this.reciters,
    required this.activeReciter,
    required this.selectedReciterId,
    required this.playingAudio,
    required this.bufferingAudio,
    required this.muted,
    required this.playbackSpeed,
    required this.repeatTarget,
    required this.position,
    required this.duration,
    required this.onSelectReciter,
    required this.onTogglePlay,
    required this.onRestart,
    required this.onToggleMute,
    required this.onSeek,
    required this.onSelectSpeed,
    required this.onCycleRepeat,
  });

  String _formatDuration(Duration d) {
    final total = d.inSeconds;
    final mins = total ~/ 60;
    final secs = (total % 60).toString().padLeft(2, '0');
    return '$mins:$secs';
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.shatibiColors;
    final maxMs =
        duration.inMilliseconds > 0 ? duration.inMilliseconds.toDouble() : 1.0;

    return ListView(
      controller: scrollController,
      padding: const EdgeInsets.all(16),
      children: [
        GroupedPickerButton<String>(
          label: 'القارئ (مُرتّب حسب الرواية)',
          currentText:
              '${activeReciter.nameAr} • ${activeReciter.riwayah.labelAr}',
          selectedValue: selectedReciterId,
          groups: buildReciterPickerGroups(reciters),
          onSelected: onSelectReciter,
        ),
        const SizedBox(height: 16),
        Card(
          color: colors.elevated,
          child: Padding(
            padding: const EdgeInsets.all(14),
            child: Column(
              children: [
                Row(
                  children: [
                    FilledButton.icon(
                      onPressed: onTogglePlay,
                      icon: bufferingAudio
                          ? SizedBox(
                              width: 16,
                              height: 16,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: colors.onPrimary,
                              ),
                            )
                          : Icon(
                              playingAudio
                                  ? LucideIcons.pause
                                  : LucideIcons.play,
                              size: 16,
                            ),
                      label: Text(playingAudio ? 'إيقاف مؤقت' : 'استماع'),
                    ),
                    const SizedBox(width: 8),
                    IconButton(
                      icon: const Icon(LucideIcons.rotateCcw, size: 18),
                      tooltip: 'إعادة من البداية',
                      onPressed: onRestart,
                    ),
                    IconButton(
                      icon: Icon(
                        muted ? LucideIcons.volumeX : LucideIcons.volume2,
                        size: 19,
                      ),
                      tooltip: muted ? 'إلغاء الكتم' : 'كتم',
                      onPressed: onToggleMute,
                    ),
                    const Spacer(),
                    Text(
                      '${_formatDuration(position)} / ${_formatDuration(duration)}',
                      style: TextStyle(
                        fontSize: 12,
                        color: colors.muted,
                      ),
                    ),
                  ],
                ),
                Slider(
                  value: position.inMilliseconds.toDouble().clamp(0.0, maxMs),
                  min: 0.0,
                  max: maxMs,
                  activeColor: colors.primary,
                  onChanged: (v) => onSeek(Duration(milliseconds: v.round())),
                ),
                Row(
                  children: [
                    Text(
                      'السرعة:',
                      style: TextStyle(fontSize: 12.5, color: colors.muted),
                    ),
                    const SizedBox(width: 6),
                    for (final sp in const [0.75, 1.0, 1.25])
                      Padding(
                        padding: const EdgeInsets.only(left: 4),
                        child: ChoiceChip(
                          showCheckmark: false,
                          selectedColor: colors.primary,
                          backgroundColor: colors.surface,
                          labelStyle: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            color: (playbackSpeed - sp).abs() < 0.05
                                ? colors.onPrimary
                                : colors.text,
                          ),
                          label: Text('${sp}x'),
                          selected: (playbackSpeed - sp).abs() < 0.05,
                          onSelected: (_) => onSelectSpeed(sp),
                        ),
                      ),
                    const Spacer(),
                    ActionChip(
                      avatar: Icon(LucideIcons.repeat,
                          size: 15, color: colors.primary),
                      backgroundColor: colors.surface,
                      labelStyle: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        color: colors.text,
                      ),
                      label: Text(repeatTarget == 0
                          ? 'مستمر'
                          : repeatTarget == 1
                              ? 'مرة'
                              : '${repeatTarget}x'),
                      onPressed: onCycleRepeat,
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
