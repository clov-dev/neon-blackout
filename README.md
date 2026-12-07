# Neon Blackout

정전된 네온 도시를 배경으로 한 2D 픽셀 액션 게임 프로젝트예요. 지금은 **아트 방향을 확인하는 데모** 단계예요.
그림은 한 장도 손으로 그리지 않고 전부 코드로 생성했고, 조명은 실시간으로 계산해요.

![시작 구간](docs/screenshots/01-start.png)
![중반 구간](docs/screenshots/02-mid.png)
![끝 구간](docs/screenshots/03-end.png)

- 기획과 개발 환경 설정(필수 스킬 설치 포함): **[docs/기획서.md](docs/기획서.md)**
- 장면 설계 수치: [demo/DECISIONS.md](demo/DECISIONS.md)

## 실행

Windows에서는 저장소 루트의 `play.cmd`를 더블클릭하세요. 로컬 서버(포트 8201)를 띄우고, 소프트웨어 렌더링 모드의 Chrome을 열어요.

- 이동: 방향키 또는 WASD, 점프: Space
- 자동 진행 데모: `play.cmd "index.html?demo=1"`

일반 Chrome에서 바로 열면 이 PC(NVIDIA, D3D11)에서는 GPU 프로세스가 죽어요. 원인과 해결 계획은 기획서의 "알려진 문제"에 정리했어요.

## 구성

| 경로 | 내용 |
|---|---|
| `demo/plan.json`, `demo/brief.json` | 장면 설계도: 레이어, 형태, 재질, 조명, 반사 (brief → plan으로 생성) |
| `demo/art.js` | 코드로 그린 아트: 빌딩(창문, 부서진 지붕, 안테나), 네온 간판(추상 글리프) |
| `demo/main.js` | 게임 루프: 플랫포머, 카메라, 네온 조명, 비, 젖은 바닥 반사 |
| `demo/engine/` | [xikhar/pixelcore](https://github.com/xikhar/pixelcore) 엔진 사본 (MIT) |
| `demo/debug.html` | Windows GPU 셰이더 문제 진단 페이지 |
