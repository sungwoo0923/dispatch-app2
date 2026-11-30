# 로지스웹 대표 영상 (브랜드 필름)

> **2026-11-30 정리(현재)** — 슬로건은 하나: **운송시스템의 새로운 기준, 로지스웹**(로고 장면 · 엔드 카드 · 세로판 같은 문구)
> · 말 속도 1.08배 → 1.0배, 문장 사이 숨 1.25 → 1.75초, 장이 끝나면 화면을 1.5초 더 보여 줌(`tools/pace.py` · `tools/timeline_v3.py`)
> · "우리는 기능이 아니라, 흐름을 설계합니다." 는 앞(플랫폼 다음)에서 **끝(필수 → 포부 → 로고)** 으로 옮기고, 화면 가운데 가득 한 줄씩(남색)
> · 겹치는 설명 뺌: 포부 둘째 문장(=플랫폼 문장과 같음) · 11장 엔지니어링(=10장 데이터 격리 · PC/모바일과 같음) · "같은 차량과 같은 인력으로" 문장 · 오른쪽 위 녹화 시계
> · 순서: 하루 → 연결이 경쟁력 → 단절된 데이터 → **로고** → 통합 TMS → 01~10장(리듬 시작) → 현장 숫자 → 시장의 변화 → 선택이 아닌 필수 → 포부 → **엔드 카드**

> **3판(2026-11-29)**: `brand-v3.html` · 3분 48초 · 그래파이트 다크 바탕 · 23문장(원래 Charon 14 + 무료 복제 목소리 9).
> 렌더 `node marketing/film/render.mjs` → `out/logisweb-brand-film.mp4` · 바탕 바꾸기 `THEME=paper|studio|graphite` · 시간표 `python3 tools/timeline_v3.py`
> 새 문장 녹음(무료): `tools/clone.py`(Qwen3-TTS 음성 복제) → `tools/pace.py` → `tools/timeline_v3.py` → `tools/extend.py` → `tools/ending.py`
> 아래는 2판 설명이에요(`brand.html`, `--scene brand`).

운송사 대표 · 기업 미팅에서 틀 수 있는 2분 24초짜리 회사 소개 영상이에요. 밝은 톤, 실제 프로그램 화면, 한국어 + 영어 자막.

| 구간 | 장면 | 내용 |
|---|---|---|
| 0:00 | 오프닝 | 하루 수백 건의 오더 · 수십 대의 차량 · 매달 반복되는 정산 |
| 0:09 | THE CHALLENGE | 흩어진 점(파편) → 하나의 중심으로 연결 |
| 0:18 | 브랜드 | 음악이 터지는 순간 로고 등장 — 운송시스템의 새로운 기준 |
| 0:24 | PLATFORM | 통합 TMS 구조(오더 · 배차 · 관제 · 정산 · 회계 · 전자결재) |
| 0:36 | 01 ORDER INTELLIGENCE | 메신저 오더 AI 인식(실제 오더 스캔 화면) |
| 0:47 | 02 AI VOICE ORDER | AI 배차 상담원 — 말로 접수, 칸이 채워지는 실제 휴대폰 화면 |
| 0:59 | 03 LIVE DISPATCH BOARD | 실시간배차현황 + 청구 · 기사 운임 · 수수료 |
| 1:08 | 04 RATE INTELLIGENCE | 운임조회 — 구간별 운임 데이터 |
| 1:15 | 05 FLEET CONTROL | 실시간 위치 + 기사앱(하차지 1km 안에서만 운송완료) |
| 1:26 | 06 SETTLEMENT | 지입정산 — 지급명세서 일괄 산출 · 발송 |
| 1:37 | 07 REVENUE ANALYTICS | 매출 대시보드 · 월별 매익률 |
| 1:46 | 08 ACCOUNTING & TREASURY | 회계 개요 → 계정별 장부 → 자금 현황(급여 · 통장 잔액) |
| 2:00 | 09 ENTERPRISE SUITE | 전자결재 · 근태 · 메신저 · 데이터 격리 → PC · 모바일 · 기사앱 |
| 2:12 | 클라이맥스 | 10년 배차 현장 · 한 번 입력한 데이터가 끝까지 |
| 2:21 | 엔드 카드 | 운송시스템의 새로운 기준 · logisweb.co.kr |

(로지스웹 허브 · 인사이트는 따로 다루기로 해서 넣지 않았어요.)

## 파일
- `brand.html` — 장면(1920×1080). 시간은 `window.CUES` 큐로 적어요(`s5` 장면 시작 · `v05` 5번 내레이션 시작)
- `engine.js` — 시간 → 화면 엔진(`marketing/video/engine.js` 확장: 큐 · 선 그리기 · 3D 기울기 · 와이프)
- `narration.json` — 내레이션 원고 · 영어 번역 · 자막 나누기(`cap`)
- `audio/score.mp3` — 배경음악 원곡(Google Lyria 3.5로 이 영상 전용 작곡, 105 BPM · D장조, 125초). 영상은 본론 8마디를 한 번 더 이어 붙이고(`tools/extend.py` → `score-long.mp3`) 마지막 화음 울림 · 로고 임팩트를 더한(`tools/ending.py`) `audio/score-final.mp3` 를 써요.
  19.45초 큰 전환 → 로고, 37.45초 리듬 시작 → 기능 장면, 115초 마지막 화음 → 엔드 카드에 맞춰 놓았어요(영상은 음악 1.2초 지점부터 시작)
- `audio/vo-XX.flac` — 내레이션 원본(Gemini TTS `gemini-2.5-pro-preview-tts` · 목소리 Charon)
- `audio/paced/` — 영상에 쓰는 내레이션: 속도 1.08배 · 문장 안 쉼 최대 0.42초(`tools/pace.py`, 시각 대응표 `timemap.json`)
- `media/` — 회계 · 자금 화면 · AI 배차 상담원 녹화(가상 운송사 · 로컬 테스트 서버, 찍는 법은 `capture/README.md`)
- `fonts/` — Pretendard(SIL OFL)

## 만드는 순서
```bash
python3 marketing/film/tools/voice.py            # 내레이션: 줄마다 3번 녹음 → AI 감독이 가장 좋은 테이크 선택
node marketing/film/render.mjs --still 40        # 한 장만 확인(out/still-40.png)
node marketing/film/render.mjs                   # 1080p 완성본 → out/logisweb-brand-film.mp4
node marketing/film/render.mjs --4k              # 4K(큰 화면 · 발표장용) → out/logisweb-brand-film-4k.mp4
node marketing/film/render.mjs --serve           # 브라우저 미리보기 주소(?t=초)
```
- 녹음 길이가 바뀌면 render 가 겹침을 경고해요(⚠). `timeline.json` 에 `{ "v06": 47.4, "s7": 56.5 }` 처럼 큐만 덮어쓰면 돼요.
- 싱크: `timeline.json` 이 녹음 길이에 맞춘 큐예요(문장 사이 숨 약 1.1초 · 로고는 음악이 터진 뒤 1.5초 숨 · 마지막 로고는 마지막 화음에).
  화면 글자는 문장 안의 쉼(무음) 위치를 재서 말하는 순간에 나오게 맞췄어요(`brand.html` 의 `v05+3.3` 같은 값)
- 자막: `narration.json` 의 `cap` 으로 나누고, 녹음에서 가장 긴 쉼(문장 경계)을 찾아 다음 말 0.12초 전에 바뀌어요
- 소리: 내레이션은 줄마다 -19 LUFS로 맞춘 뒤 EQ · 압축 → 배경음악은 `tools/duck.py` 가 목소리보다 12dB 아래로 자동 음량을 그려요
  (말 시작 0.2초 전에 내려가고, 말이 없을 땐 다시 올라옴) → 2단계 loudnorm -14 LUFS → 리미터로 피크 -1 dBTP 이하
- 소리만 확인: `node marketing/film/render.mjs --audio` → out/mix.wav (`SHOW_DUCK=1` 이면 문장별 목소리 · 음악 크기 표)
- 영상: H.264 High · CRF 14(4K는 16) · 30fps · AAC 320k
