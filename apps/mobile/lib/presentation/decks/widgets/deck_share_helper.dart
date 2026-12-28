import 'dart:convert';
import 'dart:io';
import 'package:flutter/material.dart';
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import '../../../app/di.dart';
import '../../../app/theme.dart';
import '../../../application/deck_export_codec.dart';
import '../../../domain/deck/entities.dart';

/// Exports a deck bundle as a `.json` file and opens the native share sheet.
Future<void> exportAndShareDeckJson({
  required BuildContext context,
  required AppContainer container,
  required Deck deck,
  bool includeBrandSubject = false,
}) async {
  try {
    final bundle = await container.deckService.exportDeckBundle(deck.id);
    final encoded = encodeDeckExportBundle(bundle);
    final tempDir = await getTemporaryDirectory();
    final safeName = deck.title
        .replaceAll(RegExp(r'[^\w\u0600-\u06FF-]+'), '_')
        .replaceAll(RegExp(r'_+'), '_');
    final file = File(p.join(
      tempDir.path,
      '${safeName.isEmpty ? "shatibi_deck" : safeName}.json',
    ));
    await file.writeAsString(jsonEncode(encoded));
    await Share.shareXFiles(
      [XFile(file.path, mimeType: 'application/json')],
      subject: includeBrandSubject
          ? 'ورد ${deck.title} — منصة الإمام الشاطبي'
          : deck.title,
    );
  } catch (err) {
    if (!context.mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      SnackBar(
        content: Text('تعذّر تصدير الورد: $err'),
        backgroundColor: context.shatibiColors.danger,
      ),
    );
  }
}
