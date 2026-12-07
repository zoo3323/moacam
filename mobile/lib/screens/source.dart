import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:wakelock_plus/wakelock_plus.dart';

import '../ai/guard.dart';
import '../api.dart';
import '../models.dart';
import '../rtc.dart';
import '../store.dart';
import '../ui/theme.dart';
import '../ui/widgets.dart';

/// 이 폰을 카메라로 쓰는 화면. 사람이 직접 시작해야 촬영한다.
class SourcePage extends StatefulWidget {
  const SourcePage({
    super.key,
    required this.api,
    required this.store,
    this.preview,
  });
  final Api api;
  final HomeStore store;

  /// 화면 그림 뽑기용. 주면 실제 카메라 없이 촬영 중인 모습으로 그린다.
  @visibleForTesting
  final SourcePreview? preview;
  @override
  State<SourcePage> createState() => _SourcePageState();
}

/// 화면 그림 뽑기에서 쓰는 '촬영 중' 모습.
@visibleForTesting
class SourcePreview {
  const SourcePreview({
    required this.name,
    this.cameraId,
    this.image,
    this.viewers = 1,
    this.seesPerson = true,
    this.seesPet = false,
    this.lastKind,
    this.lastAt,
  });
  final String name;
  final String? cameraId;
  final ImageProvider? image;
  final int viewers;
  final bool seesPerson, seesPet;
  final String? lastKind;
  final DateTime? lastAt;
}

class _SourcePageState extends State<SourcePage> {
  bool get _running => widget.preview != null || link.running;
  late final link = RtcLink(widget.api);
  late final guard = SafetyGuard(
    track: () {
      final tracks = link.stream?.getVideoTracks();
      return tracks == null || tracks.isEmpty ? null : tracks.first;
    },
    send: link.send,
  );

  /// 촬영을 시작할 때 처음 만든다.
  RTCVideoRenderer? renderer;
  final name = TextEditingController(text: '거실 폰'),
      pairing = TextEditingController();
  bool busy = false,
      microphone = false,
      front = false,
      keepScreen = false,
      dim = false,
      registered = false,
      showPairing = false;
  String? cameraId;
  String state = '';

  @override
  void initState() {
    super.initState();
    final p = widget.preview;
    if (p != null) {
      registered = true;
      name.text = p.name;
      cameraId = p.cameraId;
    }
    link.onStream = (stream) {
      renderer?.srcObject = stream;
      if (mounted) setState(() {});
    };
    guard.onChange = () {
      if (mounted) setState(() {});
    };
    link.onAi = (ai) => guard.settings = ai;
    link.onChange = () {
      if (!link.running && guard.running) unawaited(guard.stop());
      if (!link.running && keepScreen) {
        keepScreen = false;
        unawaited(WakelockPlus.disable());
      }
      if (mounted) setState(() {});
    };
    link.onState = (value) {
      if (mounted) setState(() => state = value);
    };
    loadRegistered();
    // 시작 전에도 이 폰의 전원·화면 상태는 알 수 있다.
    unawaited(link.readPower());
  }

  /// 이미 카메라로 등록한 폰이면 등록된 이름을 보여 준다.
  Future<void> loadRegistered() async {
    try {
      final saved = await widget.api.storage.read(key: 'device');
      if (saved == null) return;
      final device = await widget.api.call(
        '/device/me',
        device: jsonDecode(saved)['credential'],
      );
      if (!mounted) return;
      setState(() {
        registered = true;
        cameraId = device['id'];
        name.text = device['name'];
      });
    } catch (_) {
      // 등록이 해제된 폰이면 시작할 때 새로 등록한다.
    }
  }

  Future<void> confirmLeave() async {
    final yes = await confirm(
      context,
      title: '촬영을 중지하고 나갈까요?',
      body: '이 화면을 나가면 촬영과 시청 연결이 끝나요. 계속 찍으려면 홈 버튼으로 나가 주세요.',
      action: '중지하고 나가기',
      cancel: '계속 촬영',
    );
    if (!yes) return;
    await link.stop();
    await WakelockPlus.disable();
    if (mounted) Navigator.pop(context);
  }

  @override
  void dispose() {
    name.dispose();
    pairing.dispose();
    link.onStream = null;
    link.onChange = null;
    link.onState = null;
    guard.onChange = null;
    unawaited(guard.dispose());
    unawaited(link.stop());
    WakelockPlus.disable();
    renderer?.dispose();
    super.dispose();
  }

  Future<void> start() async {
    setState(() => busy = true);
    try {
      var saved = await widget.api.storage.read(key: 'device');
      String credential;
      if (saved != null && pairing.text.trim().isEmpty) {
        credential = jsonDecode(saved)['credential'];
        try {
          await widget.api.call('/device/me', device: credential);
        } catch (_) {
          await widget.api.storage.delete(key: 'device');
          saved = null;
        }
      }
      if (saved == null || pairing.text.trim().isNotEmpty) {
        String token;
        if (pairing.text.trim().isEmpty) {
          final created = await widget.api.call(
            '/cameras',
            method: 'POST',
            body: {'name': name.text.trim(), 'kind': 'android'},
          );
          token = created['token'];
        } else {
          token = tokenFrom(pairing.text, 'pair');
        }
        final claim = await widget.api.call(
          '/device/claim',
          method: 'POST',
          body: {'token': token},
        );
        await widget.api.call(
          '/pairings/${claim['pairingId']}/approve',
          method: 'POST',
          body: {},
        );
        final active = await widget.api.call(
          '/device/activate',
          method: 'POST',
          body: {},
          claim: claim['claim'],
        );
        credential = active['credential'];
        await widget.api.storage.write(
          key: 'device',
          value: jsonEncode(active),
        );
        pairing.clear();
        final device = await widget.api.call('/device/me', device: credential);
        if (mounted) {
          setState(() {
            registered = true;
            showPairing = false;
            cameraId = device['id'];
            name.text = device['name'];
          });
        }
        unawaited(widget.store.refresh());
      } else {
        credential = jsonDecode(saved)['credential'];
      }
      if (renderer == null) {
        final created = RTCVideoRenderer();
        await created.initialize();
        renderer = created;
      }
      await link.startCamera(credential, microphone: microphone, front: front);
      guard.settings = link.ai;
      await guard.start();
    } catch (e) {
      if (mounted) notice(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> stop() async {
    await guard.stop();
    await link.stop();
    await WakelockPlus.disable();
    if (!mounted) return;
    setState(() {
      state = '촬영을 중지했어요.';
      keepScreen = false;
    });
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !_running,
    onPopInvokedWithResult: (didPop, _) {
      if (!didPop) confirmLeave();
    },
    child: dim && _running ? _dimmed() : _page(context),
  );

  /// 촬영 중인 폰을 눈에 띄지 않게 두려는 화면. 이 화면만 일부러 어둡다.
  Widget _dimmed() => Scaffold(
    backgroundColor: Colors.black,
    body: SafeArea(
      child: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const Text('모아캠 촬영 중', style: TextStyle(color: Colors.white70)),
            const SizedBox(height: 8),
            const Text(
              '화면을 어둡게 표시하고 있어요.\n실제 화면 잠금은 전원 버튼을 사용해 주세요.',
              textAlign: TextAlign.center,
              style: TextStyle(color: Colors.white54, fontSize: 13),
            ),
            const SizedBox(height: 22),
            OutlinedButton(
              style:
                  OutlinedButton.styleFrom(
                    backgroundColor: Colors.black,
                    foregroundColor: Colors.white70,
                  ).copyWith(
                    side: const WidgetStatePropertyAll(
                      BorderSide(color: Colors.white38),
                    ),
                  ),
              onPressed: () => setState(() => dim = false),
              child: const Text('상태 확인'),
            ),
          ],
        ),
      ),
    ),
  );

  Widget _booth(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final running = _running;
    final shown = widget.preview?.image;
    final cameras = widget.store.cameras;
    final at = cameraId == null
        ? -1
        : cameras.indexWhere((c) => c.id == cameraId);
    // 아직 등록하지 않은 폰은 다음 차례의 카메라 색을 받는다.
    final color = MoaColors.camera(at < 0 ? cameras.length : at);
    final preview =
        shown != null ||
        running && (renderer?.srcObject?.getVideoTracks().isNotEmpty ?? false);
    return Container(
      margin: const EdgeInsets.symmetric(horizontal: MoaShape.edge),
      padding: const EdgeInsets.all(10),
      height: 288,
      decoration: BoxDecoration(
        color: color,
        borderRadius: BorderRadius.circular(MoaShape.plate),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          AspectRatio(
            aspectRatio: 9 / 16,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(7),
              child: preview
                  ? Stack(
                      fit: StackFit.expand,
                      children: [
                        if (shown != null)
                          Image(image: shown, fit: BoxFit.cover)
                        else
                          RTCVideoView(
                            renderer!,
                            mirror: front,
                            objectFit: RTCVideoViewObjectFit
                                .RTCVideoViewObjectFitCover,
                          ),
                        const Positioned(left: 8, top: 8, child: LiveBadge()),
                      ],
                    )
                  : ColoredBox(
                      color: MoaColors.paper.withValues(alpha: 0.55),
                      child: Center(
                        child: Text(
                          '미리보기',
                          style: text.labelMedium?.copyWith(
                            color: MoaColors.sub,
                          ),
                        ),
                      ),
                    ),
            ),
          ),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const SizedBox(height: 4),
                Text(
                  running ? '촬영\n중' : '촬영\n준비',
                  textScaler: TextScaler.noScaling,
                  style: display(40, height: 1.04),
                ),
                const SizedBox(height: 10),
                if (running)
                  Viewers(widget.preview?.viewers ?? link.viewerCount)
                else
                  Text('아직 찍지 않아요', style: text.labelMedium),
                const Spacer(),
                if (registered) ...[
                  Text(
                    name.text,
                    style: text.titleSmall,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                  ),
                  Text(
                    '이 폰의 카메라 이름',
                    style: text.bodySmall?.copyWith(color: MoaColors.ink),
                  ),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }

  /// AI 안전 감지 상태. 감지는 이 폰 안에서만 돌고 영상은 밖으로 보내지 않는다.
  Widget _ai(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final ai = guard.settings;
    final p = widget.preview;
    final on = _running && (p != null || guard.running) && ai.enabled;
    final headline = !_running
        ? '촬영을 시작하면 켜져요'
        : !ai.enabled
        ? '관리자가 꺼 두었어요'
        : '켜짐 · ${ai.activeNames.join('/')}';
    final sight = [
      (p?.seesPerson ?? guard.seesPerson) ? '사람 보임' : '사람 안 보임',
      if (ai.pet)
        (p?.seesPet ?? guard.seesPet) ? '반려동물 보임' : '반려동물 안 보임',
    ].join(' · ');
    final lastKind = p?.lastKind ?? guard.lastAlert?.kind;
    final lastAt = p?.lastAt ?? guard.lastAlertAt;
    return Padding(
      padding: const EdgeInsets.fromLTRB(MoaShape.edge, 14, MoaShape.edge, 0),
      child: Container(
        padding: const EdgeInsets.fromLTRB(14, 12, 10, 12),
        decoration: BoxDecoration(
          border: Border(
            left: BorderSide(
              color: on ? MoaColors.red : MoaColors.lineStrong,
              width: 4,
            ),
          ),
        ),
        child: Row(
          children: [
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('AI 안전 감지', style: display(20, height: 1.1)),
                  const SizedBox(height: 4),
                  Text(
                    headline,
                    style: text.labelMedium?.copyWith(
                      color: on ? MoaColors.ink : MoaColors.sub,
                    ),
                  ),
                  if (on) Text(sight, style: text.bodySmall),
                  if (lastKind != null && lastAt != null)
                    Text(
                      '마지막 알림 · ${alertLabel(lastKind)} ${clock(lastAt.millisecondsSinceEpoch)}',
                      style: text.bodySmall?.copyWith(color: MoaColors.redInk),
                    ),
                  if (guard.error.isNotEmpty)
                    Text(guard.error, style: text.bodySmall),
                  Text(
                    '영상은 이 폰 밖으로 나가지 않아요. 알림이 생길 때만 사진 한 장으로 상황을 설명해요.',
                    style: text.bodySmall,
                  ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            OutlinedButton(
              style: OutlinedButton.styleFrom(minimumSize: const Size(0, 40)),
              onPressed: on
                  ? () async {
                      await guard.test();
                      if (context.mounted) notice(context, '감지 시험 알림을 보냈어요.');
                    }
                  : null,
              child: const Text('감지 시험'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _page(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final running = _running;
    final power = CameraStatus.fromJson(link.power);
    final powerLine = [
      if (power.charging != null) power.powerText,
      if (power.battery != null) '${power.battery}%',
      if (power.display != null) power.displayText,
    ].join(' · ');
    const pad = EdgeInsets.symmetric(horizontal: MoaShape.edge);
    return Scaffold(
      appBar: AppBar(title: const Text('이 폰을 카메라로')),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.only(top: 4, bottom: 28),
          children: [
            _booth(context),
            _ai(context),
            if (state.isNotEmpty && state != '촬영 중')
              Padding(
                padding: pad.copyWith(top: 10),
                child: Text(state, style: text.bodySmall),
              ),
            if (!registered) ...[
              Padding(
                padding: pad.copyWith(top: 16),
                child: TextField(
                  controller: name,
                  enabled: !running,
                  maxLength: 40,
                  decoration: const InputDecoration(
                    labelText: '카메라 이름',
                    counterText: '',
                  ),
                ),
              ),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 8),
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton(
                    style: TextButton.styleFrom(foregroundColor: MoaColors.sub),
                    onPressed: running
                        ? null
                        : () => setState(() => showPairing = !showPairing),
                    child: const Text('이미 만든 연결 링크가 있어요'),
                  ),
                ),
              ),
              if (showPairing)
                Padding(
                  padding: pad.copyWith(bottom: 6),
                  child: TextField(
                    controller: pairing,
                    enabled: !running,
                    decoration: const InputDecoration(labelText: '연결 링크 붙여 넣기'),
                  ),
                ),
            ] else
              const SizedBox(height: 8),
            Lined(
              children: [
                SwitchListTile(
                  contentPadding: pad,
                  title: const Text('앞 카메라 사용'),
                  value: front,
                  onChanged: running
                      ? null
                      : (value) => setState(() => front = value),
                ),
                SwitchListTile(
                  contentPadding: pad,
                  title: const Text('소리 함께 보내기'),
                  subtitle: const Text('소리 듣기 권한이 있는 가족에게만 전달돼요.'),
                  value: microphone,
                  onChanged: running
                      ? null
                      : (value) => setState(() => microphone = value),
                ),
                SwitchListTile(
                  contentPadding: pad,
                  title: const Text('화면 켜짐 유지'),
                  subtitle: const Text('꺼두려면 끈 뒤 전원 버튼으로 잠그세요.'),
                  value: keepScreen,
                  onChanged: !running
                      ? null
                      : (value) async {
                          await WakelockPlus.toggle(enable: value);
                          if (mounted) setState(() => keepScreen = value);
                        },
                ),
              ],
            ),
            Padding(
              padding: pad.copyWith(top: 12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  OutlinedButton(
                    onPressed: running
                        ? () => setState(() => dim = true)
                        : null,
                    child: const Text('화면 어둡게 표시'),
                  ),
                  const SizedBox(height: 10),
                  if (running)
                    FilledButton(
                      style: stopFilled(),
                      onPressed: busy ? null : stop,
                      child: const Text('촬영 중지'),
                    )
                  else
                    FilledButton(
                      onPressed: busy ? null : start,
                      child: Text(busy ? '카메라 준비 중…' : '카메라 시작'),
                    ),
                  const SizedBox(height: 14),
                  if (powerLine.isNotEmpty)
                    Text(
                      powerLine,
                      textAlign: TextAlign.center,
                      style: text.labelMedium,
                    ),
                  Text(
                    '전원을 연결하고 통풍되는 곳에 놓아 주세요.\n앱을 최근 앱 목록에서 종료하면 촬영이 중단될 수 있어요.',
                    textAlign: TextAlign.center,
                    style: text.bodySmall,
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
