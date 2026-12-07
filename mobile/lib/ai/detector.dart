/// AI 안전 감지의 판단 규칙. 카메라 기기 안에서만 돈다(영상은 밖으로 나가지 않는다).
///
/// 기기의 AI 모델(ML Kit 포즈 추정·이미지 라벨링)과 프레임 차이가 매 장면에서 본 것을
/// [Observation]으로 넘기면, 시간에 걸친 규칙으로 알림([AlertEvent])을 만든다.
/// 플랫폼에 기대지 않는 순수 Dart라서 가짜 장면 시퀀스로 시험한다. 임계값은 루트의 AI.md와 같다.
library;

import 'dart:math' as math;

/// 카메라별 AI 감지 설정. 서버의 `cameras.ai`와 같은 모양이다.
class AiSettings {
  const AiSettings({
    this.enabled = true,
    this.fall = true,
    this.inactivity = true,
    this.inactivityMin = 30,
    this.night = true,
    this.nightStart = 0,
    this.nightEnd = 5,
    this.pet = true,
    this.sound = true,
    this.describe = true,
  });
  factory AiSettings.fromJson(Map<String, dynamic>? json) {
    bool flag(String key, bool fallback) =>
        json?[key] is bool ? json![key] as bool : fallback;
    int number(String key, int fallback) =>
        (json?[key] as num?)?.toInt() ?? fallback;
    return AiSettings(
      enabled: flag('enabled', true),
      fall: flag('fall', true),
      inactivity: flag('inactivity', true),
      inactivityMin: number('inactivityMin', 30),
      night: flag('night', true),
      nightStart: number('nightStart', 0),
      nightEnd: number('nightEnd', 5),
      pet: flag('pet', true),
      sound: flag('sound', true),
      describe: flag('describe', true),
    );
  }
  final bool enabled, fall, inactivity, night, pet, sound, describe;
  final int inactivityMin, nightStart, nightEnd;

  Map<String, dynamic> toJson() => {
    'enabled': enabled,
    'fall': fall,
    'inactivity': inactivity,
    'inactivityMin': inactivityMin,
    'night': night,
    'nightStart': nightStart,
    'nightEnd': nightEnd,
    'pet': pet,
    'sound': sound,
    'describe': describe,
  };

  AiSettings copyWith({
    bool? enabled,
    bool? fall,
    bool? inactivity,
    int? inactivityMin,
    bool? night,
    int? nightStart,
    int? nightEnd,
    bool? pet,
    bool? sound,
    bool? describe,
  }) => AiSettings(
    enabled: enabled ?? this.enabled,
    fall: fall ?? this.fall,
    inactivity: inactivity ?? this.inactivity,
    inactivityMin: inactivityMin ?? this.inactivityMin,
    night: night ?? this.night,
    nightStart: nightStart ?? this.nightStart,
    nightEnd: nightEnd ?? this.nightEnd,
    pet: pet ?? this.pet,
    sound: sound ?? this.sound,
    describe: describe ?? this.describe,
  );

  /// 지금 켜져 있는 감지 이름(카메라 화면 한 줄 표시용). 이 앱은 소리 분류를 하지 않는다.
  List<String> get activeNames => [
    if (fall) '낙상',
    if (inactivity) '무동작 $inactivityMin분',
    if (night) '야간',
    if (pet) '반려동물',
  ];

  /// 야간 시간대인지. 시작이 끝보다 크면 자정을 넘는다(예: 22~6시).
  bool isNight(DateTime at) {
    final h = at.hour;
    if (nightStart == nightEnd) return false;
    return nightStart < nightEnd
        ? h >= nightStart && h < nightEnd
        : h >= nightStart || h < nightEnd;
  }
}

/// 포즈에서 쓰는 몸의 두 점(좌우 평균). 좌표는 화면 크기로 나눈 0~1 값, y는 아래로 커진다.
class Body {
  const Body({
    required this.shoulderX,
    required this.shoulderY,
    required this.hipX,
    required this.hipY,
  });
  final double shoulderX, shoulderY, hipX, hipY;

  /// 몸통(골반→어깨)이 수직에서 기운 각도(도). 서 있으면 0 근처, 누우면 90 근처.
  double get tilt {
    final dx = (shoulderX - hipX).abs(), dy = (shoulderY - hipY).abs();
    return math.atan2(dx, dy) * 180 / math.pi;
  }
}

/// 한 장면에서 기기 AI가 본 것.
class Observation {
  const Observation({
    required this.at,
    this.body,
    this.pet = false,
    this.motion = 0,
    this.motionX,
  });

  final DateTime at;

  /// 사람이 보이면 그 몸(포즈 추정). 안 보이면 null.
  final Body? body;

  /// 개·고양이가 보이는지(이미지 라벨링).
  final bool pet;

  /// 바로 앞 장면과 달라진 화소의 비율(0~1).
  final double motion;

  /// 달라진 화소의 가로 중심(0~1). 움직임이 없으면 null. 반려동물이 서성이는 거리를 재는 데 쓴다.
  final double? motionX;

  bool get person => body != null;
}

/// 서버로 보낼 알림 한 건. kind는 AI.md의 표와 같다.
class AlertEvent {
  const AlertEvent(this.kind, this.confidence, this.detail);
  final String kind;
  final double confidence;
  final String detail;
  @override
  String toString() => 'AlertEvent($kind, $confidence, $detail)';
}

/// 시간에 걸쳐 장면을 보고 알림을 만든다. 같은 일이 이어지는 동안에는 한 번만 알린다.
class SafetyDetector {
  SafetyDetector([this.settings = const AiSettings()]);
  AiSettings settings;

  // ── 임계값(AI.md) ──
  static const fallWindow = Duration(milliseconds: 1500);
  static const fallDrop = 0.20;
  static const lyingTilt = 55.0;
  static const standingTilt = 35.0;
  static const lyingHold = Duration(seconds: 3);
  static const stillMotion = 0.004;
  static const activeMotion = 0.01;
  static const nightWindow = Duration(minutes: 5);
  static const nightActive = Duration(seconds: 60);
  static const petWindow = Duration(minutes: 3);
  static const petPresence = 0.7;
  static const petTravel = 6.0;

  final _hips = <(DateTime, double)>[];
  DateTime? _dropAt;
  double _dropSize = 0;
  DateTime? _lyingSince;
  bool _fallSent = false;

  DateTime? _stillSince;
  bool _stillSent = false;

  final _nightFrames = <(DateTime, Duration)>[];
  bool _nightSent = false;

  final _petFrames = <(DateTime, bool, double?)>[];
  bool _restlessSent = false;
  DateTime? _petStillSince;
  bool _petStillSent = false;

  DateTime? _last;

  /// 지금 장면에서 사람이 보이는지·반려동물이 보이는지(화면 표시용).
  Observation? latest;

  /// 상태를 비운다(촬영을 다시 시작했을 때).
  void reset() {
    _hips.clear();
    _dropAt = null;
    _lyingSince = null;
    _fallSent = false;
    _stillSince = null;
    _stillSent = false;
    _nightFrames.clear();
    _nightSent = false;
    _petFrames.clear();
    _restlessSent = false;
    _petStillSince = null;
    _petStillSent = false;
    _last = null;
    latest = null;
  }

  List<AlertEvent> observe(Observation o) {
    final out = <AlertEvent>[];
    final gap = _last == null ? Duration.zero : o.at.difference(_last!);
    _last = o.at;
    latest = o;
    if (!settings.enabled) return out;
    if (settings.fall) _fall(o, out);
    if (settings.inactivity) _still(o, out);
    if (settings.night) _night(o, gap, out);
    if (settings.pet) _pet(o, out);
    return out;
  }

  /// 낙상: 1.5초 안에 골반이 화면 높이의 20% 이상 떨어지고, 이어서 몸통이 55° 넘게 누운 채 3초 이상.
  void _fall(Observation o, List<AlertEvent> out) {
    final body = o.body;
    if (body == null) {
      // 사람이 잠깐 가려져도 누운 상태 판단은 그대로 둔다. 오래 사라지면 비운다.
      if (_lyingSince != null &&
          o.at.difference(_lyingSince!) > const Duration(seconds: 20)) {
        _lyingSince = null;
        _dropAt = null;
      }
      return;
    }
    _hips.add((o.at, body.hipY));
    _hips.removeWhere((h) => o.at.difference(h.$1) > fallWindow);
    final highest = _hips.map((h) => h.$2).reduce(math.min);
    final drop = body.hipY - highest;
    if (drop >= fallDrop) {
      _dropAt = o.at;
      _dropSize = math.max(_dropSize, drop);
    }
    final lying = body.tilt >= lyingTilt;
    if (lying) {
      _lyingSince ??= o.at;
    } else if (body.tilt < standingTilt) {
      // 다시 일어섰다.
      _lyingSince = null;
      _dropAt = null;
      _dropSize = 0;
      _fallSent = false;
    }
    final dropAt = _dropAt, lyingSince = _lyingSince;
    if (_fallSent || dropAt == null || lyingSince == null) return;
    // 누운 자세가 떨어진 때 앞뒤 1.5초 안에 시작했어야 한다(원래 누워 있던 사람은 낙상이 아니다).
    if (lyingSince.isBefore(dropAt.subtract(fallWindow))) return;
    if (o.at.difference(lyingSince) < lyingHold) return;
    final held = o.at.difference(lyingSince).inMilliseconds / 1000;
    _fallSent = true;
    final confidence = (0.55 + _dropSize * 0.9 + (body.tilt - lyingTilt) / 200)
        .clamp(0.5, 0.99);
    out.add(
      AlertEvent(
        'fall',
        double.parse(confidence.toStringAsFixed(2)),
        '급격한 하강(화면 높이의 ${(_dropSize * 100).round()}%) 후 '
            '누운 자세 ${held.toStringAsFixed(1)}초 유지',
      ),
    );
  }

  /// 장시간 움직임 없음: 화면 전체가 설정한 분 동안 멈춰 있음. 야간(수면 시간)에는 판단하지 않는다.
  void _still(Observation o, List<AlertEvent> out) {
    if (settings.isNight(o.at) || o.motion >= stillMotion) {
      _stillSince = null;
      _stillSent = false;
      return;
    }
    _stillSince ??= o.at;
    final minutes = o.at.difference(_stillSince!).inSeconds / 60;
    if (_stillSent || minutes < settings.inactivityMin) return;
    _stillSent = true;
    out.add(
      AlertEvent(
        'no-motion',
        0.8,
        '${settings.inactivityMin}분 이상 화면에 움직임이 없음'
            '${o.person ? ' · 사람이 보이는 상태' : ''}',
      ),
    );
  }

  /// 야간 이상 활동: 야간 시간대에 사람이 보이며 움직인 시간이 5분 중 60초 이상(배회 의심).
  void _night(Observation o, Duration gap, List<AlertEvent> out) {
    if (!settings.isNight(o.at)) {
      _nightFrames.clear();
      _nightSent = false;
      return;
    }
    final step = gap > const Duration(seconds: 5)
        ? const Duration(seconds: 5)
        : gap;
    if (o.person && o.motion >= activeMotion) _nightFrames.add((o.at, step));
    _nightFrames.removeWhere((f) => o.at.difference(f.$1) > nightWindow);
    final active = _nightFrames.fold(Duration.zero, (sum, f) => sum + f.$2);
    if (active < nightActive) {
      if (_nightFrames.isEmpty) _nightSent = false;
      return;
    }
    if (_nightSent) return;
    _nightSent = true;
    out.add(
      AlertEvent(
        'night',
        0.75,
        '${settings.nightStart}~${settings.nightEnd}시 사이 사람 움직임 '
            '${active.inSeconds}초(최근 5분)',
      ),
    );
  }

  /// 반려동물: 3분 동안 70% 이상 보이며 화면 폭의 6배 넘게 서성이면 불안 행동,
  /// 보이는데 오래 움직이지 않으면 장시간 무반응.
  void _pet(Observation o, List<AlertEvent> out) {
    _petFrames.add((o.at, o.pet && !o.person, o.motionX));
    _petFrames.removeWhere((f) => o.at.difference(f.$1) > petWindow);
    final span = o.at.difference(_petFrames.first.$1);
    final seen = _petFrames.where((f) => f.$2).length / _petFrames.length;
    var travel = 0.0;
    double? previous;
    for (final f in _petFrames) {
      if (!f.$2 || f.$3 == null) {
        previous = null;
        continue;
      }
      if (previous != null) travel += (f.$3! - previous).abs();
      previous = f.$3;
    }
    final restless =
        span >= petWindow - const Duration(seconds: 5) &&
        seen >= petPresence &&
        travel >= petTravel;
    if (restless && !_restlessSent) {
      _restlessSent = true;
      out.add(
        AlertEvent(
          'pet-restless',
          double.parse((0.6 + math.min(travel / 40, 0.3)).toStringAsFixed(2)),
          '3분 동안 반려동물이 화면 폭의 ${travel.toStringAsFixed(1)}배를 서성임',
        ),
      );
    } else if (!restless && seen < 0.3) {
      _restlessSent = false;
    }

    final limit = math.max(120, settings.inactivityMin * 4);
    if (o.pet && !o.person && o.motion < stillMotion) {
      _petStillSince ??= o.at;
      if (!_petStillSent &&
          o.at.difference(_petStillSince!).inMinutes >= limit) {
        _petStillSent = true;
        out.add(AlertEvent('pet-inactive', 0.7, '반려동물이 $limit분 넘게 거의 움직이지 않음'));
      }
    } else if (o.motion >= activeMotion || !o.pet) {
      _petStillSince = null;
      _petStillSent = false;
    }
  }
}

/// 작은 회색조 장면 두 장의 차이. 같은 크기여야 한다.
/// 밝기 차가 [threshold]를 넘는 화소 비율과 그 화소들의 가로 중심(0~1)을 돌려준다.
(double, double?) frameDifference(
  List<int> previous,
  List<int> current,
  int width, {
  int threshold = 25,
}) {
  if (previous.length != current.length || current.isEmpty) return (0, null);
  var changed = 0;
  var sumX = 0;
  for (var i = 0; i < current.length; i++) {
    if ((current[i] - previous[i]).abs() > threshold) {
      changed++;
      sumX += i % width;
    }
  }
  if (changed == 0) return (0, null);
  return (changed / current.length, (sumX / changed) / math.max(1, width - 1));
}
