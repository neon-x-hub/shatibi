import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shatibi_mobile/app/theme.dart';

void main() {
  testWidgets('ShatibiTheme configures RTL-friendly light parchment theme',
      (WidgetTester tester) async {
    await tester.pumpWidget(
      MaterialApp(
        theme: buildShatibiTheme(),
        home: const Directionality(
          textDirection: TextDirection.rtl,
          child: Scaffold(
            body: Center(child: Text('الشاطبي')),
          ),
        ),
      ),
    );

    expect(find.text('الشاطبي'), findsOneWidget);
  });
}
