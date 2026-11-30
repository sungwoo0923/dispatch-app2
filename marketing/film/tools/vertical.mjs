// 세로판(1080×1920, 휴대폰 · 카톡 · 릴스용) — 자막 없이 렌더한 가로 영상을 vertical.html 틀 가운데 넣고 자막을 크게 얹어요
//   node marketing/film/render.mjs --cut cut60 --nocap      → out/logisweb-brand-film-cut60-nocap.mp4 (+ .caps.json)
//   node marketing/film/tools/vertical.mjs cut60            → out/logisweb-brand-film-cut60-vertical.mp4 (소리는 가로 영상 그대로)
import { createRequire } from "node:module";
import { spawn, execFileSync } from "node:child_process";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import url from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");
const HERE = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), "..");
const REPO = path.resolve(HERE, "../..");
const cut = process.argv[2] || "cut60";
const base = `logisweb-brand-film-${cut}-nocap`;
const src = path.join(HERE, "out", `${base}.mp4`), caps = JSON.parse(fs.readFileSync(path.join(HERE, "out", `${base}.caps.json`), "utf8"));
// 숏츠(2026-11-30): 시간표에 _facts 가 있으면 shorts.html 틀(위에 팩트 제목 · 진행 막대)
const TL = JSON.parse(fs.readFileSync(path.join(HERE, `timeline-brand-v3-${cut}.json`), "utf8")), FACTS = TL._facts || null;
const dur = +execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", src]).toString();
const TYPES = { ".html": "text/html", ".svg": "image/svg+xml", ".png": "image/png", ".mp4": "video/mp4", ".woff2": "font/woff2" };
const server = http.createServer((req, res) => {
  const p = path.join(REPO, decodeURIComponent(req.url.split("?")[0]));
  if (!p.startsWith(REPO) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  const st = fs.statSync(p), type = TYPES[path.extname(p)] || "application/octet-stream";
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
  if (m) { const a = +m[1] || 0, b = m[2] ? +m[2] : st.size - 1; res.writeHead(206, { "Content-Type": type, "Content-Range": `bytes ${a}-${b}/${st.size}`, "Accept-Ranges": "bytes", "Content-Length": b - a + 1 }); return fs.createReadStream(p, { start: a, end: b }).pipe(res); }
  res.writeHead(200, { "Content-Type": type, "Content-Length": st.size, "Accept-Ranges": "bytes" }); fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const CHROME = process.env.KP_CHROME || (fs.existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined);
const browser = await chromium.launch(CHROME ? { executablePath: CHROME } : {});
const page = await (await browser.newContext({ viewport: { width: 1080, height: 1920 } })).newPage();
await page.goto(`http://127.0.0.1:${server.address().port}/marketing/film/${FACTS ? "shorts" : "vertical"}.html`);
await page.evaluate(([c, d, f]) => window.__setup(c, d, f), [caps, dur, FACTS]);
const silent = path.join(HERE, "out", `.${cut}-vertical.mp4`), out = path.join(HERE, "out", FACTS ? `logisweb-shorts.mp4` : `logisweb-brand-film-${cut}-vertical.mp4`);
const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", "30", "-c:v", "png", "-i", "-", "-i", src, "-filter_complex", "[1:v]scale=1080:608[f];[0:v][f]overlay=0:640:shortest=1[o]", "-map", "[o]", "-c:v", "libx264", "-preset", "slow", "-crf", "15", "-pix_fmt", "yuv420p", "-r", "30", silent], { stdio: ["pipe", "inherit", "inherit"] });
const n = Math.round(dur * 30);
for (let i = 0; i < n; i++) {
  await page.evaluate((t) => window.__seek(t), i / 30);
  const buf = await page.screenshot({ type: "png" });
  if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
  if (i % 30 === 0) process.stdout.write(`\r세로판 ${(i / 30).toFixed(0)}s / ${dur.toFixed(0)}s   `);
}
ff.stdin.end(); await new Promise((r) => ff.on("close", r)); await browser.close(); server.close();
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", silent, "-i", src, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "copy", "-movflags", "+faststart", out]);
fs.unlinkSync(silent);
console.log("\n완료 →", out);
