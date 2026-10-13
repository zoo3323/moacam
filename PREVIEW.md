# 지금 실행 중인 모아캠

- 웹/앱 서버 주소: https://budget-strengths-compete-decisions.trycloudflare.com
- Android APK: `artifacts/moacam-0.1.0-arm64-preview.apk` (0.1.0, 개발용 서명, arm64)
- 설치된 앱 이름: 모아캠. 처음에는 자기 계정을 만들어 사용한다.
- 로컬 별도 개발 서버: http://localhost:8080

임시 HTTPS 서버와 로컬 개발 서버는 다른 테스트 DB를 사용한다. 같은 계정·카메라를 보려면 PC와 휴대폰 모두 같은 HTTPS 주소를 사용한다. APK 기본 주소는 위 HTTPS 주소이며, 로그인 화면에서 `연결할 서버 주소`를 바꿀 수 있다.

Mac이나 서버·터널이 종료되면 임시 주소는 작동하지 않는다. 다시 실행할 때는 웹 빌드 후 `npm run preview`를 실행하고 새 주소를 앱에 입력한다. 프로젝트의 `scripts/preview.command`를 더블 클릭해도 된다. 일회용 주소를 고정 서비스 주소로 취급하지 않는다.

외부 네트워크에 따른 영상 연결 실패를 줄이는 TURN은 현재 미연결이다. 자세한 사용·배포 안내와 남은 작업은 README.md, 검증 범위는 VALIDATION.md를 확인한다.

현재 Mac Edge의 카메라 탭에 `맥북 내장 카메라`를 연결해 두었으며 촬영은 중지했다. 갤럭시 모아캠에는 해당 테스트 집의 로그인과 연결이 남아 있다. Edge에서 `카메라 시작`, 갤럭시에서 `시청 시작`을 누르면 다시 확인할 수 있다. 테스트용 로그인 정보는 외부 소스 공유 파일에 포함하지 않는다.
