import 'package:flutter/material.dart';

class ShatibiColors {
  ShatibiColors._();

  static const Color bg = Color(0xFFF7F3EA);
  static const Color surface = Color(0xFFFBF9F4);
  static const Color elevated = Color(0xFFEFE7D8);
  static const Color primary = Color(0xFF144E35);
  static const Color primaryHover = Color(0xFF0F3D29);
  static const Color primarySoft = Color(0x1C144E35);
  static const Color onPrimary = Color(0xFFFBF9F4);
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
  static const Color infoSoft = Color(0x21286478);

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

@immutable
class ShatibiThemePalette extends ThemeExtension<ShatibiThemePalette> {
  final Color bg;
  final Color surface;
  final Color elevated;
  final Color primary;
  final Color primaryHover;
  final Color primarySoft;
  final Color onPrimary;
  final Color secondary;
  final Color accent;
  final Color accentSoft;
  final Color text;
  final Color muted;
  final Color border;
  final Color borderSubtle;
  final Color danger;
  final Color dangerSoft;
  final Color warning;
  final Color warningSoft;
  final Color success;
  final Color successSoft;
  final Color info;
  final Color infoSoft;
  final Color mushafPaper;
  final Color maskConcealedFill;
  final Color maskConcealedStroke;
  final Color maskActiveNextFill;
  final Color maskActiveNextStroke;
  final Color stateNew;
  final Color stateLearning;
  final Color stateRelearning;
  final Color stateYoung;
  final Color stateMature;
  final Color stateSuspended;
  final Color stateBuried;

  bool get isDark => bg.computeLuminance() < 0.2;

  const ShatibiThemePalette({
    required this.bg,
    required this.surface,
    required this.elevated,
    required this.primary,
    required this.primaryHover,
    required this.primarySoft,
    required this.onPrimary,
    required this.secondary,
    required this.accent,
    required this.accentSoft,
    required this.text,
    required this.muted,
    required this.border,
    required this.borderSubtle,
    required this.danger,
    required this.dangerSoft,
    required this.warning,
    required this.warningSoft,
    required this.success,
    required this.successSoft,
    required this.info,
    required this.infoSoft,
    required this.mushafPaper,
    required this.maskConcealedFill,
    required this.maskConcealedStroke,
    required this.maskActiveNextFill,
    required this.maskActiveNextStroke,
    required this.stateNew,
    required this.stateLearning,
    required this.stateRelearning,
    required this.stateYoung,
    required this.stateMature,
    required this.stateSuspended,
    required this.stateBuried,
  });

  static const ShatibiThemePalette light = ShatibiThemePalette(
    bg: ShatibiColors.bg,
    surface: ShatibiColors.surface,
    elevated: ShatibiColors.elevated,
    primary: ShatibiColors.primary,
    primaryHover: ShatibiColors.primaryHover,
    primarySoft: ShatibiColors.primarySoft,
    onPrimary: ShatibiColors.onPrimary,
    secondary: ShatibiColors.secondary,
    accent: ShatibiColors.accent,
    accentSoft: ShatibiColors.accentSoft,
    text: ShatibiColors.text,
    muted: ShatibiColors.muted,
    border: ShatibiColors.border,
    borderSubtle: ShatibiColors.borderSubtle,
    danger: ShatibiColors.danger,
    dangerSoft: ShatibiColors.dangerSoft,
    warning: ShatibiColors.warning,
    warningSoft: ShatibiColors.warningSoft,
    success: ShatibiColors.success,
    successSoft: ShatibiColors.successSoft,
    info: ShatibiColors.info,
    infoSoft: ShatibiColors.infoSoft,
    mushafPaper: ShatibiColors.mushafPaper,
    maskConcealedFill: ShatibiColors.maskConcealedFill,
    maskConcealedStroke: ShatibiColors.maskConcealedStroke,
    maskActiveNextFill: ShatibiColors.maskActiveNextFill,
    maskActiveNextStroke: ShatibiColors.maskActiveNextStroke,
    stateNew: ShatibiColors.stateNew,
    stateLearning: ShatibiColors.stateLearning,
    stateRelearning: ShatibiColors.stateRelearning,
    stateYoung: ShatibiColors.stateYoung,
    stateMature: ShatibiColors.stateMature,
    stateSuspended: ShatibiColors.stateSuspended,
    stateBuried: ShatibiColors.stateBuried,
  );

  static const ShatibiThemePalette dark = ShatibiThemePalette(
    bg: Color(0xFF0B0D0C),
    surface: Color(0xFF141715),
    elevated: Color(0xFF1A1C18),
    primary: Color(0xFF33C888),
    primaryHover: Color(0xFF29B076),
    primarySoft: Color(0x2633C888),
    onPrimary: Color(0xFF0B0D0C),
    secondary: Color(0xFF75B894),
    accent: Color(0xFFB08D45),
    accentSoft: Color(0x2EB08D45),
    text: Color(0xFFDADFDD),
    muted: Color(0xFF7F8E82),
    border: Color(0xFF383A30),
    borderSubtle: Color(0x8C383A30),
    danger: Color(0xFFE06C6D),
    dangerSoft: Color(0x29E06C6D),
    warning: Color(0xFFD89A3C),
    warningSoft: Color(0x29D89A3C),
    success: Color(0xFF33C888),
    successSoft: Color(0x2633C888),
    info: Color(0xFF5BA9C2),
    infoSoft: Color(0x265BA9C2),
    mushafPaper: Color(0xFF111412),
    maskConcealedFill: Color(0xFF1A4E37),
    maskConcealedStroke: Color(0xFF2E7A58),
    maskActiveNextFill: Color(0xFF236547),
    maskActiveNextStroke: Color(0xFFB08D45),
    stateNew: Color(0xFF5AA3CB),
    stateLearning: Color(0xFFE09345),
    stateRelearning: Color(0xFFD45B5B),
    stateYoung: Color(0xFF75B894),
    stateMature: Color(0xFF33C888),
    stateSuspended: Color(0xFF7F8E82),
    stateBuried: Color(0xFFB08D45),
  );

  @override
  ShatibiThemePalette copyWith({
    Color? bg,
    Color? surface,
    Color? elevated,
    Color? primary,
    Color? primaryHover,
    Color? primarySoft,
    Color? onPrimary,
    Color? secondary,
    Color? accent,
    Color? accentSoft,
    Color? text,
    Color? muted,
    Color? border,
    Color? borderSubtle,
    Color? danger,
    Color? dangerSoft,
    Color? warning,
    Color? warningSoft,
    Color? success,
    Color? successSoft,
    Color? info,
    Color? infoSoft,
    Color? mushafPaper,
    Color? maskConcealedFill,
    Color? maskConcealedStroke,
    Color? maskActiveNextFill,
    Color? maskActiveNextStroke,
    Color? stateNew,
    Color? stateLearning,
    Color? stateRelearning,
    Color? stateYoung,
    Color? stateMature,
    Color? stateSuspended,
    Color? stateBuried,
  }) {
    return ShatibiThemePalette(
      bg: bg ?? this.bg,
      surface: surface ?? this.surface,
      elevated: elevated ?? this.elevated,
      primary: primary ?? this.primary,
      primaryHover: primaryHover ?? this.primaryHover,
      primarySoft: primarySoft ?? this.primarySoft,
      onPrimary: onPrimary ?? this.onPrimary,
      secondary: secondary ?? this.secondary,
      accent: accent ?? this.accent,
      accentSoft: accentSoft ?? this.accentSoft,
      text: text ?? this.text,
      muted: muted ?? this.muted,
      border: border ?? this.border,
      borderSubtle: borderSubtle ?? this.borderSubtle,
      danger: danger ?? this.danger,
      dangerSoft: dangerSoft ?? this.dangerSoft,
      warning: warning ?? this.warning,
      warningSoft: warningSoft ?? this.warningSoft,
      success: success ?? this.success,
      successSoft: successSoft ?? this.successSoft,
      info: info ?? this.info,
      infoSoft: infoSoft ?? this.infoSoft,
      mushafPaper: mushafPaper ?? this.mushafPaper,
      maskConcealedFill: maskConcealedFill ?? this.maskConcealedFill,
      maskConcealedStroke: maskConcealedStroke ?? this.maskConcealedStroke,
      maskActiveNextFill: maskActiveNextFill ?? this.maskActiveNextFill,
      maskActiveNextStroke: maskActiveNextStroke ?? this.maskActiveNextStroke,
      stateNew: stateNew ?? this.stateNew,
      stateLearning: stateLearning ?? this.stateLearning,
      stateRelearning: stateRelearning ?? this.stateRelearning,
      stateYoung: stateYoung ?? this.stateYoung,
      stateMature: stateMature ?? this.stateMature,
      stateSuspended: stateSuspended ?? this.stateSuspended,
      stateBuried: stateBuried ?? this.stateBuried,
    );
  }

  @override
  ShatibiThemePalette lerp(
      ThemeExtension<ShatibiThemePalette>? other, double t) {
    if (other is! ShatibiThemePalette) return this;
    return ShatibiThemePalette(
      bg: Color.lerp(bg, other.bg, t)!,
      surface: Color.lerp(surface, other.surface, t)!,
      elevated: Color.lerp(elevated, other.elevated, t)!,
      primary: Color.lerp(primary, other.primary, t)!,
      primaryHover: Color.lerp(primaryHover, other.primaryHover, t)!,
      primarySoft: Color.lerp(primarySoft, other.primarySoft, t)!,
      onPrimary: Color.lerp(onPrimary, other.onPrimary, t)!,
      secondary: Color.lerp(secondary, other.secondary, t)!,
      accent: Color.lerp(accent, other.accent, t)!,
      accentSoft: Color.lerp(accentSoft, other.accentSoft, t)!,
      text: Color.lerp(text, other.text, t)!,
      muted: Color.lerp(muted, other.muted, t)!,
      border: Color.lerp(border, other.border, t)!,
      borderSubtle: Color.lerp(borderSubtle, other.borderSubtle, t)!,
      danger: Color.lerp(danger, other.danger, t)!,
      dangerSoft: Color.lerp(dangerSoft, other.dangerSoft, t)!,
      warning: Color.lerp(warning, other.warning, t)!,
      warningSoft: Color.lerp(warningSoft, other.warningSoft, t)!,
      success: Color.lerp(success, other.success, t)!,
      successSoft: Color.lerp(successSoft, other.successSoft, t)!,
      info: Color.lerp(info, other.info, t)!,
      infoSoft: Color.lerp(infoSoft, other.infoSoft, t)!,
      mushafPaper: Color.lerp(mushafPaper, other.mushafPaper, t)!,
      maskConcealedFill:
          Color.lerp(maskConcealedFill, other.maskConcealedFill, t)!,
      maskConcealedStroke:
          Color.lerp(maskConcealedStroke, other.maskConcealedStroke, t)!,
      maskActiveNextFill:
          Color.lerp(maskActiveNextFill, other.maskActiveNextFill, t)!,
      maskActiveNextStroke:
          Color.lerp(maskActiveNextStroke, other.maskActiveNextStroke, t)!,
      stateNew: Color.lerp(stateNew, other.stateNew, t)!,
      stateLearning: Color.lerp(stateLearning, other.stateLearning, t)!,
      stateRelearning: Color.lerp(stateRelearning, other.stateRelearning, t)!,
      stateYoung: Color.lerp(stateYoung, other.stateYoung, t)!,
      stateMature: Color.lerp(stateMature, other.stateMature, t)!,
      stateSuspended: Color.lerp(stateSuspended, other.stateSuspended, t)!,
      stateBuried: Color.lerp(stateBuried, other.stateBuried, t)!,
    );
  }
}

extension ShatibiThemeContext on BuildContext {
  ShatibiThemePalette get shatibiColors =>
      Theme.of(this).extension<ShatibiThemePalette>() ??
      ShatibiThemePalette.light;
}

ThemeMode resolveFlutterThemeMode(String mode) {
  switch (mode) {
    case 'dark':
      return ThemeMode.dark;
    case 'system':
      return ThemeMode.system;
    default:
      return ThemeMode.light;
  }
}

ThemeData _buildThemeData(ShatibiThemePalette palette, Brightness brightness) {
  final colorScheme = ColorScheme.fromSeed(
    seedColor: palette.primary,
    brightness: brightness,
    primary: palette.primary,
    onPrimary: palette.onPrimary,
    secondary: palette.secondary,
    onSecondary: palette.onPrimary,
    tertiary: palette.accent,
    error: palette.danger,
    onError: palette.onPrimary,
    surface: palette.surface,
    onSurface: palette.text,
    surfaceContainerHighest: palette.elevated,
    outline: palette.border,
    outlineVariant: palette.borderSubtle,
  );

  return ThemeData(
    useMaterial3: true,
    brightness: brightness,
    colorScheme: colorScheme,
    scaffoldBackgroundColor: palette.bg,
    fontFamily: 'TheYearofTheCamel',
    extensions: [palette],
    appBarTheme: AppBarTheme(
      backgroundColor: palette.surface,
      foregroundColor: palette.text,
      elevation: 0,
      scrolledUnderElevation: 0.5,
      surfaceTintColor: Colors.transparent,
      centerTitle: false,
      iconTheme: IconThemeData(color: palette.text),
      actionsIconTheme: IconThemeData(color: palette.text),
      titleTextStyle: TextStyle(
        fontFamily: 'TheYearofTheCamel',
        fontSize: 19,
        fontWeight: FontWeight.w800,
        color: palette.primary,
      ),
    ),
    cardTheme: CardTheme(
      color: palette.surface,
      elevation: 0,
      margin: EdgeInsets.zero,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(14),
        side: BorderSide(color: palette.border),
      ),
    ),
    dialogTheme: DialogTheme(
      backgroundColor: palette.surface,
      surfaceTintColor: Colors.transparent,
      titleTextStyle: TextStyle(
        fontFamily: 'TheYearofTheCamel',
        fontSize: 18,
        fontWeight: FontWeight.w800,
        color: palette.text,
      ),
      contentTextStyle: TextStyle(
        fontFamily: 'TheYearofTheCamel',
        fontSize: 14,
        color: palette.text,
      ),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: BorderSide(color: palette.border),
      ),
    ),
    bottomSheetTheme: BottomSheetThemeData(
      backgroundColor: palette.surface,
      surfaceTintColor: Colors.transparent,
      dragHandleColor: palette.border,
    ),
    tabBarTheme: TabBarTheme(
      labelColor: palette.primary,
      unselectedLabelColor: palette.muted,
      indicatorColor: palette.primary,
      dividerColor: palette.borderSubtle,
      labelStyle: const TextStyle(
        fontFamily: 'TheYearofTheCamel',
        fontWeight: FontWeight.w700,
        fontSize: 13.5,
      ),
      unselectedLabelStyle: const TextStyle(
        fontFamily: 'TheYearofTheCamel',
        fontWeight: FontWeight.w500,
        fontSize: 13.5,
      ),
    ),
    popupMenuTheme: PopupMenuThemeData(
      color: palette.surface,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(color: palette.border),
      ),
      textStyle: TextStyle(
        fontFamily: 'TheYearofTheCamel',
        fontSize: 13.5,
        color: palette.text,
      ),
    ),
    snackBarTheme: SnackBarThemeData(
      backgroundColor: palette.elevated,
      contentTextStyle: TextStyle(
        fontFamily: 'TheYearofTheCamel',
        fontSize: 13.5,
        color: palette.text,
      ),
      actionTextColor: palette.primary,
      behavior: SnackBarBehavior.floating,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(10),
        side: BorderSide(color: palette.border),
      ),
    ),
    listTileTheme: ListTileThemeData(
      textColor: palette.text,
      iconColor: palette.muted,
      subtitleTextStyle: TextStyle(
        fontFamily: 'TheYearofTheCamel',
        fontSize: 12.5,
        color: palette.muted,
      ),
    ),
    switchTheme: SwitchThemeData(
      thumbColor: WidgetStateProperty.resolveWith((states) =>
          states.contains(WidgetState.selected)
              ? palette.onPrimary
              : palette.muted),
      trackColor: WidgetStateProperty.resolveWith((states) =>
          states.contains(WidgetState.selected)
              ? palette.primary
              : palette.elevated),
      trackOutlineColor: WidgetStateProperty.resolveWith((states) =>
          states.contains(WidgetState.selected)
              ? palette.primary
              : palette.border),
    ),
    radioTheme: RadioThemeData(
      fillColor: WidgetStateProperty.resolveWith((states) =>
          states.contains(WidgetState.selected)
              ? palette.primary
              : palette.muted),
    ),
    checkboxTheme: CheckboxThemeData(
      fillColor: WidgetStateProperty.resolveWith((states) =>
          states.contains(WidgetState.selected)
              ? palette.primary
              : Colors.transparent),
      checkColor: WidgetStateProperty.all(palette.onPrimary),
      side: BorderSide(color: palette.border, width: 1.5),
    ),
    sliderTheme: SliderThemeData(
      activeTrackColor: palette.primary,
      inactiveTrackColor: palette.elevated,
      thumbColor: palette.primary,
      overlayColor: palette.primarySoft,
    ),
    progressIndicatorTheme: ProgressIndicatorThemeData(
      color: palette.primary,
      linearTrackColor: palette.elevated,
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: palette.surface,
      labelStyle: TextStyle(color: palette.muted, fontSize: 13),
      floatingLabelStyle: TextStyle(
        color: palette.primary,
        fontWeight: FontWeight.w700,
        fontSize: 13,
      ),
      hintStyle: TextStyle(color: palette.muted, fontSize: 13.5),
      prefixIconColor: palette.muted,
      suffixIconColor: palette.muted,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      border: OutlineInputBorder(
        borderRadius: BorderRadius.circular(10),
        borderSide: BorderSide(color: palette.border),
      ),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(10),
        borderSide: BorderSide(color: palette.border),
      ),
      focusedBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(10),
        borderSide: BorderSide(color: palette.primary, width: 1.6),
      ),
    ),
    elevatedButtonTheme: ElevatedButtonThemeData(
      style: ElevatedButton.styleFrom(
        backgroundColor: palette.primary,
        foregroundColor: palette.onPrimary,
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
        backgroundColor: palette.primary,
        foregroundColor: palette.onPrimary,
        disabledBackgroundColor: palette.elevated,
        disabledForegroundColor: palette.muted,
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
        foregroundColor: palette.text,
        backgroundColor: palette.surface,
        side: BorderSide(color: palette.border),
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
        foregroundColor: palette.primary,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        textStyle: const TextStyle(
          fontFamily: 'TheYearofTheCamel',
          fontWeight: FontWeight.w700,
          fontSize: 13.5,
        ),
      ),
    ),
    floatingActionButtonTheme: FloatingActionButtonThemeData(
      backgroundColor: palette.primary,
      foregroundColor: palette.onPrimary,
      elevation: 2,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
    ),
    chipTheme: ChipThemeData(
      backgroundColor: palette.elevated,
      selectedColor: palette.primary,
      secondarySelectedColor: palette.primary,
      checkmarkColor: palette.onPrimary,
      labelStyle: TextStyle(
        fontFamily: 'TheYearofTheCamel',
        fontSize: 12.5,
        fontWeight: FontWeight.w600,
        color: palette.text,
      ),
      secondaryLabelStyle: TextStyle(
        fontFamily: 'TheYearofTheCamel',
        fontSize: 12.5,
        fontWeight: FontWeight.w700,
        color: palette.onPrimary,
      ),
      side: BorderSide(color: palette.border),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
    ),
    navigationBarTheme: NavigationBarThemeData(
      backgroundColor: palette.surface,
      indicatorColor: palette.elevated,
      elevation: 0,
      labelTextStyle: WidgetStateProperty.resolveWith((states) {
        final selected = states.contains(WidgetState.selected);
        return TextStyle(
          fontFamily: 'TheYearofTheCamel',
          fontSize: 12.5,
          fontWeight: selected ? FontWeight.w800 : FontWeight.w500,
          color: selected ? palette.primary : palette.muted,
        );
      }),
      iconTheme: WidgetStateProperty.resolveWith((states) {
        final selected = states.contains(WidgetState.selected);
        return IconThemeData(
          color: selected ? palette.primary : palette.muted,
        );
      }),
    ),
    dividerTheme: DividerThemeData(
      color: palette.borderSubtle,
      thickness: 1,
    ),
  );
}

ThemeData buildShatibiTheme() =>
    _buildThemeData(ShatibiThemePalette.light, Brightness.light);

ThemeData buildShatibiDarkTheme() =>
    _buildThemeData(ShatibiThemePalette.dark, Brightness.dark);
