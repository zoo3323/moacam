import 'package:firebase_auth/firebase_auth.dart';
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
  bool register = false, reset = false, busy = false, showServer = false;
  String error = '', notice = '';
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
      notice = '';
    });
    try {
      await widget.api.setBase(server.text);
      if (reset) {
        await widget.api.sendPasswordReset(email.text.trim());
        if (mounted) {
          setState(() => notice = '비밀번호를 다시 정하는 메일을 보냈어요. 메일함을 확인해 주세요.');
        }
        return;
      }
      if (register) {
        if (name.text.trim().isEmpty) throw Exception('이름을 입력해 주세요.');
        if (password.text.length < 12) {
          throw Exception('비밀번호는 12자 이상 입력해 주세요.');
        }
        await widget.api.register(
          email.text.trim(),
          password.text,
          name.text.trim(),
        );
      } else {
        await widget.api.signIn(email.text.trim(), password.text);
      }
      widget.onDone();
    } catch (e) {
      if (mounted) {
        setState(
          () => error = e is FirebaseAuthException ? authText(e) : errorText(e),
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> google() async {
    setState(() {
      busy = true;
      error = notice = '';
    });
    try {
      await widget.api.setBase(server.text);
      if (await widget.api.signInWithGoogle()) widget.onDone();
    } catch (e) {
      if (mounted) {
        setState(
          () => error = e is FirebaseAuthException ? authText(e) : errorText(e),
        );
      }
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
                Text(
                  reset
                      ? '비밀번호 다시 정하기'
                      : register
                      ? '모아캠 시작하기'
                      : '로그인',
                  style: text.titleLarge,
                ),
                if (register || reset) ...[
                  const SizedBox(height: 6),
                  Text(
                    reset
                        ? '가입한 이메일로 비밀번호를 다시 정하는 링크를 보내 드려요.'
                        : '가입한 이메일로 인증 메일이 가요.',
                    style: text.bodyMedium?.copyWith(color: MoaColors.sub),
                  ),
                ],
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
                if (!reset) ...[
                  const SizedBox(height: 12),
                  TextField(
                    controller: password,
                    obscureText: true,
                    decoration: InputDecoration(
                      labelText: '비밀번호',
                      helperText: register ? '12자 이상 입력해 주세요.' : null,
                    ),
                    onSubmitted: (_) => submit(),
                  ),
                ],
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
                if (notice.isNotEmpty) ...[
                  const SizedBox(height: 6),
                  Text(notice, style: text.bodyMedium),
                ],
                const SizedBox(height: 14),
                FilledButton(
                  onPressed: busy ? null : submit,
                  child: Text(
                    busy
                        ? '연결 중…'
                        : reset
                        ? '메일 보내기'
                        : register
                        ? '계정 만들기'
                        : '로그인',
                  ),
                ),
                if (!reset) ...[
                  const SizedBox(height: 10),
                  OutlinedButton(
                    onPressed: busy ? null : google,
                    child: const Text('Google 계정으로 계속하기'),
                  ),
                ],
                const SizedBox(height: 4),
                if (!register && !reset)
                  TextButton(
                    onPressed: () => setState(() {
                      reset = true;
                      error = notice = '';
                    }),
                    child: const Text('비밀번호를 잊었어요'),
                  ),
                TextButton(
                  onPressed: () => setState(() {
                    register = !register && !reset;
                    reset = false;
                    error = notice = '';
                  }),
                  child: Text(
                    register || reset ? '로그인으로 돌아가기' : '처음이에요 · 계정 만들기',
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// 로그인 다음 단계 화면(인증 메일 확인, 이름 정하기)의 공통 틀.
class _Step extends StatelessWidget {
  const _Step({
    required this.title,
    required this.body,
    required this.children,
  });
  final String title, body;
  final List<Widget> children;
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
                24,
                MoaShape.edge,
                24,
              ),
              children: [
                const Wordmark(size: 24),
                const SizedBox(height: 28),
                Text(title, style: text.titleLarge),
                const SizedBox(height: 8),
                Text(
                  body,
                  style: text.bodyMedium?.copyWith(color: MoaColors.sub),
                ),
                const SizedBox(height: 20),
                ...children,
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// 가입은 했지만 메일의 인증 링크를 아직 누르지 않은 상태.
class VerifyPage extends StatefulWidget {
  const VerifyPage({super.key, required this.api, required this.onDone});
  final Api api;
  final VoidCallback onDone;
  @override
  State<VerifyPage> createState() => _VerifyPageState();
}

class _VerifyPageState extends State<VerifyPage> {
  bool busy = false;
  String error = '', notice = '';

  Future<void> run(Future<void> Function() work) async {
    setState(() {
      busy = true;
      error = notice = '';
    });
    try {
      await work();
    } catch (e) {
      if (mounted) {
        setState(
          () => error = e is FirebaseAuthException ? authText(e) : errorText(e),
        );
      }
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => _Step(
    title: '메일함을 확인해 주세요',
    body:
        '가입한 이메일로 인증 메일을 보냈어요. 메일의 링크를 누른 뒤 아래 버튼을 눌러 주세요. '
        '메일이 안 보이면 스팸함도 확인해 주세요.',
    children: [
      if (error.isNotEmpty) ...[ErrorText(error), const SizedBox(height: 10)],
      if (notice.isNotEmpty) ...[Text(notice), const SizedBox(height: 10)],
      FilledButton(
        onPressed: busy
            ? null
            : () => run(() async {
                if (await widget.api.checkVerified()) {
                  widget.onDone();
                } else {
                  throw Exception('아직 인증되지 않았어요. 메일의 링크를 누른 뒤 다시 눌러 주세요.');
                }
              }),
        child: Text(busy ? '확인 중…' : '인증했어요'),
      ),
      TextButton(
        onPressed: busy
            ? null
            : () => run(() async {
                await widget.api.resendVerification();
                if (mounted) setState(() => notice = '인증 메일을 다시 보냈어요.');
              }),
        child: const Text('메일 다시 보내기'),
      ),
      TextButton(
        onPressed: busy
            ? null
            : () => run(() async {
                await widget.api.signOut();
                widget.onDone();
              }),
        child: const Text('다른 계정으로 로그인'),
      ),
    ],
  );
}

/// 인증까지 마쳤는데 서버에 아직 내 집이 없을 때(다른 기기에서 가입한 경우 등).
class NamePage extends StatefulWidget {
  const NamePage({super.key, required this.api, required this.onDone});
  final Api api;
  final VoidCallback onDone;
  @override
  State<NamePage> createState() => _NamePageState();
}

class _NamePageState extends State<NamePage> {
  final name = TextEditingController();
  bool busy = false;
  String error = '';
  @override
  void dispose() {
    name.dispose();
    super.dispose();
  }

  Future<void> submit() async {
    if (name.text.trim().isEmpty) {
      setState(() => error = '이름을 입력해 주세요.');
      return;
    }
    setState(() {
      busy = true;
      error = '';
    });
    try {
      await widget.api.ensureProfile(name.text.trim());
      widget.onDone();
    } catch (e) {
      if (mounted) setState(() => error = errorText(e));
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => _Step(
    title: '거의 다 됐어요',
    body: '가족에게 보일 이름을 정하면 나만의 집이 준비돼요.',
    children: [
      TextField(
        controller: name,
        maxLength: 30,
        decoration: const InputDecoration(labelText: '이름'),
        autofillHints: const [AutofillHints.name],
        onSubmitted: (_) => submit(),
      ),
      if (error.isNotEmpty) ...[ErrorText(error), const SizedBox(height: 10)],
      FilledButton(
        onPressed: busy ? null : submit,
        child: Text(busy ? '준비 중…' : '시작하기'),
      ),
      TextButton(
        onPressed: busy
            ? null
            : () async {
                await widget.api.signOut();
                widget.onDone();
              },
        child: const Text('다른 계정으로 로그인'),
      ),
    ],
  );
}
