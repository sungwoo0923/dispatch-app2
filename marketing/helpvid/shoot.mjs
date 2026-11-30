// ======================= marketing/helpvid/shoot.mjs =======================
// 🎬 2026-11-30 교육 영상 화면 찍기 — 실제 프로그램(테스트 서버 + 가상 운송사 한결로지스)을 대본대로 눌러 가며 찍는다
//  준비(docs/landing-capture/README.md 와 같음)
//   1) npx firebase-tools emulators:start --only auth,firestore --project demo-kpflow --config firebase.emulators.json
//   2) VITE_USE_EMULATOR=1 npx vite --port 5173 --host 127.0.0.1
//   3) cd docs/landing-capture && for s in seed fix1 drivers appr bank moving history drvacct nourg; do node $s.mjs; done
//  찍기: node marketing/helpvid/shoot.mjs ep02 [--only b0,b1]  → marketing/helpvid/out/ep02/kf/*.webp + shots.json
//  · 화면 1600×900(CSS) · 사진 2000×1125(기존 영상 그림과 같은 크기) · 좌표는 1600×900 기준으로 적는다
//  · 대본 파일 marketing/helpvid/episodes/epXX.mjs 의 segs[].steps 를 차례로 실행한다(steps 설명은 그 파일 맨 위)
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import fs from "node:fs"; import path from "node:path"; import url from "node:url";

const require = createRequire(import.meta.url);
let pw; try { pw = require("playwright"); } catch { pw = createRequire("/usr/lib/node_modules/")("playwright"); }
const HERE = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const CAP = path.join(ROOT, "docs/landing-capture");
const ep = process.argv[2];
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const only = arg("only") ? new Set(arg("only").split(",")) : null;
const APP = process.env.APP_URL || "http://127.0.0.1:5173";
const API = process.env.ROUTE_API || "https://app.logisweb.co.kr";
const { default: EP } = await import(url.pathToFileURL(path.join(HERE, "episodes", `${ep}.mjs`)).href);
const OUT = path.join(HERE, "out", ep); const KF = path.join(OUT, "kf");
fs.mkdirSync(KF, { recursive: true });
const shotsFile = path.join(OUT, "shots.json");
const shots = only && fs.existsSync(shotsFile) ? JSON.parse(fs.readFileSync(shotsFile, "utf8")) : {};

execSync("node clear.mjs loginSessions", { cwd: CAP, stdio: "ignore" });
const browser = await pw.chromium.launch({
  executablePath: process.env.PW_CHROME || (fs.existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined),
  proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY, bypass: "127.0.0.1,localhost" } : undefined,
  args: ["--ignore-certificate-errors"],
});
const ctx = await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1.25, locale: "ko-KR", timezoneId: "Asia/Seoul", ...(EP.context || {}) });
const { installTiles } = await import(url.pathToFileURL(path.join(CAP, "tiles.mjs")).href);
await installTiles(ctx);
await ctx.route(/127\.0\.0\.1:5173\/api\/(route|fuel)/, async (route) => {
  const req = route.request(); const u = new URL(req.url());
  try {
    const res = await fetch(API + u.pathname + u.search, { method: req.method(), headers: { "Content-Type": "application/json" }, body: req.method() === "POST" ? req.postData() : undefined });
    await route.fulfill({ status: res.status, contentType: "application/json", body: await res.text() });
  } catch { await route.abort(); }
});
const pg = await ctx.newPage();
pg.on("pageerror", (e) => console.log("  화면 오류:", String(e).slice(0, 140)));
const wait = (ms) => pg.waitForTimeout(ms);

// ── 로그인 ──
async function login() {
  await pg.goto(APP + "/transport-login"); await wait(2500);
  await pg.fill('input[placeholder="승인 후 발급된 코드"]', "HG2026");
  await pg.fill('input[placeholder="가입한 회사명"]', "한결로지스");
  await pg.fill('input[type="email"]', EP.email || "kim@hangyeol.demo");
  await pg.fill('input[type="password"]', "demo1234!");
  await pg.keyboard.press("Enter"); await wait(4000);
  const kick = pg.getByText("기존 로그인 끊고 로그인"); if (await kick.count()) await kick.first().click();
  for (let i = 0; i < 80; i++) { const t = await pg.evaluate(() => document.body.innerText); if ((t.includes("로그아웃") || t.includes("도움말")) && !/SYNCING/i.test(t)) break; await wait(1500); }
  await wait(4000);
  await dismiss();
}
// 로그인 직후 뜨는 창(알림 브리핑 · 주말 출근 · 생일 · 공지 등) 닫기
async function dismiss() {
  for (let k = 0; k < 3; k++) {
    for (const t of ["나중에 보기 ✕", "나중에 보기", "아니오 (휴무)", "오늘 하루 보지 않기", "사용 안 함 · 비밀번호만 쓰기", "닫기"]) {
      const l = pg.getByText(t, { exact: true });
      if (await l.count()) { await l.first().click().catch(() => {}); await wait(700); }
    }
    await pg.keyboard.press("Escape"); await wait(400);
  }
}

// ── 찍기 도구 ──
let seq = Object.keys(shots).length ? Math.max(0, ...Object.values(shots).flatMap((s) => s.steps.map((x) => Number(String(x.file || "").slice(0, 3)) || 0))) + 1 : 0;
const loc = (sel) => (typeof sel === "string" ? (sel.startsWith("text=") || sel.startsWith("role=") || /^[.#\[a-z]/i.test(sel) ? pg.locator(sel) : pg.getByText(sel, { exact: true })) : sel(pg)).first();
async function boxOf(sel) {
  const l = loc(sel); await l.scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => {});
  const b = await l.boundingBox({ timeout: 4000 }).catch(() => null);
  if (!b) throw new Error("못 찾음: " + String(sel));
  return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)];
}
async function snap(id) {
  const file = String(seq++).padStart(3, "0") + ".webp";
  const png = await pg.screenshot({ type: "png" });
  const tmp = path.join(KF, "_tmp.png"); fs.writeFileSync(tmp, png);
  execSync(`python3 -c "from PIL import Image;Image.open('${tmp}').save('${path.join(KF, file)}','WEBP',quality=82,method=6)"`);
  fs.unlinkSync(tmp);
  return file;
}
const clear = async (sel) => { const l = loc(sel); await l.click(); await pg.keyboard.press("Control+A"); await pg.keyboard.press("Backspace"); };

// 단계 하나 실행 → 기록(시각은 build.mjs 가 at 으로 정한다)
async function runStep(st, out) {
  // optional: 그 요소가 없으면(창이 안 뜬 경우 등) 이 단계를 조용히 건너뛴다
  if (st.optional && st.sel) { const n = await loc(st.sel).count().catch(() => 0); const v = n && (await loc(st.sel).isVisible().catch(() => false)); if (!v) { console.log(`  (건너뜀: ${st.id})`); return; } }
  const rec = { do: st.do, id: st.id, at: st.at ?? null, to: st.to ?? null };
  switch (st.do) {
    case "go": await st.fn(pg, { wait, dismiss, loc, clear }); await wait(st.wait ?? 1500); break; // 화면 이동(기록 없음)
    case "shot": rec.file = await snap(st.id); break;
    case "click": {
      const b = await boxOf(st.sel); rec.atxy = [b[0] + b[2] / 2, b[1] + b[3] / 2];
      if (st.real !== false) await loc(st.sel).click(); await wait(st.wait ?? 900);
      rec.file = await snap(st.id); break;
    }
    case "type": { // 글자를 치면서 every 글자마다 한 장
      const b = await boxOf(st.sel); rec.atxy = [b[0] + Math.min(40, b[2] / 2), b[1] + b[3] / 2];
      // 한글을 한 글자씩 치면 일부 입력칸(React)에서 커서가 튀어 글자 순서가 섞인다 → 앞부분부터 늘려 가며 채운다(화면에는 치는 것처럼 보인다)
      rec.frames = []; const every = st.every || 2; const text = [...st.text];
      if (st.keys) { // keys: 진짜 키를 친다(값을 채우면 반응하지 않는 표 칸 — 실시간배차현황 차량번호 등). 이미 포커스된 칸에 친다
        if (st.click !== false) await loc(st.sel).click();
        for (let i = 0; i < text.length; i += every) { await pg.keyboard.type(text.slice(i, i + every).join(""), { delay: 60 }); if (i + every < text.length) { await wait(80); rec.frames.push(await snap(`${st.id}_${i}`)); } }
        if (st.key) { await wait(400); await pg.keyboard.press(st.key); }
        await wait(st.wait ?? 900); rec.file = await snap(st.id); break;
      }
      const L = loc(st.sel); await L.click(); const pre = st.clear === false ? await L.inputValue().catch(() => "") : "";
      for (let i = every; i < text.length; i += every) { await L.fill(pre + text.slice(0, i).join(""), { force: true }); await wait(80); rec.frames.push(await snap(`${st.id}_${i}`)); }
      await L.fill(pre + st.text, { force: true }); if (st.key) await pg.keyboard.press(st.key);
      await wait(st.wait ?? 900); rec.file = await snap(st.id); break;
    }
    case "press": { await pg.keyboard.press(st.key); await wait(st.wait ?? 1000); rec.file = await snap(st.id); break; }
    case "paste": { // 클립보드 대신 입력칸에 글을 한 번에 넣고 input 이벤트
      await loc(st.sel).click(); await loc(st.sel).fill(st.text); await wait(st.wait ?? 600); rec.file = await snap(st.id); break;
    }
    case "hl": { // 강조 상자(사진 없음) — sel 여러 개면 모두 감싸는 상자 · box 면 그 좌표 그대로
      if (st.box) rec.b = st.box;
      else { const bs = []; for (const x of [].concat(st.sel)) bs.push(await boxOf(x)); const x0 = Math.min(...bs.map((b) => b[0])), y0 = Math.min(...bs.map((b) => b[1])), x1 = Math.max(...bs.map((b) => b[0] + b[2])), y1 = Math.max(...bs.map((b) => b[1] + b[3])); rec.b = [x0, y0, x1 - x0, y1 - y0]; }
      rec.name = st.id; break; }
    case "tag": // 찾기 어려운 요소에 이름표(data-hv) — fn(document) 가 요소를 돌려준다
      await pg.evaluate(([src, name]) => { const el = new Function("return (" + src + ")")()(document); if (el) el.setAttribute("data-hv", name); }, [st.fn.toString(), st.id]); break;
    case "cam": rec.c = st.box || (st.sel ? (() => { throw 0; })() : [0, 0, 1600, 900]); break;
    case "camsel": { const b = await boxOf(st.sel); const pad = st.pad ?? 60; const w = Math.max(b[2] + pad * 2, st.minW || 900); const h = w * 9 / 16;
      const x = Math.max(0, Math.min(1600 - w, b[0] + b[2] / 2 - w / 2)), y = Math.max(0, Math.min(900 - h, b[1] + b[3] / 2 - h / 2));
      rec.do = "cam"; rec.c = [Math.round(x), Math.round(y), Math.round(w), Math.round(h)]; break; }
    case "key": case "panel": case "caption": Object.assign(rec, st); break; // 화면 위 안내(사진 없음)
    case "run": await st.fn(pg, { wait, dismiss, loc, clear }); await wait(st.wait ?? 600); break;
    default: throw new Error("모르는 단계: " + st.do);
  }
  if (st.do !== "tag") out.push(rec);
}

await login();
if (EP.start) await EP.start(pg, { wait, dismiss, loc, clear });
for (const s of EP.segs) {
  if (only && !only.has(s.id)) { if (s.setup) await s.setup(pg, { wait, dismiss, loc, clear }); continue; }
  process.stdout.write(`· ${s.id} `);
  const out = [];
  try {
    if (s.setup) await s.setup(pg, { wait, dismiss, loc, clear });
    for (const st of s.steps || []) await runStep(st, out);
    console.log(`✓ ${out.filter((x) => x.file).length}장`);
  } catch (e) {
    console.log("✗", String(e?.message || e).slice(0, 200));
    await pg.screenshot({ path: path.join(OUT, `err-${s.id}.png`) }).catch(() => {});
  }
  shots[s.id] = { steps: out };
  fs.writeFileSync(shotsFile, JSON.stringify(shots, null, 1));
}
await browser.close();
console.log("✓", shotsFile);
