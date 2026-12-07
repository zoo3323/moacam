import 'package:flutter/material.dart';

import '../api.dart';
import '../models.dart';
import '../store.dart';
import '../ui/theme.dart';
import '../ui/widgets.dart';

/// 등급 색: 긴급은 라이브 빨강, 주의는 노랑, 시험은 선.
Color alertColor(SafetyAlert alert) => alert.critical
    ? MoaColors.red
    : alert.level == 'warning'
    ? MoaColors.yellow
    : MoaColors.lineStrong;

/// 기기 AI가 감지한 일. 그 카메라를 볼 수 있는 가족 모두가 본다.
class AlertsTab extends StatefulWidget {
  const AlertsTab({super.key, required this.store});
  final HomeStore store;
  @override
  State<AlertsTab> createState() => _AlertsTabState();
}

class _AlertsTabState extends State<AlertsTab> {
  @override
  void initState() {
    super.initState();
    widget.store.loadAlerts();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: widget.store,
    builder: (context, _) => _list(context),
  );

  Widget _list(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final store = widget.store;
    final alerts = store.alerts;
    final open = store.unacknowledged;
    return RefreshIndicator(
      color: MoaColors.ink,
      backgroundColor: MoaColors.paper,
      onRefresh: store.loadAlerts,
      child: ListView(
        padding: const EdgeInsets.only(top: 6, bottom: 28),
        children: [
          SectionTitle('AI 알림', count: open == 0 ? null : open),
          Padding(
            padding: const EdgeInsets.fromLTRB(
              MoaShape.edge,
              0,
              MoaShape.edge,
              10,
            ),
            child: Text(
              '카메라 기기 안의 AI가 낙상·장시간 무동작·야간 배회·반려동물 이상행동을 감지하면 바로 알려요. 영상은 저장하지 않아요.',
              style: text.bodySmall,
            ),
          ),
          if (alerts.isEmpty)
            Padding(
              padding: const EdgeInsets.all(MoaShape.edge),
              child: Text(
                '아직 알림이 없어요. 카메라 기기의 ‘감지 시험’으로 알림이 오는지 확인할 수 있어요.',
                style: text.bodyMedium,
              ),
            ),
          Lined(
            children: [
              for (final a in alerts) AlertRow(alert: a, store: store),
            ],
          ),
        ],
      ),
    );
  }
}

class AlertRow extends StatelessWidget {
  const AlertRow({super.key, required this.alert, required this.store});
  final SafetyAlert alert;
  final HomeStore store;
  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Padding(
      padding: const EdgeInsets.fromLTRB(MoaShape.edge, 12, MoaShape.edge, 12),
      child: IntrinsicHeight(
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Container(width: 5, color: alertColor(alert)),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      if (alert.critical && !alert.acknowledged) ...[
                        Text(
                          '긴급',
                          style: text.labelMedium?.copyWith(
                            color: MoaColors.redInk,
                          ),
                        ),
                        const SizedBox(width: 6),
                      ],
                      Expanded(
                        child: Text(
                          '${alert.label} · ${alert.cameraName}',
                          style: text.titleSmall,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      Text(clock(alert.time), style: text.bodySmall),
                    ],
                  ),
                  const SizedBox(height: 2),
                  Text(alert.explanation, style: text.bodyMedium),
                  if (alert.summary != null && alert.summary!.isNotEmpty)
                    Text('기기 AI 근거 · ${alert.detail}', style: text.bodySmall),
                  Text(alert.confidenceText, style: text.bodySmall),
                  const SizedBox(height: 6),
                  if (alert.acknowledged)
                    Text(
                      '${alert.ackName ?? '가족'}님이 ${clock(alert.ackAt!)}에 확인했어요',
                      style: text.labelMedium?.copyWith(color: MoaColors.sub),
                    )
                  else
                    Align(
                      alignment: Alignment.centerLeft,
                      child: OutlinedButton(
                        style: OutlinedButton.styleFrom(
                          minimumSize: const Size(0, 38),
                        ),
                        onPressed: () async {
                          try {
                            await store.acknowledge(alert);
                          } catch (e) {
                            if (context.mounted) notice(context, errorText(e));
                          }
                        },
                        child: const Text('확인했어요'),
                      ),
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// 앱 위쪽에 띄우는 새 알림 띠.
class AlertBanner extends StatelessWidget {
  const AlertBanner({
    super.key,
    required this.alert,
    required this.onOpen,
    required this.onClose,
  });
  final SafetyAlert alert;
  final VoidCallback onOpen, onClose;
  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final critical = alert.critical;
    final ink = critical ? Colors.white : MoaColors.ink;
    return Material(
      color: critical ? MoaColors.red : MoaColors.yellow,
      child: InkWell(
        onTap: onOpen,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(MoaShape.edge, 10, 6, 10),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      '${critical ? '긴급 · ' : ''}${alert.label} · ${alert.cameraName}',
                      style: text.titleSmall?.copyWith(color: ink),
                    ),
                    Text(
                      alert.explanation,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: text.bodySmall?.copyWith(color: ink),
                    ),
                  ],
                ),
              ),
              IconButton(
                tooltip: '닫기',
                onPressed: onClose,
                icon: Icon(Icons.close, color: ink),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// 카메라별 AI 감지 설정(관리자). 바꾸면 켜져 있는 카메라 기기에 바로 전해진다.
class AiSettingsPanel extends StatefulWidget {
  const AiSettingsPanel({super.key, required this.store, required this.camera});
  final HomeStore store;
  final Camera camera;
  @override
  State<AiSettingsPanel> createState() => _AiSettingsPanelState();
}

class _AiSettingsPanelState extends State<AiSettingsPanel> {
  late AiSettings ai = widget.camera.ai;
  bool saving = false;

  Future<void> save(AiSettings next) async {
    final before = ai;
    setState(() {
      ai = next;
      saving = true;
    });
    try {
      await widget.store.saveAi(widget.camera, next);
    } catch (e) {
      if (mounted) {
        setState(() => ai = before);
        notice(context, errorText(e));
      }
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    const pad = EdgeInsets.symmetric(horizontal: MoaShape.edge);
    final on = ai.enabled && !saving;
    Widget toggle(
      String title,
      String sub,
      bool value,
      AiSettings Function(bool) next, {
      bool master = false,
    }) => SwitchListTile(
      contentPadding: pad,
      title: Text(title),
      subtitle: Text(sub),
      value: value,
      onChanged: (master ? !saving : on) ? (v) => save(next(v)) : null,
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(
            MoaShape.edge,
            14,
            MoaShape.edge,
            4,
          ),
          child: Text('AI 안전 감지', style: display(20, height: 1.1)),
        ),
        Padding(
          padding: pad,
          child: Text(
            '감지는 카메라 기기 안에서 돌고 영상은 밖으로 나가지 않아요.',
            style: text.bodySmall,
          ),
        ),
        Lined(
          children: [
            toggle(
              'AI 감지 사용',
              '이 카메라의 모든 AI 감지',
              ai.enabled,
              (v) => ai.copyWith(enabled: v),
              master: true,
            ),
            toggle(
              '낙상 의심',
              '급히 넘어진 뒤 3초 넘게 누워 있으면',
              ai.fall,
              (v) => ai.copyWith(fall: v),
            ),
            toggle(
              '장시간 움직임 없음',
              '${ai.inactivityMin}분 동안 화면에 움직임이 없으면(야간 제외)',
              ai.inactivity,
              (v) => ai.copyWith(inactivity: v),
            ),
            ListTile(
              contentPadding: pad,
              enabled: on && ai.inactivity,
              title: const Text('움직임 없음 기준'),
              trailing: DropdownButton<int>(
                value: const [10, 30, 60, 120, 240].contains(ai.inactivityMin)
                    ? ai.inactivityMin
                    : null,
                hint: Text('${ai.inactivityMin}분'),
                onChanged: on && ai.inactivity
                    ? (v) => save(ai.copyWith(inactivityMin: v))
                    : null,
                items: [
                  for (final m in const [10, 30, 60, 120, 240])
                    DropdownMenuItem(
                      value: m,
                      child: Text(m < 60 ? '$m분' : '${m ~/ 60}시간'),
                    ),
                ],
              ),
            ),
            toggle(
              '야간 이상 활동',
              '${ai.nightStart}시~${ai.nightEnd}시 사이 오래 움직이면(배회 의심)',
              ai.night,
              (v) => ai.copyWith(night: v),
            ),
            ListTile(
              contentPadding: pad,
              enabled: on && ai.night,
              title: const Text('야간 시간대'),
              trailing: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  DropdownButton<int>(
                    value: ai.nightStart,
                    onChanged: on && ai.night
                        ? (v) => save(ai.copyWith(nightStart: v))
                        : null,
                    items: [
                      for (var h = 0; h < 24; h++)
                        DropdownMenuItem(value: h, child: Text('$h시')),
                    ],
                  ),
                  const Text(' ~ '),
                  DropdownButton<int>(
                    value: ai.nightEnd,
                    onChanged: on && ai.night
                        ? (v) => save(ai.copyWith(nightEnd: v))
                        : null,
                    items: [
                      for (var h = 0; h < 24; h++)
                        DropdownMenuItem(value: h, child: Text('$h시')),
                    ],
                  ),
                ],
              ),
            ),
            toggle(
              '반려동물 이상행동',
              '오래 서성이거나 너무 오래 움직이지 않으면',
              ai.pet,
              (v) => ai.copyWith(pet: v),
            ),
            toggle(
              '생성형 AI 상황 설명',
              '알림 때 사진 한 장으로 한 줄 설명(사진은 저장 안 함)',
              ai.describe,
              (v) => ai.copyWith(describe: v),
            ),
          ],
        ),
      ],
    );
  }
}
