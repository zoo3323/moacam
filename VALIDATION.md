# MVP 검증 기록

2026-10-13, MacBook Air 개발 환경. 테스트 계정과 테스트 카메라만 사용했다. 아래 범위의 성공을 확인한 것이며 공개 서비스 보안 인증이나 장기 안정성 검증이 아니다.

| 검증 | 결과 | 실제 범위 |
|---|---|---|
| 서버 통합 테스트 | 8/8 통과 | 계정, CSRF, 다른 집 접근 차단, 관리자 제한, 일회용 페어링/시그널링, 권한·기기 해제, 촬영 중지 |
| 브라우저 E2E | 2/2 통과 | 가상 카메라의 실제 RTC 영상 수신, 오디오 제한 시 트랙 0개, 실시간 해제, 첫 촬영 전 장치 선택, 모바일 가입·로그아웃 |
| React 빌드 | 통과 | TypeScript·Vite production build |
| Flutter analyze | 통과 | No issues found |
| Android debug / release 빌드 | 통과 | Flutter 3.47.7, Galaxy S24+용 arm64, 0.1.0+1 |
| HTTPS/WSS | 통과 | 임시 Cloudflare 주소에서 실제 API·시그널링·브라우저 영상 수신 |
| preview 실행 도구 | 통과 | 새 임시 주소 발급, HTTPS health 응답, Ctrl+C 종료 |
| 갤럭시 로그인·PC 시청 | 통과 | Android 16, 실제 앱에서 가상 PC 카메라 영상 확인 |
| MacBook 내장 카메라 → 갤럭시 | 통과 | 이 Mac의 Edge에서 MacBook Air 카메라 (0000:0001) 직접 선택, 갤럭시 앱에서 실제 영상 표시와 실시간 확인, 촬영 중지 후 수신 종료 |
| 갤럭시 실제 카메라 송출 | 통과 | 실제 카메라를 PC 브라우저에서 수신, 사생활 영상 파일은 저장하지 않음 |
| 실제 전원·배터리·화면 상태 | 통과 | native 보고 배터리 94%, 전원 연결, 화면 켜짐→꺼짐 |
| 화면 끈 상태 촬영 | 통과 | 약 40초 동안 프레임 303→890, 수신 영상 720×1280, foreground camera 서비스 유지 |
| 원격 촬영 중지 | 통과 | camera capturing=false, 시청자 0, native foreground 서비스 종료 |
| LTE와 집 Wi-Fi 교차망 | 미검증 | 현재 TURN 미연결, 임시 HTTPS 성공과 별개 |
| Android 마이크·영상 전송 | 통과 | 최종 release의 실제 카메라·마이크 트랙 2개를 PC에서 수신; 물리 스피커 청취 평가는 별도 |
| Android 소리 제한·권한 해제 | 통과 | 소리를 켠 실기기 카메라에서 가족은 영상 1/오디오 0트랙, 권한 해제 시 즉시 종료 |
| 최종 release 시청 회귀 | 통과 | 앱 유지, 실시간 연결, 시청 중 시작 버튼 비활성화, 종료 후 다시 시작 가능 |
| 24시간 촬영·발열·여러 제조사 | 미검증 | Galaxy S24+ 짧은 동작 확인 |
| Linux Docker·Caddy·coturn 예시 | 미실행 | 해당 서버/도메인/인증서 미설정 |

## 실제 기기에서 잡은 종료 문제

시청 시작 시 `libjingle_peerconnection_so`가 종료됐다. `ACCESS_NETWORK_STATE` 미선언으로 WebRTC network monitor가 SecurityException을 내는 것이 로그에 확인됐다. `scripts/device/check-viewer.py`가 수정 전에 앱 프로세스 종료로 실패하고, 이 권한을 추가한 debug 앱에서 `실시간` 연결 상태로 통과했다. 공식 플러그인 요구사항의 CHANGE_NETWORK_STATE·MODIFY_AUDIO_SETTINGS도 최종 manifest에 선언했다.

실기기 회귀 검사에는 로그인된 앱과 `PC 연결 테스트`라는 이름의 살아 있는 테스트 카메라가 필요하다. 테스트는 모아캠만 force-stop하고 다시 실행한다.

```sh
uv run --no-project python scripts/device/check-viewer.py \
  --serial YOUR_ANDROID_SERIAL --adb /path/to/adb
```

## 화면 검토 범위

웹 1440×1000과 390×844 viewport/fullPage 캡처를 확인했다. 별도 reviewer가 모바일 로그아웃·송출 전 카메라 선택·방향 기록의 세 수정사항을 resolved로 평가했다. 전용 impeccable reviewer/documenter 역할이 도구에 없어 fresh default 역할로 대체했다. 승인된 이미지 시안이 없으며 미술 방향 선택 라운드를 거치지 않은 사실을 기록했다.

Android는 실제 Galaxy S24+의 dark 테마 카메라 목록·시청 화면을 캡처했다. Native reviewer가 시청 중 시작 버튼 문제를 제기했고 수정 후 해당 한 건을 resolved/ship으로 평가했다. 밝은 테마·큰 글자·태블릿·접근성 전체를 검증했다고 주장하지 않는다.

연결 주소는 임시이며 서버/터널 프로세스와 Mac의 실행 상태에 의존한다. 앱을 오래 쓰려면 고정 HTTPS 서버·TURN 구성 및 공개 서비스용 계정 보완이 필요하다.
