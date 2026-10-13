---
name: 모아캠
description: 익숙한 기기로 집과 반려동물을 확인하는 카메라 운영 MVP
colors:
  primary: "#184e43"
  primary-hover: "#103f35"
  text: "#22362f"
  muted: "#586b61"
  page: "#f7f8f4"
  surface: "#ffffff"
  soft: "#ecf0e8"
  line: "#dbe2da"
  field-line: "#bac9bd"
  secondary-text: "#244e3e"
  secondary-hover: "#dde7da"
  danger: "#a92f30"
  danger-surface: "#fbe9e6"
  danger-hover: "#f6d8d3"
  video: "#172a24"
  focus: "#609783"
typography:
  headline:
    fontFamily: "MoaSans, sans-serif"
    fontSize: "34px"
    fontWeight: 700
    lineHeight: 1.3
    letterSpacing: "-0.035em"
  title:
    fontFamily: "MoaSans, sans-serif"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: 1.4
    letterSpacing: "-0.025em"
  subtitle:
    fontFamily: "MoaSans, sans-serif"
    fontSize: "16px"
    fontWeight: 700
    lineHeight: 1.5
  body:
    fontFamily: "MoaSans, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.8
  label:
    fontFamily: "MoaSans, sans-serif"
    fontSize: "14px"
    fontWeight: 700
  caption:
    fontFamily: "MoaSans, sans-serif"
    fontSize: "12px"
    fontWeight: 400
    lineHeight: 1.6
rounded:
  field: "8px"
  action: "10px"
  media: "14px"
spacing:
  compact: "8px"
  control-gap: "10px"
  field: "14px"
  standard: "16px"
  action: "18px"
  mobile-edge: "20px"
  section: "24px"
  medium-edge: "28px"
  group: "32px"
  desktop-edge: "48px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.surface}"
    typography: "{typography.label}"
    rounded: "{rounded.action}"
    padding: "12px 18px"
  button-primary-hover:
    backgroundColor: "{colors.primary-hover}"
  button-secondary:
    backgroundColor: "{colors.soft}"
    textColor: "{colors.secondary-text}"
    typography: "{typography.label}"
    rounded: "{rounded.action}"
    padding: "12px 18px"
  button-secondary-hover:
    backgroundColor: "{colors.secondary-hover}"
  button-danger:
    backgroundColor: "{colors.danger-surface}"
    textColor: "{colors.danger}"
    typography: "{typography.label}"
    rounded: "{rounded.action}"
    padding: "12px 18px"
  button-danger-hover:
    backgroundColor: "{colors.danger-hover}"
  field:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.field}"
    padding: "12px 14px"
  media-panel:
    backgroundColor: "{colors.video}"
    rounded: "{rounded.media}"
---

# Design System: 모아캠

## Overview

**Creative North Star: "녹색 카메라 운영 화면"**

집을 비운 사람이 지금 확인할 카메라와 허용된 작업을 찾는 운영 화면이다. 따뜻한 회백색 바탕, 짙은 녹색 작업 버튼, 한국어 제목과 상태 문장이 구현의 중심이다. 정보는 평면적인 구분선과 옅은 면으로 묶고, 영상은 어두운 영역에 둔다.

이 문서는 `web/src/style.css`, `web/src/App.tsx`, `mobile/lib/main.dart`에서 관찰한 구현 기록이다. 시청 작업 상태는 `mobile/lib/rtc.dart`의 연결 수명주기도 근거로 한다. 사용자 승인은 Flutter Android 앱·React PC 웹·연결 서버 및 코드로 기능을 먼저 검증하는 방식에 관한 것이다. 승인된 이미지 시안이나 완료된 미술 방향 선택 라운드는 없다. 웹 리뷰의 ship 판정은 기존 세 수정사항에 한정된다.

Android는 실제 Galaxy의 dark 모드 카메라 목록과 시청 화면을 `.impeccable/review/phone-android.png`·`viewer-android.png`에서 확인했다. 최종 release APK의 `scripts/device/check-viewer.py` 회귀검사는 실시간 연결, 시청 중 시작 비활성화, 종료 후 다시 시작 가능을 확인했다. `.impeccable/review/native-verdict.md`의 ship 판정은 시청 작업 상태 한 건의 수정 확인 범위다. 이 두 화면의 확인을 light 모드·큰 글자·태블릿·전체 접근성 검증으로 확대하지 않는다.

**Key Characteristics:**
- 짙은 녹색의 핵심 작업과 차분한 회백색 바탕
- 그림자 없는 구분선·색면 위계
- 한국어 제목·상태·권한 문장
- 원본 비율을 보존하는 영상 영역

## Colors

녹색의 농도를 조작과 정보 면에 나누고, 회백색과 흰색으로 읽을 영역을 확보한다. 값의 기준은 frontmatter이며 아래는 용도 설명이다.

### Primary

- **짙은 숲 녹색** (`primary`, `primary-hover`): 주요 버튼과 브랜드 표식. 호버에서는 더 짙어진다.
- **옅은 녹색 면** (`soft`, `secondary-hover`, `secondary-text`): 보조 조작의 바탕과 글자. 주 버튼보다 낮은 강조를 갖는다.

### Secondary

- **중지의 적갈색** (`danger`, `danger-surface`, `danger-hover`): 촬영 중지·연결 해제 등 위험 조작에 대응한다.

### Neutral

- **따뜻한 회백색** (`page`): 웹 본문과 Android light scaffold의 공통 바탕.
- **읽기용 흰색** (`surface`): 웹 입력란과 기본 버튼의 글자.
- **녹색을 띤 먹색** (`text`): 웹 본문·입력 글자.
- **차분한 회녹색** (`muted`): 보조 설명과 상태 항목명.
- **옅은 구분선** (`line`, `field-line`): 행 구분과 입력 외곽선.
- **영상의 짙은 바탕** (`video`): 시청·송출 영상의 빈 여백.
- **포커스의 중간 녹색** (`focus`): 웹 키보드 포커스 외곽선.

### Named Rules

**The Labeled State Rule.** 촬영·연결 상태는 색점만으로 전달하지 않고 상태 문장과 함께 표시한다.

Android는 공통 녹색을 `ColorScheme.fromSeed`에 전달하고 light/dark 색을 Material 3에서 생성한다. 생성된 모든 색을 고정 웹 팔레트로 간주하지 않는다.

## Typography

**Display Font:** MoaSans, sans-serif fallback.
**Body Font:** MoaSans, sans-serif fallback.

**Character:** MoaSans는 앱에 포함한 Pretendard 기반 별칭이다. 웹은 regular·bold 두 파일, Android는 같은 family의 두 asset을 사용한다. 장식용 별도 서체보다 한국어 글자의 선명한 굵기 차이에 의존한다.

### Hierarchy

- **Headline:** 페이지 제목. 작은 웹 화면에서는 (28px)로 줄인다.
- **Title:** 카메라 이름과 주요 하위 제목. 화면별 제목에는 실제 소스의 변형이 있으므로 모든 제목을 같은 크기로 강제하지 않는다.
- **Subtitle:** 권한·기기 설정의 작은 그룹 제목.
- **Body:** 설명 문장과 입력 내용. 문단은 여유 있는 행간을 사용한다.
- **Label:** 버튼과 폼 항목명. 굵기로 조작 위치를 식별한다.
- **Caption:** 보조 설명과 작은 상태 정보.

frontmatter의 타입 크기는 웹의 반복 기본 역할이다. 로그인 화면의 큰 문구는 해당 화면에만 있는 구성이다. Android는 MoaSans와 Material 3 textTheme을 사용하며 웹 타입 램프를 그대로 적용하지 않는다.

## Layout

웹은 왼쪽 탐색과 본문으로 나누는 grid를 사용한다. 기본 탐색 폭은 (238px), 본문 좌우 여백은 (48px)이다. 카메라 목록의 각 행은 영상·상태 두 열이며 행 사이 간격과 구분선으로 반복된다. 시청과 PC 송출은 영상과 설정을 나란히 놓는다.

중간 폭 (1100px 이하)에서는 탐색 폭이 (210px), 본문 여백이 (28px)가 되고 카메라 행과 시청 영역이 한 열로 바뀐다. 작은 폭 (700px 이하)에서는 탐색이 상단 가로 메뉴로 이동하고 본문 여백은 (20px)이다. 연결 설정·PC 송출·로그인도 한 열로 바뀐다. 회원 권한 표는 항목 열을 유지하며 조작 열의 폭을 줄인다.

Android는 SafeArea와 세로 ListView를 사용한다. 주요 목록·설정 화면의 바깥 여백은 (22px), 로그인은 최대 폭 (500px)의 스크롤 영역이다. Material navigation과 button의 플랫폼 구조를 웹 탐색 스타일로 치환하지 않는다.

## Elevation & Depth

웹은 box-shadow를 사용하지 않는다. 옅은 색면, 구분선, 어두운 영상 바탕으로 영역과 깊이를 구분한다. 영상 위 상태 라벨은 불투명한 짙은 색면에 둔다. Android의 Material 컴포넌트 자체 동작은 이 웹 규칙의 적용 범위 밖이다.

### Named Rules

**The Contained Video Rule.** 시청과 송출 미리보기의 영상은 contain으로 맞추어 원본 비율을 보존한다.

**The Flat Surface Rule.** 웹의 기본 면과 조작 상태에는 그림자를 추가하지 않는다. 배경색·구분선·포커스 외곽선으로 위계를 표시한다.

웹 조작은 background·color를 (0.2s) 동안 `cubic-bezier(.16,1,.3,1)`로 전환한다. reduced-motion 설정에서는 transition과 animation을 끈다. 대기 회전은 로딩 상태에 한정된다.

## Shapes

웹 입력은 작게 둥근 모서리, 버튼은 조금 더 부드러운 모서리, 영상과 빈 상태 면은 넓게 둥근 모서리를 사용한다. 반복 반경은 frontmatter의 field·action·media를 기준으로 한다. 아바타와 상태점은 원형이다. 정보 목록은 별도 떠 있는 카드보다 구분선이 있는 행으로 반복된다.

Android 영상은 `ClipRRect`로 (16px) 반경을 사용한다. 버튼·필드의 일반 곡률은 Material 3 기본 테마를 따른다. 웹 반경이 native 표준이라고 해석하지 않는다.

## Components

### Buttons

웹 버튼은 짧고 분명한 한국어 행동 문장과 굵은 글자로 읽힌다. 기본·보조·위험 변형은 frontmatter를 따른다. 일반 최소 높이는 (46px), 아이콘과 문장 간격은 (9px)이다. 작은 웹 화면의 일부 문맥은 더 작은 버튼을 사용한다.

호버는 배경색 변화, 포커스는 녹색 외곽선 (3px)과 offset (4px)이다. 비활성은 opacity (0.5)와 not-allowed cursor를 사용한다. 텍스트 버튼은 바탕을 생략하고 호버에 밑줄을 더한다. Android FilledButton·OutlinedButton의 minimumSize는 (48×48)이다.

Android 시청 화면의 FilledButton은 세션을 시작할 수 있을 때만 활성화된다. 연결 중에는 `연결 중…`, 실시간 수신 중에는 `시청 중`을 표시하며 두 상태에서 중복 시작을 차단한다. 영상·소리 중 하나 이상의 권한과 기기 연결 상태도 활성 조건에 포함된다. 시청 종료와 WebRTC peer의 failed 상태는 세션을 끝내고 다시 시작할 수 있게 한다. 연결 서버의 일시적인 오류는 자동 재시도될 수 있으므로 모든 오류를 즉시 재활성화로 해석하지 않는다. 시청 종료 버튼은 시작 버튼 옆에 남는다.

### Named Rules

**The Active Session Rule.** Android 시청 시작 버튼은 연결 중·시청 중 비활성 상태와 해당 문구를 표시한다. 종료 또는 WebRTC peer 연결 실패로 세션이 끝난 뒤 기기 연결·시청 권한 조건이 충족되면 시작을 다시 허용한다.

### Chips

기기 종류 라벨과 촬영 상태 배지는 옅은 녹색 면 위 작은 글자로 표현한다. 촬영 상태 배지는 문장과 원형 상태점을 함께 둔다. 기기 라벨은 정적인 분류이며 클릭 가능한 필터로 만들지 않는다.

### Cards / Containers

카메라 정보는 선으로 구분된 행이다. 영상·빈 상태·승인 안내에는 둥근 색면을 사용한다. 기본 웹 영상은 (4:3) 컨테이너에 contain 영상을 표시한다. 컨테이너 비율과 실제 영상의 비율을 혼동하지 않는다.

### Inputs / Fields

웹 필드는 흰 바탕, 옅은 회녹색 외곽선 (1px), 최소 높이 (48px)이다. label을 위에 두고 필드와 (8px) 간격을 둔다. 포커스 외곽선은 버튼과 같다. 체크박스는 공통 녹색 accent와 (20px) 크기를 사용한다. 오류는 별도의 옅은 붉은 메시지 면으로 전달한다.

Android는 OutlineInputBorder와 수평·수직 padding (16px)을 사용하는 InputDecorationTheme을 따른다.

### Navigation

웹 데스크톱 탐색은 세로 메뉴이며 활성 항목은 옅은 녹색 면·짙은 녹색 글자·굵기로 구별한다. 작은 화면에서는 메뉴를 가로로 배치하고 필요하면 스크롤한다. 계정 영역은 작은 화면에서 숨겨지므로 우리 집 설정에 로그아웃 버튼을 제공한다.

### Status Rows

기기 상태는 항목명·아이콘과 오른쪽 값으로 읽는다. 기기에서 알 수 없는 값은 확인 불가 문장을 표시한다. 브라우저의 탭 상태와 Android의 화면 상태는 각각의 항목명을 사용한다. 색상이 값의 확실성을 대신하지 않는다.

## Do's and Don'ts

### Do:

- **Do** 핵심 조작은 녹색 기본 버튼, 되돌아가기·재연결은 옅은 보조 버튼으로 구분한다.
- **Do** 촬영 상태는 문장과 색점으로 함께 보여주고, 영상은 원본 비율을 보존한다.
- **Do** 웹의 작은 화면에서는 탐색과 작업 내용을 한 열로 바꾸고, 키보드 포커스 외곽선을 유지한다.
- **Do** 웹과 Android의 공통 글꼴·색상 출발점을 유지하되 플랫폼별 컴포넌트 수치는 해당 구현에서 확인한다.

- **Do** Android 시청 시작 버튼의 문구와 활성 상태를 연결 수명주기에 맞추고, 종료 후 다시 시작 경로를 제공한다.

### Don't:

- **Don't** 중지·해제의 붉은 조작색을 일반적인 주요 작업에 사용한다.
- **Don't** 웹의 모바일에서 숨겨진 계정 영역만을 로그아웃의 유일한 경로로 둔다.
- **Don't** Android의 Material 3 생성 색상·타입·곡률을 웹의 고정 토큰과 동일하다고 기록한다.
