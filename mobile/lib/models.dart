/// 서버가 돌려주는 값을 화면이 쓰기 좋게 옮긴 것. 화면 문구도 여기서 만든다.
library;

import 'ai/detector.dart';

export 'ai/detector.dart' show AiSettings;

const roleNames = {'owner': '집 소유자', 'admin': '관리자', 'family': '가족'};

class Permissions {
  const Permissions({
    this.video = false,
    this.audio = false,
    this.control = false,
  });
  factory Permissions.fromJson(Map<String, dynamic>? json) => Permissions(
    video: json?['video'] == true,
    audio: json?['audio'] == true,
    control: json?['control'] == true,
  );
  final bool video, audio, control;

  /// 영상이든 소리든 받을 수 있으면 시청할 수 있다.
  bool get canWatch => video || audio;
}

class CameraStatus {
  const CameraStatus({
    this.capturing,
    this.microphone,
    this.charging,
    this.battery,
    this.display,
    this.wakeLock = false,
  });
  factory CameraStatus.fromJson(Map<String, dynamic>? json) => CameraStatus(
    capturing: json?['capturing'] as bool?,
    microphone: json?['microphone'] as bool?,
    charging: json?['charging'] as bool?,
    battery: (json?['battery'] as num?)?.round(),
    display: json?['display'] as String?,
    wakeLock: json?['wakeLock'] == true,
  );

  /// 기기가 알려 주지 않은 값은 null 이다. 모르는 것을 꺼짐으로 보여 주지 않는다.
  final bool? capturing, microphone, charging;
  final int? battery;
  final String? display;
  final bool wakeLock;

  String get powerText => switch (charging) {
    true => '전원 연결됨',
    false => '배터리 사용 중',
    null => '기기에서 확인할 수 없음',
  };
  String get microphoneText => switch (microphone) {
    true => '사용 중',
    false => '꺼짐',
    null => '확인 전',
  };
  String get displayText =>
      const {
        'visible': '탭 열림',
        'hidden': '탭 숨김',
        'on': '화면 켜짐',
        'off': '화면 꺼짐',
      }[display] ??
      '확인할 수 없음';
}

class PendingPairing {
  const PendingPairing(this.id, this.agent);
  final String id, agent;
}

class Camera {
  const Camera({
    required this.id,
    required this.name,
    required this.kind,
    this.online = false,
    this.lastSeen = 0,
    this.viewers = 0,
    this.permissions = const Permissions(),
    this.status = const CameraStatus(),
    this.pending,
    this.ai = const AiSettings(),
    this.alerts = 0,
  });
  factory Camera.fromJson(Map<String, dynamic> json) {
    final pending = json['pending'];
    return Camera(
      id: json['id'],
      name: json['name'],
      kind: json['kind'],
      online: json['online'] == true,
      lastSeen: (json['lastSeen'] as num?)?.toInt() ?? 0,
      viewers: (json['viewers'] as num?)?.toInt() ?? 0,
      permissions: Permissions.fromJson(json['permissions']),
      status: CameraStatus.fromJson(json['status']),
      pending: pending is Map
          ? PendingPairing(pending['id'], pending['agent'] ?? '')
          : null,
      ai: AiSettings.fromJson(
        json['ai'] is Map ? Map<String, dynamic>.from(json['ai']) : null,
      ),
      alerts: (json['alerts'] as num?)?.toInt() ?? 0,
    );
  }
  final String id, name, kind;
  final bool online;

  /// 마지막으로 연결이 확인된 때(ms). 한 번도 연결된 적 없으면 0.
  final int lastSeen;
  final int viewers;
  final Permissions permissions;
  final CameraStatus status;
  final PendingPairing? pending;

  /// AI 안전 감지 설정.
  final AiSettings ai;

  /// 최근 24시간 동안 아직 아무도 확인하지 않은 AI 알림 수.
  final int alerts;

  bool get isPhone => kind == 'android';
  String get kindText => isPhone ? 'Android 폰' : 'PC · 노트북';
  String get displayLabel => isPhone ? '화면 상태' : '탭 상태';

  /// 지금 볼 수 있는 상태: 연결돼 있고 촬영 중이다.
  bool get live => online && status.capturing == true;
  String get stateText => !online
      ? '연결 안 됨'
      : live
      ? '촬영 중'
      : '촬영 중지';
  String connectionText([DateTime? now]) => online
      ? '연결됨'
      : lastSeen > 0
      ? '마지막 연결 ${ago(lastSeen, now)}'
      : '첫 연결 대기';
}

class HomeRef {
  const HomeRef(this.id, this.name, [this.role]);
  final String id, name;
  final String? role;
}

class Me {
  const Me({
    required this.id,
    required this.email,
    required this.name,
    required this.role,
    required this.home,
    required this.homes,
    this.relayConfigured = false,
  });
  factory Me.fromJson(Map<String, dynamic> json) => Me(
    id: json['user']['id'],
    email: json['user']['email'],
    name: json['user']['name'],
    role: json['role'],
    home: HomeRef(json['home']['id'], json['home']['name']),
    homes: [
      for (final h in json['homes'] as List)
        HomeRef(h['id'], h['name'], h['role']),
    ],
    relayConfigured: json['relayConfigured'] == true,
  );
  final String id, email, name, role;
  final HomeRef home;
  final List<HomeRef> homes;
  final bool relayConfigured;

  bool get owner => role == 'owner';

  /// 카메라와 가족을 관리할 수 있는 역할.
  bool get manages => role == 'owner' || role == 'admin';
  String get roleText => roleNames[role] ?? role;
}

class Grant {
  Grant(
    this.cameraId, {
    this.video = false,
    this.audio = false,
    this.control = false,
  });
  factory Grant.fromJson(Map<String, dynamic> json) => Grant(
    json['cameraId'],
    video: json['video'] == true,
    audio: json['audio'] == true,
    control: json['control'] == true,
  );
  final String cameraId;
  bool video, audio, control;
  Map<String, dynamic> toJson() => {
    'cameraId': cameraId,
    'video': video,
    'audio': audio,
    'control': control,
  };
}

class Member {
  const Member({
    required this.id,
    required this.email,
    required this.name,
    required this.role,
    required this.grants,
  });
  factory Member.fromJson(Map<String, dynamic> json) => Member(
    id: json['id'],
    email: json['email'],
    name: json['name'],
    role: json['role'],
    grants: [for (final g in json['grants'] as List) Grant.fromJson(g)],
  );
  final String id, email, name, role;
  final List<Grant> grants;
  String get roleText => roleNames[role] ?? role;

  /// 소유자가 아니고, 소유자이거나 대상이 가족일 때만 권한을 바꿀 수 있다.
  bool editableBy(Me me) => role != 'owner' && (me.owner || role == 'family');
}

class AuditEvent {
  const AuditEvent(this.event, this.detail, this.time, this.actor);
  factory AuditEvent.fromJson(Map<String, dynamic> json) => AuditEvent(
    json['event'],
    json['detail'] ?? '',
    (json['time'] as num).toInt(),
    json['actor'],
  );
  final String event, detail;
  final int time;
  final String? actor;

  String get label =>
      const {
        'camera.created': '카메라 등록',
        'camera.approved': '기기 연결 승인',
        'camera.deleted': '카메라 해제',
        'camera.stopped': '촬영 중지',
        'camera.viewed': '카메라 시청',
        'member.invited': '가족 초대',
        'member.joined': '초대 수락',
        'member.permissions': '접근 권한 변경',
        'member.removed': '가족 접근 해제',
        'camera.ai': 'AI 감지 설정',
      }[event] ??
      '변경';
}

/// "방금 전", "34분 전"처럼 지난 시간을 말한다.
String ago(int time, [DateTime? now]) {
  final passed = (now ?? DateTime.now()).difference(
    DateTime.fromMillisecondsSinceEpoch(time),
  );
  if (passed.inMinutes < 1) return '방금 전';
  if (passed.inHours < 1) return '${passed.inMinutes}분 전';
  if (passed.inDays < 1) return '${passed.inHours}시간 전';
  return '${passed.inDays}일 전';
}

/// 기록 화면의 시각: 오늘이면 `15:11`, 아니면 `10월 12일 15:11`.
String clock(int time, [DateTime? now]) {
  final at = DateTime.fromMillisecondsSinceEpoch(time);
  final today = now ?? DateTime.now();
  final hm =
      '${at.hour.toString().padLeft(2, '0')}:${at.minute.toString().padLeft(2, '0')}';
  final sameDay =
      at.year == today.year && at.month == today.month && at.day == today.day;
  return sameDay ? hm : '${at.month}월 ${at.day}일 $hm';
}

/// 이름의 첫 글자(이모지처럼 두 단위로 된 글자도 온전하게).
String initial(String name) =>
    name.isEmpty ? '?' : String.fromCharCodes(name.runes.take(1));

/// AI 알림 종류의 이름. 서버(AI.md)와 같은 말을 쓴다.
const alertLabels = {
  'fall': '낙상 의심',
  'no-motion': '장시간 움직임 없음',
  'distress-sound': '비명·도움 요청 소리',
  'impact-sound': '충격·파손 소리',
  'night': '야간 이상 활동',
  'pet-restless': '반려동물 불안 행동',
  'pet-barking': '반려동물 지속 짖음·울음',
  'pet-inactive': '반려동물 장시간 무반응',
  'test': '감지 시험',
};
String alertLabel(String kind) => alertLabels[kind] ?? 'AI 알림';

/// 기기 AI가 감지해 서버가 가족에게 보낸 알림 한 건.
class SafetyAlert {
  const SafetyAlert({
    required this.id,
    required this.cameraId,
    required this.cameraName,
    required this.kind,
    required this.level,
    required this.confidence,
    required this.detail,
    required this.time,
    this.summary,
    this.ackName,
    this.ackAt,
  });
  factory SafetyAlert.fromJson(Map<String, dynamic> json) => SafetyAlert(
    id: (json['id'] as num).toInt(),
    cameraId: json['cameraId'] ?? '',
    cameraName: json['cameraName'] ?? '',
    kind: json['kind'] ?? '',
    level: json['level'] ?? 'warning',
    confidence: (json['confidence'] as num?)?.toDouble() ?? 0,
    detail: json['detail'] ?? '',
    time: (json['time'] as num?)?.toInt() ?? 0,
    summary: json['summary'] as String?,
    ackName: json['ackName'] as String?,
    ackAt: (json['ackAt'] as num?)?.toInt(),
  );
  final int id, time;
  final String cameraId, cameraName, kind, level, detail;
  final double confidence;

  /// 생성형 AI가 사진 한 장을 보고 붙인 한 줄 설명. 없을 수 있다.
  final String? summary;
  final String? ackName;
  final int? ackAt;

  String get label => alertLabel(kind);
  bool get critical => level == 'critical';
  bool get acknowledged => ackAt != null;

  /// 알림 아래 줄에 보일 설명: 생성형 설명이 있으면 그것, 없으면 기기 AI가 적은 근거.
  String get explanation => (summary?.isNotEmpty ?? false) ? summary! : detail;
  String get confidenceText => '확신도 ${(confidence * 100).round()}%';
}
