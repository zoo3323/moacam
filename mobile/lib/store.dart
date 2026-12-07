import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math' as math;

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

  /// AI 안전 알림(최근 50건, 새것이 앞).
  List<SafetyAlert> alerts = const [];

  /// 앱을 켜 둔 동안 새로 들어와 아직 닫지 않은 알림. 화면 위 띠로 보여 준다.
  SafetyAlert? banner;

  /// 새 알림이 들어왔을 때(기기 알림을 띄운다).
  void Function(SafetyAlert)? onNewAlert;

  /// 아직 아무도 확인하지 않은 알림 수.
  int get unacknowledged => alerts.where((a) => !a.acknowledged).length;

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
    unawaited(loadAlerts());
    unawaited(_connectFeed());
    _timer ??= Timer.periodic(const Duration(seconds: 30), (_) {
      if (_visible) refresh();
    });
    _life ??= AppLifecycleListener(
      onShow: () {
        _visible = true;
        refresh();
        loadAlerts();
        if (_socket == null) unawaited(_connectFeed());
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

  // ── AI 알림 받기 ──
  // 앱을 켜 둔 동안 웹소켓 하나를 열어 둔다(시청하지 않는 소켓). 서버는 이 사람이 볼 수 있는
  // 카메라의 알림만 보낸다. 끊기면 2초부터 최대 1분 간격으로 다시 잇는다.
  WebSocket? _socket;
  Timer? _feedRetry, _feedPing;
  int _backoff = 2;

  Future<void> _connectFeed() async {
    if (_disposed || api.user == null) return;
    try {
      final ticket = await api.call('/rtc/ticket', method: 'POST', body: {});
      final base = Uri.parse(api.base);
      final uri = base.replace(
        scheme: base.scheme == 'https' ? 'wss' : 'ws',
        path: '/signal',
        queryParameters: {'ticket': ticket['ticket']},
      );
      final socket = await WebSocket.connect(uri.toString())
          .timeout(const Duration(seconds: 15));
      if (_disposed) {
        await socket.close();
        return;
      }
      _socket = socket;
      _backoff = 2;
      _feedPing?.cancel();
      _feedPing = Timer.periodic(const Duration(seconds: 30), (_) {
        if (socket.readyState == WebSocket.open) socket.add('ping');
      });
      socket.listen(
        (raw) {
          if (raw == 'pong') return;
          try {
            final message = jsonDecode(raw);
            if (message is Map &&
                message['type'] == 'alert' &&
                message['alert'] is Map) {
              receive(
                SafetyAlert.fromJson(
                  Map<String, dynamic>.from(message['alert']),
                ),
              );
            }
          } catch (_) {}
        },
        onDone: _feedLost,
        onError: (Object _) => _feedLost(),
      );
    } catch (_) {
      _feedLost();
    }
  }

  void _feedLost() {
    _feedPing?.cancel();
    _socket = null;
    if (_disposed) return;
    _feedRetry?.cancel();
    _feedRetry = Timer(Duration(seconds: _backoff), _connectFeed);
    _backoff = math.min(_backoff * 2, 60);
  }

  /// 실시간으로 받은 알림을 목록에 넣거나(같은 id면) 고친다.
  void receive(SafetyAlert alert) {
    final at = alerts.indexWhere((a) => a.id == alert.id);
    final fresh = at < 0;
    alerts = fresh
        ? [alert, ...alerts]
        : [for (final a in alerts) a.id == alert.id ? alert : a];
    if (fresh && !alert.acknowledged) {
      banner = alert;
      onNewAlert?.call(alert);
      unawaited(refresh());
    } else if (banner?.id == alert.id) {
      banner = alert.acknowledged ? null : alert;
    }
    if (!_disposed) notifyListeners();
  }

  Future<void> loadAlerts() async {
    try {
      alerts = [
        for (final a in await api.call('/alerts') as List)
          SafetyAlert.fromJson(Map<String, dynamic>.from(a)),
      ];
      if (!_disposed) notifyListeners();
    } catch (_) {
      // 서버가 아직 AI 알림을 모르면(이전 버전) 목록만 비어 있다.
    }
  }

  /// 알림을 확인했다고 남긴다. 다른 가족 화면에도 누가 확인했는지 보인다.
  Future<void> acknowledge(SafetyAlert alert) async {
    final done = SafetyAlert.fromJson(
      Map<String, dynamic>.from(
        await api.call('/alerts/${alert.id}/ack', method: 'POST', body: {}),
      ),
    );
    receive(done);
    unawaited(refresh());
  }

  void dismissBanner() {
    banner = null;
    notifyListeners();
  }

  /// 카메라의 AI 감지 설정을 바꾼다(관리자). 켜져 있는 카메라 기기에 바로 전해진다.
  Future<void> saveAi(Camera camera, AiSettings ai) => _then(
    api.call('/cameras/${camera.id}/ai', method: 'PATCH', body: ai.toJson()),
  );

  @override
  void dispose() {
    _disposed = true;
    _feedRetry?.cancel();
    _feedPing?.cancel();
    unawaited(_socket?.close());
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
