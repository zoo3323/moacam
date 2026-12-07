// 시안의 견본 데이터와 같은 집을 돌려주는 가짜 서버.
import 'package:moacam/api.dart';

final now = DateTime.now().millisecondsSinceEpoch;
int minutesAgo(int m) => now - m * 60000;

const full = {'video': true, 'audio': true, 'control': true};

/// 시안의 견본 데이터와 같은 집.
class SampleApi extends Api {
  SampleApi({
    this.cameras = true,
    this.role = 'owner',
    this.fail,
    this.ai = false,
  });
  final bool cameras;

  /// 발표 자료용 AI 안전 감지 장면(2026-12-07 오후의 알림들).
  final bool ai;
  final String role;
  final Object? fail;

  /// 받은 요청을 `POST /cameras` 꼴로 적어 둔다.
  final requests = <String>[];

  // 시험 계정은 비밀번호로 가입한 것으로 친다(Firebase 없이).
  @override
  bool get usesPassword => true;

  // Firebase 없이 로그아웃한다.
  @override
  Future<void> signOut() async {
    user = null;
    verified = false;
  }

  @override
  Future<dynamic> call(
    String path, {
    String method = 'GET',
    dynamic body,
    String? device,
    String? claim,
  }) async {
    requests.add('$method $path');
    if (fail != null) throw fail!;
    if (ai && path == '/cameras' && method == 'GET') return aiCameras();
    if (ai && path == '/alerts' && method == 'GET') return aiAlerts;
    return switch ('$method $path') {
      'GET /me' => {
        'user': {'id': 'u1', 'email': 'jiwoo@example.com', 'name': '지우'},
        'role': role,
        'home': {'id': 'h1', 'name': '지우의 집'},
        'homes': [
          {'id': 'h1', 'name': '지우의 집', 'role': role},
        ],
        'relayConfigured': false,
      },
      'GET /cameras' =>
        !cameras
            ? <dynamic>[]
            : [
                {
                  'id': 'c1',
                  'name': '거실 폰',
                  'kind': 'android',
                  'online': true,
                  'lastSeen': now,
                  'viewers': 1,
                  'permissions': full,
                  'status': {
                    'capturing': true,
                    'microphone': true,
                    'battery': 94,
                    'charging': true,
                    'display': 'off',
                  },
                  'pending': null,
                },
                {
                  'id': 'c2',
                  'name': '현관 노트북',
                  'kind': 'web',
                  'online': true,
                  'lastSeen': now,
                  'viewers': 0,
                  'permissions': full,
                  'status': {
                    'capturing': true,
                    'microphone': false,
                    'battery': null,
                    'charging': true,
                    'display': 'visible',
                  },
                  'pending': null,
                },
                {
                  'id': 'c3',
                  'name': '작은방 폰',
                  'kind': 'android',
                  'online': false,
                  'lastSeen': minutesAgo(34),
                  'viewers': 0,
                  'permissions': full,
                  'status': {
                    'capturing': true,
                    'battery': 80,
                    'charging': false,
                  },
                  'pending': null,
                },
                {
                  'id': 'c4',
                  'name': '서재 PC',
                  'kind': 'web',
                  'online': false,
                  'lastSeen': 0,
                  'viewers': 0,
                  'permissions': full,
                  'status': <String, dynamic>{},
                  'pending': {
                    'id': 'p1',
                    'agent': 'Chrome',
                    'phase': 'claimed',
                  },
                },
              ],
      'GET /members' => [
        {
          'id': 'u1',
          'email': 'jiwoo@example.com',
          'name': '지우',
          'role': 'owner',
          'grants': <dynamic>[],
        },
        {
          'id': 'u2',
          'email': 'minseo@example.com',
          'name': '민서',
          'role': 'admin',
          'grants': <dynamic>[],
        },
        {
          'id': 'u3',
          'email': 'mom@example.com',
          'name': '엄마',
          'role': 'family',
          'grants': [
            {'cameraId': 'c1', 'video': true, 'audio': true, 'control': false},
          ],
        },
      ],
      'GET /alerts' => [
        {
          'id': 8,
          'cameraId': 'c2',
          'cameraName': '현관 노트북',
          'kind': 'pet-restless',
          'level': 'warning',
          'confidence': 0.72,
          'detail': '3분 동안 반려동물이 화면 폭의 9.0배를 서성임',
          'summary': null,
          'time': minutesAgo(3),
          'ackName': '엄마',
          'ackAt': minutesAgo(1),
        },
        {
          'id': 7,
          'cameraId': 'c1',
          'cameraName': '거실 폰',
          'kind': 'fall',
          'level': 'critical',
          'confidence': 0.91,
          'detail': '급격한 하강(화면 높이의 30%) 후 누운 자세 3.5초 유지',
          'summary': '거실 바닥에 사람이 옆으로 누워 있어요. 즉시 확인 필요',
          'time': minutesAgo(5),
          'ackName': null,
          'ackAt': null,
        },
      ],
      'POST /alerts/7/ack' => {
        'id': 7,
        'cameraId': 'c1',
        'cameraName': '거실 폰',
        'kind': 'fall',
        'level': 'critical',
        'confidence': 0.91,
        'detail': '급격한 하강',
        'summary': '거실 바닥에 사람이 옆으로 누워 있어요. 즉시 확인 필요',
        'time': minutesAgo(5),
        'ackName': '지우',
        'ackAt': now,
      },
      'GET /audit' => [
        {
          'event': 'camera.viewed',
          'detail': '거실 폰',
          'time': minutesAgo(2),
          'actor': '엄마',
        },
        {
          'event': 'member.permissions',
          'detail': '엄마',
          'time': minutesAgo(40),
          'actor': '지우',
        },
        {
          'event': 'camera.approved',
          'detail': '현관 노트북',
          'time': minutesAgo(60 * 5),
          'actor': '민서',
        },
        {
          'event': 'camera.stopped',
          'detail': '작은방 폰',
          'time': minutesAgo(60 * 26),
          'actor': '지우',
        },
      ],
      _ => {'ok': true},
    };
  }
}

/// 발표 자료용 시각: 2026-12-07 오후.
int at(int hour, int minute) =>
    DateTime(2026, 12, 7, hour, minute).millisecondsSinceEpoch;

const aiOn = {
  'enabled': true,
  'fall': true,
  'inactivity': true,
  'inactivityMin': 30,
  'night': true,
  'nightStart': 0,
  'nightEnd': 5,
  'pet': true,
  'sound': true,
  'describe': true,
};

List<Map<String, dynamic>> aiCameras() => [
  {
    'id': 'c1',
    'name': '거실',
    'kind': 'android',
    'online': true,
    'lastSeen': now,
    'viewers': 1,
    'permissions': full,
    'status': {
      'capturing': true,
      'microphone': true,
      'battery': 94,
      'charging': true,
      'display': 'off',
    },
    'pending': null,
    'ai': aiOn,
    'alerts': 2,
  },
  {
    'id': 'c2',
    'name': '안방',
    'kind': 'web',
    'online': true,
    'lastSeen': now,
    'viewers': 0,
    'permissions': full,
    'status': {
      'capturing': true,
      'microphone': false,
      'battery': null,
      'charging': true,
      'display': 'visible',
    },
    'pending': null,
    'ai': aiOn,
    'alerts': 1,
  },
  {
    'id': 'c3',
    'name': '현관 강아지',
    'kind': 'android',
    'online': true,
    'lastSeen': now,
    'viewers': 0,
    'permissions': full,
    'status': {
      'capturing': true,
      'battery': 80,
      'charging': true,
      'display': 'off',
    },
    'pending': null,
    'ai': aiOn,
    'alerts': 0,
  },
];

final aiAlerts = [
  {
    'id': 24,
    'cameraId': 'c1',
    'cameraName': '거실',
    'kind': 'fall',
    'level': 'critical',
    'confidence': 0.88,
    'detail': '급격한 하강(화면 높이의 26%) 뒤 누운 자세 3.0초 지속',
    'summary': '바닥에 사람이 누워 있고 움직임이 거의 없음. 즉시 확인 필요',
    'time': at(16, 59),
    'ackName': null,
    'ackAt': null,
  },
  {
    'id': 23,
    'cameraId': 'c1',
    'cameraName': '거실',
    'kind': 'no-motion',
    'level': 'critical',
    'confidence': 0.8,
    'detail': '30분 동안 화면에 움직임이 없음 (활동 미감지)',
    'summary': null,
    'time': at(15, 42),
    'ackName': null,
    'ackAt': null,
  },
  {
    'id': 22,
    'cameraId': 'c3',
    'cameraName': '현관 강아지',
    'kind': 'pet-barking',
    'level': 'warning',
    'confidence': 0.77,
    'detail': '최근 30초 중 22초 동안 짖음·울음',
    'summary': null,
    'time': at(14, 18),
    'ackName': '엄마',
    'ackAt': at(14, 21),
  },
  {
    'id': 21,
    'cameraId': 'c2',
    'cameraName': '안방',
    'kind': 'night',
    'level': 'warning',
    'confidence': 0.75,
    'detail': '0시~5시 사이 사람 움직임 74초 (최근 5분)',
    'summary': null,
    'time': at(3, 12),
    'ackName': null,
    'ackAt': null,
  },
];
