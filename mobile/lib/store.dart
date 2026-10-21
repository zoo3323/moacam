import 'dart:async';

import 'package:flutter/widgets.dart';

import 'api.dart';
import 'models.dart';

/// 로그인한 사람의 집·카메라 상태를 들고 있고, 서버에 하는 일을 한곳에 모은다.
/// 화면은 이 값을 읽고 그리기만 한다.
class HomeStore extends ChangeNotifier {
  HomeStore(this.api);
  final Api api;

  Me? me;
  List<Camera> cameras = const [];

  /// 가장 최근 새로 고침이 실패한 까닭. 성공하면 비워진다.
  String error = '';
  Timer? _timer;
  bool _refreshing = false;
  bool _disposed = false;

  /// 한 번이라도 불러왔는지. 못 불러왔으면 화면은 빠져나갈 길(다시 시도·서버 바꾸기)을 보여 준다.
  bool get loaded => me != null;

  AppLifecycleListener? _life;
  bool _visible = true;

  /// 목록은 앱이 화면에 있을 때만 30초마다 새로 받고, 앱으로 돌아오면 바로 받는다(무료 요청 한도를 아끼려고).
  void start() {
    unawaited(refresh());
    _timer ??= Timer.periodic(const Duration(seconds: 30), (_) {
      if (_visible) refresh();
    });
    _life ??= AppLifecycleListener(
      onShow: () {
        _visible = true;
        refresh();
      },
      onHide: () => _visible = false,
    );
  }

  Future<void> refresh() async {
    if (_refreshing || _disposed) return;
    _refreshing = true;
    try {
      final profile = Me.fromJson(await api.call('/me'));
      final list = [
        for (final c in await api.call('/cameras') as List)
          Camera.fromJson(Map<String, dynamic>.from(c)),
      ];
      me = profile;
      cameras = list;
      error = '';
    } catch (e) {
      error = errorText(e);
    } finally {
      _refreshing = false;
      if (!_disposed) notifyListeners();
    }
  }

  Camera? camera(String id) {
    for (final c in cameras) {
      if (c.id == id) return c;
    }
    return null;
  }

  Future<T> _then<T>(Future<T> work) async {
    final value = await work;
    await refresh();
    return value;
  }

  /// PC 카메라 자리를 만들고 PC 에서 열 연결 링크를 돌려준다.
  Future<String> addPc(String name) async => (await _then(
    api.call(
      '/cameras',
      method: 'POST',
      body: {'name': name.trim(), 'kind': 'web'},
    ),
  ))['url'];

  /// 이미 있는 카메라를 새 기기에 다시 연결할 링크.
  Future<String> newPairingLink(Camera camera) async => (await api.call(
    '/cameras/${camera.id}/pairing',
    method: 'POST',
    body: {},
  ))['url'];

  Future<void> approve(Camera camera) => _then(
    api.call(
      '/pairings/${camera.pending!.id}/approve',
      method: 'POST',
      body: {},
    ),
  );

  Future<void> rename(Camera camera, String name) => _then(
    api.call(
      '/cameras/${camera.id}',
      method: 'PATCH',
      body: {'name': name.trim()},
    ),
  );

  Future<void> remove(Camera camera) =>
      _then(api.call('/cameras/${camera.id}', method: 'DELETE'));

  Future<void> stopCapture(Camera camera) =>
      _then(api.call('/cameras/${camera.id}/stop', method: 'POST', body: {}));

  Future<void> selectHome(String homeId) =>
      _then(api.call('/home/select', method: 'POST', body: {'homeId': homeId}));

  Future<void> acceptInvite(String pasted) => _then(
    api.call(
      '/invites/accept',
      method: 'POST',
      body: {'token': tokenFrom(pasted, 'invite')},
    ),
  );

  Future<List<Member>> members() async => [
    for (final m in await api.call('/members') as List)
      Member.fromJson(Map<String, dynamic>.from(m)),
  ];

  /// 초대 링크를 만든다. 이메일은 보내지 않으므로 링크를 직접 전해야 한다.
  Future<String> invite(String email, String role, List<Grant> grants) async =>
      (await api.call(
        '/invites',
        method: 'POST',
        body: {
          'email': email.trim(),
          'role': role,
          'grants': [for (final g in grants) g.toJson()],
          'hours': 24,
        },
      ))['url'];

  Future<void> saveMember(Member member, String role, List<Grant> grants) =>
      api.call(
        '/members/${member.id}',
        method: 'PATCH',
        body: {
          'role': role,
          'grants': [for (final g in grants) g.toJson()],
        },
      );

  Future<void> removeMember(Member member) =>
      api.call('/members/${member.id}', method: 'DELETE');

  Future<List<AuditEvent>> audit() async => [
    for (final e in await api.call('/audit') as List)
      AuditEvent.fromJson(Map<String, dynamic>.from(e)),
  ];

  @override
  void dispose() {
    _disposed = true;
    _life?.dispose();
    _timer?.cancel();
    super.dispose();
  }
}

/// 붙여 넣은 글에서 토큰을 꺼낸다. 링크(`…#invite=토큰`)든 토큰만이든 받는다.
String tokenFrom(String pasted, String key) {
  final text = pasted.trim();
  final fragment = Uri.tryParse(text)?.fragment ?? '';
  return fragment.startsWith('$key=')
      ? fragment.substring(key.length + 1)
      : text;
}
