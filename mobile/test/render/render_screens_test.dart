// 화면을 폰 없이 그림으로 뽑아 본다. 평소 `flutter test`에서는 건너뛴다.
//
//   MOA_RENDER_OUT=<폴더> [MOA_RENDER_TEXT_SCALE=1.3] [MOA_RENDER_SIZE=320x568] flutter test test/render/render_screens_test.dart
//
// 글자나 칸이 화면 밖으로 넘치면 시험이 실패한다. 여러 화면 크기를 돌려 넘침을 찾는 데 쓴다.
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:moacam/api.dart';
import 'package:moacam/models.dart';
import 'package:moacam/screens/alerts.dart';
import 'package:moacam/screens/family.dart';
import 'package:moacam/screens/home.dart';
import 'package:moacam/screens/login.dart';
import 'package:moacam/screens/source.dart';
import 'package:moacam/screens/watch.dart';
import 'package:moacam/store.dart';
import 'package:moacam/ui/theme.dart';

import '../support/sample_api.dart';

Future<void> loadFonts() async {
  Future<void> family(String name, List<String> files) async {
    final loader = FontLoader(name);
    for (final file in files) {
      loader.addFont(
        File(file).readAsBytes().then((b) => ByteData.view(b.buffer)),
      );
    }
    await loader.load();
  }

  await family('MoaSans', [
    for (final w in ['Regular', 'SemiBold', 'Bold', 'ExtraBold'])
      'assets/fonts/MoaSans-$w.otf',
  ]);
  await family('BlackHanSans', ['assets/fonts/BlackHanSans-Regular.ttf']);
  final root = Platform.environment['FLUTTER_ROOT'];
  if (root != null) {
    await family('MaterialIcons', [
      '$root/bin/cache/artifacts/material_fonts/MaterialIcons-Regular.otf',
    ]);
  }
}

void main() {
  final out = Platform.environment['MOA_RENDER_OUT'];
  final scale = double.tryParse(
    Platform.environment['MOA_RENDER_TEXT_SCALE'] ?? '',
  );
  // 화면 크기(dp). 기본은 갤럭시 S24+에 가까운 360x780.
  final sizeText = Platform.environment['MOA_RENDER_SIZE']?.split('x');
  final phone = sizeText == null
      ? const Size(360, 780)
      : Size(double.parse(sizeText[0]), double.parse(sizeText[1]));
  final boundary = GlobalKey();

  Future<void> shot(
    WidgetTester tester,
    String name,
    Widget page, {
    Size? wide,
    Future<void> Function()? then,
  }) async {
    final size = wide ?? phone;
    await tester.binding.setSurfaceSize(size);
    tester.view.devicePixelRatio = 3;
    tester.view.physicalSize = size * 3;
    await tester.pumpWidget(
      RepaintBoundary(
        key: boundary,
        child: MaterialApp(
          key: ValueKey('app-$name'),
          debugShowCheckedModeBanner: false,
          theme: buildMoaTheme(),
          builder: (context, child) => MediaQuery(
            data: MediaQuery.of(context).copyWith(
              textScaler: TextScaler.linear(scale ?? 1),
              padding: const EdgeInsets.only(top: 28, bottom: 16),
            ),
            child: child!,
          ),
          home: KeyedSubtree(key: ValueKey(name), child: page),
        ),
      ),
    );
    await tester.pump(const Duration(milliseconds: 400));
    await tester.pump(const Duration(milliseconds: 400));
    if (then != null) {
      await then();
      await tester.pump(const Duration(milliseconds: 400));
      await tester.pump(const Duration(milliseconds: 400));
    }
    final render =
        boundary.currentContext!.findRenderObject()! as RenderRepaintBoundary;
    await tester.runAsync(() async {
      final image = await render.toImage(pixelRatio: 3);
      final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
      final suffix =
          (sizeText == null ? '' : '-${sizeText.join('x')}') +
          (scale == null ? '' : '-x$scale');
      await File('$out/$name$suffix.png')
          .writeAsBytes(bytes!.buffer.asUint8List());
    });
  }

  Future<HomeStore> ready(WidgetTester tester, Api api) async {
    final store = HomeStore(api);
    await tester.runAsync(store.refresh);
    return store;
  }

  testWidgets('화면 그림 뽑기', skip: out == null, (tester) async {
    await tester.runAsync(loadFonts);
    Directory(out!).createSync(recursive: true);
    // 폰에만 있는 기능은 조용히 실패하게 둔다.
    final messenger =
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    messenger.setMockMessageHandler(
      'dev.flutter.pigeon.wakelock_plus_platform_interface.WakelockPlusApi.toggle',
      (_) async => const StandardMessageCodec().encodeMessage(<Object?>[]),
    );
    messenger.setMockMethodCallHandler(
      const MethodChannel('plugins.it_nomads.com/flutter_secure_storage'),
      (_) async => null,
    );
    messenger.setMockMethodCallHandler(
      const MethodChannel('dev.njkim.moacam/device'),
      (call) async => call.method == 'powerState'
          ? {
              'battery': 94,
              'charging': true,
              'display': 'on',
              'wakeLock': false,
            }
          : null,
    );

    final api = SampleApi();
    final store = await ready(tester, api);
    Future<void> leave() async {}

    await shot(tester, '01-login', LoginPage(api: api, onDone: () {}));
    await shot(
      tester,
      '02-home',
      HomeShell(api: api, onLogout: () {}, store: store),
    );
    final empty = await ready(tester, SampleApi(cameras: false));
    await shot(
      tester,
      '03-home-empty',
      HomeShell(api: api, onLogout: () {}, store: empty),
    );
    final down = await ready(
      tester,
      SampleApi(fail: ApiException('서버가 응답하지 않아요. 잠시 후 다시 시도해 주세요.', 502)),
    );
    await shot(
      tester,
      '04-home-unreachable',
      HomeShell(api: api, onLogout: () {}, store: down),
    );
    await shot(
      tester,
      '05-watch-live',
      WatchPage(api: api, store: store, cameraId: 'c1', colorIndex: 0),
    );
    await shot(
      tester,
      '06-watch-off',
      WatchPage(api: api, store: store, cameraId: 'c3', colorIndex: 2),
    );
    await shot(tester, '07-source', SourcePage(api: api, store: store));
    await shot(
      tester,
      '08-family',
      Scaffold(
        body: SafeArea(child: FamilyTab(store: store)),
      ),
    );
    final members = await tester.runAsync(store.members);
    await shot(
      tester,
      '09-permission',
      PermissionPage(store: store, member: members!.last),
    );
    await shot(tester, '10-invite', PermissionPage(store: store));
    await shot(
      tester,
      '11-home-family-role',
      HomeShell(
        api: api,
        onLogout: () {},
        store: await ready(tester, SampleApi(role: 'family')),
      ),
    );
    await shot(
      tester,
      '12-home-wide',
      HomeShell(api: api, onLogout: () {}, store: store),
      wide: const Size(840, 780),
    );
    // 화면이 닫히며 남기는 일을 흘려보낸다.
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 1));
    expect(leave, isNotNull);
    expect(Camera.fromJson, isNotNull);
  });

  // 발표 자료용: 0.4.0 AI 안전 감지 화면.
  //   MOA_RENDER_OUT=<폴더> flutter test test/render/render_screens_test.dart --plain-name 'AI 화면'
  testWidgets('AI 화면 그림 뽑기', skip: out == null, (tester) async {
    await tester.runAsync(loadFonts);
    Directory(out!).createSync(recursive: true);
    final messenger =
        TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger;
    messenger.setMockMessageHandler(
      'dev.flutter.pigeon.wakelock_plus_platform_interface.WakelockPlusApi.toggle',
      (_) async => const StandardMessageCodec().encodeMessage(<Object?>[]),
    );
    messenger.setMockMethodCallHandler(
      const MethodChannel('plugins.it_nomads.com/flutter_secure_storage'),
      (_) async => null,
    );
    messenger.setMockMethodCallHandler(
      const MethodChannel('dev.njkim.moacam/device'),
      (call) async => call.method == 'powerState'
          ? {'battery': 94, 'charging': true, 'display': 'on', 'wakeLock': false}
          : null,
    );
    final api = SampleApi(ai: true);
    final store = await ready(tester, api);
    await tester.runAsync(store.loadAlerts);
    store.banner = store.alerts.first;

    await shot(
      tester,
      'app-01-list',
      HomeShell(api: api, onLogout: () {}, store: store),
    );
    await shot(
      tester,
      'app-02-alerts',
      HomeShell(api: api, onLogout: () {}, store: store),
      then: () async {
        store.banner = null;
        await tester.tap(find.text('AI 알림').last);
      },
    );
    final frame = MemoryImage(
      File('test/render/demo-frame.jpg').readAsBytesSync(),
    );
    await shot(
      tester,
      'app-03-camera',
      SourcePage(
        api: api,
        store: store,
        preview: SourcePreview(
          name: '거실',
          cameraId: 'c1',
          image: frame,
          viewers: 1,
          lastKind: 'fall',
          lastAt: DateTime(2026, 12, 7, 16, 59),
        ),
      ),
      then: () async {
        await tester.runAsync(() async {
          final context = tester.element(find.byType(SourcePage));
          await precacheImage(frame, context);
        });
      },
    );
    await shot(
      tester,
      'app-04-settings',
      WatchPage(api: api, store: store, cameraId: 'c1', colorIndex: 0),
      then: () async {
        await tester.tap(find.text('기기 관리').first);
        await tester.pump(const Duration(milliseconds: 400));
        await tester.ensureVisible(find.byType(AiSettingsPanel));
        await tester.pump(const Duration(milliseconds: 300));
        await tester.drag(
          find.byType(Scrollable).first,
          const Offset(0, 90),
        );
      },
    );
    await tester.pumpWidget(const SizedBox());
    await tester.pump(const Duration(seconds: 1));
  });
}
