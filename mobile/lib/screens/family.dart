import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../api.dart';
import '../models.dart';
import '../store.dart';
import '../ui/theme.dart';
import '../ui/widgets.dart';

/// 가족 목록. 관리자만 본다.
class FamilyTab extends StatefulWidget {
  const FamilyTab({super.key, required this.store});
  final HomeStore store;
  @override
  State<FamilyTab> createState() => _FamilyTabState();
}

class _FamilyTabState extends State<FamilyTab> {
  List<Member>? members;
  String error = '';
  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    try {
      final result = await widget.store.members();
      if (mounted) {
        setState(() {
          members = result;
          error = '';
        });
      }
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    }
  }

  Future<void> edit([Member? member]) async {
    await Navigator.push(
      context,
      MaterialPageRoute(
        builder: (_) => PermissionPage(store: widget.store, member: member),
      ),
    );
    await load();
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final me = widget.store.me;
    return RefreshIndicator(
      color: MoaColors.ink,
      backgroundColor: MoaColors.paper,
      onRefresh: load,
      child: ListView(
        padding: const EdgeInsets.only(top: 6, bottom: 28),
        children: [
          SectionTitle(
            '가족',
            trailing: FilledButton(
              style: FilledButton.styleFrom(minimumSize: const Size(0, 40)),
              onPressed: () => edit(),
              child: const Text('가족 초대'),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(
              MoaShape.edge,
              0,
              MoaShape.edge,
              10,
            ),
            child: Text('함께 보되, 필요한 만큼만 허용해요.', style: text.bodySmall),
          ),
          if (error.isNotEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(
                horizontal: MoaShape.edge,
                vertical: 8,
              ),
              child: ErrorText(error),
            ),
          if (members == null && error.isEmpty)
            const Padding(
              padding: EdgeInsets.only(top: 60),
              child: Center(child: CircularProgressIndicator()),
            ),
          if (members != null)
            Lined(
              children: [
                for (final m in members!)
                  ItemRow(
                    leading: Tile(m.name),
                    title: m.name,
                    subtitle: m.email,
                    subtitleLines: 1,
                    trailing: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text(
                          m.roleText,
                          style: text.labelMedium?.copyWith(
                            color: MoaColors.sub,
                          ),
                        ),
                        if (me != null && m.editableBy(me))
                          const Icon(
                            Icons.chevron_right,
                            color: MoaColors.faint,
                          ),
                      ],
                    ),
                    onTap: me != null && m.editableBy(me)
                        ? () => edit(m)
                        : null,
                  ),
              ],
            ),
        ],
      ),
    );
  }
}

/// 가족 초대(member 가 없을 때)와 권한 설정.
class PermissionPage extends StatefulWidget {
  const PermissionPage({super.key, required this.store, this.member});
  final HomeStore store;
  final Member? member;
  @override
  State<PermissionPage> createState() => _PermissionPageState();
}

class _PermissionPageState extends State<PermissionPage> {
  final email = TextEditingController();
  late String role = widget.member?.role ?? 'family';
  String error = '', url = '';
  bool busy = false;
  late final grants = <String, Grant>{
    for (final g in widget.member?.grants ?? const <Grant>[])
      g.cameraId: Grant(
        g.cameraId,
        video: g.video,
        audio: g.audio,
        control: g.control,
      ),
  };

  @override
  void dispose() {
    email.dispose();
    super.dispose();
  }

  Grant _grant(String cameraId) =>
      grants.putIfAbsent(cameraId, () => Grant(cameraId));

  Future<void> save() async {
    setState(() {
      busy = true;
      error = '';
    });
    try {
      final list = [for (final c in widget.store.cameras) _grant(c.id)];
      final member = widget.member;
      if (member == null) {
        final link = await widget.store.invite(email.text, role, list);
        if (mounted) setState(() => url = link);
      } else {
        await widget.store.saveMember(member, role, list);
        if (mounted) {
          notice(context, '권한을 저장하고 기존 시청을 종료했어요.');
          Navigator.pop(context);
        }
      }
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> remove() async {
    final member = widget.member!;
    final yes = await confirm(
      context,
      title: '${member.name}님의 접근을 해제할까요?',
      body: '진행 중인 시청 연결도 종료돼요.',
      action: '해제',
    );
    if (!yes) return;
    try {
      await widget.store.removeMember(member);
      if (mounted) Navigator.pop(context);
    } catch (e) {
      if (mounted) notice(context, e);
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final member = widget.member;
    final owner = widget.store.me?.owner ?? false;
    final cameras = widget.store.cameras;
    const pad = EdgeInsets.symmetric(horizontal: MoaShape.edge);
    Widget column(String label) => SizedBox(
      width: 52,
      child: Center(
        child: Text(
          label,
          style: text.labelSmall?.copyWith(color: MoaColors.sub),
        ),
      ),
    );
    Widget check(Camera c, String what, bool value, ValueChanged<bool> set) =>
        SizedBox(
          width: 52,
          height: 48,
          child: Checkbox(
            value: value,
            semanticLabel: '${c.name} $what',
            onChanged: url.isNotEmpty
                ? null
                : (v) => setState(() => set(v ?? false)),
          ),
        );
    return Scaffold(
      appBar: AppBar(
        title: Text(member == null ? '가족 초대' : '${member.name}의 권한'),
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.only(top: 8, bottom: 28),
          children: [
            if (member == null)
              Padding(
                padding: pad.copyWith(bottom: 18),
                child: TextField(
                  controller: email,
                  enabled: url.isEmpty,
                  keyboardType: TextInputType.emailAddress,
                  decoration: const InputDecoration(
                    labelText: '초대받을 이메일',
                    helperText: '이 이메일로 로그인해야 수락할 수 있어요.',
                  ),
                ),
              ),
            Padding(
              padding: pad,
              child: Text(
                '역할',
                style: text.labelMedium?.copyWith(color: MoaColors.sub),
              ),
            ),
            if (owner)
              TabLine(
                tabs: const ['가족', '관리자'],
                index: role == 'admin' ? 1 : 0,
                onChanged: (i) {
                  if (url.isEmpty) {
                    setState(() => role = i == 1 ? 'admin' : 'family');
                  }
                },
              )
            else
              Padding(
                padding: pad.copyWith(top: 6),
                child: Text('가족', style: text.titleSmall),
              ),
            Padding(
              padding: pad.copyWith(top: 12, bottom: 8),
              child: Text(
                role == 'admin'
                    ? '모든 카메라를 보고 기기와 가족을 관리할 수 있어요. 관리자 지정은 집 소유자만 가능해요.'
                    : '아래에서 고른 카메라와 기능만 쓸 수 있어요.',
                style: text.bodySmall,
              ),
            ),
            if (role != 'admin') ...[
              if (cameras.isEmpty)
                Padding(
                  padding: pad.copyWith(top: 8),
                  child: Text('카메라를 먼저 연결해 주세요.', style: text.bodyMedium),
                )
              else ...[
                Padding(
                  padding: const EdgeInsets.fromLTRB(MoaShape.edge, 8, 8, 0),
                  child: Row(
                    children: [
                      Expanded(
                        child: Text(
                          '카메라',
                          style: text.labelSmall?.copyWith(
                            color: MoaColors.sub,
                          ),
                        ),
                      ),
                      column('영상'),
                      column('소리'),
                      column('중지'),
                    ],
                  ),
                ),
                Lined(
                  children: [
                    for (var i = 0; i < cameras.length; i++)
                      Padding(
                        padding: const EdgeInsets.fromLTRB(
                          MoaShape.edge,
                          4,
                          8,
                          4,
                        ),
                        child: Row(
                          children: [
                            Tile(
                              cameras[i].name,
                              color: MoaColors.camera(i),
                              size: 36,
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Text(
                                cameras[i].name,
                                style: text.titleSmall,
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                            check(
                              cameras[i],
                              '영상 보기',
                              _grant(cameras[i].id).video,
                              (v) => _grant(cameras[i].id).video = v,
                            ),
                            check(
                              cameras[i],
                              '소리 듣기',
                              _grant(cameras[i].id).audio,
                              (v) => _grant(cameras[i].id).audio = v,
                            ),
                            check(
                              cameras[i],
                              '촬영 중지',
                              _grant(cameras[i].id).control,
                              (v) => _grant(cameras[i].id).control = v,
                            ),
                          ],
                        ),
                      ),
                  ],
                ),
              ],
            ],
            if (error.isNotEmpty)
              Padding(padding: pad.copyWith(top: 14), child: ErrorText(error)),
            Padding(
              padding: pad.copyWith(top: 18),
              child: FilledButton(
                onPressed: busy || url.isNotEmpty ? null : save,
                child: Text(
                  busy
                      ? '저장 중…'
                      : member == null
                      ? '초대 링크 만들기'
                      : '권한 저장',
                ),
              ),
            ),
            if (url.isNotEmpty)
              Padding(
                padding: pad.copyWith(top: 20),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text('초대 링크가 준비됐어요', style: text.titleSmall),
                    const SizedBox(height: 4),
                    Text(
                      '24시간 동안 한 번 쓸 수 있어요. 이메일은 보내지 않으니 링크를 직접 전해 주세요. 수락한 뒤에는 설정한 권한이 유지돼요.',
                      style: text.bodySmall,
                    ),
                    const SizedBox(height: 10),
                    SelectableText(
                      url,
                      style: text.bodySmall?.copyWith(color: MoaColors.ink),
                    ),
                    const SizedBox(height: 12),
                    OutlinedButton(
                      onPressed: () async {
                        await Clipboard.setData(ClipboardData(text: url));
                        if (context.mounted) notice(context, '초대 링크를 복사했어요.');
                      },
                      child: const Text('초대 링크 복사'),
                    ),
                  ],
                ),
              ),
            if (member != null)
              Padding(
                padding: const EdgeInsets.fromLTRB(8, 18, 8, 0),
                child: Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton(
                    style: dangerText(),
                    onPressed: remove,
                    child: const Text('가족 접근 해제'),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
