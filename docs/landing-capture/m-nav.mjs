// 휴대폰 직원 앱(하단 메뉴바 · 운송 홈) 캡처 — 홈페이지 m-*.jpg
//   node m-nav.mjs [출력폴더]  →  m-home.png · m-board.png · m-approval.png · m-control.png · m-register.png
//   python3 tojpg.py <폴더>/m-home.png:m-home ...  (가로 780으로 줄어든다)
//   크롬 경로가 playwright 버전과 다르면 GW_CHROME=/opt/pw-browsers/chromium-1243/chrome-linux64/chrome
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import { clickText } from "./lib.mjs";
import { installTiles } from "./tiles.mjs";
const { chromium, devices } = createRequire(new URL("../../package.json", import.meta.url))("playwright");
const HERE = new URL(".", import.meta.url).pathname;
const OUT = (process.argv[2] || HERE).replace(/\/?$/, "/");
const ONLY = process.env.ONLY ? process.env.ONLY.split(",") : null;

execSync("node clear.mjs loginSessions", { cwd: HERE, stdio: "ignore" });
const browser = await chromium.launch({
  ...(process.env.GW_CHROME ? { executablePath: process.env.GW_CHROME } : {}),
  proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "127.0.0.1,localhost" } : undefined,
  args: ["--ignore-certificate-errors"],
});
const ctx = await browser.newContext({ ...devices["iPhone 13"], deviceScaleFactor: Number(process.env.SCALE || 3), locale: "ko-KR", timezoneId: "Asia/Seoul" });
await installTiles(ctx);
const pg = await ctx.newPage();
pg.on("pageerror", (e) => console.log("PAGEERR", String(e).slice(0, 160)));
const wait = (ms) => pg.waitForTimeout(ms);
const shot = async (name) => { if (ONLY && !ONLY.includes(name)) return; await pg.mouse.move(195, 30); await wait(400); await pg.screenshot({ path: `${OUT}${name}.png` }); console.log("✓", name); };
const nav = (label) => pg.locator("[data-kp-bottom-nav] button, nav button").filter({ hasText: new RegExp(`^${label}`) }).first();

// ── 로그인 ──
await pg.goto("http://127.0.0.1:5173/transport-login"); await wait(2500);
await pg.fill('input[placeholder="승인 후 발급된 코드"]', "HG2026");
await pg.fill('input[placeholder="가입한 회사명"]', "한결로지스");
await pg.fill('input[type="email"]', "kim@hangyeol.demo");
await pg.fill('input[type="password"]', "demo1234!");
await pg.keyboard.press("Enter"); await wait(4000);
const kick = pg.getByText("기존 로그인 끊고 로그인"); if (await kick.count()) await kick.first().click();
for (let i = 0; i < 80; i++) { const t = await pg.evaluate(() => document.body.innerText); if (!/SYNCING|서버 확인|화면 준비/i.test(t) && t.length > 200) break; await wait(1500); }
await wait(6000);
const closeAll = async () => {
  for (const t of ["사용 안 함 · 비밀번호만 쓰기", "아니오 (휴무)", "나중에 보기 ✕", "나중에 보기", "닫기"]) { if (await pg.getByText(t, { exact: true }).count()) { await clickText(t)(pg); await wait(1000); } }
};
await closeAll(); await wait(1500); await closeAll();
// 오른쪽 아래 AI ✦ 버튼이 내용을 가려서 사진에서만 숨긴다(하단 메뉴바는 그대로)
const hideAi = async () => pg.evaluate(() => {
  const vh = innerHeight;
  for (const e of document.elementsFromPoint(innerWidth - 42, vh - 108)) {
    let n = e; while (n && n !== document.body && getComputedStyle(n).position !== "fixed") n = n.parentElement;
    if (n && n !== document.body && !n.innerText.includes("배차등록")) n.style.visibility = "hidden";
  }
});
const tab = async (label) => {
  const ok = await pg.evaluate((label) => {
    const b = [...document.querySelectorAll("button")].filter((x) => x.getClientRects().length && x.getBoundingClientRect().top > innerHeight - 90 && (x.innerText || "").includes(label));
    if (!b.length) return false; b[b.length - 1].click(); return true;
  }, label);
  if (!ok) console.log("  no tab:", label);
  await wait(4000); await closeAll();
};

// 1) 운송 홈
await hideAi(); await wait(1000); await shot("m-home");
// 2) 배차현황
await tab("배차현황"); await wait(2000);
await pg.getByText("배차완료", { exact: true }).first().click().catch(() => console.log("  no 배차완료")); await wait(2500);
await pg.mouse.move(195, 450); await pg.mouse.wheel(0, Number(process.env.BOARD_SCROLL || 470)); await wait(2000);
await hideAi(); await shot("m-board");
// 3) 전자결재
await tab("전자결재"); await wait(3000);
await pg.mouse.move(195, 450); await pg.mouse.wheel(0, Number(process.env.APPR_SCROLL || 640)); await wait(2000);
await hideAi(); await shot("m-approval");
// 4) [배차등록] 고르는 창
await tab("홈"); await wait(2000);
await tab("배차등록"); await wait(1500); await shot("m-register");
await pg.keyboard.press("Escape"); await wait(800); await closeAll();
if (await pg.getByText("직접 입력해서 등록").isVisible().catch(() => false)) { await pg.mouse.click(349, 326); await wait(1000); } // 창의 ✕
await pg.mouse.wheel(0, -3000); await wait(800);
// 5) 지입차관리 › 지도(관제)
await pg.mouse.click(30, 25); await wait(1500);
if (!(await pg.getByText("지입차관리").count())) { await pg.mouse.click(30, 25); await wait(1500); }
if (process.env.DEBUG) await pg.screenshot({ path: OUT + "dbg-menu.png" });
await clickText("지입차관리")(pg); await wait(5000);
if (process.env.DEBUG) await pg.screenshot({ path: OUT + "dbg-fleet.png" }); await closeAll();
await clickText("지도")(pg); await wait(3000);
await pg.getByText("B 지도 중심 라이트").first().click().catch(() => console.log("  no B")); await wait(2500);
await pg.mouse.move(195, 120); await pg.mouse.wheel(0, Number(process.env.CTRL_SCROLL || 0)); await wait(1500);
await wait(4000); // 지도가 차량 범위로 맞춘 뒤에 줄인다
for (let i = 0; i < Number(process.env.ZOOM_OUT || 4); i++) { await pg.locator(".leaflet-control-zoom-out").first().click({ force: true }).catch((e) => console.log("  zoom", String(e).slice(0, 80))); await wait(900); }
// 차량이 몰린 남쪽이 가운데 오게 지도를 끌어 올린다
const [dx, dy] = (process.env.PAN || "-60,-120").split(",").map(Number);
await pg.mouse.move(220, 520); await pg.mouse.down(); await pg.mouse.move(220 + dx / 2, 520 + dy / 2, { steps: 6 }); await pg.mouse.move(220 + dx, 520 + dy, { steps: 6 }); await pg.mouse.up(); await wait(1500);
await wait(5000); await hideAi(); await shot("m-control");
await browser.close();
