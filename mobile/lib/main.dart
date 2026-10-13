import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_webrtc/flutter_webrtc.dart';
import 'package:wakelock_plus/wakelock_plus.dart';

import 'api.dart';
import 'rtc.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const MoaApp());
}

const primary = Color(0xff184e43);
const roles = {'owner': '집 소유자', 'admin': '관리자', 'family': '가족'};
void notice(BuildContext context, Object value) {
  ScaffoldMessenger.of(context)
      .showSnackBar(SnackBar(content: Text(errorText(value))));
}

class MoaApp extends StatefulWidget {
  const MoaApp({super.key});
  @override
  State<MoaApp> createState() => _MoaAppState();
}

class _MoaAppState extends State<MoaApp> {
  final api = Api();
  bool loaded = false;
  @override
  void initState() {
    super.initState();
    api.load().then((_) {
      setState(() => loaded = true);
    });
  }

  ThemeData theme(Brightness brightness) => ThemeData(
    useMaterial3: true,
    fontFamily: 'MoaSans',
    colorScheme: ColorScheme.fromSeed(
      seedColor: primary,
      brightness: brightness,
    ),
    scaffoldBackgroundColor: brightness == Brightness.light
        ? const Color(0xfff7f8f4)
        : const Color(0xff15201b),
    inputDecorationTheme: const InputDecorationTheme(
      border: OutlineInputBorder(),
      contentPadding: EdgeInsets.symmetric(horizontal: 16, vertical: 16),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(minimumSize: const Size(48, 48)),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(minimumSize: const Size(48, 48)),
    ),
  );
  @override
  Widget build(BuildContext buildContext) => MaterialApp(
    title: '모아캠',
    debugShowCheckedModeBanner: false,
    theme: theme(Brightness.light),
    darkTheme: theme(Brightness.dark),
    home: loaded
        ? (api.token == null
              ? LoginPage(api: api, onDone: () => setState(() {}))
              : HomePage(api: api, onLogout: () => setState(() {})))
        : const Scaffold(body: Center(child: CircularProgressIndicator())),
  );
}

class LoginPage extends StatefulWidget {
  const LoginPage({super.key, required this.api, required this.onDone});
  final Api api;
  final VoidCallback onDone;
  @override
  State<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends State<LoginPage> {
  final email = TextEditingController(),
      password = TextEditingController(),
      name = TextEditingController(),
      server = TextEditingController();
  bool register = false, busy = false;
  String error = '';
  @override
  void initState() {
    super.initState();
    server.text = widget.api.base;
  }

  @override
  void dispose() {
    for (final c in [email, password, name, server]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> submit() async {
    setState(() => busy = true);
    try {
      await widget.api.setBase(server.text);
      await widget.api.authenticate(
        email.text.trim(),
        password.text,
        register ? name.text.trim() : null,
      );
      widget.onDone();
    } catch (e) {
      setState(() => error = errorText(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext buildContext) => Scaffold(
    body: SafeArea(
      child: Center(
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 500),
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(28),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Icon(Icons.videocam_outlined, size: 44, color: primary),
                const SizedBox(height: 28),
                Text(
                  '우리 집을\n조금 더 가까이.',
                  style: Theme.of(context).textTheme.headlineLarge
                      ?.copyWith(fontWeight: FontWeight.bold),
                ),
                const SizedBox(height: 14),
                const Text('공기계와 PC 카메라로 시작하는 모아캠.'),
                const SizedBox(height: 32),
                if (register) ...[
                  TextField(
                    controller: name,
                    decoration: const InputDecoration(labelText: '이름'),
                    autofillHints: const [AutofillHints.name],
                  ),
                  const SizedBox(height: 16),
                ],
                TextField(
                  controller: email,
                  keyboardType: TextInputType.emailAddress,
                  decoration: const InputDecoration(labelText: '이메일'),
                  autofillHints: const [AutofillHints.email],
                ),
                const SizedBox(height: 16),
                TextField(
                  controller: password,
                  obscureText: true,
                  decoration: const InputDecoration(
                    labelText: '비밀번호',
                    helperText: '12자 이상 입력해 주세요.',
                  ),
                  onSubmitted: (_) => submit(),
                ),
                const SizedBox(height: 18),
                ExpansionTile(
                  tilePadding: EdgeInsets.zero,
                  title: const Text(
                    '연결할 서버 주소',
                    style: TextStyle(fontSize: 13),
                  ),
                  children: [
                    TextField(
                      controller: server,
                      keyboardType: TextInputType.url,
                      decoration: const InputDecoration(
                        labelText: '서버 주소',
                        hintText: 'https://cam.example.com',
                      ),
                    ),
                    const SizedBox(height: 16),
                  ],
                ),
                if (error.isNotEmpty) ...[
                  Text(
                    error,
                    style: TextStyle(
                      color: Theme.of(context).colorScheme.error,
                    ),
                  ),
                  const SizedBox(height: 16),
                ],
                SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    onPressed: busy ? null : submit,
                    child: Text(
                      busy
                          ? '연결 중…'
                          : register
                          ? '계정 만들기'
                          : '로그인',
                    ),
                  ),
                ),
                const SizedBox(height: 10),
                TextButton(
                  onPressed: () {
                    setState(() {
                      register = !register;
                      error = '';
                    });
                  },
                  child: Text(register ? '이미 계정이 있어요 · 로그인' : '처음이에요 · 계정 만들기'),
                ),
              ],
            ),
          ),
        ),
      ),
    ),
  );
}

class HomePage extends StatefulWidget {
  const HomePage({super.key, required this.api, required this.onLogout});
  final Api api;
  final VoidCallback onLogout;
  @override
  State<HomePage> createState() => _HomePageState();
}

class _HomePageState extends State<HomePage> {
  final invitation = TextEditingController();
  Map<String, dynamic>? me;
  List<dynamic> cameras = [];
  Timer? timer;
  int tab = 0;
  String error = '';
  bool get manage => me != null && ['owner', 'admin'].contains(me!['role']);
  @override
  void initState() {
    super.initState();
    refresh();
    timer = Timer.periodic(const Duration(seconds: 5), (_) => refresh());
  }

  @override
  void dispose() {
    timer?.cancel();
    invitation.dispose();
    super.dispose();
  }

  Future<void> refresh() async {
    try {
      final profile = await widget.api.call('/me');
      final cams = await widget.api.call('/cameras');
      if (mounted) {
        setState(() {
          me = profile;
          cameras = cams;
          error = '';
        });
      }
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    }
  }

  Future<void> addPc() async {
    final controller = TextEditingController(text: '거실 PC');
    final value = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('PC 카메라 연결'),
        content: TextField(
          controller: controller,
          decoration: const InputDecoration(labelText: '카메라 이름'),
          maxLength: 40,
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('취소'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, controller.text),
            child: const Text('링크 만들기'),
          ),
        ],
      ),
    );
    controller.dispose();
    if (value == null || value.trim().isEmpty) return;
    try {
      final result = await widget.api.call(
        '/cameras',
        method: 'POST',
        body: {'name': value, 'kind': 'web'},
      );
      if (mounted) {
        await showDialog(
          context: context,
          builder: (ctx) => AlertDialog(
            title: const Text('집 PC에서 열어 주세요'),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  '링크를 연 뒤 이 앱에서 연결을 승인해 주세요. 링크는 10분 동안 한 번 사용할 수 있어요.',
                ),
                const SizedBox(height: 16),
                SelectableText(result['url']),
              ],
            ),
            actions: [
              TextButton(
                onPressed: () async {
                  await Clipboard.setData(ClipboardData(text: result['url']));
                  if (ctx.mounted) notice(ctx, '링크를 복사했어요.');
                },
                child: const Text('링크 복사'),
              ),
              FilledButton(
                onPressed: () => Navigator.pop(ctx),
                child: const Text('완료'),
              ),
            ],
          ),
        );
      }
      await refresh();
    } catch (e) {
      if (mounted) notice(context, e);
    }
  }

  @override
  Widget build(BuildContext buildContext) {
    final pages = [
      cameraList(),
      if (manage)
        FamilyPage(
          api: widget.api,
          cameras: cameras,
          owner: me?['role'] == 'owner',
        ),
      settings(),
    ];
    final destinations = [
      const NavigationDestination(
        icon: Icon(Icons.videocam_outlined),
        selectedIcon: Icon(Icons.videocam),
        label: '카메라',
      ),
      if (manage)
        const NavigationDestination(
          icon: Icon(Icons.group_outlined),
          selectedIcon: Icon(Icons.group),
          label: '가족과 권한',
        ),
      const NavigationDestination(
        icon: Icon(Icons.home_outlined),
        selectedIcon: Icon(Icons.home),
        label: '우리 집',
      ),
    ];
    if (tab >= pages.length) tab = 0;
    return Scaffold(
      appBar: AppBar(
        title: Text(
          tab == 0
              ? '우리 집 카메라'
              : manage && tab == 1
              ? '가족과 권한'
              : '우리 집',
        ),
        actions: [
          IconButton(
            onPressed: refresh,
            tooltip: '새로고침',
            icon: const Icon(Icons.refresh),
          ),
          if (manage)
            IconButton(
              tooltip: '이 폰을 카메라로 사용',
              onPressed: () async {
                await Navigator.push(
                  context,
                  MaterialPageRoute(
                    builder: (_) => SourcePage(api: widget.api),
                  ),
                );
                refresh();
              },
              icon: const Icon(Icons.add_a_photo_outlined),
            ),
        ],
      ),
      body: SafeArea(
        child: LayoutBuilder(
          builder: (context, constraints) => constraints.maxWidth >= 700
              ? Row(
                  children: [
                    NavigationRail(
                      selectedIndex: tab,
                      onDestinationSelected: (i) => setState(() => tab = i),
                      labelType: NavigationRailLabelType.all,
                      destinations: destinations
                          .map(
                            (d) => NavigationRailDestination(
                              icon: d.icon,
                              selectedIcon: d.selectedIcon,
                              label: Text(d.label),
                            ),
                          )
                          .toList(),
                    ),
                    Expanded(child: pages[tab]),
                  ],
                )
              : pages[tab],
        ),
      ),
      bottomNavigationBar: MediaQuery.sizeOf(context).width < 700
          ? NavigationBar(
              selectedIndex: tab,
              onDestinationSelected: (i) => setState(() => tab = i),
              destinations: destinations,
            )
          : null,
      floatingActionButton: manage && tab == 0
          ? FloatingActionButton.extended(
              onPressed: addPc,
              icon: const Icon(Icons.add),
              label: const Text('PC 연결'),
            )
          : null,
    );
  }

  Widget cameraList() => RefreshIndicator(
    onRefresh: refresh,
    child: ListView(
      padding: const EdgeInsets.fromLTRB(22, 12, 22, 105),
      children: [
        if (me != null)
          Text(
            '${me!['home']['name']} · ${roles[me!['role']]}',
            style: Theme.of(context).textTheme.bodySmall,
          ),
        const SizedBox(height: 24),
        if (error.isNotEmpty)
          Text(
            error,
            style: TextStyle(color: Theme.of(context).colorScheme.error),
          ),
        if (me == null && error.isEmpty)
          const Center(child: CircularProgressIndicator()),
        if (me != null && cameras.isEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 55),
            child: Column(
              children: [
                const Icon(Icons.videocam_outlined, size: 68, color: primary),
                const SizedBox(height: 24),
                Text(
                  '첫 카메라를 연결해 볼까요?',
                  style: Theme.of(context).textTheme.titleLarge,
                ),
                const SizedBox(height: 14),
                Text(
                  manage
                      ? '집 PC에서 링크를 열거나\n이 폰을 카메라로 쓸 수 있어요.'
                      : '관리자에게 카메라 접근 권한을 요청해 주세요.',
                  textAlign: TextAlign.center,
                ),
                if (manage) ...[
                  const SizedBox(height: 24),
                  FilledButton.icon(
                    onPressed: () => Navigator.push(
                      context,
                      MaterialPageRoute(
                        builder: (_) => SourcePage(api: widget.api),
                      ),
                    ),
                    icon: const Icon(Icons.smartphone),
                    label: const Text('이 폰을 카메라로 사용'),
                  ),
                ],
              ],
            ),
          ),
        ...cameras.map(
          (c) => Padding(
            padding: const EdgeInsets.only(bottom: 28),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                InkWell(
                  borderRadius: BorderRadius.circular(16),
                  onTap: () => Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => WatchPage(
                        api: widget.api,
                        camera: Map<String, dynamic>.from(c),
                      ),
                    ),
                  ),
                  child: Container(
                    height: 180,
                    width: double.infinity,
                    decoration: BoxDecoration(
                      color: const Color(0xff213c33),
                      borderRadius: BorderRadius.circular(16),
                    ),
                    padding: const EdgeInsets.all(20),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          c['online'] == true
                              ? (c['status']['capturing'] == true
                                    ? '시청 준비됨'
                                    : '촬영 중지')
                              : '연결 안 됨',
                          style: const TextStyle(
                            color: Color(0xffc9dfce),
                            fontSize: 12,
                          ),
                        ),
                        const Spacer(),
                        Row(
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Icon(
                              c['kind'] == 'web'
                                  ? Icons.computer
                                  : Icons.smartphone,
                              size: 36,
                              color: const Color(0xff90ad97),
                            ),
                            const Text(
                              '카메라 확인  →',
                              style: TextStyle(
                                color: Colors.white,
                                fontWeight: FontWeight.bold,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                Text(c['name'], style: Theme.of(context).textTheme.titleLarge),
                const SizedBox(height: 8),
                PowerRows(camera: Map<String, dynamic>.from(c)),
                if (c['pending'] != null && manage) ...[
                  const SizedBox(height: 12),
                  Text(
                    '새 기기의 연결 요청이 있어요.',
                    style: Theme.of(context).textTheme.titleSmall,
                  ),
                  const SizedBox(height: 6),
                  FilledButton.icon(
                    onPressed: () async {
                      try {
                        await widget.api.call(
                          '/pairings/${c['pending']['id']}/approve',
                          method: 'POST',
                          body: {},
                        );
                        await refresh();
                      } catch (e) {
                        if (mounted) notice(context, e);
                      }
                    },
                    icon: const Icon(Icons.check),
                    label: const Text('연결 승인'),
                  ),
                ],
                if (manage)
                  Align(
                    alignment: Alignment.centerRight,
                    child: TextButton(
                      onPressed: () async {
                        final yes = await showDialog<bool>(
                          context: context,
                          builder: (ctx) => AlertDialog(
                            title: Text('${c['name']} 연결을 해제할까요?'),
                            content: const Text(
                              '촬영과 시청 연결, 가족 접근 권한이 함께 해제돼요.',
                            ),
                            actions: [
                              TextButton(
                                onPressed: () => Navigator.pop(ctx, false),
                                child: const Text('취소'),
                              ),
                              FilledButton(
                                onPressed: () => Navigator.pop(ctx, true),
                                child: const Text('연결 해제'),
                              ),
                            ],
                          ),
                        );
                        if (yes == true) {
                          try {
                            await widget.api.call(
                              '/cameras/${c['id']}',
                              method: 'DELETE',
                            );
                            await refresh();
                          } catch (e) {
                            if (mounted) notice(context, e);
                          }
                        }
                      },
                      child: const Text('기기 연결 해제'),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ],
    ),
  );
  Widget settings() {
    final invite = invitation;
    return ListView(
      padding: const EdgeInsets.all(24),
      children: [
        if (me != null) ...[
          Text(
            me!['user']['name'],
            style: Theme.of(context).textTheme.headlineSmall,
          ),
          const SizedBox(height: 8),
          Text(me!['user']['email']),
          const SizedBox(height: 24),
          DropdownButtonFormField<String>(
            initialValue: me!['home']['id'],
            decoration: const InputDecoration(labelText: '현재 집'),
            items: (me!['homes'] as List)
                .map(
                  (h) => DropdownMenuItem<String>(
                    value: h['id'],
                    child: Text(h['name']),
                  ),
                )
                .toList(),
            onChanged: (value) async {
              try {
                await widget.api.call(
                  '/home/select',
                  method: 'POST',
                  body: {'homeId': value},
                );
                await refresh();
              } catch (e) {
                if (mounted) notice(context, e);
              }
            },
          ),
          const SizedBox(height: 28),
          Text('가족 초대 수락', style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 12),
          TextField(
            controller: invite,
            decoration: const InputDecoration(labelText: '초대 링크 붙여 넣기'),
          ),
          const SizedBox(height: 12),
          OutlinedButton(
            onPressed: () async {
              try {
                final token = Uri.tryParse(invite.text.trim())?.fragment;
                final value = token != null && token.startsWith('invite=')
                    ? token.substring(7)
                    : invite.text.trim();
                await widget.api.call(
                  '/invites/accept',
                  method: 'POST',
                  body: {'token': value},
                );
                await refresh();
                if (mounted) notice(context, '가족 초대를 수락했어요.');
              } catch (e) {
                if (mounted) notice(context, e);
              }
            },
            child: const Text('초대 수락'),
          ),
          const SizedBox(height: 28),
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.shield_outlined),
            title: const Text('영상은 서버에 보관하지 않아요.'),
            subtitle: Text(
              me!['relayConfigured'] == true
                  ? '외부 중계 연결 준비됨'
                  : '일부 외부 네트워크에서는 연결이 제한될 수 있어요.',
            ),
          ),
          const SizedBox(height: 20),
          OutlinedButton(
            onPressed: () async {
              await widget.api.logout();
              widget.onLogout();
            },
            child: const Text('로그아웃'),
          ),
        ],
      ],
    );
  }
}

class PowerRows extends StatelessWidget {
  const PowerRows({super.key, required this.camera});
  final Map<String, dynamic> camera;
  @override
  Widget build(BuildContext context) {
    final s = camera['status'] ?? {};
    return Column(
      children: [
        row(
          context,
          Icons.power,
          '전원',
          s['charging'] == true
              ? '전원 연결됨'
              : s['charging'] == false
              ? '배터리 사용 중'
              : '기기에서 확인할 수 없음',
        ),
        if (s['battery'] != null)
          row(context, Icons.battery_std, '배터리', '${s['battery']}%'),
        row(
          context,
          Icons.desktop_windows_outlined,
          camera['kind'] == 'web' ? '탭 상태' : '화면 상태',
          ({
                'visible': '탭 열림',
                'hidden': '탭 숨김',
                'on': '화면 켜짐',
                'off': '화면 꺼짐',
              }[s['display']]) ??
              '확인 전',
        ),
        row(
          context,
          Icons.mic_none,
          '마이크',
          s['microphone'] == true
              ? '사용 중'
              : s['microphone'] == false
              ? '꺼짐'
              : '확인 전',
        ),
      ],
    );
  }

  Widget row(BuildContext context, IconData icon, String title, String value) =>
      Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Row(
          children: [
            Icon(
              icon,
              size: 17,
              color: Theme.of(context).colorScheme.onSurfaceVariant,
            ),
            const SizedBox(width: 8),
            Text(title, style: Theme.of(context).textTheme.bodySmall),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                value,
                textAlign: TextAlign.right,
                style: Theme.of(context).textTheme.bodySmall,
              ),
            ),
          ],
        ),
      );
}

class WatchPage extends StatefulWidget {
  const WatchPage({super.key, required this.api, required this.camera});
  final Api api;
  final Map<String, dynamic> camera;
  @override
  State<WatchPage> createState() => _WatchPageState();
}

class _WatchPageState extends State<WatchPage> {
  late final link = RtcLink(widget.api);
  late Map<String, dynamic> camera = Map.from(widget.camera);
  Timer? statusTimer;
  bool refreshing = false;
  final renderer = RTCVideoRenderer();
  bool initialized = false;
  String state = '시청을 시작해 주세요.';
  @override
  void initState() {
    super.initState();
    renderer.initialize().then((_) {
      if (mounted) setState(() => initialized = true);
    });
    link.onStream = (stream) {
      renderer.srcObject = stream;
      if (mounted) setState(() {});
    };
    link.onState = (value) {
      if (mounted) setState(() => state = value);
    };
    statusTimer = Timer.periodic(
      const Duration(seconds: 5),
      (_) => refreshStatus(),
    );
  }

  Future<void> refreshStatus() async {
    if (refreshing || !mounted) return;
    refreshing = true;
    try {
      final List<dynamic> cameras = await widget.api.call('/cameras');
      final matches = cameras.where(
        (item) => item['id'] == widget.camera['id'],
      );
      if (matches.isEmpty) {
        await link.stop();
        if (mounted) {
          setState(() {
            camera = {
              ...camera,
              'online': false,
              'status': {},
              'permissions': {'video': false, 'audio': false, 'control': false},
            };
            state = '카메라 접근이 해제됐어요.';
          });
        }
      } else if (mounted) {
        setState(() => camera = Map<String, dynamic>.from(matches.first));
      }
    } catch (_) {
      // Keep the last device report; WebSocket reports loss of the live connection.
    } finally {
      refreshing = false;
    }
  }

  @override
  void dispose() {
    statusTimer?.cancel();
    link.onStream = null;
    link.onState = null;
    unawaited(link.stop());
    renderer.dispose();
    super.dispose();
  }

  Future<void> start() async {
    try {
      await link.watch(widget.camera['id']);
    } catch (e) {
      if (mounted) notice(context, e);
    }
  }

  @override
  Widget build(BuildContext buildContext) {
    final permissions = camera['permissions'];
    return Scaffold(
      appBar: AppBar(title: Text(widget.camera['name'])),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(22),
          children: [
            AspectRatio(
              aspectRatio: 4 / 3,
              child: ClipRRect(
                borderRadius: BorderRadius.circular(16),
                child: ColoredBox(
                  color: const Color(0xff172a24),
                  child: initialized && renderer.srcObject != null
                      ? RTCVideoView(
                          renderer,
                          objectFit: RTCVideoViewObjectFit
                              .RTCVideoViewObjectFitContain,
                        )
                      : const Center(
                          child: Icon(
                            Icons.videocam_outlined,
                            color: Color(0xff9fb9a6),
                            size: 48,
                          ),
                        ),
                ),
              ),
            ),
            const SizedBox(height: 16),
            Text(state, style: Theme.of(context).textTheme.titleSmall),
            const SizedBox(height: 20),
            Wrap(
              spacing: 10,
              runSpacing: 10,
              children: [
                FilledButton.icon(
                  onPressed:
                      !link.running &&
                          camera['online'] == true &&
                          (permissions['video'] == true ||
                              permissions['audio'] == true)
                      ? start
                      : null,
                  icon: const Icon(Icons.play_arrow),
                  label: Text(
                    link.running
                        ? (state == '실시간' ? '시청 중' : '연결 중…')
                        : permissions['video'] == true
                        ? '시청 시작'
                        : '소리 듣기',
                  ),
                ),
                OutlinedButton(
                  onPressed: () async {
                    await link.stop();
                    if (mounted) setState(() => state = '시청을 종료했어요.');
                  },
                  child: const Text('시청 종료'),
                ),
                if (permissions['control'] == true)
                  OutlinedButton(
                    onPressed: () async {
                      try {
                        await widget.api.call(
                          '/cameras/${widget.camera['id']}/stop',
                          method: 'POST',
                          body: {},
                        );
                        await link.stop();
                        if (mounted) setState(() => state = '촬영을 중지했어요.');
                      } catch (e) {
                        if (mounted) notice(context, e);
                      }
                    },
                    child: const Text('촬영 중지'),
                  ),
              ],
            ),
            const SizedBox(height: 30),
            Text('기기 상태', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 10),
            PowerRows(camera: camera),
            const Divider(height: 30),
            Text('내 접근 범위', style: Theme.of(context).textTheme.titleMedium),
            const SizedBox(height: 14),
            Text(
              '영상 보기 ${permissions['video'] == true ? '허용' : '제한'} · 소리 듣기 ${permissions['audio'] == true ? '허용' : '제한'}',
            ),
            if (widget.camera['kind'] == 'web')
              const Padding(
                padding: EdgeInsets.only(top: 14),
                child: Text('탭 상태는 PC 모니터 전원 상태와 달라요.'),
              ),
          ],
        ),
      ),
    );
  }
}

class SourcePage extends StatefulWidget {
  const SourcePage({super.key, required this.api});
  final Api api;
  @override
  State<SourcePage> createState() => _SourcePageState();
}

class _SourcePageState extends State<SourcePage> {
  late final link = RtcLink(widget.api);
  final renderer = RTCVideoRenderer();
  final name = TextEditingController(text: '거실 폰'),
      pairing = TextEditingController();
  bool initialized = false,
      busy = false,
      microphone = false,
      front = false,
      keepScreen = false,
      dim = false;
  String state = '직접 시작하기 전에는 촬영하지 않아요.';
  @override
  void initState() {
    super.initState();
    renderer.initialize().then((_) {
      if (mounted) setState(() => initialized = true);
    });
    link.onStream = (stream) {
      renderer.srcObject = stream;
      if (mounted) setState(() {});
    };
    link.onChange = () {
      if (!link.running && keepScreen) {
        keepScreen = false;
        unawaited(WakelockPlus.disable());
      }
      if (mounted) setState(() {});
    };
    link.onState = (value) {
      if (mounted) setState(() => state = value);
    };
  }

  @override
  void dispose() {
    name.dispose();
    pairing.dispose();
    link.onStream = null;
    link.onChange = null;
    link.onState = null;
    unawaited(link.stop());
    WakelockPlus.disable();
    renderer.dispose();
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
        dynamic created;
        String token;
        if (pairing.text.trim().isEmpty) {
          created = await widget.api.call(
            '/cameras',
            method: 'POST',
            body: {'name': name.text.trim(), 'kind': 'android'},
          );
          token = created['token'];
        } else {
          final parsed = Uri.tryParse(pairing.text.trim());
          token = parsed?.fragment.startsWith('pair=') == true
              ? parsed!.fragment.substring(5)
              : pairing.text.trim();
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
      } else {
        credential = jsonDecode(saved)['credential'];
      }
      await link.startCamera(credential, microphone: microphone, front: front);
    } catch (e) {
      if (mounted) notice(context, e);
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext buildContext) {
    if (dim && link.running) {
      return Scaffold(
        backgroundColor: Colors.black,
        body: SafeArea(
          child: Center(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(
                  Icons.videocam_outlined,
                  color: Colors.white54,
                  size: 30,
                ),
                const SizedBox(height: 18),
                const Text('모아캠 촬영 중', style: TextStyle(color: Colors.white70)),
                const SizedBox(height: 8),
                const Text(
                  '화면을 어둡게 표시하고 있어요.\n실제 화면 잠금은 전원 버튼을 사용해 주세요.',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: Colors.white54, fontSize: 12),
                ),
                const SizedBox(height: 22),
                OutlinedButton(
                  onPressed: () => setState(() => dim = false),
                  child: const Text('상태 확인'),
                ),
              ],
            ),
          ),
        ),
      );
    }
    return Scaffold(
      appBar: AppBar(title: const Text('이 폰을 카메라로')),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(22),
          children: [
            AspectRatio(
              aspectRatio: 4 / 3,
              child: ClipRRect(
                borderRadius: BorderRadius.circular(16),
                child: ColoredBox(
                  color: const Color(0xff172a24),
                  child: initialized && renderer.srcObject != null
                      ? RTCVideoView(
                          renderer,
                          mirror: front,
                          objectFit: RTCVideoViewObjectFit
                              .RTCVideoViewObjectFitContain,
                        )
                      : const Center(
                          child: Icon(
                            Icons.smartphone,
                            color: Color(0xff9fb9a6),
                            size: 48,
                          ),
                        ),
                ),
              ),
            ),
            const SizedBox(height: 16),
            Text(state, style: Theme.of(context).textTheme.titleSmall),
            if (link.running) Text('${link.viewerCount}명 시청 중'),
            const SizedBox(height: 24),
            TextField(
              controller: name,
              enabled: !link.running,
              decoration: const InputDecoration(labelText: '카메라 이름'),
            ),
            const SizedBox(height: 16),
            ExpansionTile(
              tilePadding: EdgeInsets.zero,
              title: const Text(
                '이미 만든 연결 링크가 있어요',
                style: TextStyle(fontSize: 13),
              ),
              children: [
                TextField(
                  controller: pairing,
                  enabled: !link.running,
                  decoration: const InputDecoration(labelText: '연결 링크 붙여 넣기'),
                ),
                const SizedBox(height: 12),
              ],
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('앞 카메라 사용'),
              value: front,
              onChanged: link.running
                  ? null
                  : (value) => setState(() => front = value),
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('소리 함께 보내기'),
              subtitle: const Text('소리 듣기 권한이 있는 가족에게만 전달돼요.'),
              value: microphone,
              onChanged: link.running
                  ? null
                  : (value) => setState(() => microphone = value),
            ),
            const SizedBox(height: 14),
            FilledButton.icon(
              onPressed: busy
                  ? null
                  : link.running
                  ? () async {
                      await link.stop();
                      await WakelockPlus.disable();
                      setState(() {
                        state = '촬영을 중지했어요.';
                        keepScreen = false;
                      });
                    }
                  : start,
              icon: Icon(link.running ? Icons.stop : Icons.videocam),
              label: Text(
                busy
                    ? '카메라 준비 중…'
                    : link.running
                    ? '촬영 중지'
                    : '카메라 시작',
              ),
            ),
            const SizedBox(height: 24),
            PowerRows(
              camera: {
                'kind': 'android',
                'status': {
                  ...link.power,
                  'microphone':
                      link.running &&
                      (link.stream?.getAudioTracks().isNotEmpty ?? false),
                },
              },
            ),
            const Divider(height: 28),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('화면 켜짐 유지'),
              subtitle: const Text('꺼두려면 끈 뒤 전원 버튼으로 잠그세요.'),
              value: keepScreen,
              onChanged: !link.running
                  ? null
                  : (value) async {
                      await WakelockPlus.toggle(enable: value);
                      setState(() => keepScreen = value);
                    },
            ),
            OutlinedButton(
              onPressed: link.running ? () => setState(() => dim = true) : null,
              child: const Text('화면 어둡게 표시'),
            ),
            const SizedBox(height: 18),
            const Text(
              '전원을 연결하고 통풍되는 곳에 놓아 주세요. 앱을 최근 앱 목록에서 종료하면 촬영이 중단될 수 있어요.',
              style: TextStyle(fontSize: 13),
            ),
          ],
        ),
      ),
    );
  }
}

class FamilyPage extends StatefulWidget {
  const FamilyPage({
    super.key,
    required this.api,
    required this.cameras,
    required this.owner,
  });
  final Api api;
  final List<dynamic> cameras;
  final bool owner;
  @override
  State<FamilyPage> createState() => _FamilyPageState();
}

class _FamilyPageState extends State<FamilyPage> {
  List<dynamic> members = [];
  String error = '';
  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    try {
      final result = await widget.api.call('/members');
      if (mounted) setState(() => members = result);
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    }
  }

  Future<void> edit([dynamic member]) async {
    await Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => PermissionPage(
          api: widget.api,
          cameras: widget.cameras,
          owner: widget.owner,
          member: member,
        ),
      ),
    );
    await load();
  }

  @override
  Widget build(BuildContext buildContext) => ListView(
    padding: const EdgeInsets.all(22),
    children: [
      const Text('함께 보되, 필요한 만큼만 허용해요.'),
      const SizedBox(height: 20),
      FilledButton.icon(
        onPressed: () => edit(),
        icon: const Icon(Icons.person_add_outlined),
        label: const Text('가족 초대'),
      ),
      const SizedBox(height: 22),
      if (error.isNotEmpty) Text(error),
      ...members.map(
        (m) => Column(
          children: [
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: CircleAvatar(
                child: Text((m['name'] as String).substring(0, 1)),
              ),
              title: Text(m['name']),
              subtitle: Text('${m['email']}\n${roles[m['role']]}'),
              isThreeLine: true,
              trailing:
                  m['role'] != 'owner' &&
                      (widget.owner || m['role'] == 'family')
                  ? IconButton(
                      onPressed: () => edit(m),
                      tooltip: '권한 설정',
                      icon: const Icon(Icons.tune),
                    )
                  : null,
            ),
            const Divider(),
          ],
        ),
      ),
    ],
  );
}

class PermissionPage extends StatefulWidget {
  const PermissionPage({
    super.key,
    required this.api,
    required this.cameras,
    required this.owner,
    this.member,
  });
  final Api api;
  final List<dynamic> cameras;
  final bool owner;
  final dynamic member;
  @override
  State<PermissionPage> createState() => _PermissionPageState();
}

class _PermissionPageState extends State<PermissionPage> {
  final email = TextEditingController();
  String role = 'family', error = '', url = '';
  bool busy = false;
  final grants = <String, Map<String, dynamic>>{};
  @override
  void initState() {
    super.initState();
    if (widget.member != null) {
      role = widget.member['role'];
      for (final g in widget.member['grants']) {
        grants[g['cameraId']] = Map<String, dynamic>.from(g);
      }
    }
  }

  @override
  void dispose() {
    email.dispose();
    super.dispose();
  }

  Future<void> save() async {
    setState(() => busy = true);
    try {
      final body = {'role': role, 'grants': grants.values.toList()};
      if (widget.member == null) {
        final result = await widget.api.call(
          '/invites',
          method: 'POST',
          body: {...body, 'email': email.text.trim(), 'hours': 24},
        );
        setState(() => url = result['url']);
      } else {
        await widget.api.call(
          '/members/${widget.member['id']}',
          method: 'PATCH',
          body: body,
        );
        if (mounted) {
          notice(context, '권한을 저장하고 기존 시청을 종료했어요.');
          Navigator.pop(context);
        }
      }
    } catch (e) {
      setState(() => error = errorText(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext buildContext) => Scaffold(
    appBar: AppBar(
      title: Text(
        widget.member == null ? '가족 초대' : '${widget.member['name']}의 권한',
      ),
    ),
    body: SafeArea(
      child: ListView(
        padding: const EdgeInsets.all(22),
        children: [
          if (widget.member == null) ...[
            TextField(
              controller: email,
              keyboardType: TextInputType.emailAddress,
              decoration: const InputDecoration(
                labelText: '초대받을 이메일',
                helperText: '이 이메일로 로그인해야 수락할 수 있어요.',
              ),
            ),
            const SizedBox(height: 24),
          ],
          DropdownButtonFormField<String>(
            initialValue: role,
            decoration: const InputDecoration(labelText: '역할'),
            items: [
              const DropdownMenuItem(
                value: 'family',
                child: Text('가족 · 지정한 접근 범위'),
              ),
              if (widget.owner)
                const DropdownMenuItem(
                  value: 'admin',
                  child: Text('관리자 · 기기와 가족 관리'),
                ),
            ],
            onChanged: (v) => setState(() => role = v!),
          ),
          const SizedBox(height: 24),
          if (role == 'admin')
            const Text('모든 카메라를 보고 기기와 가족을 관리할 수 있어요. 관리자 지정은 집 소유자만 가능해요.')
          else
            ...widget.cameras.map((c) {
              final g = grants.putIfAbsent(
                c['id'],
                () => {
                  'cameraId': c['id'],
                  'video': false,
                  'audio': false,
                  'control': false,
                },
              );
              return Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    c['name'],
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                  ...['video', 'audio', 'control'].map(
                    (key) => CheckboxListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text(
                        {
                          'video': '영상 보기',
                          'audio': '소리 듣기',
                          'control': '촬영 중지',
                        }[key]!,
                      ),
                      value: g[key],
                      onChanged: (v) => setState(() => g[key] = v!),
                    ),
                  ),
                  const Divider(height: 30),
                ],
              );
            }),
          if (error.isNotEmpty) ...[
            Text(
              error,
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
            const SizedBox(height: 16),
          ],
          FilledButton(
            onPressed: busy || url.isNotEmpty ? null : save,
            child: Text(
              busy
                  ? '저장 중…'
                  : widget.member == null
                  ? '초대 링크 만들기'
                  : '권한 저장',
            ),
          ),
          if (url.isNotEmpty) ...[
            const SizedBox(height: 24),
            const Text('초대는 24시간 동안 한 번 사용할 수 있어요. 수락 뒤에는 설정한 권한이 유지돼요.'),
            const SizedBox(height: 14),
            SelectableText(url),
            const SizedBox(height: 12),
            OutlinedButton.icon(
              onPressed: () async {
                await Clipboard.setData(ClipboardData(text: url));
                if (mounted) notice(context, '초대 링크를 복사했어요.');
              },
              icon: const Icon(Icons.copy),
              label: const Text('초대 링크 복사'),
            ),
          ],
          if (widget.member != null) ...[
            const SizedBox(height: 30),
            TextButton(
              onPressed: () async {
                final yes = await showDialog<bool>(
                  context: context,
                  builder: (ctx) => AlertDialog(
                    title: const Text('가족 접근을 해제할까요?'),
                    content: const Text('진행 중인 시청 연결도 종료돼요.'),
                    actions: [
                      TextButton(
                        onPressed: () => Navigator.pop(ctx, false),
                        child: const Text('취소'),
                      ),
                      FilledButton(
                        onPressed: () => Navigator.pop(ctx, true),
                        child: const Text('해제'),
                      ),
                    ],
                  ),
                );
                if (yes == true) {
                  try {
                    await widget.api.call(
                      '/members/${widget.member['id']}',
                      method: 'DELETE',
                    );
                    if (mounted) Navigator.pop(context);
                  } catch (e) {
                    if (mounted) notice(context, e);
                  }
                }
              },
              child: const Text('가족 접근 해제'),
            ),
          ],
        ],
      ),
    ),
  );
}
