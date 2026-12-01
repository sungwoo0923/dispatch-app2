// ======================= marketing/helpvid/render.mjs =======================
// 🎬 2026-11-30 도움말 센터 교육 영상(public/videos/epXX.mp4) 다시 그리기
//  그림판 public/videos/edit/comp.html 에 타임라인(tl.json)을 넣고 window.render(t) 로 한 장씩 그려 mp4 로 묶는다.
//  사용법
//   node marketing/helpvid/render.mjs ep02 --audio <소리.wav> [--tl <tl.json>] [--kf <그림 폴더>] [--out <mp4>] [--fps 30]
//   node marketing/helpvid/render.mjs ep02 --still 0,4,30 --out /tmp/x   → 그 시각들만 PNG(미리보기)
//  · 기본: tl = public/videos/edit/epXX/tl.json · kf = public/videos/edit/epXX/kf · out = public/videos/epXX.mp4
//  · 화면은 1920×1080 으로 그리고 1280×720(H.264 · 30fps) + AAC 로 줄여 저장(기존 영상과 같은 크기)
//  · Chromium: 이 환경엔 /opt/pw-browsers/chromium 이 있다(PW_CHROME 로 바꿀 수 있음)
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import fs from "node:fs"; import path from "node:path"; import url from "node:url"; import http from "node:http";

const require = createRequire(import.meta.url);
let chromium; try { ({ chromium } = require("playwright")); } catch { ({ chromium } = createRequire("/usr/lib/node_modules/")("playwright")); }
const ROOT = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), "../..");
const ep = process.argv[2];
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
if (!/^ep\d\d$/.test(ep || "")) { console.error("예: node marketing/helpvid/render.mjs ep02 --audio voice.wav"); process.exit(1); }
const EDIT = path.join(ROOT, "public/videos/edit");
const tlPath = arg("tl", path.join(EDIT, ep, "tl.json"));
const kfDir = path.resolve(arg("kf", path.join(EDIT, ep, "kf")));
const FPS = Number(arg("fps", 30));
const still = arg("still");
const out = arg("out", still ? "/tmp" : path.join(ROOT, `public/videos/${ep}.mp4`));
const audio = arg("audio");
const T = JSON.parse(fs.readFileSync(tlPath, "utf8"));

// 그림판 · 그림 파일을 같은 주소에서 내어 준다(/comp/… = edit 폴더, /kf/… = 그림 폴더)
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split("?")[0]);
  const file = u.startsWith("/kf/") ? path.join(kfDir, u.slice(4)) : path.join(EDIT, u.replace(/^\/comp\//, ""));
  if (!file.startsWith(kfDir) && !file.startsWith(EDIT)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (e, b) => {
    if (e) { res.writeHead(404); res.end(); return; }
    const ext = path.extname(file).slice(1);
    res.writeHead(200, { "Content-Type": { html: "text/html; charset=utf-8", png: "image/png", webp: "image/webp", jpg: "image/jpeg", json: "application/json" }[ext] || "application/octet-stream" });
    res.end(b);
  });
}).listen(0, "127.0.0.1");
await new Promise((r) => server.once("listening", r));
const base = `http://127.0.0.1:${server.address().port}`;

const browser = await chromium.launch({ executablePath: process.env.PW_CHROME || (fs.existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined) });
const pg = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
pg.on("pageerror", (e) => console.error("그림판 오류:", String(e).slice(0, 200)));
await pg.goto(`${base}/comp/comp.html`, { waitUntil: "load" });
await pg.evaluate(async (tl) => { await window.init(tl); }, { ...T, kfDir: `${base}/kf` });

if (still) {
  fs.mkdirSync(out, { recursive: true });
  for (const s of still.split(",").map(Number)) {
    await pg.evaluate(async (t) => { await window.render(t); }, s);
    const f = path.join(out, `${ep}-${String(s).replace(".", "_")}.png`);
    await pg.screenshot({ path: f }); console.log("✓", f);
  }
  await browser.close(); server.close(); process.exit(0);
}

const total = T.total;
const n = Math.ceil(total * FPS);
const tmp = out.replace(/\.mp4$/, ".video.mp4");
const ff = spawn("ffmpeg", ["-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-",
  "-vf", "scale=1280:720:flags=lanczos", "-c:v", "libx264", "-preset", "medium", "-crf", "23", "-pix_fmt", "yuv420p", "-r", String(FPS), tmp], { stdio: ["pipe", "inherit", "inherit"] });
const t0 = Date.now();
for (let i = 0; i < n; i++) {
  await pg.evaluate(async (t) => { await window.render(t); }, i / FPS);
  const buf = await pg.screenshot({ type: "jpeg", quality: 90 });
  if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
  if (i % 150 === 0) process.stdout.write(`\r${ep} 그리는 중 ${i}/${n} (${Math.round((Date.now() - t0) / 1000)}초)`);
}
ff.stdin.end();
await new Promise((r) => ff.on("close", r));
await browser.close(); server.close();
console.log(`\n화면 완료 ${Math.round((Date.now() - t0) / 1000)}초`);
if (audio) {
  await new Promise((ok, no) => spawn("ffmpeg", ["-loglevel", "error", "-y", "-i", tmp, "-i", audio, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-ar", "44100", "-shortest", "-movflags", "+faststart", out], { stdio: "inherit" }).on("close", (c) => (c ? no(new Error("ffmpeg " + c)) : ok())));
  fs.unlinkSync(tmp);
  console.log("✓", out);
} else console.log("✓ (소리 없음)", tmp);
