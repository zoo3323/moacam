import 'package:flutter/material.dart';

import '../api.dart';
import '../ui/theme.dart';
import '../ui/widgets.dart';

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
  bool register = false, busy = false, showServer = false;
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
    setState(() {
      busy = true;
      error = '';
    });
    try {
      await widget.api.setBase(server.text);
      await widget.api.authenticate(
        email.text.trim(),
        password.text,
        register ? name.text.trim() : null,
      );
      widget.onDone();
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final text = Theme.of(context).textTheme;
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 480),
            child: ListView(
              padding: const EdgeInsets.fromLTRB(
                MoaShape.edge,
                12,
                MoaShape.edge,
                24,
              ),
              children: [
                // 첫 화면의 얼굴: 카메라 이름 판과 같은 노란 판.
                Container(
                  height: 208,
                  padding: const EdgeInsets.fromLTRB(16, 14, 16, 12),
                  decoration: BoxDecoration(
                    color: MoaColors.yellow,
                    borderRadius: BorderRadius.circular(MoaShape.plate),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Wordmark(size: 24),
                      const Spacer(),
                      FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: Alignment.bottomLeft,
                        child: Text(
                          '우리 집을\n조금 더 가까이.',
                          textScaler: TextScaler.noScaling,
                          style: display(40, height: 1.12),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
                Text(
                  '공기계와 PC 카메라로 시작하는 모아캠.',
                  style: text.bodyMedium?.copyWith(color: MoaColors.sub),
                ),
                const SizedBox(height: 22),
                Text(register ? '모아캠 시작하기' : '로그인', style: text.titleLarge),
                const SizedBox(height: 14),
                if (register) ...[
                  TextField(
                    controller: name,
                    textInputAction: TextInputAction.next,
                    decoration: const InputDecoration(labelText: '이름'),
                    autofillHints: const [AutofillHints.name],
                  ),
                  const SizedBox(height: 12),
                ],
                TextField(
                  controller: email,
                  keyboardType: TextInputType.emailAddress,
                  textInputAction: TextInputAction.next,
                  decoration: const InputDecoration(labelText: '이메일'),
                  autofillHints: const [AutofillHints.email],
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: password,
                  obscureText: true,
                  decoration: const InputDecoration(
                    labelText: '비밀번호',
                    helperText: '12자 이상 입력해 주세요.',
                  ),
                  onSubmitted: (_) => submit(),
                ),
                const SizedBox(height: 6),
                Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton(
                    style: TextButton.styleFrom(
                      padding: EdgeInsets.zero,
                      foregroundColor: MoaColors.sub,
                    ),
                    onPressed: () => setState(() => showServer = !showServer),
                    child: Text(showServer ? '연결할 서버 주소 접기' : '연결할 서버 주소'),
                  ),
                ),
                if (showServer) ...[
                  TextField(
                    controller: server,
                    keyboardType: TextInputType.url,
                    decoration: const InputDecoration(
                      labelText: '서버 주소',
                      hintText: 'https://cam.example.com',
                      helperText: '주소를 바꾸면 이 폰의 로그인과 카메라 등록이 지워져요.',
                      helperMaxLines: 2,
                    ),
                  ),
                  const SizedBox(height: 8),
                ],
                if (error.isNotEmpty) ...[
                  const SizedBox(height: 6),
                  ErrorText(error),
                ],
                const SizedBox(height: 14),
                FilledButton(
                  onPressed: busy ? null : submit,
                  child: Text(
                    busy
                        ? '연결 중…'
                        : register
                        ? '계정 만들기'
                        : '로그인',
                  ),
                ),
                const SizedBox(height: 4),
                TextButton(
                  onPressed: () => setState(() {
                    register = !register;
                    error = '';
                  }),
                  child: Text(register ? '이미 계정이 있어요 · 로그인' : '처음이에요 · 계정 만들기'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
