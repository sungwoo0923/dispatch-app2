# 대표 영상용 화면 녹화 (가상 운송사 · 로컬 테스트 서버)

`media/` 의 회계 · 자금 화면과 AI 배차 상담원 영상은 **실제 프로그램**을 이 컴퓨터 안의 테스트 서버(Firebase 에뮬레이터)에 붙여 찍었어요.
실제 서버 · 실제 데이터는 건드리지 않아요. 기본 순서는 `docs/landing-capture/README.md` 와 같아요.

```bash
# 1) 테스트 서버 + 가상 데이터(한결로지스)
npx firebase-tools emulators:start --only auth,firestore --project demo-kpflow --config firebase.emulators.json
cd docs/landing-capture && for s in seed fix1 drivers appr bank moving history drvacct nourg; do node $s.mjs; done; cd -
node marketing/film/capture/acctuser.mjs     # 가상 경리 직원(윤미래 과장 · 경리관리자) — 회계 · 자금 메뉴가 보이는 계정
node marketing/film/capture/funds.mjs        # 통장 5개 · 9~11월 수입 · 지출(흑자 흐름)

# 2) 회계 · 자금 화면 — 개발 서버
VITE_USE_EMULATOR=1 npx vite --port 5173 --host 127.0.0.1
cd marketing/film/capture && mkdir -p out && KP_CHROME=/opt/pw-browsers/chromium node session.mjs ./acct5.mjs   # out/d1~d4.png

# 3) AI 배차 상담원 — 운영 빌드로(개발 모드 StrictMode 에서는 통화 상태가 꺼진 채로 남아요)
VITE_USE_EMULATOR=1 npx vite build --outDir /tmp/emu-dist && npx vite preview --outDir /tmp/emu-dist --port 5174 --host 127.0.0.1
KP_CHROME=/opt/pw-browsers/chromium node voice.mjs out/voice     # 프레임 + frames.json → ffmpeg concat 으로 media/voice-agent.mp4
```

- 회계 · 자금 잠금(관리 비밀번호)과 AI 상담원 대답은 서버 함수라 테스트 서버에 없어요. 녹화하는 브라우저 안에서만 대신 응답해요
  (`acct5.mjs` 의 `unlock`, `voice.mjs` 의 `voiceOrderTurn` — 대답 모양은 `functions/voiceOrder.js` 와 같음). 화면 · 칸 채우기는 실제 앱 코드 그대로예요.
- 마이크(음성 인식)는 예시 문장을 말하는 속도로 넣어 주는 가짜 인식기로 대신해요.
