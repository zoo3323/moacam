# 모아캠 Android

촬영/시청/가족 권한 앱이다. 프로젝트 루트의 `README.md`에서 전체 실행 순서와 제약을 확인한다.

```sh
flutter pub get
flutter analyze
flutter build apk --release --target-platform android-arm64 \
  --dart-define=MOACAM_SERVER=https://cam.example.com
```

서버 주소는 로그인 화면에서도 변경할 수 있다. release 빌드는 HTTPS가 필요하다. 개발용 서명으로 빌드하므로 스토어 배포 시 정식 서명 키를 별도로 설정한다.

## 화면 구조

`lib/app.dart`(시작), `lib/screens/`(로그인·카메라 홈·실시간 보기·이 폰을 카메라로·가족·기록·우리 집), `lib/ui/theme.dart`(색·글꼴·버튼 모양), `lib/ui/widgets.dart`(로고, 카메라 이름 판, 글자 칸, 줄, 탭 줄), `lib/models.dart`·`lib/store.dart`(서버 값과 상태). 화면 규칙은 루트의 `DESIGN.md`를 따른다. 늘 밝은 화면이다.

```sh
flutter test                 # 단위·화면 시험
# 폰 없이 화면을 그림으로 뽑아 보기(견본 데이터)
MOA_RENDER_OUT=/tmp/moa-screens flutter test test/render/render_screens_test.dart
MOA_RENDER_OUT=/tmp/moa-screens MOA_RENDER_TEXT_SCALE=1.3 flutter test test/render/render_screens_test.dart
```

아이콘과 글꼴은 `tool/brand/`의 스크립트로 다시 만든다(`make_icons.py`, `make_fonts.py`).
