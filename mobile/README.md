# 모아캠 Android

촬영/시청/가족 권한 앱이다. 프로젝트 루트의 `README.md`에서 전체 실행 순서와 제약을 확인한다.

```sh
flutter pub get
flutter analyze
flutter build apk --release --target-platform android-arm64 \
  --dart-define=MOACAM_SERVER=https://cam.example.com
```

서버 주소는 로그인 화면에서도 변경할 수 있다. release 빌드는 HTTPS가 필요하다. 개발용 서명으로 빌드하므로 스토어 배포 시 정식 서명 키를 별도로 설정한다.
