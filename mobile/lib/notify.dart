import 'package:flutter/material.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';

import 'models.dart';

/// AI 안전 알림을 기기 알림으로 띄운다. 낙상·무동작처럼 급한 것은 높은 중요도 채널로 보낸다.
class AlertNotifier {
  AlertNotifier._();
  static final instance = AlertNotifier._();
  final _plugin = FlutterLocalNotificationsPlugin();
  bool _ready = false;

  static const _critical = AndroidNotificationDetails(
    'moacam_alert_critical',
    '긴급 AI 안전 알림',
    channelDescription: '낙상 의심, 장시간 움직임 없음처럼 바로 확인해야 하는 알림',
    importance: Importance.max,
    priority: Priority.max,
    category: AndroidNotificationCategory.alarm,
    color: Color(0xFFE8112D),
    ticker: '모아캠 긴급 알림',
  );
  static const _warning = AndroidNotificationDetails(
    'moacam_alert',
    'AI 안전 알림',
    channelDescription: '야간 이상 활동, 반려동물 이상행동 알림',
    importance: Importance.high,
    priority: Priority.high,
    color: Color(0xFFFFD60A),
  );

  Future<void> init() async {
    try {
      await _plugin.initialize(
        settings: const InitializationSettings(
          android: AndroidInitializationSettings('@mipmap/ic_launcher'),
        ),
      );
      await _plugin
          .resolvePlatformSpecificImplementation<
            AndroidFlutterLocalNotificationsPlugin
          >()
          ?.requestNotificationsPermission();
      _ready = true;
    } catch (_) {
      // 알림을 못 띄워도 앱 안의 띠와 목록으로 보인다.
    }
  }

  Future<void> show(SafetyAlert alert) async {
    if (!_ready) return;
    try {
      await _plugin.show(
        id: alert.id,
        title:
            '${alert.critical ? '긴급 · ' : ''}${alert.label} · ${alert.cameraName}',
        body: alert.explanation.isEmpty ? '모아캠에서 확인해 주세요.' : alert.explanation,
        notificationDetails: NotificationDetails(
          android: alert.critical ? _critical : _warning,
        ),
      );
    } catch (_) {}
  }
}
