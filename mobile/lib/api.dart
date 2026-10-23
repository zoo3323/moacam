import 'dart:async';
import 'dart:convert';

import 'package:firebase_auth/firebase_auth.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:http/http.dart' as http;

class ApiException implements Exception {
  ApiException(this.message, this.status, [this.code]);
  final String message;

  /// HTTP 상태 코드. 서버에 닿지 못했으면 0.
  final int status;

  /// 서버가 붙여 주는 까닭(`no-profile`, `verify-email`, `reauth`).
  final String? code;
  @override
  String toString() => message;
}

class Api {
  final storage = const FlutterSecureStorage();
  String base = const String.fromEnvironment(
    'MOACAM_SERVER',
    defaultValue: 'https://moacam.knj990327.workers.dev',
  );

  /// 로그인한 사람의 Firebase uid. 없으면 로그아웃 상태.
  String? user;

  /// 가입한 이메일의 인증 링크를 눌렀는지.
  bool verified = false;

  /// 서버가 로그인을 더 인정하지 않을 때 불린다. 이 기기의 로그인은 이미 지워진 상태다.
  void Function()? onSessionExpired;

  /// 구글 로그인의 서버용(웹) OAuth 클라이언트 ID. Firebase 콘솔의 구글 로그인 설정에 나온다.
  /// 이 값으로 받은 구글 ID 토큰을 Firebase가 확인한다.
  static const googleClientId = String.fromEnvironment(
    'MOACAM_GOOGLE_CLIENT_ID',
    defaultValue:
        '104061644020-ob2u1qhuu8s3eghv6ou8hjr0qtdps5jh.apps.googleusercontent.com',
  );

  // 로그인은 Firebase가 맡는다. 시험에서는 아래 메서드들을 바꿔 끼워 Firebase 없이 돈다.
  FirebaseAuth get _auth => FirebaseAuth.instance;

  /// 이 계정에 비밀번호가 있는지(구글로만 가입했으면 없다). 계정 삭제 때 무엇으로 본인 확인할지 정한다.
  bool get usesPassword =>
      _auth.currentUser?.providerData.any((p) => p.providerId == 'password') ??
      true;
  void _sync() {
    user = _auth.currentUser?.uid;
    verified = _auth.currentUser?.emailVerified ?? false;
  }

  Future<void> load() async {
    base = await storage.read(key: 'server') ?? base;
    _sync();
  }

  /// 서버에 붙일 로그인 토큰. Firebase가 만료 전에 알아서 새로 받는다.
  Future<String?> idToken() async => _auth.currentUser?.getIdToken();

  Future<void> setBase(String value) async {
    final uri = Uri.tryParse(value.trim());
    if (uri == null ||
        !['https', 'http'].contains(uri.scheme) ||
        uri.host.isEmpty ||
        uri.userInfo.isNotEmpty ||
        uri.hasQuery ||
        uri.hasFragment) {
      throw Exception('올바른 서버 주소를 입력해 주세요.');
    }
    if (!const bool.fromEnvironment('dart.vm.product')) {
      // HTTP is available only in development APKs; release Android disallows it.
    } else if (uri.scheme != 'https') {
      throw Exception('배포용 앱은 HTTPS 주소가 필요해요.');
    }
    final next = '${uri.scheme}://${uri.authority}';
    if (next != base) await storage.delete(key: 'device');
    base = next;
    await storage.write(key: 'server', value: base);
  }

  Future<dynamic> call(
    String path, {
    String method = 'GET',
    dynamic body,
    String? device,
    String? claim,
  }) async {
    final req = http.Request(method, Uri.parse('$base/api$path'));
    final userCall = device == null && claim == null;
    final String? auth;
    try {
      auth = device ?? (userCall ? await idToken() : null);
    } on FirebaseAuthException catch (e) {
      throw ApiException(authText(e), 0);
    }
    req.headers.addAll({
      'Content-Type': 'application/json',
      'X-MoaCam': '1',
      'Authorization': ?(auth == null ? null : 'Bearer $auth'),
      'X-Pair-Claim': ?claim,
    });
    if (body != null) req.body = jsonEncode(body);
    final http.Response response;
    try {
      response = await http.Response.fromStream(
        await req.send().timeout(const Duration(seconds: 15)),
      );
    } on TimeoutException {
      throw ApiException('서버 응답이 늦어요. 잠시 후 다시 시도해 주세요.', 0);
    } on Exception {
      throw ApiException('서버에 연결하지 못했어요. 인터넷과 서버 주소를 확인해 주세요.', 0);
    }
    dynamic data;
    try {
      data = jsonDecode(response.body);
    } on FormatException {
      data = null; // 서버 앞단이 JSON이 아닌 오류 페이지를 돌려준 경우
    }
    final status = response.statusCode;
    if (status >= 400) {
      if (status == 401 && userCall && user != null) {
        await signOut();
        onSessionExpired?.call();
      }
      throw ApiException(
        data is Map && data['error'] is String
            ? data['error']
            : status == 429
            ? '요청이 너무 많아요. 잠시 후 다시 시도해 주세요.'
            : status >= 500
            ? '서버가 응답하지 않아요. 잠시 후 다시 시도해 주세요.'
            : '요청을 처리하지 못했어요.',
        status,
        data is Map && data['code'] is String ? data['code'] : null,
      );
    }
    return data;
  }

  Future<void> signIn(String email, String password) async {
    await _auth.signInWithEmailAndPassword(email: email, password: password);
    _sync();
  }

  /// 계정을 만들고 인증 메일을 보낸다. 이름은 인증을 마친 뒤 집을 만들 때 쓴다.
  Future<void> register(String email, String password, String name) async {
    await storage.write(key: 'pendingName', value: name);
    final made = await _auth.createUserWithEmailAndPassword(
      email: email,
      password: password,
    );
    await made.user?.sendEmailVerification();
    _sync();
  }

  Future<void>? _googleReady;
  Future<GoogleSignInAccount?> _pickGoogle() async {
    if (googleClientId.isEmpty) throw Exception('구글 로그인이 아직 준비되지 않았어요.');
    _googleReady ??= GoogleSignIn.instance.initialize(
      serverClientId: googleClientId,
    );
    await _googleReady;
    try {
      return await GoogleSignIn.instance.authenticate();
    } on GoogleSignInException catch (e) {
      if (e.code == GoogleSignInExceptionCode.canceled ||
          e.code == GoogleSignInExceptionCode.interrupted) {
        return null;
      }
      throw Exception('구글 로그인을 하지 못했어요. 잠시 후 다시 시도해 주세요.');
    }
  }

  AuthCredential _googleCredential(GoogleSignInAccount account) {
    final token = account.authentication.idToken;
    if (token == null) throw Exception('구글 로그인을 하지 못했어요. 잠시 후 다시 시도해 주세요.');
    return GoogleAuthProvider.credential(idToken: token);
  }

  /// 구글 계정으로 로그인한다. 처음이면 구글 계정 이름으로 내 집을 만들 수 있게 이름을 적어 둔다.
  /// 사용자가 계정 고르기를 닫으면 false.
  Future<bool> signInWithGoogle() async {
    final account = await _pickGoogle();
    if (account == null) return false;
    await _auth.signInWithCredential(_googleCredential(account));
    final name = account.displayName?.trim();
    if (name != null && name.isNotEmpty) {
      await storage.write(
        key: 'pendingName',
        value: name.length > 30 ? name.substring(0, 30) : name,
      );
    }
    _sync();
    return true;
  }

  Future<void> sendPasswordReset(String email) =>
      _auth.sendPasswordResetEmail(email: email);

  Future<void> resendVerification() async =>
      _auth.currentUser?.sendEmailVerification();

  /// 메일의 인증 링크를 눌렀는지 Firebase에 다시 묻는다.
  Future<bool> checkVerified() async {
    await _auth.currentUser?.reload();
    _sync();
    if (verified) await _auth.currentUser?.getIdToken(true);
    return verified;
  }

  /// 서버에 내 집이 있는지 보고, 없으면 가입할 때 적은 이름으로 만든다.
  /// 이름을 몰라서 만들지 못하면 false.
  Future<bool> ensureProfile([String? name]) async {
    try {
      await call('/me');
      return true;
    } on ApiException catch (e) {
      if (e.code != 'no-profile') rethrow;
    }
    final chosen = name ?? await storage.read(key: 'pendingName');
    if (chosen == null || chosen.trim().isEmpty) return false;
    await call('/account', method: 'POST', body: {'name': chosen.trim()});
    await storage.delete(key: 'pendingName');
    return true;
  }

  Future<void> logout() => signOut();

  Future<void> signOut() async {
    try {
      await _auth.signOut();
      // 다음에 구글로 로그인할 때 계정을 다시 고르게 한다.
      if (_googleReady != null) await GoogleSignIn.instance.signOut();
    } finally {
      user = null;
      verified = false;
    }
  }

  /// 본인인지 다시 확인한 뒤(비밀번호, 구글로만 가입했으면 구글 계정) 계정과 내 집, 카메라 등록을
  /// 서버에서 지우고 Firebase 계정도 지운다. 지워지면 이 기기의 카메라 등록도 지운다.
  /// 구글 계정 고르기를 닫으면 아무것도 지우지 않고 false.
  Future<bool> deleteAccount([String password = '']) async {
    final account = _auth.currentUser;
    if (account?.email == null) throw Exception('다시 로그인한 뒤 시도해 주세요.');
    if (usesPassword) {
      await account!.reauthenticateWithCredential(
        EmailAuthProvider.credential(email: account.email!, password: password),
      );
    } else {
      final google = await _pickGoogle();
      if (google == null) return false;
      await account!.reauthenticateWithCredential(_googleCredential(google));
    }
    await account.getIdToken(true);
    await call('/account/delete', method: 'POST', body: {});
    await account.delete();
    user = null;
    verified = false;
    await storage.delete(key: 'device');
    if (_googleReady != null) await GoogleSignIn.instance.signOut();
    return true;
  }
}

/// Firebase 로그인 오류를 화면에 보일 말로 바꾼다.
String authText(FirebaseAuthException e) => switch (e.code) {
  'invalid-credential' ||
  'wrong-password' ||
  'user-not-found' ||
  'INVALID_LOGIN_CREDENTIALS' => '이메일 또는 비밀번호를 확인해 주세요.',
  'email-already-in-use' => '이미 등록된 이메일이에요. 로그인해 주세요.',
  'invalid-email' => '이메일 형식을 확인해 주세요.',
  'weak-password' => '비밀번호를 더 길게 만들어 주세요.',
  'too-many-requests' => '시도가 너무 많아요. 잠시 후 다시 시도해 주세요.',
  'network-request-failed' => '인터넷 연결을 확인해 주세요.',
  'requires-recent-login' => '보안을 위해 비밀번호를 한 번 더 입력해 주세요.',
  'account-exists-with-different-credential' =>
    '이 이메일은 비밀번호로 가입돼 있어요. 이메일과 비밀번호로 로그인해 주세요.',
  'user-mismatch' => '처음 로그인한 구글 계정을 골라 주세요.',
  _ => '로그인 요청을 처리하지 못했어요. 잠시 후 다시 시도해 주세요.',
};

String errorText(Object error) {
  if (error is String) return error;
  if (error is ApiException) return error.message;
  if (error is FirebaseAuthException) {
    // 계정 삭제에서 비밀번호가 틀린 경우도 여기로 온다.
    return error.code == 'wrong-password' || error.code == 'invalid-credential'
        ? '비밀번호가 맞지 않아요.'
        : authText(error);
  }
  if (error is PlatformException) {
    return error.message ?? '기기에서 요청을 처리하지 못했어요.';
  }
  final text = error.toString();
  // 앱이 직접 만든 안내 문장만 그대로 보여 준다.
  if (text.startsWith('Exception: ')) return text.substring(11);
  return '문제가 생겼어요. 다시 시도해 주세요.';
}
