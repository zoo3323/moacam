import 'dart:convert';

import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;

class Api {
  final storage = const FlutterSecureStorage();
  String base = const String.fromEnvironment(
    'MOACAM_SERVER',
    defaultValue: 'http://127.0.0.1:8080',
  );
  String? token;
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
    final response = await http.Response.fromStream(
      await req.send().timeout(const Duration(seconds: 15)),
    );
    final data = jsonDecode(response.body);
    if (response.statusCode >= 400) {
      throw Exception(data['error'] ?? '연결을 확인해 주세요.');
    }
    return data;
  }

  Future<void> authenticate(String email, String password, String? name) async {
    final response = await call(
      name == null ? '/auth/login' : '/auth/register',
      method: 'POST',
      body: {
        'email': email,
        'password': password,
        'name': ?name,
      },
    );
    token = response['token'];
    await storage.write(key: 'session', value: token);
  }

  Future<void> logout() async {
    try {
      await call('/auth/logout', method: 'POST', body: {});
    } finally {
      token = null;
      await storage.delete(key: 'session');
    }
  }
}

String errorText(Object error) =>
    error.toString().replaceFirst('Exception: ', '');
