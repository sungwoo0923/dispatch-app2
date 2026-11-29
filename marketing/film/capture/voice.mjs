// 로컬 에뮬레이터 + 실제 앱(휴대폰 직원 앱) — AI 상담원 음성 오더 화면 녹화
// 마이크(음성 인식) · AI 서버만 브라우저 안에서 대신하고, 화면 · 칸 채우기는 실제 앱 코드 그대로
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import fs from "node:fs";
const { chromium, devices } = createRequire(new URL("../../../package.json", import.meta.url))("playwright");
const LC = new URL("../../../docs/landing-capture/", import.meta.url).pathname;
const OUT = process.argv[2]; fs.mkdirSync(OUT, { recursive: true });
execSync("node clear.mjs loginSessions", { cwd: LC, stdio: "ignore" });
const browser = await chromium.launch({ ...(process.env.KP_CHROME ? { executablePath: process.env.KP_CHROME } : {}), args: ["--ignore-certificate-errors"] });
const ctx = await browser.newContext({ ...devices["iPhone 13"], deviceScaleFactor: 2, locale: "ko-KR", timezoneId: "Asia/Seoul" });
const SAY1 = "내일 아침 8시 대성식품 1공장에서 평택 포승 물류센터로 11톤 윙바디 한 대요. 청구 62만, 기사운임 55만이요.";
await ctx.addInitScript((say1) => {
  // 가짜 음성 인식: 시작하면 문장을 조금씩(말하는 속도로) 들려준다
  window.__sayQueue = [say1];
  class FakeSR {
    constructor() { this.lang = "ko-KR"; this.continuous = true; this.interimResults = true; }
    start() {
      const text = window.__sayQueue.shift(); if (!text) return;
      const words = text.split(" "); let i = 0;
      const mk = (t, fin) => { const r = [{ transcript: t }]; r.isFinal = fin; return r; };
      const tick = () => {
        i++; const part = words.slice(0, i).join(" ");
        const fin = i >= words.length;
        this.onresult?.({ resultIndex: 0, results: [mk(part, fin)] });
        if (!fin) setTimeout(tick, 260);
      };
      setTimeout(tick, 900);
    }
    stop() {} abort() {}
  }
  window.SpeechRecognition = FakeSR; window.webkitSpeechRecognition = FakeSR;
  // 가짜 읽어 주기: 글자 수만큼 시간이 흐른 뒤 끝
  const ss = { speaking: false, cancel() {}, getVoices: () => [], speak(u) { setTimeout(() => { u.onend?.(); }, Math.min(5200, 60 * (u.text || "").length)); }, addEventListener() {} };
  try { Object.defineProperty(window, "speechSynthesis", { value: ss, configurable: true }); } catch { window.speechSynthesis = ss; }
  window.SpeechSynthesisUtterance = function (t) { this.text = t; };
}, SAY1);
const pg = await ctx.newPage();
pg.on("pageerror", (e) => console.log("PAGEERR", String(e).slice(0, 160)));
const tomorrow = (() => { const d = new Date(Date.now() + 9 * 3600e3 + 86400e3); return d.toISOString().slice(0, 10); })();
await pg.route("http://127.0.0.1:5001/**", async (r) => {
  const n = r.request().url().split("/").pop();
  const result = n === "voiceOrderTurn" ? {
    reply: "네, 내일 오전 8시 대성식품 1공장에서 평택 포승 물류센터로, 11톤 윙바디로 넣었어요. 청구 62만 원, 기사운임 55만 원이에요. 이대로 등록할까요?",
    action: "confirm",
    patch: { 거래처명: "대성식품", 상차일: tomorrow, 상차시간: "08:00", 상차지명: "대성식품 1공장", 하차일: tomorrow, 하차지명: "평택 포승 물류센터", 톤수: "11톤", 차종: "윙바디", 청구운임: "620000", 기사운임: "550000" },
    stops: null, specials: null, newItems: [],
  } : {};
  await new Promise((res) => setTimeout(res, n === "voiceOrderTurn" ? 1400 : 0));
  await r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, body: JSON.stringify({ result }) });
});
const wait = (ms) => pg.waitForTimeout(ms);
const clickText = async (t) => pg.evaluate((t) => { const el = [...document.querySelectorAll("button, [role=button], a, div, span")].filter((e) => e.getClientRects().length && (e.innerText || "").trim() === t).pop(); if (!el) return false; (el.closest("button,a,[role=button]") || el).click(); return true; }, t);

await pg.goto((process.env.APP || "http://127.0.0.1:5174") + "/transport-login"); await wait(2500);
await pg.fill('input[placeholder="승인 후 발급된 코드"]', "HG2026");
await pg.fill('input[placeholder="가입한 회사명"]', "한결로지스");
await pg.fill('input[type="email"]', "kim@hangyeol.demo");
await pg.fill('input[type="password"]', "demo1234!");
await pg.keyboard.press("Enter"); await wait(4000);
if (await pg.getByText("기존 로그인 끊고 로그인").count()) await pg.getByText("기존 로그인 끊고 로그인").first().click();
for (let i = 0; i < 80; i++) { const t = await pg.evaluate(() => document.body.innerText); if (!/SYNCING|서버 확인|화면 준비/i.test(t) && t.length > 200) break; await wait(1500); }
await wait(6000);
for (let k = 0; k < 2; k++) { for (const t of ["사용 안 함 · 비밀번호만 쓰기", "아니오 (휴무)", "나중에 보기 ✕", "나중에 보기", "닫기"]) await clickText(t); await wait(1200); }
// 하단 [배차등록] → [AI 통화로 등록]
await pg.evaluate(() => { const b = [...document.querySelectorAll("button")].filter((x) => x.getClientRects().length && x.getBoundingClientRect().top > innerHeight - 90 && (x.innerText || "").includes("배차등록")); b[b.length - 1]?.click(); });
await wait(1500);
await pg.screenshot({ path: `${OUT}/dbg-register.png` });
console.log("AI 통화", await clickText("AI 통화로 등록"));
await wait(2500);
await pg.screenshot({ path: `${OUT}/dbg-call.png` });

// ── 녹화: 화면을 계속 찍고(시각 기록) 그동안 대화를 진행 ──
let rec = true; const frames = [];
const T0 = Date.now();
const loop = (async () => { let i = 0; while (rec) { const t = Date.now() - T0; await pg.screenshot({ path: `${OUT}/f${String(i).padStart(5, "0")}.jpg`, type: "jpeg", quality: 92 }); frames.push(t); i++; } })();
await wait(800);
if (await pg.getByText("통화 시작", { exact: true }).count()) await clickText("통화 시작");
// 인사(약 5초) → 말하기(약 6초) → 보내기
for (let i = 0; i < 40; i++) { const h = await pg.evaluate(() => document.body.innerText.includes("기사운임 55만이요")); if (h) break; await wait(500); }
await wait(900);
console.log("보내기", await pg.evaluate(() => { const b = [...document.querySelectorAll("button")].find((x) => (x.innerText || "").trim().startsWith("보내기")); if (!b) return false; b.click(); return true; }));
await wait(9500);
rec = false; await loop;
fs.writeFileSync(`${OUT}/frames.json`, JSON.stringify(frames));
await pg.screenshot({ path: `${OUT}/dbg-end.png` });
console.log("frames", frames.length, "sec", (frames.at(-1) / 1000).toFixed(1));
await browser.close();
