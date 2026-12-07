# Neon Blackout

정전된 네온 도시를 배경으로 한 2D 픽셀 액션 게임 프로젝트예요. 지금은 **아트 방향을 확인하는 데모** 단계예요.
그림은 한 장도 손으로 그리지 않고 전부 코드로 생성했고, 조명은 실시간으로 계산해요.

![작업실 (게임 시작)](docs/screenshots/00-workshop.png)
![시작 구간](docs/screenshots/01-start.png)
![중반 구간](docs/screenshots/02-mid.png)
![끝 구간](docs/screenshots/03-end.png)
![고가 아래](docs/screenshots/04-underpass.png)
![아파트 골목](docs/screenshots/04b-alley.png)
![지하 통로](docs/screenshots/05-passage.png)
![배전실](docs/screenshots/06-power.png)

- 기획과 개발 환경 설정(필수 스킬 설치 포함): **[docs/기획서.md](docs/기획서.md)**
- 장면 설계 수치: [demo/DECISIONS.md](demo/DECISIONS.md)

## 실행

Windows에서는 저장소 루트의 `play.cmd`를 더블클릭하세요. 로컬 서버(포트 8201)를 띄우고 Chrome으로 열어요. RTX 3060 Ti 기준 60fps가 나와요.

- 이동: A·D 또는 ←·→, 점프: W·↑·Space, 대시: Shift·C·L (공중에서 한 번, 0.5초 쿨타임)
- 자동 진행 데모: `play.cmd demo`
- 게임은 작업실에서 시작해요. 작업실 문 → 상점가 → 고가 아래 → 반쯤 열린 셔터 → 아파트 골목(바깥 계단으로 올라가 복도를 지나 내려감) → 지하실 계단 → 지하 통로 → 끝의 철문 → 배전실로 이어지고, 왼쪽으로 걸으면 되돌아가요. 바로 보려면 주소 뒤에 `?scene=street`, `?scene=underpass`, `?scene=alley`, `?scene=passage`, `?scene=power`
- GPU 경로에 문제가 있는 PC: `play.cmd soft` (소프트웨어 렌더링, 약 26fps)

`demo/engine/`은 pixelcore 원본에서 Windows GPU 문제 두 가지를 고친 버전이에요. 자세한 내용은 기획서의 "알려진 문제"에 있어요.

## 구성

| 경로 | 내용 |
|---|---|
| `demo/plan.json`, `demo/brief.json` | 장면 설계도: 레이어, 형태, 재질, 조명, 반사 (brief → plan으로 생성) |
| `demo/art.js` | 코드로 그린 아트: 빌딩(창문, 부서진 지붕, 안테나), 네온 간판(추상 글리프) |
| `demo/scene-art.js` | 거리: 가게 3곳, 고가도로, 전경 기둥, 간판 고정 장치, 소품(자판기, 전봇대, 자전거, 쓰레기) |
| `demo/hero.js` | 주인공: 망토를 두른 정비 로봇(눈 깜빡임, 떨리는 네온관과 그 빛) |
| `demo/workshop.js` | 장소 1, 네온 작업실: 작업대, 반만 만든 간판, 작업등 빛 속 먼지, 선반, 자동응답기, 거리로 난 문 |
| `demo/underpass.js` | 장소 3, 고가 아래: 낮은 상판과 거더, 뚫린 구멍으로 쏟아지는 비 기둥, 교각(앞쪽 교각 뒤에 숨을 수 있음), 철망, 버려진 야영 흔적, 기둥 사이 물웅덩이, 청록 형광등, 셔터 내린 끝벽 |
| `demo/alley.js` | 장소 4, 아파트 골목: 높은 아파트 벽과 제각각인 창문, 골목을 가로지른 빨랫줄(빨래가 바람과 지나가는 몸에 흔들림), 45° 철제 바깥 계단과 2층 복도(위아래로 움직이는 전투 자리), 깨진 대형 화면의 파란 깜빡임과 찢어지는 화면, 작은 분홍 술집 간판, 끝의 지하실 계단 |
| `demo/power.js` | 장소 6, 배전실: 양쪽 배전반(하나는 열려 전선 뭉치가 보임), 천장 케이블 트레이와 늘어진 전선, 올라설 수 있는 받침대 위 변압기, 보라 철망등, 끝벽에 주인이 정해 둔 소켓과 종이 꼬리표, 깜빡이는 호박색 등, 가끔 튀는 전기 스파크와 그 섬광 |
| `demo/passage.js` | 장소 5, 지하 통로: 낮은 천장의 배관, 타일 벽과 노선 띠, 꺼진 광고판, 죽어 가는 비상등 하나, 천장에서 새는 물과 웅덩이, 분홍으로 탄 비상구 표지, 밸브에서 주기적으로 터지는 김(몸을 민다), 끝의 배전실 문 |
| `demo/main.js` | 게임 루프: 플랫포머, 카메라, 네온 조명, 비, 젖은 바닥 반사 |
| `demo/engine/` | [xikhar/pixelcore](https://github.com/xikhar/pixelcore) 엔진 사본 (MIT), Windows GPU 수정 포함 |
| `demo/debug.html` | 셰이더 진단 페이지: 프로그램별 링크 시간과 실패 정보 |
