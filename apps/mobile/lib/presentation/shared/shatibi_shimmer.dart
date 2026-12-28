import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../app/theme.dart';

/// Neutral parchment/dark-surface shimmer skeleton for Mushaf page scans while loading.
class MushafPageShimmer extends StatefulWidget {
  final BorderRadius borderRadius;

  const MushafPageShimmer({
    super.key,
    this.borderRadius = const BorderRadius.all(Radius.circular(10)),
  });

  @override
  State<MushafPageShimmer> createState() => _MushafPageShimmerState();
}

class _MushafPageShimmerState extends State<MushafPageShimmer>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 1450),
  )..repeat();

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.shatibiColors;
    final shimmerPeak = Color.lerp(colors.elevated, colors.border, 0.45)!;

    return AnimatedBuilder(
      animation: _controller,
      builder: (_, __) {
        final t = _controller.value;
        final slide = -1.2 + t * 2.4;
        return ClipRRect(
          borderRadius: widget.borderRadius,
          child: DecoratedBox(
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment(slide - 0.8, -0.3),
                end: Alignment(slide + 0.8, 0.3),
                colors: [
                  colors.surface,
                  colors.elevated,
                  shimmerPeak,
                  colors.elevated,
                  colors.surface,
                ],
                stops: const [0.0, 0.35, 0.5, 0.65, 1.0],
              ),
            ),
            child: SizedBox.expand(
              child: Center(
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(
                      LucideIcons.bookOpen,
                      size: 32,
                      color: colors.border,
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'جارٍ تهيئة الصفحة...',
                      style: TextStyle(
                        fontSize: 12.5,
                        color: colors.muted,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        );
      },
    );
  }
}
