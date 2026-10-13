import 'package:flutter_test/flutter_test.dart';
import 'package:moacam/models.dart';
import 'package:moacam/store.dart';

void main() {
  final now = DateTime(2026, 10, 13, 15, 30);
  int minutesAgo(int m) =>
      now.subtract(Duration(minutes: m)).millisecondsSinceEpoch;

  test('연결이 끊긴 카메라는 마지막 연결 시각을 말하고 볼 수 없다', () {
    final camera = Camera.fromJson({
      'id': 'c1',
      'name': '작은방 폰',
      'kind': 'android',
      'online': false,
      'lastSeen': minutesAgo(34),
      'viewers': 0,
      'permissions': {'video': true, 'audio': true, 'control': true},
      // 끊기기 전의 마지막 보고가 그대로 남아 있다.
      'status': {'capturing': true, 'battery': 94, 'charging': true},
      'pending': null,
    });
    expect(camera.live, isFalse);
    expect(camera.stateText, '연결 안 됨');
    expect(camera.connectionText(now), '마지막 연결 34분 전');
    expect(camera.kindText, 'Android 폰');
  });

  test('한 번도 연결된 적 없는 카메라와 승인 대기', () {
    final camera = Camera.fromJson({
      'id': 'c2',
      'name': '서재 PC',
      'kind': 'web',
      'online': false,
      'lastSeen': 0,
      'viewers': 0,
      'permissions': {'video': true, 'audio': true, 'control': true},
      'status': <String, dynamic>{},
      'pending': {'id': 'p1', 'agent': 'Mozilla/5.0', 'phase': 'claimed'},
    });
    expect(camera.connectionText(now), '첫 연결 대기');
    expect(camera.pending?.id, 'p1');
    expect(camera.displayLabel, '탭 상태');
    expect(camera.status.powerText, '기기에서 확인할 수 없음');
    expect(camera.status.microphoneText, '확인 전');
    expect(camera.status.displayText, '확인할 수 없음');
  });

  test('촬영 중인 카메라의 상태 문구', () {
    final camera = Camera.fromJson({
      'id': 'c3',
      'name': '거실 폰',
      'kind': 'android',
      'online': true,
      'lastSeen': minutesAgo(0),
      'viewers': 1,
      'permissions': {'video': false, 'audio': true, 'control': false},
      'status': {
        'capturing': true,
        'microphone': true,
        'battery': 94,
        'charging': true,
        'display': 'off',
        'wakeLock': false,
        'source': 'android',
      },
      'pending': null,
    });
    expect(camera.live, isTrue);
    expect(camera.stateText, '촬영 중');
    expect(camera.permissions.canWatch, isTrue);
    expect(camera.status.powerText, '전원 연결됨');
    expect(camera.status.displayText, '화면 꺼짐');
    expect(camera.status.microphoneText, '사용 중');
  });

  test('지난 시간과 시각 표기', () {
    expect(ago(minutesAgo(0), now), '방금 전');
    expect(ago(minutesAgo(59), now), '59분 전');
    expect(ago(minutesAgo(60 * 5 + 2), now), '5시간 전');
    expect(ago(minutesAgo(60 * 24 * 3), now), '3일 전');
    expect(clock(minutesAgo(19), now), '15:11');
    expect(clock(minutesAgo(60 * 24), now), '10월 12일 15:30');
  });

  test('역할에 따라 권한을 바꿀 수 있는 사람이 정해진다', () {
    Me me(String role) => Me.fromJson({
      'user': {'id': 'u', 'email': 'a@example.com', 'name': '지우'},
      'role': role,
      'home': {'id': 'h', 'name': '지우의 집'},
      'homes': [
        {'id': 'h', 'name': '지우의 집', 'role': role},
      ],
      'relayConfigured': false,
    });
    Member member(String role) => Member.fromJson({
      'id': 'm',
      'email': 'm@example.com',
      'name': '민서',
      'role': role,
      'grants': [
        {'cameraId': 'c1', 'video': true, 'audio': false, 'control': false},
      ],
    });
    expect(me('owner').manages, isTrue);
    expect(me('family').manages, isFalse);
    expect(member('owner').editableBy(me('owner')), isFalse);
    expect(member('admin').editableBy(me('owner')), isTrue);
    expect(member('admin').editableBy(me('admin')), isFalse);
    expect(member('family').editableBy(me('admin')), isTrue);
    expect(member('family').grants.single.toJson(), {
      'cameraId': 'c1',
      'video': true,
      'audio': false,
      'control': false,
    });
  });

  test('붙여 넣은 링크에서 토큰을 꺼낸다', () {
    expect(
      tokenFrom(' https://cam.example.com/#invite=abc123 ', 'invite'),
      'abc123',
    );
    expect(tokenFrom('https://cam.example.com/camera#pair=xyz', 'pair'), 'xyz');
    expect(tokenFrom('abc123', 'invite'), 'abc123');
  });

  test('이름 첫 글자는 이모지도 온전하게', () {
    expect(initial('지우'), '지');
    expect(initial('🐶보리'), '🐶');
    expect(initial(''), '?');
  });

  test('기록의 사건 이름', () {
    expect(const AuditEvent('camera.viewed', '거실 폰', 0, '지우').label, '카메라 시청');
    expect(const AuditEvent('something.new', '', 0, null).label, '변경');
  });
}
