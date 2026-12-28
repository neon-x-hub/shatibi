import 'package:flutter/material.dart';
import '../../app/theme.dart';

/// Three-column counter tile used on deck overview cards and study planning cards.
class DueCountBox extends StatelessWidget {
  final String label;
  final int value;
  final Color color;
  final bool bordered;
  final double valueFontSize;
  final EdgeInsetsGeometry padding;
  final double borderRadius;

  const DueCountBox({
    super.key,
    required this.label,
    required this.value,
    required this.color,
    this.bordered = false,
    this.valueFontSize = 17,
    this.padding = const EdgeInsets.symmetric(vertical: 8, horizontal: 6),
    this.borderRadius = 8,
  });

  @override
  Widget build(BuildContext context) {
    final colors = context.shatibiColors;
    return Expanded(
      child: Container(
        padding: padding,
        decoration: BoxDecoration(
          color: colors.bg,
          borderRadius: BorderRadius.circular(borderRadius),
          border: bordered ? Border.all(color: colors.borderSubtle) : null,
        ),
        child: Column(
          children: [
            Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(fontSize: 11, color: colors.muted),
            ),
            const SizedBox(height: 2),
            Text(
              '$value',
              style: TextStyle(
                fontSize: valueFontSize,
                fontWeight: FontWeight.w800,
                color: color,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
