// ======================= marketing/helpvid/episodes/ep07.mjs =======================
// 🎬 EP07 지입차관리 — 2026-11-30 새 화면(관제실 다크 화면 · 노선관리 줄/시간표/카드 · 이동 기록 재생 · 신호 없음 · 위치 설정 요청)
//  찍기 전: docs/landing-capture 시드 → node marketing/helpvid/seed/gps.mjs (노승철 오늘 이동 기록) → node marketing/helpvid/seed/sos.mjs (긴급 알림)
//  대본 형식은 episodes/ep02.mjs 맨 위 설명과 같다
import { execSync } from "node:child_process";
import path from "node:path"; import url from "node:url";
const HERE = path.dirname(url.fileURLToPath(import.meta.url));

// 왼쪽 지입차관리 메뉴 — 같은 글자가 숨은 곳에도 있어서 보이는 것만 누른다
const side = (t) => async (pg, { wait }) => { const l = pg.getByText(t, { exact: true }); const n = await l.count(); for (let i = 0; i < n; i++) { if (await l.nth(i).isVisible()) { await l.nth(i).click(); break; } } await wait(4500); };
// text 로 시작하는 글자(뒤에 숫자 배지가 붙어 있어도) → 높이 minH 가 될 때까지 위로
const upTo = (text, minH) => new Function(`return (d) => { let e = [...d.querySelectorAll('*')].find((x) => x.childElementCount <= 1 && x.textContent.trim().startsWith(${JSON.stringify(text)}) && x.getBoundingClientRect().width); while (e && e.getBoundingClientRect().height < ${minH}) e = e.parentElement; return e; }`)();
const tagText = (id, text, minH) => ({ do: "tag", id, fn: upTo(text, minH) });
const sideMenu = tagText("side", "지입차관리 메뉴", 300);

export default {
  meta: {
    eyebrow: "EP07 · 지입차관리",
    title: "우리 차가 지금<br>어디 있는지 한눈에",
    sub: "노선관리 · 관제 · 이동 기록 재생 · 이력 조회 · 차량 관리 · 정기 사진 · 기사 등록",
    chapters: ["노선관리", "관제와 이력", "차량 관리"],
    summary: [
      { tag: "보기", title: "노선관리", text: "줄 · 시간표 · 카드로 오늘 상태" },
      { tag: "GPS", title: "관제현황", text: "버튼 안 눌러도 상태 자동" },
      { tag: "재생", title: "이동 기록", text: "다닌 길 · 거리 · 멈춘 곳" },
      { tag: "정비", title: "차량 관리", text: "점검 · 비용 · 정기 사진" },
    ],
  },
  chapterSubs: ["줄 보기 · 시간표 · 카드", "실시간 위치 · 이동 기록 재생 · 이력 조회", "점검 · 비용 · 정기 사진 · 기사 등록"],
  intro: { reuse: "intro" },
  outro: { say: "정리할게요. 노선관리에서 오늘 차량 상태를 보고, 관제현황에서 지금 위치를, 이동 기록 보기로 다닌 길을 다시 확인해요. 차량 점검이랑 비용, 정기 사진은 차량 관리에서 챙기면 돼요. 궁금할 땐 오른쪽 위 도움말 센터에서 언제든 다시 보세요." },
  start: async (pg, { wait }) => {
    execSync("node " + path.join(HERE, "../seed/sos.mjs") + " clear", { stdio: "ignore" });
    await pg.locator("header").getByText("지입차관리", { exact: true }).first().click(); await wait(6000);
  },
  segs: [
    // ── 1장 노선관리 ──
    { id: "s1", ch: 1, reuse: "s1", caps: ["[지입차관리] 왼쪽에 관제현황 · 노선관리 · 이력 조회 · 차량 관리가 있어요.", "기사관리 등급이 지입 · 직영 · 임대인 기사님이 대상이에요."],
      steps: [{ do: "shot", id: "menu" }, sideMenu, { do: "hl", id: "side_hl", sel: "[data-hv=side]", at: 0.3 }] },
    { id: "s2", ch: 1, reuse: "s2", caps: ["기사님이 앱에서 긴급 버튼을 누르면 빨간 알림이 떠요.", "위치 좌표가 함께 와요."],
      steps: [
        { do: "run", fn: async (pg, { wait }) => { execSync("node " + path.join(HERE, "../seed/sos.mjs"), { stdio: "ignore" }); await wait(5000); } },
        { do: "shot", id: "sos", at: 0.15 },
        tagText("sos_box", "오세민", 40),
        { do: "hl", id: "emerg", sel: "[data-hv=sos_box]", at: 0.25 },
      ] },
    { id: "s3", ch: 1, reuse: "s3", caps: ["[노선관리] → 내 담당 차량 / 전체 지입차로 나눠 봐요.", "카드마다 배차 상태 · 근무 요일 · 이번 달 정산 예정 금액이 보여요."],
      setup: async (pg, { wait }) => { execSync("node " + path.join(HERE, "../seed/sos.mjs") + " clear", { stdio: "ignore" }); await wait(3000); await side("노선관리")(pg, { wait }); },
      steps: [
        { do: "shot", id: "route" },
        { do: "click", id: "card_view", sel: "text=카드", wait: 2500, at: 0.25 },
        tagText("tabs", "내 담당 차량", 20),
        { do: "hl", id: "mine_all", sel: "[data-hv=tabs]", at: 0.1, to: 0.35 },
        { do: "hl", id: "cards", sel: (pg) => pg.locator("main, body").first(), box: [190, 300, 770, 420], at: 0.45 },
      ] },
    { id: "s3b", ch: 1, say: "노선관리는 줄 보기, 시간표, 카드 중에 골라서 볼 수 있어요. 줄 보기에서는 상차부터 운행, 하차, 금액, 정산, 현위치까지 한 줄로 이어지고요. 전체 지입차를 누르면 담당자별로 묶여서 보여요.",
      caps: ["보기 방식은 줄 보기 · 시간표 · 카드", "줄 보기 — 상차 → 운행 → 하차 · 금액 · 정산 · 현위치", "[전체 지입차]는 담당자별로 묶어서"],
      steps: [
        { do: "click", id: "row_view", sel: "text=줄 보기", wait: 2500, at: 0.1 },
        { do: "click", id: "time_view", sel: "text=시간표", wait: 2500, at: 0.35 },
        { do: "click", id: "row_view2", sel: "text=줄 보기", wait: 2500, at: 0.55 },
        { do: "click", id: "all_fleet", sel: (pg) => pg.getByText(/^전체 지입차/).first(), wait: 3000, at: 0.78 },
      ] },
    // ── 2장 관제와 이력 ──
    { id: "s4", ch: 2, say: "이번엔 관제현황이에요. 앱 쓰는 기사님 위치가 지도에 실시간으로 떠요. 신호가 끊기면 신호 없음으로 바뀌고요. 기사님이 버튼을 안 눌러도 GPS로 상차지 도착, 하차지 진입이랑 도착이 자동으로 찍혀요. 안드로이드 앱은 화면이 꺼져 있어도 위치를 계속 보내 줘요.",
      caps: ["[관제현황] → 앱 쓰는 기사님 위치가 지도에 실시간으로", "신호가 끊기면 '신호 없음'", "버튼을 안 눌러도 GPS로 도착 · 진입이 자동 표시돼요."],
      setup: side("관제현황"),
      steps: [
        { do: "shot", id: "ctrl" },
        { do: "panel", title: "관제현황은 이렇게 움직여요", lines: ["필터: 전체 · 운송 · 상차 · 하차 · 대기 · 휴차·퇴근", "신호가 끊기면 '신호 없음'", "상차지 1km · 하차지 5km 진입 · 1km 도착을 GPS로 자동 표시", "안드로이드 앱은 화면이 꺼져도 위치 전송"], at: 0.3 },
      ] },
    { id: "s4b", ch: 2, say: "목록에서 기사님을 누르면 지도가 그 위치로 바로 가고요, 지금 속도랑 오늘 달린 거리가 같이 나와요. 위치 설정에 문제가 있으면 위치 설정 요청 버튼으로 기사님께 바로 알려 줄 수 있어요.",
      caps: ["기사님을 누르면 지도가 그 위치로 바로", "지금 속도 · 오늘 달린 거리", "[위치 설정 요청]으로 기사님께 바로 알려요"],
      steps: [
        { do: "click", id: "pick", sel: (pg) => pg.getByText("노승철", { exact: true }).first(), wait: 3500, at: 0.08 },
        tagText("follow", "위치 설정 요청", 160),
        { do: "hl", id: "follow_card", sel: "[data-hv=follow]", at: 0.3, to: 0.62 },
        { do: "hl", id: "req_btn", sel: "text=위치 설정 요청", at: 0.66 },
      ] },
    { id: "s4c", ch: 2, say: "관제 화면은 어두운 관제실이나 지도 중심의 밝은 화면 중에 골라서 쓰면 돼요. 지도 위 교통정보 버튼을 누르면 막히는 길도 색으로 보여요.",
      caps: ["화면은 A 관제실 다크 · B 지도 중심 라이트", "[교통정보]를 켜면 막히는 길이 색으로"],
      steps: [
        { do: "click", id: "light", sel: "text=B 지도 중심 라이트", wait: 3000, at: 0.15 },
        { do: "click", id: "dark", sel: "text=A 관제실 다크", wait: 3000, at: 0.5 },
        { do: "hl", id: "traffic", sel: (pg) => pg.getByText(/^교통정보/).first(), at: 0.62 },
      ] },
    { id: "s5b", ch: 2, say: "기사님을 고른 채로 이동 기록 보기를 누르면, 출근부터 퇴근까지 다닌 길을 지도에서 다시 재생해 볼 수 있어요. 달린 거리랑 걸린 시간, 멈춘 곳도 같이 나와요.",
      caps: ["[이동 기록 보기] → 출근부터 퇴근까지 다닌 길을 다시 재생", "달린 거리 · 걸린 시간 · 멈춘 곳"],
      steps: [
        { do: "click", id: "pick2", sel: (pg) => pg.getByText("노승철", { exact: true }).first(), wait: 2500, at: 0 },
        { do: "click", id: "replay", sel: (pg) => pg.getByText("이동 기록 보기", { exact: true }).first(), wait: 7000, at: 0.15 },
        { do: "click", id: "play", sel: (pg) => pg.getByText("재생", { exact: true }).first(), wait: 2500, at: 0.4 },
        { do: "shot", id: "play2", at: 0.55 },
        { do: "run", fn: async (pg, { wait }) => { await wait(2500); } },
        { do: "shot", id: "play3", at: 0.68 },
        tagText("stats", "이동 거리", 200),
        { do: "hl", id: "stats_hl", sel: "[data-hv=stats]", at: 0.75 },
      ] },
    { id: "s5", ch: 2, say: "이력 조회도 눌러 볼게요. 기사님이랑 기간을 고르고 조회를 누르면, 출근이랑 퇴근 시각, 근무 시간, 운행 횟수, 이동 거리가 날짜별로 정리돼서 나와요. 정차 중에 튄 위치는 거리 계산에서 알아서 빠져요.",
      caps: ["[이력 조회] → 기사님과 기간을 고르고 [조회]", "출근 · 퇴근 · 근무 시간 · 운행 횟수 · 이동 거리를 날짜별로", "정차 중 튄 위치는 거리에서 빼요"],
      setup: async (pg, { wait }) => { await pg.keyboard.press("Escape"); await wait(800); const x = pg.locator("button:has-text('✕')").first(); if (await x.isVisible().catch(() => false)) await x.click().catch(() => {}); await wait(800); await side("이력 조회")(pg, { wait }); },
      steps: [
        { do: "shot", id: "hist0" },
        { do: "run", fn: async (pg, { wait }) => { await pg.locator("input[placeholder='기사 이름 또는 차량번호 입력']").click(); await pg.keyboard.type("노승철"); await wait(1500); await pg.keyboard.press("Enter"); await wait(1000); } },
        { do: "shot", id: "hist_pick", at: 0.15 },
        { do: "click", id: "hist_go", sel: (pg) => pg.getByText("조회", { exact: true }).last(), wait: 7000, at: 0.3 },
        { do: "run", fn: async (pg, { wait }) => { await pg.mouse.move(800, 600); await pg.mouse.wheel(0, 520); await wait(2500); } },
        { do: "shot", id: "hist_map", at: 0.6 },
      ] },
    // ── 3장 차량 관리 ──
    { id: "s6", ch: 3, reuse: "s6", caps: ["[차량 관리] → 차량별 검사 · 정비 · 보험 일정", "[차량 비용 영수증] → 기사님이 앱으로 올린 영수증이 모여요."],
      setup: side("차량 관리"),
      steps: [{ do: "shot", id: "car" }, { do: "run", fn: side("차량 비용 영수증") }, { do: "shot", id: "receipt", at: 0.6 }] },
    { id: "s7", ch: 3, reuse: "s7", caps: ["[정기 차량 사진] → 주기와 요일을 정하면 기사님 앱에 사진 요청이 가요.", "제출 · 미제출 현황이 한눈에 보여요."],
      steps: [{ do: "run", fn: side("정기 차량 사진") }, { do: "shot", id: "photo", at: 0.2 }] },
    { id: "s8", ch: 3, reuse: "s8", caps: ["[기사 등록 관리] → 앱 접속 상태를 보고", "아직 앱을 안 깐 기사님께 앱 안내를 바로 보내요."],
      steps: [{ do: "run", fn: side("기사 등록 관리") }, { do: "shot", id: "reg", at: 0 }, { do: "hl", id: "app_send", sel: (pg) => pg.getByText(/^앱 안내 보내기/).first(), at: 0.55 }] },
    { id: "s9", ch: 3, reuse: "s9", caps: ["기사관리 등급과 기사앱으로 움직이고", "운행 상태는 배차 화면에, 월 지급은 정산관리 지입정산으로 이어져요."],
      steps: [{ do: "panel", kind: "links", title: "지입차관리", items: [
        { to: "기사관리", text: "지입 · 직영 · 임대 등급 기사가 대상" }, { to: "기사앱", text: "위치 · 긴급 · 영수증 · 차량 사진" },
        { to: "실시간배차현황", text: "상차 · 하차 상태가 자동 반영" }, { to: "정산관리", text: "지입정산관리로 월 지급" }], at: 0 }] },
  ],
};
