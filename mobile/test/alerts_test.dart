import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:moacam/api.dart';
import 'package:moacam/models.dart';
import 'package:moacam/screens/alerts.dart';
import 'package:moacam/screens/home.dart';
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
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(
          const MethodChannel('plugins.it_nomads.com/flutter_secure_storage'),
          (_) async => null,
        );
  });

  testWidgets('AI 알림: 긴급 알림을 생성형 설명과 함께 보여 주고, 확인하면 누가 확인했는지 남는다', (
    tester,
  ) async {
    final api = SampleApi();
    final store = await ready(tester, api);
    await tester.runAsync(store.loadAlerts);
    await show(tester, Scaffold(body: AlertsTab(store: store)));
    expect(find.text('낙상 의심 · 거실 폰'), findsOneWidget);
    expect(find.text('거실 바닥에 사람이 옆으로 누워 있어요. 즉시 확인 필요'), findsOneWidget);
    expect(find.text('긴급'), findsOneWidget);
    expect(find.text('확신도 91%'), findsOneWidget);
    expect(find.textContaining('엄마님이'), findsOneWidget);
    await tester.tap(find.text('확인했어요'));
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 50)),
    );
    await tester.pump();
    expect(api.requests, contains('POST /alerts/7/ack'));
    expect(find.textContaining('지우님이'), findsOneWidget);
    expect(find.text('확인했어요'), findsNothing);
  });

  testWidgets('새 AI 알림이 오면 홈 위에 띠가 뜨고, 탭에 확인 안 한 수가 보인다', (tester) async {
    final api = SampleApi();
    final store = await ready(tester, api);
    final shown = <int>[];
    await show(tester, HomeShell(api: api, onLogout: () {}, store: store));
    store.onNewAlert = (a) => shown.add(a.id);
    store.receive(
      SafetyAlert.fromJson({
        'id': 9,
        'cameraId': 'c1',
        'cameraName': '거실 폰',
        'kind': 'no-motion',
        'level': 'critical',
        'confidence': 0.8,
        'detail': '30분 이상 화면에 움직임이 없음',
        'time': now,
      }),
    );
    await tester.pump();
    expect(shown, [9]);
    expect(find.text('긴급 · 장시간 움직임 없음 · 거실 폰'), findsOneWidget);
    expect(
      find.bySemanticsLabel(RegExp('AI 알림, 확인 안 한 알림 1건')),
      findsOneWidget,
    );
    await tester.tap(find.byTooltip('닫기'));
    await tester.pump();
    expect(find.text('긴급 · 장시간 움직임 없음 · 거실 폰'), findsNothing);
  });

  testWidgets('관리자는 카메라의 AI 감지 설정을 바꿀 수 있다', (tester) async {
    final api = SampleApi();
    final store = await ready(tester, api);
    await show(
      tester,
      Scaffold(
        body: SingleChildScrollView(
          child: AiSettingsPanel(store: store, camera: store.cameras.first),
        ),
      ),
    );
    expect(find.text('AI 안전 감지'), findsOneWidget);
    await tester.tap(find.text('반려동물 이상행동'));
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 50)),
    );
    await tester.pump();
    expect(api.requests, contains('PATCH /cameras/c1/ai'));
  });
}
