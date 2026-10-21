import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';

import 'app.dart';
import 'firebase_options.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Firebase.initializeApp(options: firebaseOptions);
  // 인증·비밀번호 재설정 메일을 한국어로 보낸다.
  await FirebaseAuth.instance.setLanguageCode('ko');
  runApp(const MoaApp());
}
