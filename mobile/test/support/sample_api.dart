// 시안의 견본 데이터와 같은 집을 돌려주는 가짜 서버.
import 'package:moacam/api.dart';

final now = DateTime.now().millisecondsSinceEpoch;
int minutesAgo(int m) => now - m * 60000;

const full = {'video': true, 'audio': true, 'control': true};

/// 시안의 견본 데이터와 같은 집.
class SampleApi extends Api {
  SampleApi({this.cameras = true, this.role = 'owner', this.fail});
  final bool cameras;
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
