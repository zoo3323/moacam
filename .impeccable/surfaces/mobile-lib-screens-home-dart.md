---
version: 1
slug: "mobile-lib-screens-home-dart"
primary_target: "mobile/lib/screens/home.dart"
related_targets: ["web/src/App.tsx"]
---

# 카메라 홈과 실시간 보기 (앱·웹 공통)

범위: 안드로이드 앱의 모든 화면과 웹의 모든 화면. 방문자 모드: Operate. 사용자: 집을 비운 동안 집과 반려동물을 확인하는 사람, 관리자, 제한된 권한의 가족. 할 일: 지금 켜진 카메라를 찾아 본다. 제약: 목록에 미리보기 사진이 없다(서버가 영상을 받지 않는다). 늘 밝은 화면.

## Direction contract

THESIS: 카메라는 채널, 켜진 카메라는 라이브. 사진이 없으므로 카메라 이름이 곧 그림이다. 회색 바탕의 흰 둥근 카드 목록을 거부한다.

OWN-WORLD: 흰 바탕, 노랑 `#FFD60A`, 검정 글자, 라이브 빨강 `#E8112D`, 방송 자막 글꼴 Black Han Sans. 색 판, 글자 칸, 1px 선, 노란 3px 줄.

STORY: 색이 찬 판이 켜진 카메라임을 알고, 누르면 방송이 나온다고 믿고, 눌러서 본다.

FIRST VIEWPORT: 로고와 `카메라 추가`, `라이브 2`, 화면 폭의 이름 판 둘(LIVE 딱지·시청자 수·큰 이름), 아래 꺼진 카메라 줄.

FORM: 방송 플랫폼형(사용자가 고른 익숙한 길, 내 목록 밖). 추첨 키 7a8142f8.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
