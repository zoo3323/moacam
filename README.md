# 모아캠 MVP 0.2.0

공기계 Android 앱 또는 집 PC·노트북의 웹캠을 카메라로 사용하고, 로그인한 휴대폰에서 보는 홈캠. 이름은 임시다. Flutter Android + React 웹 + Node API/WebSocket + SQLite로 구현했다.

## 들어 있는 기능

| 기능 | 구현 |
|---|---|
| PC·노트북 카메라 | 10분 일회용 연결 링크 → 관리자 승인 → 내장·USB 카메라 선택 → 명시적 촬영 시작 |
| 공기계 카메라 | Android 앱 카메라 모드, 앞·뒤 카메라, 마이크 선택, 촬영 알림과 중지 |
| 시청 | Android 앱과 모바일·PC 웹에서 WebRTC 영상/소리 수신 |
| 상태 | 연결·마이크·시청자 수·마지막 연결, Android 배터리/전원 연결/실제 화면 전원 |
| 화면 관리 | Android 화면 유지 선택·검은 화면 표시, PC 브라우저 화면 유지 요청 |
| 가족 | 계정별 초대 수락, 카메라별 영상·소리·촬영 중지 권한 |
| 관리자 | 모든 카메라·가족 관리. 다른 관리자 지정·해제는 집 소유자만 |
| 연결 해제 | 가족·권한·기기 변경 시 진행 중인 시청도 종료, 주요 변경/시청 기록 |
| 기록·관리 | 앱과 웹 모두 접속 기록을 보고, 관리자는 카메라 이름 변경·새 연결 링크·연결 해제를 한다 |

브라우저가 전원 정보를 제공하지 않으면 `기기에서 확인할 수 없음`으로 표시한다. **PC 탭 상태는 모니터 전원 상태가 아니다.** PC가 잠자기·종료되거나 카메라 탭을 닫으면 촬영은 유지되지 않는다. 검은 화면 표시는 실제 화면 잠금이 아니며, Android에서 실제 화면을 끄려면 전원 버튼을 사용한다.

## 개발 서버 실행

Node.js 24 이상, npm, Android 빌드는 Flutter/Android SDK가 필요하다.

```sh
npm ci
npm --prefix web ci
cp .env.example .env
npm run build
npm start
```

Mac에서 `http://localhost:8080`을 연다. 이 주소는 같은 Mac에서만 쓴다. `http://192.168...`에서는 일반 브라우저가 카메라 사용을 허용하지 않을 수 있어 기기간 테스트는 HTTPS를 사용한다.

## HTTPS로 기기간 테스트

간단히 `npm run preview`를 실행하면 임시 주소를 받고 HTTPS용 서버까지 시작한다. Mac에서는 `scripts/preview.command`를 더블 클릭해도 된다. 출력된 주소를 앱에도 넣고, 종료할 때 Ctrl+C를 누른다. 이 명령은 cloudflared 설치와 웹 빌드가 필요하다.

수동으로 실행하려면 첫 터미널에서 임시 터널을 실행한다. 영상은 이 터널에 저장되지 않으며 API·연결 신호에 사용한다.

```sh
cloudflared tunnel --url http://127.0.0.1:8081 --no-autoupdate
```

출력된 `https://....trycloudflare.com` 주소를 두 번째 터미널의 `PUBLIC_URL`에 넣는다.

```sh
PORT=8081 PUBLIC_URL=https://여기에-터널-주소.trycloudflare.com \
DATABASE_PATH=./data/preview.sqlite TRUST_PROXY=1 NODE_ENV=production npm start
```

Android 로그인 화면의 `연결할 서버 주소`에도 **같은 HTTPS 주소**를 넣는다. 주소를 바꾸면 기기와 계정 인증을 초기화하므로 다시 로그인·등록한다. 터널 프로세스가 종료되면 주소가 작동하지 않는다. 임시 터널에는 운영 서비스의 가용성이 보장되지 않는다. [Cloudflare Quick Tunnels 공식 안내](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/).

HTTPS는 앱과 서버 연결을 준비한다. 서로 다른 Wi-Fi·통신사에서 WebRTC 직접 연결이 안 되면 별도의 TURN 중계 서버가 필요하다. 현재 임시 미리보기에는 TURN을 연결하지 않았다.

## 첫 사용 순서

1. 시청할 휴대폰에서 계정을 만든다. 첫 계정은 자신의 집 소유자가 된다.
2. **PC:** `카메라 추가`에서 PC·노트북을 고르고 링크를 집 PC에서 연다. 휴대폰에서 연결 요청을 승인한다. PC에서 `카메라 목록 확인`으로 사용할 장치를 고르고 `카메라 시작`을 누른다. 목록 확인은 카메라를 잠깐 켜서 확인 후 끄며, 송출은 시작하지 않는다.
3. **공기계:** Android 앱에 로그인하고 상단의 `이 폰을 카메라로`에서 직접 등록해 시작한다. 별도로 만든 공기계 연결 링크도 해당 화면에 붙여 넣을 수 있다. 카메라 권한을 허용하고 촬영 중에는 전원을 연결한다.
4. 시청하는 휴대폰에서는 카메라 목록의 `실시간 보기` → `시청 시작`을 누른다. 소리는 촬영 기기에서 켜져 있고 시청자에게 소리 권한이 있어야 전달된다.
5. `가족과 권한`에서 초대받을 이메일과 카메라별 허용 범위를 정한다. 생성한 링크를 직접 가족에게 전달한다. 가족은 그 이메일로 계정을 만들고 초대를 수락한다. 이메일 발송은 하지 않는다.

연결 링크는 10분간 일회용이며 관리자 승인이 필요하다. 가족 초대 링크는 24시간 동안 일회용이다. **24시간은 초대 수락 기한이며 수락한 가족의 권한 만료 시간이 아니다.** 권한 해제는 관리자가 실행한다. 동일한 카메라는 최대 4명이 동시에 시청한다.

## Android 빌드

```sh
cd mobile
flutter pub get
flutter analyze
flutter build apk --release --target-platform android-arm64 \
  --dart-define=MOACAM_SERVER=https://cam.example.com
```

출력: `mobile/build/app/outputs/flutter-apk/app-release.apk`. Android 7.0(API 24) 이상이 필요하다. arm64는 연결된 Galaxy S24+용이며 범용 APK는 `--target-platform`을 생략해 빌드한다. 현재 Android 템플릿의 release도 개발용 debug 서명이다. 스토어 출시는 별도 서명 키와 앱 정책 작업이 필요하다. release 앱은 HTTPS만 사용한다. iOS는 구현·빌드하지 않았다.

USB 개발 테스트에서는 debug APK와 `adb reverse tcp:8080 tcp:8080`으로 앱 주소 `http://127.0.0.1:8080`을 사용할 수 있다. 이 방법은 외부 접속이 아니다.

## 고정 HTTPS 서버와 TURN

Linux 서버용 예시는 `deploy/`에 있다. 고정 도메인의 DNS가 서버를 가리키고 80/443 포트를 열어야 한다. 도메인·호스팅·TURN은 자동으로 구매/배포하지 않았다.

```sh
cp deploy/.env.example deploy/.env
# deploy/.env의 MOACAM_DOMAIN을 실제 도메인으로 수정
docker compose --env-file deploy/.env -f deploy/compose.yaml up --build -d
```

앱과 Caddy는 각각 서버와 HTTPS 프록시를 담당한다. SQLite는 Docker `app_data` 볼륨에 저장된다. 예시는 현재 Mac에 Docker가 없어 실행 검증하지 않았다. [Caddy HTTPS 프록시 공식 안내](https://caddyserver.com/docs/quick-starts/reverse-proxy).

TURN은 공인 IP가 있는 별도 서버에 `deploy/turnserver.conf.example`을 실제 인증서·도메인·임의 secret으로 바꿔 구성한다. 앱 서버 `TURN_SECRET`에는 coturn의 `static-auth-secret`과 같은 값을 넣는다. `TURN_URLS` 예:

```dotenv
TURN_URLS=turn:turn.example.com:3478?transport=udp,turn:turn.example.com:3478?transport=tcp,turns:turn.example.com:5349?transport=tcp
TURN_SECRET=여기에-실제-임의-secret
```

Coturn의 UDP/TCP 3478, TCP 5349, UDP 49160–49200을 방화벽에서 허용한다. NAT 뒤의 TURN 서버는 `external-ip`와 포트 매핑도 구성한다. Caddy의 HTTPS 터널만으로 TURN의 UDP 릴레이를 대체할 수 없다. 서버는 10분 유효 HMAC 자격 증명을 만들어 클라이언트에 보내므로 고정 TURN 비밀번호를 앱에 넣지 않는다. [Coturn 공식 설정 예시](https://github.com/coturn/coturn/blob/master/examples/etc/turnserver.conf).

## 검증

```sh
npm test
npx playwright install chromium
npm run test:e2e
```

화면은 0.2.0에서 「라이브」 방향으로 전면 재구성했다(규칙은 `DESIGN.md`). 늘 밝은 화면이고 카메라 목록에 미리보기 사진은 없다.

서버 테스트 11개는 로그인·CSRF·다른 집 접근 차단·관리자 권한·일회용 토큰·실시간 권한 해제·기기 해제·촬영 중지와, 0.1.1에서 고친 집에서 빠진 가족의 복귀·기록의 이름 표시·상태 보고가 늦는 카메라의 연결 유지를 검증한다. 앱 테스트(`cd mobile && flutter test`) 18개는 상태 문구와 데이터 계층, 새 화면의 동작(라이브 목록, 연결 승인, 서버에 닿지 못할 때의 탈출, 꺼진 카메라, 권한 설정)을 검증한다. 브라우저 테스트 3개는 가상 카메라의 실제 WebRTC 영상 수신, 소리 제한 시 오디오 트랙 0개, 권한 해제 즉시 종료, 첫 촬영 전 장치 선택, 모바일 가입·로그아웃, 승인 대기 중 새로 고침, 촬영 중지 뒤 시청 재시작을 검증한다. 실제 고객 데이터나 반려동물 영상을 사용하는 테스트가 아니다.

HTTPS 임시 주소에서 API·WSS·브라우저 영상 수신을 별도로 확인했다. 두 브라우저는 Mac의 같은 네트워크에서 실행되어 **LTE·집 Wi-Fi 교차망 성공을 확인한 것은 아니다.** 실제 Android 실행과 화면 잠금 후 지속 촬영 결과는 `VALIDATION.md`에 따로 기록한다.

## 보안과 MVP 한계

- 비밀번호는 개별 salt와 scrypt로 저장한다. 사용자·카메라 인증을 분리하고 토큰은 서버에 해시로 저장한다. 웹 쿠키는 HttpOnly/SameSite이며 HTTPS에서는 Secure다. Android 토큰은 secure storage에 저장한다.
- 가족의 허용 범위는 서버가 확인하고 카메라가 해당 미디어 트랙만 보낸다. 권한 변경·해제 시 열린 연결도 종료한다. 촬영은 사용자 조작으로 시작하고 Android는 촬영 알림을 표시한다.
- 서버는 영상 파일을 저장하지 않는다. WebRTC 미디어는 DTLS-SRTP로 전송된다. TURN을 사용하면 암호화된 미디어가 TURN 서버를 경유한다. 이것은 서버나 단말이 침해돼도 안전하다는 보장은 아니다.
- **이메일 소유권 확인, 비밀번호 재설정, 계정/집 삭제, 분실 기기에서 모든 계정 세션 해제, 2단계 인증은 아직 없다.** 초대 이메일 일치는 계정 문자열 검사이며 실제 메일함 소유 확인이 아니다. 공개 서비스 출시 전 보완해야 한다.
- 장시간 촬영의 발열·배터리·Android 제조사별 백그라운드 정책과 서로 다른 통신사의 TURN 연결은 추가 실기기 검증이 필요하다. [Android 카메라 foreground service 공식 안내](https://developer.android.com/develop/background-work/services/fgs/service-types#camera).
- 녹화·이벤트 알림·양방향 음성·AI 분석·결제·스토어 배포는 포함하지 않았다. 이번 버전은 핵심 흐름을 검증하는 MVP다.

## 프로젝트 구조

`server/` API·권한·SQLite·시그널링, `web/` PC촬영·시청·관리(`src/pages/` 화면, `src/ui.tsx` 공통 부품, `src/style.css`), `mobile/` Android 촬영·시청·관리(`lib/screens/`, `lib/ui/`), `deploy/` 운영 설정 예시, `tool/brand/` 아이콘·글꼴 만들기. 환경값 `.env`와 데이터 `data/`는 소스 공유 파일에 넣지 않는다.

한국어 글꼴은 Pretendard 기반의 앱 내 별칭 MoaSans(본문)와 Black Han Sans(로고·제목)를 사용한다. 둘 다 SIL Open Font License이고 각 `fonts/` 폴더에 라이선스 파일을 포함했다. [Pretendard 원본 프로젝트](https://github.com/orioncactus/pretendard).
