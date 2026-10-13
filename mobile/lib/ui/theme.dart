import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// 「라이브」의 색. 화면은 이 이름만 쓴다.
abstract final class MoaColors {
  static const paper = Color(0xFFFFFFFF);

  /// 글자·아이콘·선에만 쓴다. 면으로 채우지 않는다.
  static const ink = Color(0xFF141414);
  static const sub = Color(0xFF5E5E58);

  /// 꺼진 것·못 누르는 것의 글자. 흰 바탕에서 4.5:1 을 넘는다.
  static const faint = Color(0xFF75756E);
  static const line = Color(0xFFE4E4DF);
  static const lineStrong = Color(0xFFB9B9B2);
  static const soft = Color(0xFFF5F5F1);

  /// 영상 뒤 빈 곳. 검정 대신 쓴다.
  static const stage = Color(0xFFEFEFEA);
  static const off = Color(0xFFE9E9E4);
  static const track = Color(0xFFD8D8D2);
  static const yellow = Color(0xFFFFD60A);

  /// LIVE 딱지, 라이브 점, 촬영 화면의 촬영 중지.
  static const red = Color(0xFFE8112D);

  /// 흰 바탕 위 빨강 글자.
  static const redInk = Color(0xFFC80D25);

  static const _cameras = [
    yellow,
    Color(0xFF74CCFF),
    Color(0xFF72E0B1),
    Color(0xFFFF9EC0),
    Color(0xFFFFA552),
    Color(0xFFC3A6FF),
  ];

  /// 카메라마다 목록 순서대로 돌아가며 받는 색. 그 위 글자는 ink.
  static Color camera(int index) =>
      _cameras[(index < 0 ? 0 : index) % _cameras.length];
}

abstract final class MoaShape {
  static const plate = 10.0;
  static const control = 8.0;
  static const tile = 9.0;
  static const tag = 4.0;

  /// 화면 좌우 여백.
  static const edge = 20.0;
}

/// 로고·구획 제목·카메라 이름 판·큰 상태 말에만 쓰는 제목 글꼴.
TextStyle display(
  double size, {
  Color color = MoaColors.ink,
  double height = 1.05,
}) => TextStyle(
  fontFamily: 'BlackHanSans',
  fontSize: size,
  height: height,
  color: color,
  fontWeight: FontWeight.w400,
);

const _tabular = [FontFeature.tabularFigures()];

ThemeData buildMoaTheme() {
  const scheme = ColorScheme(
    brightness: Brightness.light,
    primary: MoaColors.yellow,
    onPrimary: MoaColors.ink,
    secondary: MoaColors.ink,
    onSecondary: MoaColors.paper,
    error: MoaColors.redInk,
    onError: MoaColors.paper,
    surface: MoaColors.paper,
    onSurface: MoaColors.ink,
    onSurfaceVariant: MoaColors.sub,
    outline: MoaColors.lineStrong,
    outlineVariant: MoaColors.line,
    surfaceContainerHighest: MoaColors.soft,
  );
  TextStyle text(
    double size,
    FontWeight weight, [
    Color color = MoaColors.ink,
  ]) => TextStyle(
    fontFamily: 'MoaSans',
    fontSize: size,
    fontWeight: weight,
    color: color,
    height: 1.35,
    fontFeatures: _tabular,
  );
  final shape = RoundedRectangleBorder(
    borderRadius: BorderRadius.circular(MoaShape.control),
  );
  final pressed = WidgetStateProperty.resolveWith<Color?>(
    (states) => states.contains(WidgetState.pressed)
        ? MoaColors.ink.withValues(alpha: 0.10)
        : null,
  );
  OutlineInputBorder field(Color color, [double width = 1.5]) =>
      OutlineInputBorder(
        borderRadius: BorderRadius.circular(MoaShape.control),
        borderSide: BorderSide(color: color, width: width),
      );
  return ThemeData(
    useMaterial3: true,
    fontFamily: 'MoaSans',
    colorScheme: scheme,
    scaffoldBackgroundColor: MoaColors.paper,
    splashFactory: InkRipple.splashFactory,
    dividerTheme: const DividerThemeData(
      color: MoaColors.line,
      thickness: 1,
      space: 1,
    ),
    textTheme: TextTheme(
      headlineSmall: text(24, FontWeight.w800),
      titleLarge: text(19, FontWeight.w800),
      titleMedium: text(17, FontWeight.w800),
      titleSmall: text(15.5, FontWeight.w800),
      bodyLarge: text(15, FontWeight.w600),
      bodyMedium: text(14.5, FontWeight.w400),
      bodySmall: text(13, FontWeight.w400, MoaColors.sub),
      labelLarge: text(15, FontWeight.w800),
      labelMedium: text(13, FontWeight.w800),
      labelSmall: text(12, FontWeight.w700),
    ),
    appBarTheme: AppBarTheme(
      backgroundColor: MoaColors.paper,
      foregroundColor: MoaColors.ink,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
      titleSpacing: 4,
      titleTextStyle: text(17, FontWeight.w800),
      systemOverlayStyle: SystemUiOverlayStyle.dark,
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: MoaColors.yellow,
        foregroundColor: MoaColors.ink,
        disabledBackgroundColor: MoaColors.off,
        disabledForegroundColor: MoaColors.faint,
        minimumSize: const Size(48, 48),
        padding: const EdgeInsets.symmetric(horizontal: 18),
        shape: shape,
        elevation: 0,
        textStyle: text(15, FontWeight.w800),
      ).copyWith(overlayColor: pressed),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style:
          OutlinedButton.styleFrom(
            backgroundColor: MoaColors.paper,
            foregroundColor: MoaColors.ink,
            disabledForegroundColor: MoaColors.faint,
            minimumSize: const Size(48, 48),
            padding: const EdgeInsets.symmetric(horizontal: 18),
            shape: shape,
            textStyle: text(15, FontWeight.w800),
          ).copyWith(
            overlayColor: pressed,
            side: WidgetStateProperty.resolveWith(
              (states) => BorderSide(
                color: states.contains(WidgetState.disabled)
                    ? MoaColors.line
                    : MoaColors.ink,
                width: 1.5,
              ),
            ),
          ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        foregroundColor: MoaColors.ink,
        minimumSize: const Size(48, 48),
        padding: const EdgeInsets.symmetric(horizontal: 12),
        shape: shape,
        textStyle: text(14.5, FontWeight.w800),
      ).copyWith(overlayColor: pressed),
    ),
    iconButtonTheme: IconButtonThemeData(
      style: IconButton.styleFrom(
        foregroundColor: MoaColors.ink,
        minimumSize: const Size(48, 48),
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: MoaColors.paper,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
      border: field(MoaColors.lineStrong),
      enabledBorder: field(MoaColors.lineStrong),
      disabledBorder: field(MoaColors.line),
      focusedBorder: field(MoaColors.ink, 2),
      errorBorder: field(MoaColors.red),
      focusedErrorBorder: field(MoaColors.red, 2),
      labelStyle: text(14.5, FontWeight.w600, MoaColors.sub),
      floatingLabelStyle: text(14.5, FontWeight.w800),
      helperStyle: text(13, FontWeight.w400, MoaColors.sub),
      hintStyle: text(14.5, FontWeight.w400, MoaColors.faint),
    ),
    switchTheme: SwitchThemeData(
      thumbColor: WidgetStateProperty.resolveWith(
        (states) => states.contains(WidgetState.selected)
            ? MoaColors.ink
            : MoaColors.paper,
      ),
      trackColor: WidgetStateProperty.resolveWith(
        (states) => states.contains(WidgetState.disabled)
            ? MoaColors.off
            : states.contains(WidgetState.selected)
            ? MoaColors.yellow
            : MoaColors.track,
      ),
      trackOutlineColor: const WidgetStatePropertyAll(Colors.transparent),
    ),
    checkboxTheme: CheckboxThemeData(
      fillColor: WidgetStateProperty.resolveWith(
        (states) => states.contains(WidgetState.selected)
            ? MoaColors.yellow
            : MoaColors.paper,
      ),
      checkColor: const WidgetStatePropertyAll(MoaColors.ink),
      side: const BorderSide(color: MoaColors.lineStrong, width: 1.5),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(6)),
    ),
    radioTheme: const RadioThemeData(
      fillColor: WidgetStatePropertyAll(MoaColors.ink),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: MoaColors.paper,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      titleTextStyle: text(18, FontWeight.w800),
      contentTextStyle: text(14.5, FontWeight.w400),
    ),
    bottomSheetTheme: const BottomSheetThemeData(
      backgroundColor: MoaColors.paper,
      surfaceTintColor: Colors.transparent,
      showDragHandle: true,
      dragHandleColor: MoaColors.lineStrong,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(12)),
      ),
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: MoaColors.yellow,
      elevation: 0,
      contentTextStyle: text(14.5, FontWeight.w700),
      shape: shape,
    ),
    listTileTheme: ListTileThemeData(
      contentPadding: EdgeInsets.zero,
      titleTextStyle: text(15, FontWeight.w600),
      subtitleTextStyle: text(13, FontWeight.w400, MoaColors.sub),
      iconColor: MoaColors.ink,
    ),
    progressIndicatorTheme: const ProgressIndicatorThemeData(
      color: MoaColors.ink,
      linearTrackColor: MoaColors.line,
    ),
  );
}

/// 되돌리기 어려운 동작의 선 버튼(촬영 중지 등).
ButtonStyle stopOutlined() =>
    OutlinedButton.styleFrom(foregroundColor: MoaColors.redInk).copyWith(
      side: WidgetStateProperty.resolveWith(
        (states) => BorderSide(
          color: states.contains(WidgetState.disabled)
              ? MoaColors.line
              : MoaColors.red,
          width: 1.5,
        ),
      ),
      foregroundColor: WidgetStateProperty.resolveWith(
        (states) => states.contains(WidgetState.disabled)
            ? MoaColors.faint
            : MoaColors.redInk,
      ),
    );

/// 촬영 화면의 촬영 중지. 이 화면에서만 빨강을 채운다.
ButtonStyle stopFilled() => FilledButton.styleFrom(
  backgroundColor: MoaColors.red,
  foregroundColor: MoaColors.paper,
  minimumSize: const Size(48, 52),
);

/// 위험한 글자 버튼.
ButtonStyle dangerText() =>
    TextButton.styleFrom(foregroundColor: MoaColors.redInk);
