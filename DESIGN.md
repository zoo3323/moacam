---
name: 모아캠
description: 카메라는 채널, 켜진 카메라는 라이브. 흰 바탕에 노랑·검정 글자·라이브 빨강으로 그린 우리 집 카메라.
colors:
  yellow: "#FFD60A"
  red: "#E8112D"
  red-ink: "#C80D25"
  cam-1: "#FFD60A"
  cam-2: "#74CCFF"
  cam-3: "#72E0B1"
  cam-4: "#FF9EC0"
  cam-5: "#FFA552"
  cam-6: "#C3A6FF"
  paper: "#FFFFFF"
  ink: "#141414"
  sub: "#5E5E58"
  faint: "#75756E"
  line: "#E4E4DF"
  line-strong: "#B9B9B2"
  soft: "#F5F5F1"
  stage: "#EFEFEA"
  off: "#E9E9E4"
  switch-off: "#D8D8D2"
typography:
  display:
    fontFamily: "Black Han Sans, MoaSans, sans-serif"
    fontSize: "66px"
    fontWeight: 400
    lineHeight: 1.12
  headline:
    fontFamily: "Black Han Sans, MoaSans, sans-serif"
    fontSize: "24px"
    fontWeight: 400
    lineHeight: 1.1
  title:
    fontFamily: "MoaSans, Apple SD Gothic Neo, Malgun Gothic, sans-serif"
    fontSize: "19px"
    fontWeight: 800
    lineHeight: 1.3
  title-small:
    fontFamily: "MoaSans, Apple SD Gothic Neo, Malgun Gothic, sans-serif"
    fontSize: "15.5px"
    fontWeight: 800
    lineHeight: 1.35
  body:
    fontFamily: "MoaSans, Apple SD Gothic Neo, Malgun Gothic, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "tnum"
  label:
    fontFamily: "MoaSans, Apple SD Gothic Neo, Malgun Gothic, sans-serif"
    fontSize: "15px"
    fontWeight: 800
    lineHeight: 1
  label-small:
    fontFamily: "MoaSans, Apple SD Gothic Neo, Malgun Gothic, sans-serif"
    fontSize: "13px"
    fontWeight: 800
    lineHeight: 1.35
  caption:
    fontFamily: "MoaSans, Apple SD Gothic Neo, Malgun Gothic, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.55
  tag:
    fontFamily: "MoaSans, Apple SD Gothic Neo, Malgun Gothic, sans-serif"
    fontSize: "12px"
    fontWeight: 800
    lineHeight: 1.25
    letterSpacing: "0.05em"
rounded:
  tag: "4px"
  check: "6px"
  control: "8px"
  tile: "9px"
  plate: "10px"
  sheet: "12px"
spacing:
  label-gap: "6px"
  tight: "8px"
  control-gap: "10px"
  item-gap: "12px"
  gutter-narrow: "16px"
  form-gap: "18px"
  edge: "20px"
  gutter: "24px"
  section: "30px"
components:
  button-primary:
    backgroundColor: "{colors.yellow}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    height: "48px"
    padding: "0 20px"
  button-primary-disabled:
    backgroundColor: "{colors.off}"
    textColor: "{colors.faint}"
  button-line:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    height: "48px"
    padding: "0 20px"
  button-line-hover:
    backgroundColor: "{colors.soft}"
  button-stop:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.red-ink}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    height: "48px"
    padding: "0 20px"
  button-stop-hover:
    backgroundColor: "{colors.soft}"
  button-stop-fill:
    backgroundColor: "{colors.red}"
    textColor: "{colors.paper}"
    typography: "{typography.label}"
    rounded: "{rounded.control}"
    height: "52px"
    padding: "0 20px"
  button-stop-fill-hover:
    backgroundColor: "{colors.red-ink}"
  button-text:
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    rounded: "{rounded.tag}"
    height: "48px"
    padding: "0 2px"
  button-text-danger:
    textColor: "{colors.red-ink}"
  button-small:
    height: "40px"
    padding: "0 14px"
  input:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    height: "48px"
    padding: "0 14px"
  plate:
    backgroundColor: "{colors.cam-1}"
    textColor: "{colors.ink}"
    typography: "{typography.display}"
    rounded: "{rounded.plate}"
    height: "132px"
  plate-off:
    backgroundColor: "{colors.off}"
    textColor: "{colors.faint}"
  tile:
    backgroundColor: "{colors.cam-1}"
    textColor: "{colors.ink}"
    rounded: "{rounded.tile}"
    size: "44px"
  tile-person:
    backgroundColor: "{colors.soft}"
    textColor: "{colors.ink}"
  tile-off:
    backgroundColor: "{colors.off}"
    textColor: "{colors.faint}"
  live-tag:
    backgroundColor: "{colors.red}"
    textColor: "{colors.paper}"
    typography: "{typography.tag}"
    rounded: "{rounded.tag}"
    padding: "3px 7px"
  tab:
    textColor: "{colors.sub}"
    height: "44px"
  tab-selected:
    textColor: "{colors.ink}"
  switch:
    backgroundColor: "{colors.switch-off}"
    width: "46px"
    height: "28px"
  switch-on:
    backgroundColor: "{colors.yellow}"
  checkbox:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.check}"
    size: "24px"
  checkbox-checked:
    backgroundColor: "{colors.yellow}"
  rail:
    backgroundColor: "{colors.soft}"
    width: "256px"
  stage:
    backgroundColor: "{colors.stage}"
    rounded: "{rounded.plate}"
  notice-bar:
    backgroundColor: "{colors.yellow}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
---

# Design System: 모아캠

## Overview

**Creative North Star: "라이브"**

카메라는 채널이고, 켜진 카메라는 라이브다. 모아캠의 화면은 방송 플랫폼처럼 읽힌다. 흰 바탕 위에 노랑, 검정 글자, 라이브 빨강, 방송 자막 같은 굵은 제목 글꼴이 전부다. 카메라 목록에는 미리보기 사진이 없다(서버가 영상을 받지 않는다). 그래서 카메라 이름을 크게 쓴 색 판이 썸네일 자리를 대신한다. 이름이 곧 그림이다.

화면은 늘 밝다. 어두운 테마는 없고, 검정은 글자·아이콘·선에만 쓴다. 영역은 상자로 묶지 않고 여백과 1px 선으로 나눈다. 색이 찬 면은 뜻이 있을 때만 나온다. 켜진 카메라의 판과 글자 칸, 화면에 하나뿐인 주 버튼, 지금 고른 것의 노란 줄, 촬영 중임을 알리는 빨강이 그것이다.

어디서나 본 듯한 모습은 쓰지 않는다. 회색 바탕 위 흰 둥근 카드, 파란 강조색, 알약 버튼, 항목마다 붙는 장식 아이콘, 옅은 색 상자 속 선 아이콘, 그림자, 그라데이션이 그렇다. 사용자가 물린 모습이고, 이 시스템은 그것들 없이 선다.

이 문서는 0.2.0 재구성에서 실제로 만들어진 코드를 적은 것이다. 웹은 `web/src/style.css`와 `web/src/ui.tsx`, 앱은 `mobile/lib/ui/theme.dart`와 `mobile/lib/ui/widgets.dart`가 근거다. 토큰 값은 frontmatter가 기준이고, 웹과 앱의 값이 다른 곳은 본문에 따로 적는다.

**Key Characteristics:**
- 흰 바탕, 노랑, 검정 글자, 라이브 빨강. 늘 밝은 화면 하나.
- 사진 대신 카메라 이름을 크게 쓴 색 판, 그리고 이름 첫 글자를 담은 글자 칸.
- 상자와 그림자 없이 여백과 1px 선으로 나눈 평평한 화면.
- 제목 글꼴 Black Han Sans는 이름과 제목에만, 나머지는 전부 MoaSans.
- 상태는 색만으로 전하지 않고 항상 한국어 글이 붙는다.

## Colors

흰 종이 위에 노랑 하나와 빨강 하나, 카메라마다 돌아가며 받는 여섯 색, 그리고 살짝 따뜻한 회색 몇 단이다. 웹은 `:root` 변수, 앱은 `MoaColors`가 같은 이름으로 들고 있다(앱에서 `switch-off`의 이름은 `track`). 화면은 이 이름만 쓴다.

### Primary
- **채널 노랑** (`yellow`): 주 버튼 채움, 지금 고른 탭의 3px 줄, 켜진 스위치와 체크 칸, 글자 선택 바탕. 웹의 초대 알림 줄과 로그인 화면의 왼쪽 면, 앱의 잠깐 뜨는 알림 막대, 앱 아이콘의 바탕도 이 색이다. 그 위 글자는 늘 `ink`.

### Secondary
- **라이브 빨강** (`red`): `LIVE` 딱지의 채움, 라이브 점, 로고와 아이콘의 점, `라이브 2`의 숫자, 중지 버튼의 1.5px 선, 촬영하는 기기의 `촬영 중지` 채움.
- **빨강 글자** (`red-ink`): 흰 바탕 위에 쓰는 빨강 글자. 오류 글과 위험한 동작(`촬영 중지`, `카메라 연결 해제`)의 글자, 채운 중지 버튼의 hover.

### Tertiary
- **카메라 색** (`cam-1`~`cam-6`): 노랑, 하늘, 민트, 분홍, 주황, 연보라. 카메라가 목록 순서대로 하나씩 받고 일곱째부터 다시 처음으로 돌아간다. 색 판, 글자 칸, 촬영 판에만 쓴다.

### Neutral
- **종이** (`paper`): 페이지 바탕, 입력 칸과 선 버튼의 바탕, 빨강 위의 글자.
- **먹** (`ink`): 글자, 아이콘, 버튼과 초점의 선.
- **보조 글자** (`sub`): 보조 글, 라벨, 고르지 않은 탭과 아래 탐색의 글자.
- **꺼진 글자** (`faint`): 꺼진 것과 못 누르는 것의 글자, 꺼진 카메라의 글자 칸 첫 글자, 앱 입력 칸의 힌트.
- **구분선** (`line`): 줄과 구획을 나누는 1px 선.
- **칸 테두리** (`line-strong`): 입력 칸과 체크 칸의 평소 테두리, 앱 아래 시트의 손잡이.
- **둘째 면** (`soft`): 웹의 옆 카메라 목록, 사람의 글자 칸, 선 버튼의 hover.
- **무대** (`stage`): 영상 뒤 빈 곳. 검정 대신 쓴다.
- **꺼진 판** (`off`): 꺼진 카메라의 글자 칸과 판, 못 누르는 버튼의 바탕.
- **꺼진 스위치 길** (`switch-off`): 꺼진 스위치의 길에만.

### Named Rules

**The Always Light Rule.** 밝은 화면 하나만 쓴다. 어두운 테마를 만들지 않는다(웹 `color-scheme: light`, 앱 `Brightness.light`). 예외는 하나다. `이 폰을 카메라로`의 `화면 어둡게 표시`는 촬영 기기를 눈에 띄지 않게 두는 기능이라 그 화면만 일부러 검다. 그 화면의 값은 토큰이 아니고 다른 화면으로 옮기지 않는다.

**The Ink Is Not a Fill Rule.** `ink`는 글자, 아이콘, 선, 그리고 스위치 손잡이나 기다림 점 같은 작은 표시에만 쓴다. 판, 막대, 버튼, 화면 바탕을 검정이나 어두운 색으로 채우지 않는다. 영상 옆 빈 곳도 검정이 아니라 `stage`다.

**The Red Means Live Rule.** 빨강은 방송이 켜져 있다는 표시와 그것을 멈추는 동작에만 쓴다. 채움은 `LIVE` 딱지, 점, 촬영하는 기기의 `촬영 중지`뿐이다. 흰 바탕 위의 빨강 글자는 `red-ink`로 쓴다. 노랑 위에는 빨강 글자를 쓰지 않는다(3.3:1).

**The Camera Color Rule.** 카메라 색은 그 카메라가 누구인지를 말하고, 상태를 말하지 않는다. 색 판, 글자 칸, 촬영 판의 면에만 쓰고 글자, 선, 버튼에는 쓰지 않는다. 그 위 글자는 늘 `ink`다(대비가 가장 낮은 연보라 위에서도 약 9:1). 꺼진 카메라는 자기 색을 내려놓고 `off`가 된다. 하늘과 연보라는 카메라 색으로만 나오고, 강조색으로 쓰지 않는다.

**The Faint Floor Rule.** `faint`는 흰 바탕에서 4.5:1을 넘는 가장 옅은 글자색이다(4.6:1). 이보다 옅은 회색을 글자에 쓰지 않는다. 읽어야 하는 글은 `sub` 이상으로 쓴다. 고르지 않은 탭과 아래 탐색 글자도 `sub`다. `off` 위에서 `faint`는 3.8:1이라, 글자 칸 첫 글자와 판 이름 같은 큰 제목 글꼴에만 얹고 작은 글은 `sub`로 쓴다.

## Typography

**Display Font:** Black Han Sans (없는 글자는 MoaSans 800으로 넘어간다)
**Body Font:** MoaSans (Pretendard를 담은 이름. 웹은 Apple SD Gothic Neo, Malgun Gothic, sans-serif로 넘어간다)

**Character:** 방송 자막처럼 두껍고 네모난 제목 글꼴 하나와, 굵기 넷(400·600·700·800)으로 위계를 만드는 고딕 하나다. 제목 글꼴이 이름을 그림으로 만들고, 고딕은 조용히 읽힌다. 두 글꼴 모두 저장소에 들어 있고 밖에서 불러오지 않는다.

### Hierarchy
- **Display** (Black Han Sans 400, 최대 66px, 줄 높이 1.12): 색 판의 카메라 이름. 한 줄로 쓰고 길면 줄여 맞춘다. 웹의 넓은 화면에서 켜진 카메라가 한두 대면 96~120px, 실시간 보기의 판은 96px까지 커진다.
- **Headline** (Black Han Sans 400, 24px, 줄 높이 1.1): 구획 제목(`라이브 2`, 앱의 `가족`·`기록`·`우리 집`). 웹의 페이지 제목은 26px이다. 빈 화면과 로그인의 첫 문장, `촬영 중` 같은 큰 상태 말도 이 글꼴이고 앱은 30~40px, 웹은 화면 폭에 따라 더 커진다.
- **Title** (MoaSans 800, 19px, 줄 높이 1.3): 화면 안의 제목과 실시간 보기의 카메라 이름. 웹의 넓은 화면에서는 23px. 앱 바 제목과 결과 제목은 17px.
- **Title Small** (MoaSans 800, 15.5px): 줄의 이름.
- **Body** (MoaSans 400, 15px, 줄 높이 1.5): 본문과 입력 글. 앱은 14.5px에 줄 높이 1.35다. 숫자는 폭이 같은 숫자(tabular)로 쓴다.
- **Label** (MoaSans 800, 15px): 버튼 글자. 작은 버튼은 14px. 탭도 15px이고 고르지 않은 것은 600, 고른 것은 800이다.
- **Label Small** (MoaSans 800, 13px): 입력 칸 라벨, 작은 구획 이름(`꺼진 카메라`), `1명 시청 중`.
- **Caption** (MoaSans 400, 13px, 줄 높이 1.55, `sub`): 줄의 보조 글, 힌트, 안내.
- **Tag** (MoaSans 800, 12px, 자간 0.05em): `LIVE` 딱지. 앱 아래 탐색의 글자도 12px이다(자간 없음).

### Named Rules

**The Caption Face Rule.** Black Han Sans는 로고, 구획 제목과 페이지 제목, 색 판의 카메라 이름, 글자 칸의 첫 글자, 큰 상태 말, 첫 화면의 큰 문장에만 쓴다. 본문, 버튼, 라벨, 긴 글에는 쓰지 않는다. 굵기가 하나뿐인 글꼴이라 앱에서는 400으로 쓰고, 웹에서는 없는 글자가 MoaSans 800으로 넘어가도록 굵기 800으로 선언한다.

**The Name Is the Picture Rule.** 색 판의 이름은 한 줄이다. 줄을 바꾸지 않고, 길면 글자를 줄여 판 안에 맞춘다(웹은 20px 아래로는 줄이지 않고 말줄임한다). 판 이름, 글자 칸 첫 글자, `LIVE` 딱지처럼 칸에 맞춰 그린 글자는 앱에서 기기의 글자 크기 설정을 따르지 않고, 그 밖의 글은 전부 따른다.

## Layout

웹과 앱 모두 흰 페이지 하나에 내용을 세로로 놓고, 여백과 1px 선으로 나눈다.

웹은 위에 붙는 머리 줄(높이 56px, 아래 1px 선)에 로고, 집 이름, 글자 탭, 계정을 둔다. 카메라 화면은 왼쪽 옆 목록(256px, `soft`)과 본문으로 나뉘고, 실시간 보기에서는 오른쪽에 패널(360px, 왼쪽 1px 선)이 붙는다. 가족과 권한·접속 기록·우리 집은 왼쪽 256px에 제목과 설명과 주 버튼을, 오른쪽 최대 760px에 본문을 둔다. 좌우 여백은 24px이다. 색 판은 최소 320px 칸의 격자에 놓여 본문 폭을 나눠 채우고(가로 간격 24px, 세로 10px), 꺼진 카메라 줄도 같은 칸 폭에 맞춘다. 구획 제목 위에는 30px을 둔다.

웹은 세 번 접힌다. 1100px 이하에서 패널이 영상 아래로 내려간다. 900px 이하에서 왼쪽 소개 칸이 본문 위로 올라가고, 카메라 추가·로그인·촬영 페이지가 한 단이 된다. 700px 이하에서는 옆 목록이 사라지고 목록 화면과 보기 화면을 오가며, 머리 줄이 로고 줄(50px)과 가로로 미는 탭 줄(44px)로 나뉘고, 좌우 여백이 16px, 판 높이가 132px이 된다. 이때 계정 칸이 숨으므로 로그아웃은 `우리 집`에도 있다.

앱은 좌우 20px 여백의 세로 목록 하나다. 아래 탐색(최소 높이 64, 위 1px 선)이 화면을 바꾸고, 폭 700 이상에서는 왼쪽 84px의 세로 줄로 옮겨 간다. 로그인은 최대 폭 480이다. 누르는 곳의 높이는 48 이상이고 줄 안의 작은 버튼만 40이다. 줄의 최소 높이는 64, 줄 안의 글자 칸과 글 사이는 12다.

### Named Rules

**The No Box Rule.** 페이지 바탕은 `paper`다. 내용을 카드나 테두리 상자로 묶지 않고 여백과 1px `line`으로 나눈다. 색이 찬 면은 정해진 것뿐이다. 색 판과 글자 칸, 촬영 판, 영상 뒤의 무대, 웹의 옆 목록, 노란 알림 줄과 로그인 면.

**The Plates First Rule.** 켜진 카메라는 색 판으로 먼저, 꺼진 카메라는 그 아래 줄로 놓는다. 켜진 것만 색이 차 있어서 화면을 보자마자 어느 카메라가 켜져 있는지 안다.

## Elevation & Depth

그림자가 없다. 웹에는 `box-shadow`가 없고(브라우저 자동 채움의 파란 바탕을 `paper`로 덮는 안쪽 채움 하나는 그림자가 아니다), 앱은 앱 바·버튼·알림 막대의 elevation이 0이고 대화상자와 아래 시트의 색 물듦(surface tint)을 끈다. 깊이는 세 가지로만 말한다. 1px 선, 둘째 면(`soft`, `stage`), 그리고 스크롤해도 위에 붙어 있는 머리 줄.

### Named Rules

**The Flat Rule.** 그림자, 그라데이션, 흐림(유리) 효과를 쓰지 않는다. 떠 있는 것처럼 보여야 할 때는 선을 긋거나 면의 색을 한 단 바꾼다.

## Shapes

모서리는 작고 단계가 정해져 있다. 딱지 4px, 체크 칸 6px, 버튼과 입력 칸 8px, 글자 칸 9px, 색 판·영상·무대 10px, 앱의 대화상자와 아래 시트 12px. 글자 칸은 크기를 따라 7px(30px 칸)에서 10px(48px 칸)까지 움직이고, 촬영 판 안에 들어앉은 미리보기 화면은 7px이다. 원은 점뿐이다(라이브 점 8px, 로고 점 7px, 기다림 점 6px).

선은 세 굵기다. 구분선 1px `line`, 버튼·입력 칸·체크 칸의 테두리 1.5px, 초점이 온 입력 칸과 키보드 초점 2px `ink`(초점 테두리는 2px 띄운다). 연결을 기다리는 카메라의 글자 칸만 1.5px `ink` 점선이다.

아이콘은 노란 바탕에 검정 집 테두리(둥근 이음의 굵은 선)와 가운데 빨간 점이다. 로고의 빨간 점과 같은 점이다.

### Named Rules

**The Twelve Cap Rule.** 모서리는 12px를 넘지 않는다. 알약 모양은 스위치 하나뿐이고 버튼, 딱지, 탭에는 쓰지 않는다.

## Components

### Buttons
굵은 글자와 또렷한 테두리로 읽히는 낮고 네모난 버튼이다.
- **Shape:** 살짝 둥근 모서리(8px), 높이 48px(줄 안의 작은 버튼 40px), 좌우 20px(앱 18), MoaSans 800 15px.
- **Primary:** `yellow` 채움에 `ink` 글자. hover에 1.5px `ink` 선이 생긴다.
- **Line:** `paper` 바탕에 1.5px `ink` 선. hover에 바탕이 `soft`가 된다.
- **Stop:** `paper` 바탕에 1.5px `red` 선과 `red-ink` 글자. 보는 쪽의 `촬영 중지`와 `연결 해제`.
- **Stop Fill:** `red` 채움에 `paper` 글자, 높이 52px. 촬영하는 기기 화면의 `촬영 중지`에만 쓴다. hover는 `red-ink`.
- **Text:** 바탕 없는 `ink` 800 글자. hover에 밑줄(1.5px, 5px 띄움). 위험한 동작이면 `red-ink`.
- **Disabled:** `off` 바탕에 `faint` 글자. 선 버튼은 `paper` 바탕에 옅은 선.
- **Press / Focus:** 웹은 누르면 1px 내려가고, 앱은 `ink` 10% 물결이 번진다. 상태가 바뀌는 시간은 0.18초, `cubic-bezier(0.16, 1, 0.3, 1)`. 키보드 초점은 2px `ink` 테두리.

### Chips
칩은 `LIVE` 딱지 하나뿐이다.
- **Style:** `red` 채움, `paper` 글자(MoaSans 800 12px, 자간 0.05em), 모서리 4px, 안쪽 3px 7px. 색 판과 영상의 왼쪽 위에 놓인다. 영상 위에 나타날 때 위에서 6px 내려오며 0.5초에 걸쳐 들어온다.
- **라이브 점:** 8px `red` 원. `1명 시청 중` 앞에 붙고 2.4초 주기로 느리게 뛴다(웹은 크기가 절반까지 줄었다 돌아온다). 누르는 것이 아니다.

### Cards / Containers
카드가 없다. 내용은 줄과 값 줄로 놓이고, 면은 무대와 알림 줄뿐이다.
- **줄:** 글자 칸(44px) + 이름(15.5px 800) + 보조 한 줄(13px `sub`) + 오른쪽 동작. 최소 높이 64, 줄 사이는 1px `line`. 웹은 hover에 이름에 밑줄이 생기고, 앱은 누를 수 있는 줄 끝에 꺾쇠 아이콘이 붙는다.
- **값 줄:** 왼쪽 항목(`sub`), 오른쪽 값(800). 줄 사이 1px `line`. 아이콘이 없다. 웹은 제한된 값을 `sub` 600으로 조용하게 쓴다.
- **무대:** 영상 뒤 빈 곳. `stage` 색, 모서리 10px, 웹은 16:9. 영상은 원본 비율 그대로 안에 맞춘다(contain). 영상이 나오기 전에는 카메라 색 판이 무대를 채우고, 나오면 왼쪽 위에 `LIVE` 딱지가 붙는다. 웹에서는 브라우저의 기본 조작 줄을 쓰지 않고, 영상 오른쪽 아래에 작은 선 버튼(`소리 끄기`, `전체 화면`)만 둔다. 시청 동작(`시청 시작`, `시청 종료`, `촬영 중지`)은 영상 아래 제목 줄에 있다.
- **노란 알림 줄:** 웹의 초대 알림(화면 폭의 `yellow` 줄, `ink` 글, 작은 선 버튼)과 앱의 잠깐 뜨는 알림 막대(`yellow`, 모서리 8px, MoaSans 700 14.5px)에만 쓴다.
- **대화상자와 아래 시트(앱):** `paper` 면, 모서리 12px. 시트 손잡이는 `line-strong`.

### Inputs / Fields
- **Style:** `paper` 바탕, 1.5px `line-strong` 테두리, 모서리 8px, 높이 48px, 좌우 14px. 웹은 칸 위에 라벨(13px 800 `sub`, 6px 띄움)을 두고, 앱은 테두리에 걸치는 라벨(평소 `sub` 600, 초점이 오면 `ink` 800)을 쓴다. 폼 안의 칸 사이는 웹 18px.
- **Hover / Focus:** hover에 테두리가 `sub`, 초점이 오면 2px `ink`가 된다. 굵어진 만큼 안쪽 여백을 줄여 글자가 밀리지 않는다.
- **Error / Disabled:** 오류는 칸 아래 `red-ink` 700 글로 쓴다. 못 쓰는 칸은 `line` 테두리에 `soft` 바탕, `sub` 글자.
- **스위치:** 46×28px 알약. 꺼짐은 `switch-off` 길에 흰 손잡이(22px), 켜짐은 `yellow` 길에 `ink` 손잡이. 0.24초에 옮겨 간다. 줄 전체가 라벨이다.
- **체크 칸:** 24px, 모서리 6px. 꺼짐은 1.5px `line-strong`, 켜짐은 `yellow` 채움에 `ink` 체크. 누르는 곳은 44px.
- **링크 칸:** 읽기만 하는 입력 칸 옆에 48px 정사각 복사 버튼.

### Navigation
- **글자 탭(웹 머리 줄, 앱 화면 안 탭 줄):** 글자만 있다. 고르지 않은 것은 `sub` 600, 고른 것은 `ink` 800에 아래 3px `yellow` 줄. 탭 줄 아래에는 1px `line`. 웹은 굵기가 바뀌어도 옆 탭이 밀리지 않게 굵은 글자의 폭을 미리 잡아 둔다. 둘 중 하나를 고르는 칸도 같은 모양이고 폭을 똑같이 나눈다.
- **옆 목록(웹):** `soft` 면 위의 채널 줄(높이 60px, 글자 칸 + 이름 + 상태 한 줄, 모서리 9px). hover는 `stage`, 지금 보는 채널은 `paper`. 맨 아래에 `카메라 추가` 선 버튼.
- **아래 탐색(앱):** 24px 선 아이콘과 12px 글자. 고르지 않은 것은 `sub` 600, 고른 것은 `ink` 800에 위쪽 3px `yellow` 줄(폭 30). 넓은 화면에서는 왼쪽 세로 줄로 서고 노란 줄도 왼쪽에 선다.
- **앱 바:** `paper` 바탕, 왼쪽에 붙은 17px 800 제목. 스크롤해도 색이 바뀌지 않는다.

### 색 판 (Plate)
사진이 없는 자리에 서는 얼굴이다. 카메라 색으로 채운 면(모서리 10px, 높이 132px)의 왼쪽 위에 `LIVE` 딱지, 오른쪽 위에 `● 1명 시청 중`(13px 800), 왼쪽 아래에 제목 글꼴로 쓴 카메라 이름이 놓인다. 판 전체가 실시간 보기로 가는 버튼이다. 판 아래 한 줄에 보조 글(`Android 폰 · 전원 연결됨 · 94%`)과 오른쪽 `보기`(뒤에 꺾쇠 아이콘)가 붙는다. 웹의 넓은 화면에서는 켜진 카메라가 적을수록 판이 커지고(한 대면 화면 높이의 34%, 최대 290px), hover에 이름이 오른쪽으로 5px 밀린다(0.3초). 실시간 보기에서는 영상이 나오기 전의 무대를 이 판이 채운다. 꺼진 카메라의 판은 `off` 면에 `faint` 이름이다. 판 안에는 사진, 그림, 무늬를 넣지 않는다.

### 글자 칸 (Tile)
이름 첫 글자를 제목 글꼴로 담은 둥근 사각(44px, 모서리 9px)이다. 색 판의 작은 짝이고, 줄의 맨 앞에 선다. 켜진 카메라는 카메라 색, 꺼진 카메라는 `off` 면에 `faint` 글자, 연결을 기다리는 카메라는 `paper` 면에 1.5px `ink` 점선, 사람은 `soft` 면이다. 크기는 30·40·44·48px 넷이다. 이름이 옆에 글로 따로 있으므로 화면 읽기 프로그램에는 읽히지 않게 한다.

### 촬영 판 (Booth)
촬영하는 기기의 화면(웹 촬영 페이지, 앱 `이 폰을 카메라로`)에 놓이는 큰 색 판이다. 카메라 색 면 안에 미리보기 화면(모서리 7px)이 들어앉고, 그 곁에 제목 글꼴로 쓴 큰 상태 말(`촬영 준비`, `촬영 중`), `● 1명 시청 중`, 카메라 이름이 놓인다. 촬영이 시작되면 미리보기 위에 `LIVE` 딱지가 붙고 주 버튼 자리가 빨강 채움의 `촬영 중지`로 바뀐다.

### 로고
제목 글꼴로 쓴 `모아캠`과 오른쪽 위의 7px 빨간 점. 웹 머리 줄에서 27px, 앱 홈에서 26px.

### 알림 글과 기다림
오류와 안내는 상자에 넣지 않고 글로만 쓴다. 오류는 `red-ink` 700, 안내는 `sub`. 기다리는 동안 웹은 6px `ink` 점 셋이 1.4초 주기로 차례로 켜지고, 앱은 `ink` 원형 진행 표시가 돈다. 기기의 움직임 줄이기 설정이 켜져 있으면 웹은 모든 움직임을 끄고 앱은 라이브 점을 멈춘다.

### Named Rules

**The One Yellow Button Rule.** 화면마다 주 버튼(`yellow` 채움)은 하나다. 나머지 동작은 선 버튼이나 글자 버튼으로 내려간다.

**The Labeled State Rule.** 상태는 색만으로 전하지 않고 항상 글이 붙는다(`촬영 중`, `연결 안 됨`, `1명 시청 중`, `허용`, `제한`). 끊긴 카메라는 지난 전원·화면 상태를 지금처럼 보여 주지 않고 `마지막 연결 34분 전`만 보여 준다.

**The Working Icon Rule.** 아이콘은 동작이나 이동을 뜻할 때만 쓴다. 앱의 아래 탐색, `카메라 추가`의 더하기, 뒤로, 복사, 줄 끝의 꺾쇠가 전부다(글자 `›`가 아니라 그린 아이콘). 항목이나 값 앞에 꾸밈으로 붙이지 않고, 옅은 색 상자에 담지 않는다.

## Do's and Don'ts

### Do:
- **Do** 페이지 바탕은 `paper`로 두고, 영역은 여백과 1px `line`으로 나눈다.
- **Do** 켜진 카메라는 카메라 색 판으로, 꺼진 카메라는 `off` 글자 칸이 붙은 줄로 보여 준다.
- **Do** 카메라 색은 목록 순서대로 `cam-1`부터 `cam-6`까지 돌려 쓰고, 그 위 글자는 `ink`로 쓴다.
- **Do** 화면마다 `yellow` 주 버튼을 하나만 둔다. 지금 고른 것은 3px `yellow` 줄과 800 굵기로 알린다.
- **Do** 상태는 글로 말한다. `LIVE` 딱지와 빨간 점 곁에도 한국어 상태 글을 둔다.
- **Do** 글자와 바탕의 대비를 4.5:1 이상으로 지킨다. 보조 글과 고르지 않은 탭은 `sub`, 가장 옅은 글자는 `faint`다.
- **Do** 누르는 곳의 높이를 48 이상(줄 안의 작은 버튼 40, 체크 칸 44)으로 잡고, 키보드 초점은 2px `ink` 테두리를 2px 띄워 보여 준다.
- **Do** 영상은 원본 비율 그대로 맞추고 옆 빈 곳은 `stage`로 둔다.
- **Do** 움직임은 상태가 바뀔 때만 짧게(0.18~0.3초) 쓰고, 움직임 줄이기 설정을 따른다.

### Don't:
- **Don't** 어두운 테마를 만들거나, 검정이나 어두운 색으로 면을 채운다. `화면 어둡게 표시` 화면 하나만 예외다.
- **Don't** 회색 페이지 바탕 위에 흰 둥근 카드를 늘어놓는다.
- **Don't** 파랑이나 보라를 강조색으로 쓴다. 하늘과 연보라는 카메라 색으로만 나온다.
- **Don't** 그림자, 그라데이션, 흐림(유리) 효과를 쓴다.
- **Don't** 알약 모양 버튼이나 12px 넘는 모서리를 쓴다.
- **Don't** 항목마다 장식 아이콘을 붙이거나, 옅은 색 상자 속에 선 아이콘을 담는다.
- **Don't** 제목 글꼴 Black Han Sans를 본문, 버튼, 라벨, 긴 글에 쓴다.
- **Don't** 카메라 색을 글자, 선, 버튼, 상태 표시에 쓴다.
- **Don't** 빨강을 꾸밈이나 일반 강조에 쓰거나, 노랑 위에 빨강 글자를 쓴다.
- **Don't** 오류나 안내를 색 상자에 넣는다. 글로만 쓴다.
- **Don't** 색 판 자리에 사진, 가짜 썸네일, 그림을 넣는다. 목록에 미리보기 사진은 없다.
- **Don't** `faint`보다 옅은 회색을 글자에 쓰거나, 읽어야 하는 작은 글을 `off` 면 위에 `faint`로 쓴다.
