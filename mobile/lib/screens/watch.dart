import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:wakelock_plus/wakelock_plus.dart';

import '../api.dart';
import '../models.dart';
import '../rtc.dart';
import '../store.dart';
import '../ui/theme.dart';
import '../ui/widgets.dart';
import 'alerts.dart';

/// 카메라 한 대: 실시간 보기와 기기 상태·접근 범위·기기 관리.
class WatchPage extends StatefulWidget {
  const WatchPage({
    super.key,
    required this.api,
    required this.store,
    required this.cameraId,
    required this.colorIndex,
  });
  final Api api;
  final HomeStore store;
  final String cameraId;
  final int colorIndex;
  @override
  State<WatchPage> createState() => _WatchPageState();
}

class _WatchPageState extends State<WatchPage> {
  late final link = RtcLink(widget.api);

  /// 시청을 시작할 때 처음 만든다. 그 전에는 기기의 영상 장치를 건드리지 않는다.
  RTCVideoRenderer? renderer;
  late Camera? camera = widget.store.camera(widget.cameraId);
  bool gone = false;
  bool asking = false;
  String state = '';
  int tab = 0;

  @override
  void initState() {
    super.initState();
    link.onStream = (stream) => unawaited(_attach(stream));
    link.onStillWatching = (seconds) => unawaited(_askContinue(seconds));
    link.onState = (value) {
      // 답을 기다리는 동안 시청이 끝났으면 물음을 닫는다.
      if (asking && !link.running && mounted) Navigator.of(context).pop();
      // 보는 동안에는 화면이 꺼지지 않게 한다.
      unawaited(WakelockPlus.toggle(enable: link.running));
      if (mounted) setState(() => state = value);
    };
    widget.store.addListener(_sync);
  }

  void _sync() {
    final next = widget.store.camera(widget.cameraId);
    if (next == null && widget.store.loaded && widget.store.error.isEmpty) {
      // 목록에서 사라졌다: 카메라가 해제됐거나 접근 권한이 없어졌다.
      if (!gone) unawaited(link.stop());
      gone = true;
      state = '카메라 접근이 해제됐어요.';
    } else if (next != null) {
      camera = next;
      gone = false;
    }
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    widget.store.removeListener(_sync);
    link.onStream = null;
    link.onStillWatching = null;
    link.onState = null;
    unawaited(link.stop());
    unawaited(WakelockPlus.disable());
    renderer?.dispose();
    super.dispose();
  }

  /// 받은 영상을 표시기에 붙인다. 스트림 이름으로만 붙이면 영상 라이브러리가 그 스트림을
  /// 등록하기 전에 불려 '실시간'인데 화면이 비는 일이 생겨서, 영상 트랙을 직접 지정한다.
  Future<void> _attach(MediaStream? stream) async {
    try {
      await renderer?.setSrcObject(
        stream: stream,
        trackId: stream == null ? null : link.videoTrackId,
      );
    } catch (_) {
      // 화면을 닫는 중이면 표시기가 이미 정리돼 있다.
    }
    if (mounted) setState(() {});
  }

  Future<void> start() async {
    try {
      if (renderer == null) {
        final created = RTCVideoRenderer();
        await created.initialize();
        created.onResize = () {
          if (mounted) setState(() {});
        };
        renderer = created;
      }
      await link.watch(widget.cameraId);
    } catch (e) {
      if (mounted) notice(context, e);
    }
  }

  /// 오래 켜 둔 시청에 계속 볼지 묻는다. 답이 없으면 서버가 시청을 끝낸다.
  Future<void> _askContinue(int seconds) async {
    if (asking || !mounted) return;
    asking = true;
    final keep = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('계속 볼까요?'),
        content: Text('답이 없으면 $seconds초 뒤에 시청을 끝내요.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('시청 종료'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('계속 보기'),
          ),
        ],
      ),
    );
    asking = false;
    if (!mounted || keep == null) return;
    if (keep) {
      link.keepWatching();
    } else {
      await stop();
    }
  }

  Future<void> stop() async {
    await link.stop();
    await WakelockPlus.disable();
    if (mounted) setState(() => state = '시청을 종료했어요.');
  }

  Future<void> stopCapture(Camera c) async {
    final yes = await confirm(
      context,
      title: '촬영을 중지할까요?',
      body: '멈추면 카메라 기기에서 직접 다시 시작해야 해요.',
      action: '촬영 중지',
    );
    if (!yes) return;
    try {
      await widget.store.stopCapture(c);
      await link.stop();
      await WakelockPlus.disable();
      if (mounted) setState(() => state = '촬영을 중지했어요.');
    } catch (e) {
      if (mounted) notice(context, e);
    }
  }

  Future<void> rename(Camera c) async {
    final name = await showDialog<String>(
      context: context,
      builder: (_) => NameDialog(
        title: '이름 바꾸기',
        label: '카메라 이름',
        initial: c.name,
        action: '저장',
      ),
    );
    if (name == null || name.trim().isEmpty) return;
    try {
      await widget.store.rename(c, name);
    } catch (e) {
      if (mounted) notice(context, e);
    }
  }

  Future<void> relink(Camera c) async {
    try {
      final url = await widget.store.newPairingLink(c);
      if (!mounted) return;
      await showLink(
        context,
        title: '새 연결 링크',
        body: c.isPhone
            ? '카메라로 쓸 폰의 모아캠에서 「이 폰을 카메라로」에 붙여 넣어 주세요. 10분 동안 한 번 쓸 수 있어요.'
            : '카메라로 쓸 PC에서 열어 주세요. 10분 동안 한 번 쓸 수 있어요.',
        link: url,
      );
    } catch (e) {
      if (mounted) notice(context, e);
    }
  }

  Future<void> remove(Camera c) async {
    final yes = await confirm(
      context,
      title: '${c.name} 연결을 해제할까요?',
      body: '촬영과 시청 연결, 가족 접근 권한이 함께 해제돼요.',
      action: '연결 해제',
    );
    if (!yes) return;
    try {
      // 목록에서 사라지는 것을 접근 해제로 알리지 않게 먼저 듣기를 멈춘다.
      widget.store.removeListener(_sync);
      await link.stop();
      await widget.store.remove(c);
      if (mounted) Navigator.pop(context);
    } catch (e) {
      widget.store.addListener(_sync);
      if (mounted) notice(context, e);
    }
  }

  bool get _hasVideo =>
      link.running &&
      (renderer?.srcObject?.getVideoTracks().isNotEmpty ?? false);

  Widget _stage(BuildContext context, Camera c, Color color) {
    if (_hasVideo) {
      final r = renderer!;
      final aspect = r.videoWidth > 0 && r.videoHeight > 0
          ? r.videoWidth / r.videoHeight
          : 16 / 9;
      final width = MediaQuery.sizeOf(context).width;
      final tall = aspect < 1;
      // 세로 영상은 높이를 정해 가운데 놓고, 옆 빈 곳은 검정이 아니라 무대 색으로 둔다.
      final height = tall ? 420.0 : width / aspect;
      return Container(
        color: MoaColors.stage,
        height: height,
        alignment: Alignment.center,
        padding: EdgeInsets.symmetric(vertical: tall ? 8 : 0),
        child: AspectRatio(
          aspectRatio: aspect,
          child: ClipRRect(
            borderRadius: BorderRadius.circular(tall ? 8 : 0),
            child: Stack(
              fit: StackFit.expand,
              children: [
                RTCVideoView(
                  r,
                  objectFit: RTCVideoViewObjectFit.RTCVideoViewObjectFitContain,
                ),
                const Positioned(left: 10, top: 10, child: LiveBadge()),
              ],
            ),
          ),
        ),
      );
    }
    final canStart = !link.running && c.live && c.permissions.canWatch;
    return Padding(
      padding: const EdgeInsets.fromLTRB(MoaShape.edge, 4, MoaShape.edge, 0),
      child: Plate(
        name: c.name,
        color: c.live ? color : MoaColors.off,
        faint: !c.live,
        height: 196,
        live: c.live,
        viewers: c.live ? c.viewers : null,
        caption: c.live ? null : c.stateText,
        onTap: canStart ? start : null,
        semanticLabel: canStart ? '${c.name} 시청 시작' : c.name,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final c = camera;
    if (c == null) {
      return Scaffold(
        appBar: AppBar(title: const Text('실시간 보기')),
        body: Padding(
          padding: const EdgeInsets.all(MoaShape.edge),
          child: Text(state.isEmpty ? '카메라를 찾을 수 없어요.' : state),
        ),
      );
    }
    final color = MoaColors.camera(widget.colorIndex);
    final manages = widget.store.me?.manages ?? false;
    final watching = link.running;
    final canStart = !gone && c.live && c.permissions.canWatch;
    final tabs = ['기기 상태', '내 접근 범위', if (manages && !gone) '기기 관리'];
    if (tab >= tabs.length) tab = 0;
    final power = [
      c.status.powerText,
      if (c.status.battery != null) '${c.status.battery}%',
    ].join(' · ');
    return Scaffold(
      appBar: AppBar(title: const Text('실시간 보기')),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.only(bottom: 28),
          children: [
            _stage(context, c, color),
            Padding(
              padding: const EdgeInsets.fromLTRB(
                MoaShape.edge,
                12,
                MoaShape.edge,
                12,
              ),
              child: Row(
                children: [
                  Tile(
                    c.name,
                    color: c.live ? color : MoaColors.off,
                    faint: !c.live,
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          c.name,
                          style: text.titleLarge,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                        Text(
                          [
                            c.kindText,
                            if (watching && state.isNotEmpty) state,
                          ].join(' · '),
                          style: text.bodySmall,
                        ),
                      ],
                    ),
                  ),
                  if (c.live) Viewers(c.viewers),
                ],
              ),
            ),
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: MoaShape.edge),
              child: Row(
                children: [
                  Expanded(
                    child: watching
                        ? OutlinedButton(
                            onPressed: stop,
                            child: const Text('시청 종료'),
                          )
                        : FilledButton(
                            onPressed: canStart ? start : null,
                            child: Text(
                              c.permissions.video || !c.permissions.audio
                                  ? '시청 시작'
                                  : '소리 듣기',
                            ),
                          ),
                  ),
                  if (c.permissions.control && !gone) ...[
                    const SizedBox(width: 10),
                    Expanded(
                      child: OutlinedButton(
                        style: stopOutlined(),
                        onPressed: c.online ? () => stopCapture(c) : null,
                        child: const Text('촬영 중지'),
                      ),
                    ),
                  ],
                ],
              ),
            ),
            if (!watching && (state.isNotEmpty || !c.live))
              Padding(
                padding: const EdgeInsets.fromLTRB(
                  MoaShape.edge,
                  10,
                  MoaShape.edge,
                  0,
                ),
                child: Text(
                  state.isNotEmpty
                      ? state
                      : c.online
                      ? '카메라 기기에서 촬영을 시작하면 볼 수 있어요.'
                      : '카메라가 연결되면 볼 수 있어요.',
                  style: text.bodySmall,
                ),
              ),
            const SizedBox(height: 8),
            TabLine(
              tabs: tabs,
              index: tab,
              onChanged: (i) => setState(() => tab = i),
            ),
            if (tab == 0) ...[
              Lined(
                children: c.online
                    ? [
                        const KV('연결', '연결됨'),
                        KV('전원', power),
                        KV(c.displayLabel, c.status.displayText),
                        KV('마이크', c.status.microphoneText),
                      ]
                    // 끊긴 카메라의 지난 전원·화면 상태를 지금처럼 보여 주지 않는다.
                    : [KV('연결', c.connectionText())],
              ),
              if (!c.isPhone && c.online)
                Padding(
                  padding: const EdgeInsets.fromLTRB(
                    MoaShape.edge,
                    8,
                    MoaShape.edge,
                    0,
                  ),
                  child: Text(
                    '탭 상태는 PC 모니터 전원 상태와 달라요.',
                    style: text.bodySmall,
                  ),
                ),
            ] else if (tab == 1)
              Lined(
                children: [
                  KV('영상 보기', c.permissions.video ? '허용' : '제한'),
                  KV('소리 듣기', c.permissions.audio ? '허용' : '제한'),
                  KV('촬영 중지', c.permissions.control ? '허용' : '제한'),
                ],
              )
            else ...[
              Lined(
                children: [
                  ItemRow(
                    title: '이름 바꾸기',
                    trailing: const Icon(
                      Icons.chevron_right,
                      color: MoaColors.faint,
                    ),
                    onTap: () => rename(c),
                  ),
                  ItemRow(
                    title: '새 연결 링크 만들기',
                    subtitle: '다른 기기로 이 카메라를 다시 연결해요.',
                    trailing: const Icon(
                      Icons.chevron_right,
                      color: MoaColors.faint,
                    ),
                    onTap: () => relink(c),
                  ),
                ],
              ),
              const RowLine(),
              AiSettingsPanel(
                key: ValueKey('ai-${c.id}'),
                store: widget.store,
                camera: c,
              ),
              const RowLine(),
              Align(
                alignment: Alignment.centerLeft,
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 8),
                  child: TextButton(
                    style: dangerText(),
                    onPressed: () => remove(c),
                    child: const Text('카메라 연결 해제'),
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
