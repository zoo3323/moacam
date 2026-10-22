import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:moacam/api.dart';
import 'package:moacam/screens/family.dart';
import 'package:moacam/screens/home.dart';
import 'package:moacam/screens/watch.dart';
import 'package:moacam/store.dart';
import 'package:moacam/ui/theme.dart';

import 'support/sample_api.dart';

Future<HomeStore> ready(WidgetTester tester, Api api) async {
  final store = HomeStore(api);
  await tester.runAsync(store.refresh);
  return store;
}

Future<void> show(WidgetTester tester, Widget page) async {
  await tester.binding.setSurfaceSize(const Size(360, 780));
  await tester.pumpWidget(MaterialApp(theme: buildMoaTheme(), home: page));
  await tester.pump();
}

void main() {
  setUp(() {
    // 화면 켜짐 유지는 폰에만 있다. 시험에서는 받은 척만 한다.
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMessageHandler(
          'dev.flutter.pigeon.wakelock_plus_platform_interface.WakelockPlusApi.toggle',
          (_) async => const StandardMessageCodec().encodeMessage(<Object?>[]),
        );
    // 로그인 정보를 넣어 두는 보안 저장소도 폰에만 있다.
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(
          const MethodChannel('plugins.it_nomads.com/flutter_secure_storage'),
          (_) async => null,
        );
  });

  Finder box(String label) =>
      find.byWidgetPredicate((w) => w is Checkbox && w.semanticLabel == label);

  testWidgets('카메라 홈: 켜진 카메라는 이름 판으로, 꺼진 카메라는 지난 연결 시각만 보여 준다', (tester) async {
    final api = SampleApi();
    final store = await ready(tester, api);
    await show(tester, HomeShell(api: api, onLogout: () {}, store: store));
    expect(find.bySemanticsLabel(RegExp('거실 폰 실시간 보기')), findsOneWidget);
    expect(find.bySemanticsLabel(RegExp('현관 노트북 실시간 보기')), findsOneWidget);
    expect(find.text('Android 폰 · 전원 연결됨 · 94%'), findsOneWidget);
    expect(find.text('연결 안 됨 · 마지막 연결 34분 전'), findsOneWidget);
    // 끊기기 전의 배터리(80%)를 지금 상태처럼 보여 주지 않는다.
    expect(find.textContaining('80%'), findsNothing);
  });

  testWidgets('연결 요청은 관리자에게만 보이고 승인하면 서버에 전한다', (tester) async {
    final api = SampleApi();
    final store = await ready(tester, api);
    await show(tester, HomeShell(api: api, onLogout: () {}, store: store));
    expect(find.text('새 기기의 연결 요청'), findsOneWidget);
    await tester.runAsync(() async {
      await tester.tap(find.text('연결 승인'));
      await Future<void>.delayed(const Duration(milliseconds: 50));
    });
    expect(api.requests, contains('POST /pairings/p1/approve'));

    final family = SampleApi(role: 'family');
    await show(
      tester,
      HomeShell(
        key: const ValueKey('family'),
        api: family,
        onLogout: () {},
        store: await ready(tester, family),
      ),
    );
    expect(find.text('연결 승인'), findsNothing);
    expect(find.text('카메라 추가'), findsNothing);
    expect(find.bySemanticsLabel('가족'), findsNothing);
    expect(find.bySemanticsLabel('우리 집'), findsOneWidget);
  });

  testWidgets('서버에 닿지 못하면 다시 시도하거나 로그아웃해 서버 주소를 바꿀 수 있다', (tester) async {
    final api = SampleApi(
      fail: ApiException('서버가 응답하지 않아요. 잠시 후 다시 시도해 주세요.', 502),
    );
    var left = false;
    await show(
      tester,
      HomeShell(
        api: api,
        onLogout: () => left = true,
        store: await ready(tester, api),
      ),
    );
    expect(find.text('서버가 응답하지 않아요. 잠시 후 다시 시도해 주세요.'), findsOneWidget);
    expect(find.text('다시 시도'), findsOneWidget);
    await tester.runAsync(() async {
      await tester.tap(find.text('로그아웃하고 서버 주소 바꾸기'));
      await Future<void>.delayed(const Duration(milliseconds: 50));
    });
    expect(left, isTrue);
  });

  testWidgets('꺼진 카메라는 볼 수 없고 지난 전원·화면 상태를 숨긴다', (tester) async {
    final api = SampleApi();
    final store = await ready(tester, api);
    await show(
      tester,
      WatchPage(api: api, store: store, cameraId: 'c3', colorIndex: 2),
    );
    final start = tester.widget<FilledButton>(
      find.widgetWithText(FilledButton, '시청 시작'),
    );
    expect(start.onPressed, isNull);
    expect(find.text('마지막 연결 34분 전'), findsOneWidget);
    expect(find.text('전원'), findsNothing);
    expect(find.text('카메라가 연결되면 볼 수 있어요.'), findsOneWidget);
  });

  testWidgets('켜진 카메라는 시청을 시작할 수 있고 기기 상태를 다 보여 준다', (tester) async {
    final api = SampleApi();
    final store = await ready(tester, api);
    await show(
      tester,
      WatchPage(api: api, store: store, cameraId: 'c1', colorIndex: 0),
    );
    final start = tester.widget<FilledButton>(
      find.widgetWithText(FilledButton, '시청 시작'),
    );
    expect(start.onPressed, isNotNull);
    expect(find.text('전원 연결됨 · 94%'), findsOneWidget);
    expect(find.text('화면 꺼짐'), findsOneWidget);
    expect(find.text('사용 중'), findsOneWidget);
    await tester.tap(find.text('내 접근 범위'));
    await tester.pump();
    expect(find.text('허용'), findsNWidgets(3));
  });

  testWidgets('권한 설정: 고른 권한만 서버에 보낸다', (tester) async {
    final api = SampleApi();
    final store = await ready(tester, api);
    final members = await tester.runAsync(store.members);
    final mom = members!.last;
    await show(tester, PermissionPage(store: store, member: mom));
    // 엄마는 거실 폰의 영상·소리를 이미 가지고 있다.
    expect(tester.widget<Checkbox>(box('거실 폰 영상 보기')).value, isTrue);
    expect(tester.widget<Checkbox>(box('현관 노트북 영상 보기')).value, isFalse);
    await tester.tap(box('현관 노트북 영상 보기'));
    await tester.pump();
    await tester.runAsync(() async {
      await tester.tap(find.text('권한 저장'));
      await Future<void>.delayed(const Duration(milliseconds: 50));
    });
    expect(api.requests, contains('PATCH /members/u3'));
  });

  testWidgets('계정 삭제: 비밀번호가 틀리면 그대로 남고, 맞으면 서버에서 지운 뒤 로그인 화면으로 간다', (
    tester,
  ) async {
    final api = _DeletableApi()..user = 'u1';
    var left = false;
    await show(
      tester,
      HomeShell(
        api: api,
        onLogout: () => left = true,
        store: await ready(tester, api),
      ),
    );
    await tester.tap(find.text('우리 집'));
    await tester.pump();
    // 서버 주소가 길면 버튼이 화면 아래 끝에 걸리므로 가운데까지 올린다.
    final list = find
        .ancestor(of: find.text('로그아웃'), matching: find.byType(Scrollable))
        .first;
    await tester.drag(list, const Offset(0, -600));
    await tester.pump();
    await tester.tap(find.text('계정 삭제'));
    await tester.pump();
    expect(find.textContaining('되돌릴 수 없어요'), findsOneWidget);
    final confirm = find.descendant(
      of: find.byType(AlertDialog),
      matching: find.widgetWithText(TextButton, '계정 삭제'),
    );
    Future<void> send(String password) async {
      await tester.enterText(
        find.descendant(
          of: find.byType(AlertDialog),
          matching: find.byType(TextField),
        ),
        password,
      );
      await tester.runAsync(() async {
        await tester.tap(confirm);
        await Future<void>.delayed(const Duration(milliseconds: 50));
      });
      await tester.pump();
    }

    await send('wrong-password-1');
    expect(find.text('비밀번호가 맞지 않아요.'), findsOneWidget);
    expect(left, isFalse);
    expect(api.user, 'u1');

    await send('right-password-1');
    expect(left, isTrue);
    expect(api.user, isNull);
    expect(api.requests.where((r) => r == 'POST /account/delete').length, 1);
  });
  testWidgets('계정 삭제: 구글로만 가입한 사람은 비밀번호 대신 구글 계정으로 확인하고, 고르기를 닫으면 남는다', (
    tester,
  ) async {
    final api = _GoogleApi()..user = 'u1';
    var left = false;
    await show(
      tester,
      HomeShell(
        api: api,
        onLogout: () => left = true,
        store: await ready(tester, api),
      ),
    );
    await tester.tap(find.text('우리 집'));
    await tester.pump();
    final list = find
        .ancestor(of: find.text('로그아웃'), matching: find.byType(Scrollable))
        .first;
    await tester.drag(list, const Offset(0, -600));
    await tester.pump();
    await tester.tap(find.text('계정 삭제'));
    await tester.pump();
    expect(
      find.descendant(
        of: find.byType(AlertDialog),
        matching: find.byType(TextField),
      ),
      findsNothing,
    );
    expect(find.textContaining('구글 계정을 한 번 더'), findsOneWidget);
    final confirm = find.descendant(
      of: find.byType(AlertDialog),
      matching: find.widgetWithText(TextButton, '계정 삭제'),
    );
    Future<void> press() async {
      await tester.runAsync(() async {
        await tester.tap(confirm);
        await Future<void>.delayed(const Duration(milliseconds: 50));
      });
      await tester.pump();
    }

    await press(); // 첫 번째는 계정 고르기를 닫는다
    expect(left, isFalse);
    expect(find.byType(AlertDialog), findsOneWidget);
    await press();
    expect(left, isTrue);
    expect(api.requests.where((r) => r == 'POST /account/delete').length, 1);
  });
}

/// 구글로만 가입한 계정. 첫 번째 확인은 사용자가 계정 고르기를 닫은 것으로 친다.
class _GoogleApi extends SampleApi {
  var picks = 0;
  @override
  bool get usesPassword => false;
  @override
  Future<bool> deleteAccount([String password = '']) async {
    if (++picks == 1) return false;
    requests.add('POST /account/delete');
    user = null;
    return true;
  }
}

/// 비밀번호가 맞을 때만 계정을 지운다(실제 앱은 Firebase가 비밀번호를 확인한 뒤 서버에 지우라고 한다).
class _DeletableApi extends SampleApi {
  @override
  Future<bool> deleteAccount([String password = '']) async {
    if (password != 'right-password-1') {
      throw ApiException('비밀번호가 맞지 않아요.', 403);
    }
    requests.add('POST /account/delete');
    user = null;
    return true;
  }
}
