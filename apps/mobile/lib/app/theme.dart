import 'package:flutter/material.dart';

class ShatibiColors {
  ShatibiColors._();

  static const Color bg = Color(0xFFF7F3EA);
  static const Color surface = Color(0xFFFBF9F4);
  static const Color elevated = Color(0xFFEFE7D8);
  static const Color primary = Color(0xFF144E35);
  static const Color primaryHover = Color(0xFF0F3D29);
  static const Color secondary = Color(0xFF3B7255);
  static const Color accent = Color(0xFFC49A45);
  static const Color accentSoft = Color(0x2EC49A45);
  static const Color text = Color(0xFF123325);
  static const Color muted = Color(0xFF6D7E70);
  static const Color border = Color(0xFFD6C7AF);
  static const Color borderSubtle = Color(0x8CD6C7AF);

  static const Color danger = Color(0xFF9E2A2B);
  static const Color dangerSoft = Color(0x1F9E2A2B);
  static const Color warning = Color(0xFFB57B24);
  static const Color warningSoft = Color(0x24B57B24);
  static const Color success = Color(0xFF1F6E4A);
  static const Color successSoft = Color(0x211F6E4A);
  static const Color info = Color(0xFF286478);

  static const Color mushafPaper = Color(0xFFFCFBF7);
  static const Color maskConcealedFill = Color(0xFF144E35);
  static const Color maskConcealedStroke = Color(0xFF2B6B4F);
  static const Color maskActiveNextFill = Color(0xFF246648);
  static const Color maskActiveNextStroke = Color(0xFFC49A45);

  static const Color stateNew = Color(0xFF3B7A9E);
  static const Color stateLearning = Color(0xFFC97A2B);
  static const Color stateRelearning = Color(0xFFB03A3A);
  static const Color stateYoung = Color(0xFF3B7255);
  static const Color stateMature = Color(0xFF144E35);
  static const Color stateSuspended = Color(0xFF8A8175);
  static const Color stateBuried = Color(0xFFC49A45);
}

ThemeData buildShatibiTheme() {
  final colorScheme = ColorScheme.fromSeed(
    seedColor: ShatibiColors.primary,
    brightness: Brightness.light,
    primary: ShatibiColors.primary,
    onPrimary: ShatibiColors.surface,
    secondary: ShatibiColors.secondary,
    onSecondary: ShatibiColors.surface,
    tertiary: ShatibiColors.accent,
    error: ShatibiColors.danger,
    surface: ShatibiColors.surface,
    onSurface: ShatibiColors.text,
  );

  return ThemeData(
    useMaterial3: true,
    colorScheme: colorScheme,
    scaffoldBackgroundColor: ShatibiColors.bg,
    fontFamily: 'TheYearofTheCamel',
    appBarTheme: const AppBarTheme(
      backgroundColor: ShatibiColors.surface,
      foregroundColor: ShatibiColors.text,
      elevation: 0,
      scrolledUnderElevation: 0.5,
      surfaceTintColor: Colors.transparent,
      centerTitle: false,
      titleTextStyle: TextStyle(
        fontFamily: 'TheYearofTheCamel',
        fontSize: 19,
        fontWeight: FontWeight.w800,
        color: ShatibiColors.primary,
      ),
    ),
    cardTheme: CardTheme(
      color: ShatibiColors.surface,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: const BorderSide(color: ShatibiColors.border),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: ShatibiColors.surface,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(10),
        borderSide: const BorderSide(color: ShatibiColors.border),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(10),
        borderSide: const BorderSide(color: ShatibiColors.border),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(10),
        borderSide: const BorderSide(color: ShatibiColors.primary, width: 1.6),
      ),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        backgroundColor: ShatibiColors.primary,
        foregroundColor: ShatibiColors.surface,
        elevation: 0,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
        textStyle: const TextStyle(
          fontFamily: 'TheYearofTheCamel',
          fontWeight: FontWeight.w700,
          fontSize: 14,
        ),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: ShatibiColors.primary,
        foregroundColor: ShatibiColors.surface,
        elevation: 0,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
        textStyle: const TextStyle(
          fontFamily: 'TheYearofTheCamel',
          fontWeight: FontWeight.w700,
          fontSize: 14,
        ),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: ShatibiColors.text,
        backgroundColor: ShatibiColors.surface,
        side: const BorderSide(color: ShatibiColors.border),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        textStyle: const TextStyle(
          fontFamily: 'TheYearofTheCamel',
          fontWeight: FontWeight.w700,
          fontSize: 14,
        ),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        foregroundColor: ShatibiColors.primary,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        textStyle: const TextStyle(
          fontFamily: 'TheYearofTheCamel',
          fontWeight: FontWeight.w700,
          fontSize: 13.5,
        ),
      ),
    ),
    floatingActionButtonTheme: FloatingActionButtonThemeData(
      backgroundColor: ShatibiColors.primary,
      foregroundColor: ShatibiColors.surface,
      elevation: 2,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
    ),
    chipTheme: ChipThemeData(
      backgroundColor: ShatibiColors.elevated,
      selectedColor: ShatibiColors.primary,
      secondarySelectedColor: ShatibiColors.primary,
      checkmarkColor: Colors.white,
      labelStyle: const TextStyle(
        fontFamily: 'TheYearofTheCamel',
        fontSize: 12.5,
        fontWeight: FontWeight.w600,
        color: ShatibiColors.text,
      ),
      secondaryLabelStyle: const TextStyle(
        fontFamily: 'TheYearofTheCamel',
        fontSize: 12.5,
        fontWeight: FontWeight.w700,
        color: Colors.white,
      ),
      side: const BorderSide(color: ShatibiColors.border),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: ShatibiColors.surface,
      indicatorColor: ShatibiColors.elevated,
      elevation: 0,
      labelTextStyle: WidgetStateProperty.resolveWith((states) {
        final selected = states.contains(WidgetState.selected);
        return TextStyle(
          fontFamily: 'TheYearofTheCamel',
          fontSize: 12.5,
          fontWeight: selected ? FontWeight.w800 : FontWeight.w500,
          color: selected ? ShatibiColors.primary : ShatibiColors.muted,
        );
      }),
      iconTheme: WidgetStateProperty.resolveWith((states) {
        final selected = states.contains(WidgetState.selected);
        return IconThemeData(
          color: selected ? ShatibiColors.primary : ShatibiColors.muted,
        );
      }),
    ),
    dividerTheme: const DividerThemeData(
      color: ShatibiColors.borderSubtle,
      thickness: 1,
    ),
  );
}
