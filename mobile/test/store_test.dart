import 'package:flutter_test/flutter_test.dart';
import 'package:moacam/api.dart';
import 'package:moacam/store.dart';

/// 서버 대신 정해 둔 답을 돌려주고, 받은 요청을 적어 둔다.
class FakeApi extends Api {
  final requests = <String>[];
  Object? failWith;
  @override
  Future<dynamic> call(
    String path, {
    String method = 'GET',
    dynamic body,
    String? device,
    String? claim,
  }) async {
    requests.add('$method $path');
    if (failWith != null) throw failWith!;
    return switch ('$method $path') {
      'GET /me' => {
        'user': {'id': 'u', 'email': 'a@example.com', 'name': '지우'},
        'role': 'owner',
        'home': {'id': 'h', 'name': '지우의 집'},
        'homes': [
          {'id': 'h', 'name': '지우의 집', 'role': 'owner'},
        ],
        'relayConfigured': false,
      },
      'GET /cameras' => [
        {
          'id': 'c1',
          'name': '거실 폰',
          'kind': 'android',
          'online': true,
          'lastSeen': 1,
          'viewers': 0,
          'permissions': {'video': true, 'audio': true, 'control': true},
          'status': {'capturing': true},
          'pending': null,
        },
      ],
      'POST /cameras' => {'url': 'https://cam.example.com/camera#pair=t'},
      _ => {'ok': true},
    };
  }
}

void main() {
  test('불러오면 집과 카메라가 채워지고, 실패하면 지난 값은 두고 까닭만 남긴다', () async {
    final api = FakeApi();
    final store = HomeStore(api);
    await store.refresh();
    expect(store.loaded, isTrue);
    expect(store.me!.home.name, '지우의 집');
    expect(store.cameras.single.live, isTrue);
    expect(store.error, '');

    api.failWith = ApiException('서버가 응답하지 않아요. 잠시 후 다시 시도해 주세요.', 502);
    await store.refresh();
    expect(store.error, '서버가 응답하지 않아요. 잠시 후 다시 시도해 주세요.');
    expect(store.cameras, hasLength(1));

    api.failWith = null;
    await store.refresh();
    expect(store.error, '');
    store.dispose();
  });

  test('처음부터 서버에 닿지 못하면 불러온 적 없음으로 남는다', () async {
    final api = FakeApi()..failWith = ApiException('서버에 연결하지 못했어요.', 0);
    final store = HomeStore(api);
    await store.refresh();
    expect(store.loaded, isFalse);
    expect(store.error, isNotEmpty);
    store.dispose();
  });

  test('PC 카메라를 더하면 연결 링크를 돌려주고 목록을 새로 읽는다', () async {
    final api = FakeApi();
    final store = HomeStore(api);
    expect(
      await store.addPc(' 서재 PC '),
      'https://cam.example.com/camera#pair=t',
    );
    expect(api.requests, ['POST /cameras', 'GET /me', 'GET /cameras']);
    store.dispose();
  });

  test('알 수 없는 오류는 내부 문구를 그대로 보여 주지 않는다', () {
    expect(
      errorText(const FormatException('Unexpected character')),
      '문제가 생겼어요. 다시 시도해 주세요.',
    );
    expect(errorText(Exception('카메라 권한을 허용해 주세요.')), '카메라 권한을 허용해 주세요.');
    expect(
      errorText(ApiException('이메일 또는 비밀번호를 확인해 주세요.', 401)),
      '이메일 또는 비밀번호를 확인해 주세요.',
    );
  });
}
