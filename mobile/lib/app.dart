import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'api.dart';
import 'screens/home.dart';
import 'screens/login.dart';
import 'ui/theme.dart';

class MoaApp extends StatefulWidget {
  const MoaApp({super.key, this.api});

  /// 시험에서 서버 대신 쓸 것을 넣는다.
  final Api? api;
  @override
  State<MoaApp> createState() => _MoaAppState();
}

class _MoaAppState extends State<MoaApp> {
  late final api = widget.api ?? Api();
  final navigator = GlobalKey<NavigatorState>();
  bool loaded = false;
  @override
  void initState() {
    super.initState();
    // 서버가 로그인을 더 인정하지 않으면 어느 화면에 있든 로그인 화면으로 돌아간다.
    api.onSessionExpired = () {
      if (!mounted) return;
      navigator.currentState?.popUntil((route) => route.isFirst);
      setState(() {});
    };
    api.load().then((_) {
      if (mounted) setState(() => loaded = true);
    });
  }

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: '모아캠',
    navigatorKey: navigator,
    debugShowCheckedModeBanner: false,
    // 늘 밝은 화면. 기기의 어두운 설정을 따르지 않는다.
    theme: buildMoaTheme(),
    themeMode: ThemeMode.light,
    // 흰 화면 위에서 상태 표시줄·내비게이션 줄의 아이콘이 보이게 한다.
    builder: (context, child) => AnnotatedRegion<SystemUiOverlayStyle>(
      value: const SystemUiOverlayStyle(
        statusBarColor: Colors.transparent,
        statusBarIconBrightness: Brightness.dark,
        systemNavigationBarColor: Colors.white,
        systemNavigationBarIconBrightness: Brightness.dark,
      ),
      child: child!,
    ),
    home: !loaded
        ? const Scaffold(body: Center(child: CircularProgressIndicator()))
        : api.token == null
        ? LoginPage(api: api, onDone: () => setState(() {}))
        : HomeShell(
            key: ValueKey(api.token),
            api: api,
            onLogout: () => setState(() {}),
          ),
  );
}
