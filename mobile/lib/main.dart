import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';

import 'app.dart';
import 'firebase_options.dart';
import 'notify.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Firebase.initializeApp(options: firebaseOptions);
  // 인증·비밀번호 재설정 메일을 한국어로 보낸다.
  await FirebaseAuth.instance.setLanguageCode('ko');
  // AI 안전 알림을 기기 알림으로 띄울 준비(알림 권한을 묻는다).
  await AlertNotifier.instance.init();
  runApp(const MoaApp());
}
