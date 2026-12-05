// ======================= marketing/video/render-edits.mjs =======================
// 🎬 2026-12-05 고친 영상 만들기 — 관리자센터에서 고친 글 · 자막 · 배경음악으로 mp4 를 새로 만든다
//  (GitHub 자동 작업 "고친 영상 만들기" .github/workflows/video-edits.yml 이 매시간 실행)
//  1) siteConfig/videoRenders 에서 status: "queued" 인 영상을 찾는다(관리자센터 [고친 내용으로 mp4 만들기])
//  2) 고친 내용: 장면 영상 = siteConfig/sceneEdits[id] (public/videos/scene/<id>/) · 교육 영상 epXX = siteConfig/videoEdits[ep] (public/videos/edit/comp.html)
//  3) 숨은 크롬으로 한 장씩 찍고(초당 30장) · 소리는 sceneEdits.audioPlan / eduAudioPlan 그대로 섞어 mp4
//  4) Storage marketing/renders/edited/<id>-<시각>.mp4 → videoRenders[id] = { status: "done", url, doneAt }
//  사용: GOOGLE_APPLICATION_CREDENTIALS=서비스계정.json node marketing/video/render-edits.mjs [--check]
//        node marketing/video/render-edits.mjs --local <id> <고친내용.json> <out.mp4>   (서버 없이 시험 — 이 컴퓨터에서만)
import { createRequire } from "node:module";
import { spawn, execFileSync } from "node:child_process";
import http from "node:http";
import fs from "node:fs"; import path from "node:path"; import url from "node:url"; import crypto from "node:crypto";
import { audioPlan, eduAudioPlan } from "../../src/sceneEdits.js";
import { applyEdits } from "../../src/videoEdits.js";
const require = createRequire(import.meta.url);
const ROOT = path.dirname(url.fileURLToPath(import.meta.url));
const REPO = path.resolve(ROOT, "../.."); const PUB = path.join(REPO, "public");
const TMP = path.join(ROOT, "out/.render-edits"); fs.mkdirSync(TMP, { recursive: true });
const FPS = 30;
const isEdu = (id) => /^ep\d\d$/.test(id);

// ── public/ 을 잠깐 여는 작은 서버(장면 · 그림판이 /videos/… 주소를 쓴다)
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".m4a": "audio/mp4", ".mp4": "video/mp4", ".mp3": "audio/mpeg" };
const serve = () => new Promise((res) => {
  const srv = http.createServer((q, r) => {
    const f = path.join(PUB, decodeURIComponent(q.url.split("?")[0]));
    if (!f.startsWith(PUB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
    r.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(r);
  }).listen(0, "127.0.0.1", () => res(srv));
});
// 소리 주소 → 이 컴퓨터 파일(/videos/… 는 public 에서, 인터넷 주소는 받아서)
async function localFile(u) {
  if (u.startsWith("/")) { const f = path.join(PUB, decodeURIComponent(u.split("?")[0])); if (!fs.existsSync(f)) throw new Error(`소리 파일이 없어요: ${u}`); return f; }
  const f = path.join(TMP, crypto.createHash("sha1").update(u).digest("hex").slice(0, 16));
  if (!fs.existsSync(f)) { const r = await fetch(u); if (!r.ok) throw new Error(`음악을 못 받았어요(${r.status})`); fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); }
  return f;
}

export async function renderOne(id, edits, out, log = console.log) {
  const { chromium } = await import("playwright").catch(() => ({ chromium: require("playwright").chromium }));
  let meta = null, plan, W = 1920, H = 1080, D;
  if (isEdu(id)) {
    const T = JSON.parse(fs.readFileSync(path.join(PUB, `videos/edit/${id}/tl.json`), "utf8"));
    meta = { tl: { ...applyEdits(T, edits || {}), kfDir: `/videos/edit/${id}/kf` } }; D = T.total;
    plan = eduAudioPlan(id, edits);
  } else {
    meta = JSON.parse(fs.readFileSync(path.join(PUB, `videos/scene/${id}/meta.json`), "utf8"));
    W = meta.w; H = meta.h; D = meta.duration; plan = audioPlan(meta, edits);
  }
  if (Number(process.env.RENDER_LIMIT) > 0) D = Math.min(D, Number(process.env.RENDER_LIMIT)); // 시험할 때 앞부분만
  const srv = await serve(); const base = `http://127.0.0.1:${srv.address().port}`;
  const browser = await chromium.launch(fs.existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {});
  const page = await browser.newPage({ viewport: { width: W, height: H } });
  const errs = []; page.on("pageerror", (e) => errs.push(e.message));
  let seek;
  if (isEdu(id)) {
    await page.goto(`${base}/videos/edit/comp.html`, { waitUntil: "networkidle" });
    await page.evaluate((tl) => window.init(tl), meta.tl);
    seek = (t) => page.evaluate((x) => window.render(x), t);
  } else {
    await page.goto(`${base}/videos/scene/${id}/index.html`, { waitUntil: "networkidle" });
    await page.evaluate(() => window.__ready());
    await page.evaluate((e) => window.__applyEdits(e), edits || {});
    seek = (t) => page.evaluate((x) => window.__seek(x), t);
  }
  // 1) 화면
  const silent = path.join(TMP, `${id}-video.mp4`);
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-",
    "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-r", String(FPS), silent], { stdio: ["pipe", "inherit", "inherit"] });
  const n = Math.round(D * FPS); const T0 = Date.now();
  for (let i = 0; i < n; i++) {
    await seek(i / FPS);
    const buf = await page.screenshot({ type: "jpeg", quality: 92 });
    if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
    if (i % (FPS * 10) === 0) log(`${id} ${(i / FPS).toFixed(0)}초 / ${D.toFixed(0)}초 (${((Date.now() - T0) / 1000).toFixed(0)}초 걸림)`);
  }
  ff.stdin.end(); await new Promise((r) => ff.on("close", r)); await browser.close(); srv.close();
  if (errs.length) throw new Error(`화면 오류: ${errs[0]}`);
  // 2) 소리 — 고른 소리들을 크기대로 섞는다(반복 곡은 영상 끝까지 되풀이)
  const inputs = ["-i", silent]; const parts = [];
  let k = 1;
  for (const s of plan) {
    if (!(s.vol > 0)) continue;
    const f = await localFile(s.url);
    if (s.loop) inputs.push("-stream_loop", "-1");
    inputs.push("-i", f);
    parts.push(`[${k}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${s.vol.toFixed(3)}${s.loop ? `,afade=t=out:st=${Math.max(0, D - 2).toFixed(2)}:d=2` : ""}[a${k}]`); k++;
  }
  const filter = parts.length
    ? [...parts, `${parts.map((_, i) => `[a${i + 1}]`).join("")}amix=inputs=${parts.length}:normalize=0:duration=longest,apad,alimiter=limit=0.95[a]`].join(";")
    : "anullsrc=r=48000:cl=stereo[a]";
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...inputs, "-filter_complex", filter, "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-t", D.toFixed(3), "-movflags", "+faststart", out], { stdio: "inherit" });
  fs.rmSync(silent, { force: true });
  log(`완료 ${id} → ${out} (${(fs.statSync(out).size / 1048576).toFixed(1)}MB)`);
  return out;
}

// ── 이 컴퓨터에서 시험
if (process.argv[2] === "--local") {
  const [, , , id, edf, out] = process.argv;
  await renderOne(id, edf ? JSON.parse(fs.readFileSync(edf, "utf8")) : {}, out || path.join(TMP, `${id}.mp4`));
  process.exit(0);
}

// ── 서버(자동 작업)
if (process.argv[1] && path.resolve(process.argv[1]) === url.fileURLToPath(import.meta.url)) {
  const admin = require("firebase-admin");
  const BUCKET = "dispatch-app-9b92f.firebasestorage.app";
  admin.initializeApp({ credential: admin.credential.applicationDefault(), storageBucket: BUCKET });
  const db = admin.firestore(); const bucket = admin.storage().bucket();
  const reqRef = db.doc("siteConfig/videoRenders");
  const all = (await reqRef.get()).data() || {};
  const queue = Object.entries(all).filter(([, v]) => v && v.status === "queued").sort((a, b) => (a[1].at || 0) - (b[1].at || 0)).map(([id]) => id);
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `need=${queue.length ? 1 : 0}\n`);
  console.log(`만들 영상 ${queue.length}편 ${queue.join(", ")}`);
  if (process.argv.includes("--check") || !queue.length) process.exit(0);
  const started = Date.now();
  for (const id of queue) {
    if (Date.now() - started > 100 * 60 * 1000) { console.log("시간이 모자라 나머지는 다음 번에"); break; }
    await reqRef.set({ [id]: { ...all[id], status: "running", startedAt: Date.now() } }, { merge: true });
    try {
      const src = isEdu(id) ? "siteConfig/videoEdits" : "siteConfig/sceneEdits";
      const edits = ((await db.doc(src).get()).data() || {})[id] || {};
      const out = path.join(TMP, `${id}.mp4`);
      await renderOne(id, edits, out);
      const file = `marketing/renders/edited/${id}-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}.mp4`;
      const token = crypto.randomUUID();
      await bucket.file(file).save(fs.readFileSync(out), { contentType: "video/mp4", metadata: { cacheControl: "public,max-age=31536000", metadata: { firebaseStorageDownloadTokens: token } } });
      const link = `https://firebasestorage.googleapis.com/v0/b/${BUCKET}/o/${encodeURIComponent(file)}?alt=media&token=${token}`;
      await reqRef.set({ [id]: { ...all[id], status: "done", url: link, doneAt: Date.now(), error: admin.firestore.FieldValue.delete() } }, { merge: true });
      // 안전교육은 앱(안전교육 화면)이 이 영상을 바로 쓴다 — src/EduPlayer.jsx useEduVideoSrc
      if (id.startsWith("safety-")) await db.doc("siteConfig/sceneEdits").set({ _mp4: { [id]: { url: link, at: Date.now() } } }, { merge: true });
      console.log(`올림 ${id} → ${file}`);
    } catch (e) {
      console.error(e);
      await reqRef.set({ [id]: { ...all[id], status: "error", error: String(e?.message || e).slice(0, 300), doneAt: Date.now() } }, { merge: true });
    }
  }
}
