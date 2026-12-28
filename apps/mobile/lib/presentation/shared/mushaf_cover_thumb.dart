import 'dart:typed_data';
import 'package:flutter/material.dart';
import '../../app/theme.dart';
import '../../domain/deck/entities.dart';
import '../../domain/quran/types.dart';

class MushafCoverThumb extends StatelessWidget {
  final MushafRecord mushaf;
  final Uint8List? coverBytes;
  final double width;
  final double height;

  const MushafCoverThumb({
    super.key,
    required this.mushaf,
    this.coverBytes,
    this.width = 76,
    this.height = 110,
  });

  ({Color bgStart, Color bgEnd, Color gold}) _paletteFor(QiraahRiwayah r) {
    switch (r) {
      case QiraahRiwayah.hafsAsim:
        return (
          bgStart: const Color(0xFF144E35),
          bgEnd: const Color(0xFF0E3725),
          gold: const Color(0xFFD6B05A),
        );
      case QiraahRiwayah.warshAzraq:
      case QiraahRiwayah.warshAsbahani:
        return (
          bgStart: const Color(0xFF164D45),
          bgEnd: const Color(0xFF0E342F),
          gold: const Color(0xFFD8B45E),
        );
      case QiraahRiwayah.qalunNafi:
        return (
          bgStart: const Color(0xFF1A4358),
          bgEnd: const Color(0xFF102B3A),
          gold: const Color(0xFFD9B765),
        );
      case QiraahRiwayah.shubahAsim:
        return (
          bgStart: const Color(0xFF5A2A27),
          bgEnd: const Color(0xFF3C1B19),
          gold: const Color(0xFFE0BC6B),
        );
      default:
        return (
          bgStart: const Color(0xFF284738),
          bgEnd: const Color(0xFF182D23),
          gold: const Color(0xFFC49A45),
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.shatibiColors;
    final pal = _paletteFor(mushaf.riwayah);
    return Container(
      width: width,
      height: height,
      decoration: BoxDecoration(
        color: colors.elevated,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: colors.border),
        boxShadow: [
          BoxShadow(
            color: colors.isDark
                ? const Color(0x40000000)
                : const Color(0x14123325),
            blurRadius: 8,
            offset: const Offset(0, 3),
          ),
        ],
      ),
      clipBehavior: Clip.antiAlias,
      child: coverBytes != null
          ? Image.memory(coverBytes!, fit: BoxFit.cover)
          : Container(
              padding: const EdgeInsets.all(5),
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topRight,
                  end: Alignment.bottomLeft,
                  colors: [pal.bgStart, pal.bgEnd],
                ),
              ),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 6),
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(5),
                  border:
                      Border.all(color: pal.gold.withOpacity(0.75), width: 1),
                ),
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Text(
                      mushaf.title,
                      maxLines: 3,
                      overflow: TextOverflow.ellipsis,
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        color: pal.gold,
                        fontSize: width < 64 ? 8.5 : 10.5,
                        fontWeight: FontWeight.w800,
                        height: 1.35,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Container(
                      width: width * 0.42,
                      height: 1,
                      color: pal.gold.withOpacity(0.5),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      mushaf.riwayah.labelAr.split(' ').take(2).join(' '),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                        color: Colors.white70,
                        fontSize: 8.5,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ],
                ),
              ),
            ),
    );
  }
}
