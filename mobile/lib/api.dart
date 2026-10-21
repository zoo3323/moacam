import 'dart:async';
import 'dart:convert';

import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;

class ApiException implements Exception {
  ApiException(this.message, this.status);
  final String message;

  /// HTTP 상태 코드. 서버에 닿지 못했으면 0.
  final int status;
  @override
  String toString() => message;
}

class Api {
  final storage = const FlutterSecureStorage();
  String base = const String.fromEnvironment(
    'MOACAM_SERVER',
    defaultValue: 'http://127.0.0.1:8080',
  );
  String? token;

  /// 서버가 로그인을 더 인정하지 않을 때 불린다. 저장된 로그인은 이미 지워진 상태다.
  void Function()? onSessionExpired;
  Future<void> load() async {
    base = await storage.read(key: 'server') ?? base;
    token = await storage.read(key: 'session');
  }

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
    if (next != base) {
      token = null;
      await storage.delete(key: 'session');
      await storage.delete(key: 'device');
    }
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
    req.headers.addAll({
      'Content-Type': 'application/json',
      'X-MoaCam': '1',
      if (device ?? token case final String auth)
        'Authorization': 'Bearer $auth',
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
      final userCall = device == null && claim == null;
      if (status == 401 &&
          userCall &&
          token != null &&
          !path.startsWith('/auth/')) {
        token = null;
        await storage.delete(key: 'session');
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
      );
    }
    return data;
  }

  Future<void> authenticate(String email, String password, String? name) async {
    final response = await call(
      name == null ? '/auth/login' : '/auth/register',
      method: 'POST',
      body: {'email': email, 'password': password, 'name': ?name},
    );
    token = response['token'];
    await storage.write(key: 'session', value: token);
  }

  Future<void> logout() async {
    try {
      await call('/auth/logout', method: 'POST', body: {});
    } on ApiException {
      // 서버에 닿지 못해도 이 기기에서는 로그아웃한다.
    } finally {
      token = null;
      await storage.delete(key: 'session');
    }
  }

  /// 계정과 내 집, 카메라 등록을 서버에서 지운다. 지워지면 이 기기의 로그인과 카메라 등록도 지운다.
  Future<void> deleteAccount(String password) async {
    await call('/account/delete', method: 'POST', body: {'password': password});
    token = null;
    await storage.delete(key: 'session');
    await storage.delete(key: 'device');
  }
}

String errorText(Object error) {
  if (error is String) return error;
  if (error is ApiException) return error.message;
  if (error is PlatformException) {
    return error.message ?? '기기에서 요청을 처리하지 못했어요.';
  }
  final text = error.toString();
  // 앱이 직접 만든 안내 문장만 그대로 보여 준다.
  if (text.startsWith('Exception: ')) return text.substring(11);
  return '문제가 생겼어요. 다시 시도해 주세요.';
}
