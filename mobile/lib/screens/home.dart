import 'package:flutter/material.dart';

import '../api.dart';
import '../models.dart';
import '../notify.dart';
import '../store.dart';
import '../ui/theme.dart';
import '../ui/widgets.dart';
import 'alerts.dart';
import 'family.dart';
import 'records.dart';
import 'settings.dart';
import 'source.dart';
import 'watch.dart';

class HomeShell extends StatefulWidget {
  const HomeShell({
    super.key,
    required this.api,
    required this.onLogout,
    this.store,
  });
  final Api api;
  final VoidCallback onLogout;

  /// 시험에서 미리 채운 상태를 넣는다. 넣으면 주기적으로 새로 읽지 않는다.
  final HomeStore? store;
  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  late final store = widget.store ?? HomeStore(widget.api);
  int tab = 0;
  @override
  void initState() {
    super.initState();
    store.onNewAlert = AlertNotifier.instance.show;
    if (widget.store == null) store.start();
  }

  @override
  void dispose() {
    if (widget.store == null) store.dispose();
    super.dispose();
  }

  Future<void> leave() async {
    await widget.api.logout();
    widget.onLogout();
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: store,
    builder: (context, _) {
      final manages = store.me?.manages ?? false;
      final tabs = <({String label, IconData icon, Widget page})>[
        (
          label: '카메라',
          icon: Icons.videocam_outlined,
          page: CamerasTab(api: widget.api, store: store, onLeave: leave),
        ),
        (
          label: 'AI 알림',
          icon: Icons.health_and_safety_outlined,
          page: AlertsTab(store: store),
        ),
        if (manages)
          (
            label: '가족',
            icon: Icons.group_outlined,
            page: FamilyTab(store: store),
          ),
        if (manages)
          (
            label: '기록',
            icon: Icons.format_list_bulleted,
            page: RecordsTab(store: store),
          ),
        (
          label: '우리 집',
          icon: Icons.home_outlined,
          page: SettingsTab(
            api: widget.api,
            store: store,
            onLeave: leave,
            onDeleted: widget.onLogout,
          ),
        ),
      ];
      if (tab >= tabs.length) tab = 0;
      final wide = MediaQuery.sizeOf(context).width >= 700;
      final alertTab = tabs.indexWhere((t) => t.label == 'AI 알림');
      final bar = _Tabs(
        badges: {if (store.unacknowledged > 0) alertTab: store.unacknowledged},
        labels: [for (final t in tabs) t.label],
        icons: [for (final t in tabs) t.icon],
        index: tab,
        vertical: wide,
        onChanged: (i) => setState(() => tab = i),
      );
      final banner = store.banner;
      final page = Column(
        children: [
          if (banner != null)
            AlertBanner(
              alert: banner,
              onOpen: () {
                store.dismissBanner();
                setState(() => tab = alertTab);
              },
              onClose: store.dismissBanner,
            ),
          Expanded(child: tabs[tab].page),
        ],
      );
      return Scaffold(
        body: SafeArea(
          child: wide
              ? Row(
                  children: [
                    bar,
                    const VerticalDivider(width: 1, color: MoaColors.line),
                    Expanded(child: page),
                  ],
                )
              : page,
        ),
        bottomNavigationBar: wide ? null : bar,
      );
    },
  );
}

/// 아래 탭 막대(넓은 화면에서는 옆에 세로로). 고른 탭은 검정 글자와 노란 줄.
class _Tabs extends StatelessWidget {
  const _Tabs({
    this.badges = const {},
    required this.labels,
    required this.icons,
    required this.index,
    required this.onChanged,
    required this.vertical,
  });

  /// 탭 번호 → 빨간 숫자(아직 확인하지 않은 알림).
  final Map<int, int> badges;
  final List<String> labels;
  final List<IconData> icons;
  final int index;
  final ValueChanged<int> onChanged;
  final bool vertical;
  @override
  Widget build(BuildContext context) {
    Widget item(int i) {
      final on = i == index;
      return Semantics(
        button: true,
        selected: on,
        label: badges[i] == null
            ? labels[i]
            : '${labels[i]}, 확인 안 한 알림 ${badges[i]}건',
        excludeSemantics: true,
        child: InkWell(
          onTap: () => onChanged(i),
          child: Stack(
            alignment: Alignment.center,
            children: [
              if (on)
                Positioned(
                  top: vertical ? null : 0,
                  left: vertical ? 0 : null,
                  child: Container(
                    width: vertical ? 3 : 30,
                    height: vertical ? 30 : 3,
                    color: MoaColors.yellow,
                  ),
                ),
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 9, horizontal: 6),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Badge(
                      isLabelVisible: badges[i] != null,
                      backgroundColor: MoaColors.red,
                      label: Text('${badges[i] ?? ''}'),
                      child: Icon(
                        icons[i],
                        size: 24,
                        color: on ? MoaColors.ink : MoaColors.sub,
                      ),
                    ),
                    const SizedBox(height: 3),
                    Text(
                      labels[i],
                      maxLines: 1,
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: on ? FontWeight.w800 : FontWeight.w600,
                        color: on ? MoaColors.ink : MoaColors.sub,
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

    if (vertical) {
      return SizedBox(
        width: 84,
        child: Column(
          children: [
            const SizedBox(height: 12),
            for (var i = 0; i < labels.length; i++)
              ConstrainedBox(
                constraints: const BoxConstraints(minHeight: 72, minWidth: 84),
                child: item(i),
              ),
          ],
        ),
      );
    }
    return DecoratedBox(
      decoration: const BoxDecoration(
        color: MoaColors.paper,
        border: Border(top: BorderSide(color: MoaColors.line)),
      ),
      child: SafeArea(
        top: false,
        child: ConstrainedBox(
          constraints: const BoxConstraints(minHeight: 64),
          child: IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (var i = 0; i < labels.length; i++)
                  Expanded(child: item(i)),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// 서버에서 아무것도 못 불러왔을 때. 다시 시도하거나 서버 주소를 바꾸러 나갈 수 있다.
class Unreachable extends StatelessWidget {
  const Unreachable({super.key, required this.store, required this.onLeave});
  final HomeStore store;
  final Future<void> Function() onLeave;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(MoaShape.edge, 28, MoaShape.edge, 0),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('연결하지 못했어요', style: display(30)),
        const SizedBox(height: 12),
        ErrorText(store.error),
        const SizedBox(height: 8),
        Text(
          '서버 주소: ${store.api.base}',
          style: Theme.of(context).textTheme.bodySmall,
        ),
        const SizedBox(height: 20),
        FilledButton(onPressed: store.refresh, child: const Text('다시 시도')),
        const SizedBox(height: 10),
        OutlinedButton(
          onPressed: onLeave,
          child: const Text('로그아웃하고 서버 주소 바꾸기'),
        ),
      ],
    ),
  );
}

class CamerasTab extends StatelessWidget {
  const CamerasTab({
    super.key,
    required this.api,
    required this.store,
    required this.onLeave,
  });
  final Api api;
  final HomeStore store;
  final Future<void> Function() onLeave;

  Future<void> _phone(BuildContext context) async {
    await Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => SourcePage(api: api, store: store),
      ),
    );
    await store.refresh();
  }

  Future<void> _pc(BuildContext context) async {
    final name = await showDialog<String>(
      context: context,
      builder: (_) => const NameDialog(
        title: 'PC 카메라 연결',
        label: '카메라 이름',
        initial: '거실 PC',
        action: '링크 만들기',
      ),
    );
    if (name == null || name.trim().isEmpty || !context.mounted) return;
    try {
      final link = await store.addPc(name);
      if (!context.mounted) return;
      await showLink(
        context,
        title: '집 PC에서 열어 주세요',
        body: '링크를 연 뒤 이 앱에서 연결을 승인해 주세요. 링크는 10분 동안 한 번 사용할 수 있어요.',
        link: link,
      );
    } catch (e) {
      if (context.mounted) notice(context, e);
    }
  }

  void _add(BuildContext context) {
    showModalBottomSheet<void>(
      context: context,
      builder: (sheet) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Lined(
            children: [
              ItemRow(
                title: '이 폰을 카메라로',
                subtitle: '이 폰의 카메라로 촬영을 시작해요.',
                trailing: const Icon(Icons.chevron_right),
                onTap: () {
                  Navigator.pop(sheet);
                  _phone(context);
                },
              ),
              ItemRow(
                title: 'PC 연결',
                subtitle: '집 PC·노트북에서 열 연결 링크를 만들어요.',
                trailing: const Icon(Icons.chevron_right),
                onTap: () {
                  Navigator.pop(sheet);
                  _pc(context);
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _open(BuildContext context, Camera camera, int index) {
    Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => WatchPage(
          api: api,
          store: store,
          cameraId: camera.id,
          colorIndex: index,
        ),
      ),
    );
  }

  /// 색 판 아래 한 줄: 기기 종류와 아는 만큼의 전원 상태.
  String _summary(Camera c) => [
    if (c.alerts > 0) 'AI 알림 ${c.alerts}건',
    c.kindText,
    if (c.status.charging != null) c.status.powerText,
    if (c.status.battery != null) '${c.status.battery}%',
  ].join(' · ');

  String _idle(Camera c) =>
      (c.alerts > 0 ? 'AI 알림 ${c.alerts}건 · ' : '') + _idleState(c);
  String _idleState(Camera c) => c.online
      ? '연결됨 · 촬영 중지'
      : c.lastSeen > 0
      ? '연결 안 됨 · ${c.connectionText()}'
      : c.connectionText();

  Widget _request(BuildContext context, Camera c) => ItemRow(
    leading: Tile(c.name, dashed: true),
    title: c.name,
    subtitle: '새 기기의 연결 요청',
    trailing: FilledButton(
      style: FilledButton.styleFrom(minimumSize: const Size(0, 40)),
      onPressed: () async {
        try {
          await store.approve(c);
        } catch (e) {
          if (context.mounted) notice(context, e);
        }
      },
      child: const Text('연결 승인'),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final manages = store.me?.manages ?? false;
    final cameras = store.cameras;
    final live = [
      for (var i = 0; i < cameras.length; i++)
        if (cameras[i].live) i,
    ];
    final rest = [
      for (var i = 0; i < cameras.length; i++)
        if (!cameras[i].live) i,
    ];
    return RefreshIndicator(
      color: MoaColors.ink,
      backgroundColor: MoaColors.paper,
      onRefresh: store.refresh,
      child: ListView(
        padding: const EdgeInsets.only(bottom: 28),
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(MoaShape.edge, 6, 14, 2),
            child: Row(
              children: [
                const Wordmark(),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    store.me?.home.name ?? '',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: text.bodySmall?.copyWith(
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
                if (manages && store.cameras.isNotEmpty)
                  FilledButton.icon(
                    style: FilledButton.styleFrom(
                      minimumSize: const Size(0, 40),
                      padding: const EdgeInsets.fromLTRB(10, 0, 14, 0),
                      textStyle: text.labelMedium?.copyWith(fontSize: 13.5),
                    ),
                    onPressed: () => _add(context),
                    icon: const Icon(Icons.add, size: 19),
                    label: const Text('카메라 추가'),
                  )
                else
                  const SizedBox(height: 48),
              ],
            ),
          ),
          if (!store.loaded)
            store.error.isEmpty
                ? const Padding(
                    padding: EdgeInsets.only(top: 80),
                    child: Center(child: CircularProgressIndicator()),
                  )
                : Unreachable(store: store, onLeave: onLeave)
          else ...[
            if (store.error.isNotEmpty)
              Padding(
                padding: const EdgeInsets.fromLTRB(
                  MoaShape.edge,
                  4,
                  MoaShape.edge,
                  8,
                ),
                child: ErrorText(store.error),
              ),
            if (cameras.isEmpty)
              Padding(
                padding: const EdgeInsets.fromLTRB(
                  MoaShape.edge,
                  36,
                  MoaShape.edge,
                  0,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text('첫 카메라를\n연결해 볼까요?', style: display(34, height: 1.15)),
                    const SizedBox(height: 14),
                    Text(
                      manages
                          ? '집 PC에서 링크를 열거나,\n이 폰을 카메라로 쓸 수 있어요.'
                          : '관리자에게 카메라 접근 권한을 요청해 주세요.',
                      style: text.bodyMedium,
                    ),
                    if (manages) ...[
                      const SizedBox(height: 22),
                      FilledButton(
                        onPressed: () => _phone(context),
                        child: const Text('이 폰을 카메라로 사용'),
                      ),
                      const SizedBox(height: 10),
                      OutlinedButton(
                        onPressed: () => _pc(context),
                        child: const Text('PC 연결'),
                      ),
                    ],
                  ],
                ),
              ),
            if (live.isNotEmpty) SectionTitle('라이브', count: live.length),
            for (final i in live) ...[
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: MoaShape.edge),
                child: Plate(
                  name: cameras[i].name,
                  color: MoaColors.camera(i),
                  live: true,
                  viewers: cameras[i].viewers,
                  semanticLabel:
                      '${cameras[i].name} 실시간 보기, 촬영 중, ${cameras[i].viewers}명 시청 중',
                  onTap: () => _open(context, cameras[i], i),
                ),
              ),
              InkWell(
                onTap: () => _open(context, cameras[i], i),
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(
                    MoaShape.edge,
                    10,
                    MoaShape.edge,
                    18,
                  ),
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          _summary(cameras[i]),
                          style: text.bodySmall?.copyWith(fontSize: 13.5),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      ExcludeSemantics(
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Text('보기', style: text.labelMedium),
                            const Icon(Icons.chevron_right, size: 18),
                          ],
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              if (cameras[i].pending != null && manages) ...[
                _request(context, cameras[i]),
                const SizedBox(height: 10),
              ],
            ],
            if (rest.isNotEmpty) ...[
              if (live.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.fromLTRB(
                    MoaShape.edge,
                    4,
                    MoaShape.edge,
                    2,
                  ),
                  child: Text(
                    '꺼진 카메라',
                    style: text.labelMedium?.copyWith(color: MoaColors.sub),
                  ),
                )
              else
                const SectionTitle('카메라'),
              Lined(
                children: [
                  for (final i in rest)
                    cameras[i].pending != null && manages
                        ? _request(context, cameras[i])
                        : ItemRow(
                            leading: Tile(
                              cameras[i].name,
                              color: MoaColors.off,
                              faint: true,
                            ),
                            title: cameras[i].name,
                            subtitle: _idle(cameras[i]),
                            trailing: const Icon(
                              Icons.chevron_right,
                              color: MoaColors.faint,
                            ),
                            onTap: () => _open(context, cameras[i], i),
                          ),
                ],
              ),
            ],
          ],
        ],
      ),
    );
  }
}
