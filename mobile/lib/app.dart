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
  // 로그인 → 이메일 인증 → 이름(내 집 만들기) → 홈 순서로 보낸다.
  _Stage stage = _Stage.loading;
  @override
  void initState() {
    super.initState();
    // 서버가 로그인을 더 인정하지 않으면 어느 화면에 있든 로그인 화면으로 돌아간다.
    api.onSessionExpired = () {
      if (!mounted) return;
      navigator.currentState?.popUntil((route) => route.isFirst);
      setState(() => stage = _Stage.login);
    };
    api.load().then((_) => route());
  }

  Future<void> route() async {
    var next = _Stage.home;
    if (api.user == null) {
      next = _Stage.login;
    } else if (!api.verified) {
      next = _Stage.verify;
    } else {
      try {
        if (!await api.ensureProfile()) next = _Stage.name;
      } catch (_) {
        // 서버에 닿지 못하면 홈으로 보낸다. 홈은 다시 시도·서버 바꾸기 길을 보여 준다.
      }
    }
    if (mounted) setState(() => stage = next);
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
    home: switch (stage) {
      _Stage.loading => const Scaffold(
        body: Center(child: CircularProgressIndicator()),
      ),
      _Stage.login => LoginPage(api: api, onDone: route),
      _Stage.verify => VerifyPage(api: api, onDone: route),
      _Stage.name => NamePage(api: api, onDone: route),
      _Stage.home => HomeShell(
        key: ValueKey(api.user),
        api: api,
        onLogout: route,
      ),
    },
  );
}

enum _Stage { loading, login, verify, name, home }
