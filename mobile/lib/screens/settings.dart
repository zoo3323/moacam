import 'package:flutter/material.dart';

import '../api.dart';
import '../models.dart';
import '../store.dart';
import '../ui/theme.dart';
import '../ui/widgets.dart';
import 'home.dart';

/// 우리 집: 내 계정, 집 고르기, 초대 수락, 로그아웃.
class SettingsTab extends StatefulWidget {
  const SettingsTab({
    super.key,
    required this.api,
    required this.store,
    required this.onLeave,
  });
  final Api api;
  final HomeStore store;
  final Future<void> Function() onLeave;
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
      ],
    );
  }
}
