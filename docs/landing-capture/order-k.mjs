// 오더등록(새 화면 K) + 오른쪽 실시간 경로 지도 캡처 — 저장하지 않고 입력만 해서 찍는다
//   node order-k.mjs [출력폴더]   →  order-k.png  (python3 tojpg.py <폴더>/order-k.png:real-dispatch)
//   크롬 경로가 playwright 버전과 다르면 GW_CHROME=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome
//   · /api/route · /api/fuel 은 vite 개발 서버에 없어서 운영 서버(app.logisweb.co.kr)로 넘겨 받는다(가상 주소만 보냄)
//   · 티맵이 막힌 곳에서는 기본 지도(Leaflet)로 그려지고, 타일은 tiles.mjs 가 통계청 경계로 그린다
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { clickText } from "./lib.mjs";
import { installTiles } from "./tiles.mjs";
const { chromium } = createRequire(new URL("../../package.json", import.meta.url))("playwright");
const HERE = new URL(".", import.meta.url).pathname;
const OUT = (process.argv[2] || HERE).replace(/\/?$/, "/");
const SCALE = Number(process.env.SCALE || 2);
const API = process.env.ROUTE_API || "https://app.logisweb.co.kr";

execSync("node clear.mjs loginSessions", { cwd: HERE, stdio: "ignore" });
const browser = await chromium.launch({
  ...(process.env.GW_CHROME ? { executablePath: process.env.GW_CHROME } : {}),
  proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "127.0.0.1,localhost" } : undefined,
  args: ["--ignore-certificate-errors"],
});
const ctx = await browser.newContext({ viewport: { width: 1600, height: 960 }, deviceScaleFactor: SCALE, locale: "ko-KR", timezoneId: "Asia/Seoul" });
await installTiles(ctx);
// 경로 · 유가 — 운영 서버로 넘겨 받기
await ctx.route(/127\.0\.0\.1:5173\/api\/(route|fuel)/, async (route) => {
  const req = route.request(); const u = new URL(req.url());
  try {
    const res = await fetch(API + u.pathname + u.search, { method: req.method(), headers: { "Content-Type": "application/json" }, body: req.method() === "POST" ? req.postData() : undefined });
    await route.fulfill({ status: res.status, contentType: "application/json", body: await res.text() });
  } catch (e) { console.log("api fail", u.pathname, String(e).slice(0, 120)); await route.abort(); }
});
const pg = await ctx.newPage();
pg.on("pageerror", (e) => console.log("PAGEERR", String(e).slice(0, 160)));
const wait = (ms) => pg.waitForTimeout(ms);
const dbg = async (n) => { if (process.env.DEBUG) await pg.screenshot({ path: `${OUT}dbg-${n}.png`, scale: "css" }); };

// ── 로그인 ──
await pg.goto("http://127.0.0.1:5173/transport-login"); await wait(2500);
await pg.fill('input[placeholder="승인 후 발급된 코드"]', "HG2026");
await pg.fill('input[placeholder="가입한 회사명"]', "한결로지스");
await pg.fill('input[type="email"]', "kim@hangyeol.demo");
await pg.fill('input[type="password"]', "demo1234!");
await pg.keyboard.press("Enter"); await wait(4000);
const kick = pg.getByText("기존 로그인 끊고 로그인"); if (await kick.count()) await kick.first().click();
for (let i = 0; i < 80; i++) { const t = await pg.evaluate(() => document.body.innerText); if (t.includes("로그아웃") || t.includes("도움말 센터")) { if (!/SYNCING/i.test(t)) break; } await wait(1500); }
await wait(5000);
// 주말 출근 확인 · 알림 브리핑 닫기
for (const t of ["아니오 (휴무)", "나중에 보기 ✕"]) { if (await pg.getByText(t).count()) { await clickText(t)(pg); await wait(1200); } }
await pg.keyboard.press("Escape"); await wait(800);

// ── HOME → 배차 → 오더등록 · 왼쪽 메뉴 접기 ──
await clickText("배차")(pg); await wait(2000);
await clickText("오더등록")(pg); await wait(3000);
if (await pg.getByText("메뉴 접기").count()) { await clickText("메뉴 접기")(pg); await wait(1500); }
await wait(3000); await dbg("0");

// ── 입력(저장하지 않음) ──
const F = (of, nth = 0) => pg.locator(`[data-of="${of}"] input, [data-of="${of}"] textarea`).nth(nth);
const pickSuggest = async (of, text) => {
  const inp = F(of); await inp.click(); await inp.fill(""); await inp.pressSequentially(text, { delay: 60 }); await wait(1500);
  await dbg("s-" + of);
  await pg.keyboard.press("Enter");
  await wait(1200);
};
await pickSuggest("cli", "미래전자부품");
await pickSuggest("pn", "미래전자부품 향남공장");
await pickSuggest("dn", "청주 오창 과학단지");
await dbg("1");

// 날짜 — 상차 · 하차 카드의 [내일]
await pg.locator('[data-of="pq"] button').filter({ hasText: /^내일$/ }).first().click().catch(() => console.log("  no 상차 내일"));
await wait(600);
await pg.locator('[data-of="dq"] button').filter({ hasText: /^내일$/ }).first().click().catch(() => console.log("  no 하차 내일"));
await wait(600);
// 시간 — 상차 오전 9시 · 하차 오후 1시
const setTime = async (of, ap, t) => {
  const box = pg.locator(`[data-of="${of}"]`);
  await box.locator("button").filter({ hasText: new RegExp(`^${ap}$`) }).first().click(); await wait(400);
  await box.getByText("시간 선택").first().click(); await wait(600);
  await dbg("t-" + of);
  await pg.locator("[role=option], li, button, div").filter({ hasText: new RegExp(`^${t}$`) }).last().click(); await wait(600);
};
await setTime("ptime", "오전", "9시");
await setTime("dtime", "오후", "1시");
await dbg("2");

// 화물 · 차량
const typeIn = async (of, v, nth = 0) => { const i = F(of, nth); await i.click(); await i.fill(""); await i.pressSequentially(v, { delay: 40 }); await wait(500); };
await typeIn("cargo", "12"); await pg.keyboard.press("Tab"); await wait(400);
await typeIn("vk", "윙바디"); await dbg("vk"); await pg.keyboard.press("Escape"); await wait(400);
await typeIn("ton", "11"); await pg.keyboard.press("Tab"); await wait(400);
// 상차방법 · 하차방법 · 지급방식 · 배차방식
const pickSel = async (of, t) => {
  const btn = pg.locator(`[data-of="${of}"]`).getByText("선택", { exact: true });
  if (!(await btn.count())) return; // 상차방법을 고르면 하차방법도 같이 채워진다
  await btn.first().click(); await wait(600); await dbg("sel-" + of);
  await pg.getByText(t, { exact: true }).last().click(); await wait(600); await dbg("selx-" + of);
};
await pickSel("lm", "지게차"); await pickSel("um", "지게차"); await pickSel("pay", "계산서");
// 운임
await typeIn("fsale", "520000"); await typeIn("fdrv", "460000"); await pg.keyboard.press("Tab"); await wait(500);
// 전달사항
await F("memo", 1).click(); await F("memo", 1).fill("상차지 2번 게이트 출입 · 도착 30분 전 담당자에게 전화 부탁드립니다.\n파레트 12개 지게차 하차, 래핑 확인 후 출발해 주세요.");
await pg.mouse.click(1000, 940); await wait(800);
// 담당자 · 연락처 · 내부 메모
await typeIn("pm", "정과장"); await typeIn("pc", "010-2281-4410");
await typeIn("dm", "윤대리"); await typeIn("dc", "010-5532-1840");
await pg.keyboard.press("Tab"); await wait(400);
await F("memo", 0).click(); await F("memo", 0).fill("미래전자부품 정기 물량 · 월말 계산서 일괄 발행");
await pg.mouse.click(1000, 940); await wait(800);
// 기사 — 차량번호를 넣으면 등록된 기사(가상)가 채워진다
await typeIn("plate", "경기91바1186"); await wait(1200); await dbg("plate");
await pg.keyboard.press("Enter"); await wait(1500);
await pg.mouse.click(1000, 940); await wait(800);
await dbg("3");
// 오른쪽 아래 떠 있는 버튼(메신저 · 계산기 · AI)이 경로 패널 숫자를 가려서 이 사진에서만 숨긴다
await pg.evaluate(() => {
  for (const y of [787, 850, 912]) for (const e of document.elementsFromPoint(1562, y)) {
    let n = e; while (n && n !== document.body && getComputedStyle(n).position !== "fixed") n = n.parentElement;
    if (n && n !== document.body) n.style.visibility = "hidden";
  }
  document.activeElement?.blur?.();
});
await pg.mouse.move(1590, 120); await wait(15000); // 지도 타일 · 경로가 다 그려질 때까지
await pg.screenshot({ path: OUT + "order-k.png" });
console.log("✓", OUT + "order-k.png");

await browser.close();
