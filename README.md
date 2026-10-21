# 모아캠 0.3.0 (서버 전환 중)

공기계 Android 앱 또는 집 PC·노트북의 웹캠을 카메라로 사용하고, 로그인한 휴대폰에서 보는 홈캠. 이름은 임시다. Flutter Android + React 웹으로 만들고, 서버는 Cloudflare Workers(Durable Object + SQLite) 무료 플랜에서, 로그인은 Firebase Authentication 무료 플랜에서 돈다.

> **0.3.0:** 서버는 `https://moacam.knj990327.workers.dev`(Cloudflare 무료 주소)에 있다. 가입하면 인증 메일이 가고, 링크를 누른 뒤에야 쓸 수 있다. 브라우저 테스트(`web/e2e`)와 웹 화면 캡처(`.impeccable/review/shots.mjs`)는 아직 옛 가입 방식이라 Firebase 시험 환경을 갖춘 뒤 다시 맞춰야 한다.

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

## 서버 구조

집마다, 사람마다 객체를 따로 둔다. 사용자가 늘어도 한 객체에 일이 몰리지 않고, 한 집에 문제가 생겨도 다른 집은 그대로 돈다.

- `worker/src/front.js`: 앞단. Firebase 토큰과 요청 출처를 확인하고 알맞은 객체로 넘긴다. 상태가 없어서 Worker가 그대로 맡는다.
- `worker/src/home.js`: 집 하나. 카메라·가족·권한·초대·기록·시그널링·시청 한도. Cloudflare에서는 집 ID마다 Durable Object(`Hub`) 하나다.
- `worker/src/person.js`: 사람 하나. 이름, 지금 보는 집, 속한 집 목록. Firebase uid마다 Durable Object(`Person`) 하나다. 누가 어느 집 구성원인지는 집 객체가 최종 판단하고, 바뀌면 사람 객체에 알린다.
- 기기 토큰·연결 링크·초대 링크·웹소켓 입장권은 모두 `집ID.비밀값` 모양이다. 앞단은 점 앞부분으로 보낼 집을 정하고, 진짜인지는 그 집이 해시로 확인한다. 그래서 중앙 색인이 없다.
- `worker/src/worker.js`: Cloudflare 진입점. 웹소켓은 hibernation 방식이라 쉬는 연결에는 요금(무료 한도)이 쌓이지 않는다.
- `worker/src/auth.js`: Firebase ID 토큰 확인(구글 공개 키로 서명·발급처·대상·만료 검사). 이메일 인증을 마친 계정만 받는다.
- `worker/node.mjs`: 같은 코드를 Node 서버 한 대로 돌린다(객체마다 SQLite 파일 하나, `data/homes/`·`data/people/`). 맥 개발·테스트용이고, 나중에 서버 한 대로 옮길 때도 쓴다.

무료 한도를 아끼려고 카메라 상태는 소켓에만 두고 DB에는 상태가 바뀔 때·5분마다·끊길 때만 쓴다. 시청 확인("계속 볼까요?")과 정리는 시청이 있을 때만 알람으로 깨운다.

## 개발 서버 실행 (맥)

Node.js 24 이상이 필요하다.

```sh
npm ci
npm --prefix web ci
cp .env.example .env   # FIREBASE_PROJECT_ID를 채운다
npm run build
npm run dev
```

`http://localhost:8080`을 연다. 웹 개발 서버(`npm --prefix web run dev`)는 `/api`·`/signal`을 8080으로 넘긴다.

## Cloudflare 배포

1. `wrangler.jsonc`의 `vars`에 `FIREBASE_PROJECT_ID`와 `PUBLIC_URL`(`https://moacam.<서브도메인>.workers.dev`)을 넣는다.
2. `npx wrangler login` 뒤 `npm run deploy`.
3. Firebase 콘솔 > Authentication > 설정 > 승인된 도메인에 workers.dev 주소를 넣는다.

TURN(서로 다른 망에서 직접 연결이 막힐 때의 중계)은 아직 켜지 않았다. Cloudflare Realtime TURN 키를 만들면 `TURN_KEY_ID`·`TURN_KEY_TOKEN`(비밀 값은 `wrangler secret put`)으로 켠다. 응답 형식은 켤 때 실제로 확인해야 한다. 한도는 `MAX_CAMERAS_PER_HOME`, `MAX_MEMBERS_PER_HOME`, `MAX_VIEWERS_PER_CAMERA`, `MAX_VIEWERS_PER_HOME`, `WATCH_CHECK_MS`, `WATCH_ANSWER_MS`로 바꿀 수 있다.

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

## 검증

```sh
npm test
npx playwright install chromium
npm run test:e2e
```

화면은 0.2.0에서 「라이브」 방향으로 전면 재구성했다(규칙은 `DESIGN.md`). 늘 밝은 화면이고 카메라 목록에 미리보기 사진은 없다.

서버 테스트 19개(`npm test`, Node에서 같은 서버 코드를 돌린다)는 Firebase 토큰 검사(다른 키·다른 프로젝트·만료·미인증 거부)·CSRF·다른 집 접근 차단·관리자 권한·일회용 토큰·실시간 권한 해제·기기 해제·촬영 중지·집에서 빠진 가족의 복귀·기록의 이름 표시·상태 보고가 늦는 카메라의 연결 유지·계정 삭제(5분 안 재로그인 필요)·사용량 한도·"계속 볼까요?"·집끼리의 분리(다른 집 ID를 붙인 토큰 거부)·두 집에 속한 사람의 집 전환과 역할 변경 반영을 검증한다. `node worker/test/runtime.mjs`는 같은 서버를 Cloudflare 실행 환경(wrangler dev)에서 띄워 가입·카메라 등록·웹소켓 ping 자동 응답·시청 신호·알람으로 묻는 "계속 볼까요?"·원격 중지·다른 집 초대 수락과 내보내기(객체 사이 호출)·계정 삭제·보안 헤더를 확인한다. 앱 테스트(`cd mobile && flutter test`) 18개는 상태 문구와 데이터 계층, 새 화면의 동작(라이브 목록, 연결 승인, 서버에 닿지 못할 때의 탈출, 꺼진 카메라, 권한 설정)을 검증한다. 브라우저 테스트(웹 로그인 전환 뒤 다시 맞춰야 함)는 가상 카메라의 실제 WebRTC 영상 수신, 소리 제한 시 오디오 트랙 0개, 권한 해제 즉시 종료, 첫 촬영 전 장치 선택, 모바일 가입·로그아웃, 승인 대기 중 새로 고침, 촬영 중지 뒤 시청 재시작을 검증한다. 실제 고객 데이터나 반려동물 영상을 사용하는 테스트가 아니다.

HTTPS 임시 주소에서 API·WSS·브라우저 영상 수신을 별도로 확인했다. 두 브라우저는 Mac의 같은 네트워크에서 실행되어 **LTE·집 Wi-Fi 교차망 성공을 확인한 것은 아니다.** 실제 Android 실행과 화면 잠금 후 지속 촬영 결과는 `VALIDATION.md`에 따로 기록한다.

## 보안과 MVP 한계

- 로그인·비밀번호·이메일 인증·비밀번호 재설정은 Firebase Authentication이 맡고, 서버는 비밀번호를 갖지 않는다. 카메라 기기 인증은 따로 두고 기기 토큰은 서버에 해시로 저장한다. 웹 카메라 쿠키는 HttpOnly/SameSite이며 HTTPS에서는 Secure다.
- 가족의 허용 범위는 서버가 확인하고 카메라가 해당 미디어 트랙만 보낸다. 권한 변경·해제 시 열린 연결도 종료한다. 촬영은 사용자 조작으로 시작하고 Android는 촬영 알림을 표시한다.
- 서버는 영상 파일을 저장하지 않는다. WebRTC 미디어는 DTLS-SRTP로 전송된다. TURN을 사용하면 암호화된 미디어가 TURN 서버를 경유한다. 이것은 서버나 단말이 침해돼도 안전하다는 보장은 아니다.
- 초대는 이메일 인증을 마친 계정의 이메일과 맞아야 수락된다. 2단계 인증은 아직 없다.
- 장시간 촬영의 발열·배터리·Android 제조사별 백그라운드 정책과 서로 다른 통신사의 TURN 연결은 추가 실기기 검증이 필요하다. [Android 카메라 foreground service 공식 안내](https://developer.android.com/develop/background-work/services/fgs/service-types#camera).
- 녹화·이벤트 알림·양방향 음성·AI 분석·결제·스토어 배포는 포함하지 않았다. 이번 버전은 핵심 흐름을 검증하는 MVP다.

## 프로젝트 구조

`worker/` 서버(API·권한·SQLite·시그널링), `web/` PC촬영·시청·관리(`src/pages/` 화면, `src/ui.tsx` 공통 부품, `src/style.css`), `mobile/` Android 촬영·시청·관리(`lib/screens/`, `lib/ui/`), `tool/brand/` 아이콘·글꼴 만들기. 환경값 `.env`와 데이터 `data/`는 소스 공유 파일에 넣지 않는다.

한국어 글꼴은 Pretendard 기반의 앱 내 별칭 MoaSans(본문)와 Black Han Sans(로고·제목)를 사용한다. 둘 다 SIL Open Font License이고 각 `fonts/` 폴더에 라이선스 파일을 포함했다. [Pretendard 원본 프로젝트](https://github.com/orioncactus/pretendard).
