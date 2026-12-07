import 'package:flutter_test/flutter_test.dart';
import 'package:moacam/ai/detector.dart';
import 'package:moacam/models.dart';

/// 서 있는 사람(몸통이 곧음). 골반 높이 [hipY].
Body standing([double hipY = 0.55]) =>
    Body(shoulderX: 0.5, shoulderY: hipY - 0.25, hipX: 0.5, hipY: hipY);

/// 누운 사람(몸통이 거의 수평).
Body lying([double hipY = 0.85]) =>
    Body(shoulderX: 0.75, shoulderY: hipY - 0.03, hipX: 0.5, hipY: hipY);

/// 0.5초 간격 장면 시퀀스를 흘려 보내고 나온 알림을 모은다.
List<AlertEvent> run(
  SafetyDetector d,
  DateTime start,
  List<Observation Function(DateTime at)> frames,
) {
  final out = <AlertEvent>[];
  for (var i = 0; i < frames.length; i++) {
    out.addAll(
      d.observe(frames[i](start.add(Duration(milliseconds: 500 * i)))),
    );
  }
  return out;
}

void main() {
  final day = DateTime(2026, 12, 8, 14);
  final night = DateTime(2026, 12, 8, 2);

  test('torso tilt reads standing near 0° and lying near 90°', () {
    expect(standing().tilt, lessThan(5));
    expect(lying().tilt, greaterThan(80));
  });

  test('a sudden drop followed by lying for 3 s is a fall, sent once', () {
    final d = SafetyDetector();
    final alerts = run(d, day, [
      for (var i = 0; i < 4; i++)
        (at) => Observation(at: at, body: standing(), motion: 0.02),
      // 1초 사이에 골반이 0.55 → 0.85(화면 높이 30%)로 떨어지며 눕는다.
      (at) => Observation(at: at, body: standing(0.7), motion: 0.2),
      (at) => Observation(at: at, body: lying(), motion: 0.2),
      for (var i = 0; i < 10; i++)
        (at) => Observation(at: at, body: lying(), motion: 0.001),
    ]);
    final falls = alerts.where((a) => a.kind == 'fall').toList();
    expect(falls, hasLength(1));
    expect(falls.single.confidence, greaterThanOrEqualTo(0.7));
    expect(falls.single.detail, contains('30%'));
  });

  test('lying down slowly (no drop) or a brief stumble is not a fall', () {
    final slow = SafetyDetector();
    // 10초에 걸쳐 천천히 눕는다: 1.5초 안 하강이 20%를 넘지 않는다.
    final alerts = run(slow, day, [
      for (var i = 0; i <= 20; i++)
        (at) => Observation(
          at: at,
          body: i < 20 ? standing(0.55 + i * 0.015) : lying(),
        ),
      for (var i = 0; i < 10; i++) (at) => Observation(at: at, body: lying()),
    ]);
    expect(alerts.where((a) => a.kind == 'fall'), isEmpty);

    final stumble = SafetyDetector();
    final quick = run(stumble, day, [
      for (var i = 0; i < 3; i++) (at) => Observation(at: at, body: standing()),
      (at) => Observation(at: at, body: lying()),
      (at) => Observation(at: at, body: lying()),
      // 1초 만에 다시 일어선다.
      for (var i = 0; i < 10; i++)
        (at) => Observation(at: at, body: standing()),
    ]);
    expect(quick.where((a) => a.kind == 'fall'), isEmpty);
  });

  test('after getting up, a second fall is reported again', () {
    final d = SafetyDetector();
    List<Observation Function(DateTime)> fall() => [
      for (var i = 0; i < 3; i++) (at) => Observation(at: at, body: standing()),
      (at) => Observation(at: at, body: lying()),
      for (var i = 0; i < 8; i++) (at) => Observation(at: at, body: lying()),
      for (var i = 0; i < 3; i++) (at) => Observation(at: at, body: standing()),
    ];
    final alerts = run(d, day, [...fall(), ...fall()]);
    expect(alerts.where((a) => a.kind == 'fall'), hasLength(2));
  });

  test(
    'no motion for the configured minutes raises no-motion once; not at night',
    () {
      final d = SafetyDetector(const AiSettings(inactivityMin: 10));
      final out = <AlertEvent>[];
      for (var s = 0; s <= 11 * 60; s += 5) {
        out.addAll(
          d.observe(
            Observation(at: day.add(Duration(seconds: s)), motion: 0.001),
          ),
        );
      }
      expect(out.map((a) => a.kind), ['no-motion']);
      expect(out.single.detail, contains('10분'));

      final sleeping = SafetyDetector(const AiSettings(inactivityMin: 10));
      final quiet = <AlertEvent>[];
      for (var s = 0; s <= 11 * 60; s += 5) {
        quiet.addAll(
          sleeping.observe(
            Observation(at: night.add(Duration(seconds: s)), motion: 0),
          ),
        );
      }
      expect(quiet, isEmpty);
    },
  );

  test('any motion resets the no-motion clock', () {
    final d = SafetyDetector(const AiSettings(inactivityMin: 10));
    final out = <AlertEvent>[];
    for (var s = 0; s <= 15 * 60; s += 5) {
      final moving = s == 8 * 60;
      out.addAll(
        d.observe(
          Observation(
            at: day.add(Duration(seconds: s)),
            motion: moving ? 0.05 : 0,
          ),
        ),
      );
    }
    expect(out, isEmpty);
  });

  test(
    'a person moving for over 60 s within 5 min at night is flagged once',
    () {
      final d = SafetyDetector();
      final out = <AlertEvent>[];
      for (var s = 0; s < 150; s++) {
        out.addAll(
          d.observe(
            Observation(
              at: night.add(Duration(seconds: s)),
              body: standing(),
              motion: 0.03,
            ),
          ),
        );
      }
      expect(out.map((a) => a.kind), ['night']);
      // 낮에는 같은 움직임이 알림이 아니다.
      final daytime = SafetyDetector();
      final none = <AlertEvent>[];
      for (var s = 0; s < 150; s++) {
        none.addAll(
          daytime.observe(
            Observation(
              at: day.add(Duration(seconds: s)),
              body: standing(),
              motion: 0.03,
            ),
          ),
        );
      }
      expect(none.where((a) => a.kind == 'night'), isEmpty);
    },
  );

  test('night window can wrap past midnight', () {
    const ai = AiSettings(nightStart: 22, nightEnd: 6);
    expect(ai.isNight(DateTime(2026, 1, 1, 23)), isTrue);
    expect(ai.isNight(DateTime(2026, 1, 1, 3)), isTrue);
    expect(ai.isNight(DateTime(2026, 1, 1, 12)), isFalse);
  });

  test('a pet pacing back and forth for 3 minutes is restless', () {
    final d = SafetyDetector();
    final out = <AlertEvent>[];
    for (var s = 0; s <= 180; s++) {
      // 2초마다 화면 왼쪽 끝 ↔ 오른쪽 끝을 오간다(3분에 약 90번 화면 폭).
      final x = (s ~/ 2).isEven ? 0.1 : 0.9;
      out.addAll(
        d.observe(
          Observation(
            at: day.add(Duration(seconds: s)),
            pet: true,
            motion: 0.05,
            motionX: x,
          ),
        ),
      );
    }
    expect(out.map((a) => a.kind), contains('pet-restless'));
    expect(out.where((a) => a.kind == 'pet-restless'), hasLength(1));
  });

  test('a pet lying still for hours is inactive; a calm short nap is not', () {
    final d = SafetyDetector(const AiSettings(inactivityMin: 30));
    final out = <AlertEvent>[];
    for (var m = 0; m <= 125; m++) {
      out.addAll(
        d.observe(
          Observation(
            at: day.add(Duration(minutes: m)),
            pet: true,
            motion: 0.001,
          ),
        ),
      );
    }
    expect(out.where((a) => a.kind == 'pet-inactive'), hasLength(1));

    final nap = SafetyDetector(const AiSettings(inactivityMin: 30));
    final none = <AlertEvent>[];
    for (var m = 0; m <= 60; m++) {
      none.addAll(
        nap.observe(
          Observation(
            at: day.add(Duration(minutes: m)),
            pet: true,
            motion: 0.001,
          ),
        ),
      );
    }
    expect(none.where((a) => a.kind == 'pet-inactive'), isEmpty);
  });

  test('disabled settings produce no alerts', () {
    final d = SafetyDetector(const AiSettings(enabled: false));
    final alerts = run(d, day, [
      for (var i = 0; i < 3; i++) (at) => Observation(at: at, body: standing()),
      for (var i = 0; i < 10; i++) (at) => Observation(at: at, body: lying()),
    ]);
    expect(alerts, isEmpty);
    final noFall = SafetyDetector(const AiSettings(fall: false));
    expect(
      run(noFall, day, [
        for (var i = 0; i < 3; i++)
          (at) => Observation(at: at, body: standing()),
        for (var i = 0; i < 10; i++) (at) => Observation(at: at, body: lying()),
      ]),
      isEmpty,
    );
  });

  test('frame difference measures changed share and its horizontal centre', () {
    const w = 4;
    final a = List.filled(8, 100);
    final b = [...a]
      ..[3] = 200
      ..[7] = 200;
    final (share, x) = frameDifference(a, b, w);
    expect(share, 0.25);
    expect(x, 1.0);
    expect(frameDifference(a, a, w), (0.0, null));
  });

  test('settings and alerts read the server shapes', () {
    final ai = AiSettings.fromJson({'enabled': false, 'inactivityMin': 60});
    expect(ai.enabled, isFalse);
    expect(ai.fall, isTrue);
    expect(ai.toJson()['inactivityMin'], 60);
    final camera = Camera.fromJson({
      'id': 'c',
      'name': '거실',
      'kind': 'android',
      'alerts': 2,
      'ai': {'enabled': true, 'pet': false},
    });
    expect(camera.alerts, 2);
    expect(camera.ai.pet, isFalse);
    final alert = SafetyAlert.fromJson({
      'id': 7,
      'cameraId': 'c',
      'cameraName': '거실',
      'kind': 'fall',
      'level': 'critical',
      'confidence': 0.91,
      'detail': '근거',
      'summary': '바닥에 누워 있음. 즉시 확인 필요',
      'time': 1,
    });
    expect(alert.label, '낙상 의심');
    expect(alert.critical, isTrue);
    expect(alert.explanation, contains('즉시 확인'));
    expect(alert.confidenceText, '확신도 91%');
    expect(alert.acknowledged, isFalse);
  });
}
