import 'package:flutter/material.dart';

import '../api.dart';
import '../models.dart';
import '../store.dart';
import '../ui/theme.dart';
import '../ui/widgets.dart';
import 'home.dart';

/// 우리 집: 내 계정, 집 고르기, 초대 수락, 로그아웃, 계정 삭제.
class SettingsTab extends StatefulWidget {
  const SettingsTab({
    super.key,
    required this.api,
    required this.store,
    required this.onLeave,
    required this.onDeleted,
  });
  final Api api;
  final HomeStore store;
  final Future<void> Function() onLeave;

  /// 계정이 지워져 이 기기의 로그인도 없어졌을 때 불린다.
  final VoidCallback onDeleted;
  @override
  State<SettingsTab> createState() => _SettingsTabState();
}

class _SettingsTabState extends State<SettingsTab> {
  final invitation = TextEditingController();
  @override
  void dispose() {
    invitation.dispose();
    super.dispose();
  }

  Future<void> accept() async {
    try {
      await widget.store.acceptInvite(invitation.text);
      invitation.clear();
      if (mounted) notice(context, '가족 초대를 수락했어요.');
    } catch (e) {
      if (mounted) notice(context, e);
    }
  }

  Future<void> deleteAccount() async {
    final deleted = await showDialog<bool>(
      context: context,
      builder: (_) => _DeleteAccountDialog(api: widget.api),
    );
    if (deleted == true) widget.onDeleted();
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    final store = widget.store;
    final me = store.me;
    const pad = EdgeInsets.symmetric(horizontal: MoaShape.edge);
    if (me == null) {
      return ListView(
        children: [
          if (store.error.isEmpty)
            const Padding(
              padding: EdgeInsets.only(top: 120),
              child: Center(child: CircularProgressIndicator()),
            )
          else
            Unreachable(store: store, onLeave: widget.onLeave),
        ],
      );
    }
    Widget label(String value) => Padding(
      padding: pad.copyWith(top: 22, bottom: 2),
      child: Text(
        value,
        style: text.labelMedium?.copyWith(color: MoaColors.sub),
      ),
    );
    return ListView(
      padding: const EdgeInsets.only(top: 6, bottom: 28),
      children: [
        const SectionTitle('우리 집'),
        Lined(
          children: [
            KV('이름', me.name),
            KV('이메일', me.email),
            KV('내 역할', me.roleText),
            if (me.homes.length <= 1) KV('현재 집', me.home.name),
          ],
        ),
        if (me.homes.length > 1) ...[
          label('현재 집'),
          Lined(
            children: [
              for (final home in me.homes)
                Semantics(
                  selected: home.id == me.home.id,
                  child: ItemRow(
                    title: home.name,
                    subtitle: roleNames[home.role],
                    trailing: home.id == me.home.id
                        ? const Icon(Icons.check, color: MoaColors.ink)
                        : null,
                    onTap: home.id == me.home.id
                        ? null
                        : () async {
                            try {
                              await store.selectHome(home.id);
                            } catch (e) {
                              if (context.mounted) notice(context, e);
                            }
                          },
                  ),
                ),
            ],
          ),
        ],
        label('가족 초대 수락'),
        Padding(
          padding: pad.copyWith(top: 8),
          child: TextField(
            controller: invitation,
            decoration: const InputDecoration(labelText: '초대 링크 붙여 넣기'),
          ),
        ),
        Padding(
          padding: pad.copyWith(top: 10),
          child: OutlinedButton(onPressed: accept, child: const Text('초대 수락')),
        ),
        label('연결'),
        Lined(
          children: [
            const KV('서버 영상 보관', '사용하지 않음'),
            KV(
              '외부 연결',
              me.relayConfigured ? '중계 연결 준비됨' : '일부 네트워크에서는 제한될 수 있어요',
            ),
            KV('서버 주소', widget.api.base),
          ],
        ),
        Padding(
          padding: pad.copyWith(top: 24),
          child: OutlinedButton(
            onPressed: widget.onLeave,
            child: const Text('로그아웃'),
          ),
        ),
        Padding(
          padding: const EdgeInsets.only(left: MoaShape.edge - 12, top: 6),
          child: Align(
            alignment: Alignment.centerLeft,
            child: TextButton(
              style: dangerText(),
              onPressed: deleteAccount,
              child: const Text('계정 삭제'),
            ),
          ),
        ),
      ],
    );
  }
}

/// 계정 삭제 확인. 지워지는 것을 알리고 본인인지 확인한 뒤 지운다.
/// 비밀번호로 가입했으면 비밀번호를, 구글로만 가입했으면 구글 계정을 다시 고르게 한다.
class _DeleteAccountDialog extends StatefulWidget {
  const _DeleteAccountDialog({required this.api});
  final Api api;
  @override
  State<_DeleteAccountDialog> createState() => _DeleteAccountDialogState();
}

class _DeleteAccountDialogState extends State<_DeleteAccountDialog> {
  final password = TextEditingController();
  String error = '';
  bool busy = false;
  @override
  void dispose() {
    password.dispose();
    super.dispose();
  }

  late final bool usesPassword = widget.api.usesPassword;

  Future<void> submit() async {
    if (usesPassword && password.text.isEmpty) {
      setState(() => error = '비밀번호를 입력해 주세요.');
      return;
    }
    setState(() {
      busy = true;
      error = '';
    });
    try {
      final deleted = await widget.api.deleteAccount(password.text);
      if (!mounted) return;
      if (deleted) {
        Navigator.pop(context, true);
      } else {
        setState(() => busy = false);
      }
    } catch (e) {
      if (!mounted) return;
      setState(() {
        busy = false;
        error = errorText(e);
      });
    }
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
    title: const Text('계정 삭제'),
    content: SingleChildScrollView(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Text(
            '계정과 내 집, 등록한 카메라, 가족 초대, 기록이 모두 지워지고 되돌릴 수 없어요. '
            '내 집을 함께 보던 가족도 더는 볼 수 없어요.',
          ),
          const SizedBox(height: 16),
          if (usesPassword)
            TextField(
              controller: password,
              obscureText: true,
              autofocus: true,
              enabled: !busy,
              decoration: InputDecoration(
                labelText: '비밀번호',
                errorText: error.isEmpty ? null : error,
                errorMaxLines: 3,
              ),
              onSubmitted: (_) => submit(),
            )
          else ...[
            const Text('삭제를 누르면 본인 확인을 위해 구글 계정을 한 번 더 골라요.'),
            if (error.isNotEmpty) ...[
              const SizedBox(height: 8),
              ErrorText(error),
            ],
          ],
        ],
      ),
    ),
    actions: [
      TextButton(
        onPressed: busy ? null : () => Navigator.pop(context, false),
        child: const Text('취소'),
      ),
      TextButton(
        style: dangerText(),
        onPressed: busy ? null : submit,
        child: const Text('계정 삭제'),
      ),
    ],
  );
}
