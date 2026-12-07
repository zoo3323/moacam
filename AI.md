# 모아캠 AI 안전 감지 (0.4.0)

독거 어르신 낙상·고립, 치매 어르신 야간 배회, 혼자 남은 반려동물의 이상행동을 **카메라 기기 안에서** AI가 감지해 가족에게 바로 알린다.
영상은 집 밖으로 나가지 않는다. 알림이 생길 때만 사진 한 장을 생성형 AI가 보고 한 줄 상황 설명을 붙이며, 사진은 서버에 저장하지 않는다(카메라별로 끌 수 있다).

## 서버 프로토콜

- 카메라 설정 `ai` (카메라마다, `cameras.ai`):
  `{ enabled, fall, inactivity, inactivityMin(1~720), night, nightStart(0~23), nightEnd(0~23), pet, sound, describe }`
  기본값 `{ enabled:true, fall:true, inactivity:true, inactivityMin:30, night:true, nightStart:0, nightEnd:5, pet:true, sound:true, describe:true }`
  - 카메라 기기: `GET /api/device/me` 응답의 `ai`, 웹소켓 `ready`의 `ai`, 바뀌면 `{type:'ai-config', ai}`
  - 관리자: `PATCH /api/cameras/:id/ai` (일부 값만 보내도 됨) → `{ai}`
  - `GET /api/cameras` 항목에 `ai`, `alerts`(최근 24시간 미확인 수)
- 카메라 기기 → 서버(웹소켓): `{type:'alert', alert:{kind, confidence(0~1), detail(≤160자), snapshot?(JPEG base64, ≤400KB)}}`
  - 같은 카메라·같은 종류는 3분 안에 다시 적지 않는다. 카메라당 시간당 30건까지. `ai.enabled=false`면 버린다(`test` 제외).
- 서버 → 시청자(웹소켓, 로그인한 앱·웹이 열어 둔 소켓 전부, 그 카메라 영상/소리 권한이 있는 사람만):
  `{type:'alert', alert:{id, cameraId, cameraName, kind, level, label, confidence, detail, summary, time, ackName, ackAt}}`
  같은 `id`로 다시 오면(생성형 설명이 붙었거나 누가 확인함) 덮어쓴다.
- `GET /api/alerts` 최근 50건, `POST /api/alerts/:id/ack` 확인 처리(누가 확인했는지 남음). 90일 보관.

## 알림 종류

| kind | 등급 | 이름 | 감지 방법 |
|---|---|---|---|
| `fall` | critical | 낙상 의심 | 포즈 추정: 1.5초 안에 골반 중심이 화면 높이의 20% 이상 급하강 + 몸통 기울기 55° 이상(누운 자세)이 3초 이상 유지 |
| `no-motion` | critical | 장시간 움직임 없음 | 화면 전체 움직임(프레임 차이)이 `inactivityMin`분 동안 기준 미만. 야간 시간대에는 판단하지 않음(수면) |
| `distress-sound` | critical | 비명·도움 요청 소리 | 소리 분류(YAMNet): Screaming·Shout·Yell·Crying·Wail·Groan 점수 0.35 이상이 5초 안에 2번 |
| `impact-sound` | warning | 충격·파손 소리 | YAMNet: Glass·Shatter·Smash·Breaking·Thump·Crash 점수 0.4 이상 |
| `night` | warning | 야간 이상 활동 | `nightStart~nightEnd` 시간에 사람이 보이고 움직임이 5분 중 60초 이상 (배회 의심) |
| `pet-restless` | warning | 반려동물 불안 행동 | 개·고양이 검출 후 3분 동안 70% 이상 보이며 이동 거리가 화면 폭의 6배 이상(서성임) |
| `pet-barking` | warning | 반려동물 지속 짖음·울음 | YAMNet: Bark·Howl·Whimper(dog)·Yip·Bow-wow·Growling·Meow·Caterwaul 점수 0.3 이상이 30초 중 절반 이상 |
| `pet-inactive` | warning | 반려동물 장시간 무반응 | 반려동물이 보이는데 `max(120, inactivityMin×4)`분 동안 거의 움직이지 않음 |
| `test` | info | 감지 시험 | 카메라 화면의 '감지 시험' 버튼 |

## 구현

- 웹(PC 카메라): MediaPipe Tasks Vision(PoseLandmarker lite, ObjectDetector EfficientDet-Lite0) + Tasks Audio(YAMNet). 초당 4장. 모델·wasm은 `web/public/ai/`에 직접 둔다(외부 CDN 없음).
- Android(공기계 카메라): Google ML Kit 포즈 감지 + 이미지 라벨링(개·고양이), 초당 2장 `captureFrame()`. 소리 분류는 아직 없음.
- 생성형 설명: Worker의 `OPENAI_API_KEY`가 있을 때 `OPENAI_VISION_MODEL`(기본 gpt-4.1-mini)로 한 문장 설명.
