// 로지스웹 대표 영상 렌더러
//   node marketing/film/render.mjs                 → out/logisweb-brand-film.mp4 (1080p)
//   node marketing/film/render.mjs --4k            → out/logisweb-brand-film-4k.mp4 (3840×2160, 큰 화면 · 발표용)
//   node marketing/film/render.mjs --still 40      → out/still-40.png (한 장만)
//   node marketing/film/render.mjs --from 36 --to 47  → 일부만(out/part.mp4)
//   node marketing/film/render.mjs --serve         → 미리보기 주소만 띄움
//   node marketing/film/render.mjs --cut cut60     → 짧은 판: timeline-brand-v3-cut60.json(tools/timeline_cuts.py) → out/logisweb-brand-film-cut60.mp4
//        · _lines(쓸 내레이션) · _music(배경음악 파일) · _noch(장 카드 없음) — 자막 시각은 out/<이름>.caps.json 에도 적어요
//   --nocap  화면에 자막을 넣지 않아요(세로판처럼 자막을 따로 크게 얹을 때)
// 소리: audio/vo-XX.flac(내레이션 · tools/voice.py) + audio/score.mp3(배경음악 · Lyria) → -14 LUFS
import { createRequire } from "node:module";
import { spawn, spawnSync, execFileSync } from "node:child_process";
import http from "node:http"; import fs from "node:fs"; import path from "node:path"; import url from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");
const HERE = path.dirname(url.fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "../..");
const argv = process.argv.slice(2);
const flag = (k) => argv.includes("--" + k);
const arg = (k, d) => { const i = argv.indexOf("--" + k); return i >= 0 ? argv[i + 1] : d; };

// ── 같은 출처로 열어야 로고(마스크) · 영상이 제대로 그려져요 → 작은 정적 서버
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webm": "video/webm", ".mp4": "video/mp4", ".woff2": "font/woff2", ".json": "application/json" };
const server = http.createServer((req, res) => {
  const p = path.join(REPO, decodeURIComponent(req.url.split("?")[0]));
  if (!p.startsWith(REPO) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  const st = fs.statSync(p), type = TYPES[path.extname(p)] || "application/octet-stream";
  const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || "");
  if (m) { const a = +m[1] || 0, b = m[2] ? +m[2] : st.size - 1; res.writeHead(206, { "Content-Type": type, "Content-Range": `bytes ${a}-${b}/${st.size}`, "Accept-Ranges": "bytes", "Content-Length": b - a + 1 }); return fs.createReadStream(p, { start: a, end: b }).pipe(res); }
  res.writeHead(200, { "Content-Type": type, "Content-Length": st.size, "Accept-Ranges": "bytes" }); fs.createReadStream(p).pipe(res);
});
await new Promise((r) => server.listen(+arg("port", 0), "127.0.0.1", r));
const SCENE_NAME = arg("scene", "brand-v3"); // brand-v3.html(3판) · brand.html(2판)
const PAGE = `http://127.0.0.1:${server.address().port}/marketing/film/${SCENE_NAME}.html`;
if (flag("serve")) { console.log("미리보기:", PAGE, "(?t=초)"); await new Promise(() => {}); }

// ── 대본 · 길이 · 큐
const N = JSON.parse(fs.readFileSync(path.join(HERE, "narration.json"), "utf8"));
const VO = N.paced ? "audio/paced" : "audio"; // tools/pace.py 로 속도 · 쉼을 다듬은 녹음
const durF = path.join(HERE, VO, "durations.json");
const durs = fs.existsSync(durF) ? JSON.parse(fs.readFileSync(durF, "utf8")) : {};
const CUT = arg("cut", "");
const tlF = CUT ? path.join(HERE, `timeline-${SCENE_NAME}-${CUT}.json`) : fs.existsSync(path.join(HERE, `timeline-${SCENE_NAME}.json`)) ? path.join(HERE, `timeline-${SCENE_NAME}.json`) : path.join(HERE, "timeline.json");
const override = fs.existsSync(tlF) ? JSON.parse(fs.readFileSync(tlF, "utf8")) : {};
const est = (s) => (s.match(/[가-힣A-Za-z0-9]/g) || []).length / 5.6 + (s.match(/[,.]/g) || []).length * 0.35;

const scale = flag("4k") ? 2 : 1;
const CHROME = process.env.KP_CHROME || (fs.existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined); // 저장소 playwright 버전과 브라우저가 다를 때
const browser = await chromium.launch({ ...(CHROME ? { executablePath: CHROME } : {}), args: ["--autoplay-policy=no-user-gesture-required"] });
const ctx = await browser.newContext({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: scale });
await ctx.addInitScript(([o, th]) => { window.__CUES = o; if (th) window.__THEME = th; }, [override, process.env.THEME || ""]);
const page = await ctx.newPage();
page.on("pageerror", (e) => console.error("페이지 오류:", e.message));
await page.goto(PAGE);
const CUES = await page.evaluate(() => window.CUES);
const SCENE = await page.evaluate(() => window.SCENE);
const NOCAP = new Set(["03", "13", "23"]); // 로고 · 포부 장면은 화면 글자가 곧 자막
const lines = N.lines.filter((l) => CUES["v" + l.id] !== undefined && (!override._lines || override._lines.includes(l.id))).map((l) => {
  const t0 = CUES["v" + l.id], d = durs[l.id] || est(l.ko);
  return { id: l.id, ko: l.ko, en: l.en, t0, t1: t0 + d, wav: path.join(HERE, VO, `vo-${l.id}.flac`), real: !!durs[l.id] };
});
// 겹침 검사: 다음 문장 시작 0.4초 전에는 끝나야 해요
lines.forEach((l, i) => { const n = lines[i + 1]; if (n && l.t1 > n.t0 - 0.4) console.warn(`⚠ ${l.id} 이 ${(l.t1 - n.t0 + 0.4).toFixed(2)}초 넘쳐요 — timeline.json 에서 v${n.id} 를 늦추거나 줄을 줄이세요`); });
const sceneOf = (t) => Object.entries(CUES).filter(([k, v]) => /^s\d+$/.test(k) && v <= t).sort((a, b) => b[1] - a[1])[0]?.[0];
lines.forEach((l) => { const s = sceneOf(l.t0), next = Object.entries(CUES).filter(([k, v]) => /^s\d+$/.test(k) && v > l.t0).sort((a, b) => a[1] - b[1])[0]; if (next && l.t1 > next[1] - 0.15) console.warn(`⚠ ${l.id}(${s}) 이 다음 장면(${next[0]} ${next[1]}초)까지 이어져요 — ${(l.t1 - next[1]).toFixed(2)}초`); });
// 자막은 의미 단위(cap)로 나눠요. 녹음이 있으면 말이 쉬는 곳(무음)에 맞춰 바꿔요.
function pauses(wav) {
  try {
    const o = spawnSync("ffmpeg", ["-hide_banner", "-i", wav, "-af", "silencedetect=n=-36dB:d=0.16", "-f", "null", "-"]).stderr.toString();
    const st = [...o.matchAll(/silence_start: ([\d.]+)/g)].map((m) => +m[1]), en = [...o.matchAll(/silence_end: ([\d.]+)/g)].map((m) => +m[1]);
    return en.map((e, i) => ({ end: e, dur: e - (st[i] ?? e) })); // 다음 말이 시작되는 순간 · 쉼 길이
  } catch { return []; }
}
const caps = [];
for (const l of lines) {
  if (NOCAP.has(l.id)) continue;
  const segs = N.lines.find((x) => x.id === l.id).cap || [[l.ko, l.en]];
  const tot = segs.reduce((a, [k]) => a + k.length, 0), D0 = l.t1 - l.t0;
  const ps = l.real ? pauses(l.wav) : [];
  let acc = 0, prev = l.t0;
  segs.forEach(([ko, en], i) => {
    acc += ko.length; let end = l.t0 + D0 * (acc / tot);
    if (i < segs.length - 1 && ps.length) { const c = ps.filter((p) => Math.abs(l.t0 + p.end - end) < 1.8).sort((a, b) => b.dur - a.dur)[0]; if (c) end = l.t0 + c.end - 0.12; } // 근처에서 가장 긴 쉼 = 문장 경계
    if (i === segs.length - 1) end = l.t1;
    caps.push({ id: `${l.id}-${i}`, ko, en, t0: prev, t1: i === segs.length - 1 ? end : end - 0.12 }); prev = end;
  });
}
if (process.env.SHOW_CAPS) caps.forEach((c) => console.log(c.t0.toFixed(2), "→", c.t1.toFixed(2), c.ko));
if (override._music) SCENE.music = override._music;
await page.evaluate((c) => { window.__CAPS = c; }, flag("nocap") ? [] : caps);
await page.evaluate(() => window.__ready());
const OUT = path.join(HERE, "out"); fs.mkdirSync(OUT, { recursive: true });

if (arg("still")) {
  const t = +arg("still");
  for (const dt of [1, 0.5, 0.2, 0]) { await page.evaluate((x) => window.__seek(x), Math.max(0, t - dt)); }
  await page.waitForTimeout(120);
  const f = path.join(OUT, `still-${t}.png`); await page.screenshot({ path: f }); console.log(f);
  await browser.close(); server.close(); process.exit(0);
}

const fps = +arg("fps", SCENE.fps || 30), from = +arg("from", 0), to = +arg("to", SCENE.duration);
if (flag("audio")) { await browser.close(); server.close(); const f = path.join(OUT, "mix.wav"); mixAudio(from, to, f, !flag("raw")); console.log("소리만 →", f); process.exit(0); }
const part = from !== 0 || to !== SCENE.duration;
const name = (part ? "part" : scale === 2 ? "logisweb-brand-film-4k" : "logisweb-brand-film" + (CUT ? "-" + CUT : "")) + (flag("nocap") ? "-nocap" : "");
fs.writeFileSync(path.join(OUT, `${name}.caps.json`), JSON.stringify(caps.filter((c) => c.t0 >= from && c.t0 < to).map((c) => ({ ...c, t0: +(c.t0 - from).toFixed(3), t1: +(c.t1 - from).toFixed(3) })), null, 1));
const silent = path.join(OUT, `.${name}-video.mp4`);
const vf = scale === 2 ? [] : [];
const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(fps), "-c:v", "png", "-i", "-",
  ...vf, "-c:v", "libx264", "-preset", part ? "veryfast" : "slow", "-crf", scale === 2 ? "16" : "14", "-profile:v", "high", "-pix_fmt", "yuv420p",
  "-x264-params", "aq-mode=3:deblock=-1,-1", "-r", String(fps), "-movflags", "+faststart", silent], { stdio: ["pipe", "inherit", "inherit"] });
const n = Math.round((to - from) * fps); const T = Date.now();
for (let i = 0; i < n; i++) {
  await page.evaluate((t) => window.__seek(t), from + i / fps);
  const buf = await page.screenshot({ type: "png" });
  if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once("drain", r));
  if (i % fps === 0) { const el = (Date.now() - T) / 1000; process.stdout.write(`\r${name} ${(i / fps).toFixed(0)}s / ${(n / fps).toFixed(0)}s · ${el.toFixed(0)}초 경과 · 남은 약 ${i ? ((el / i) * (n - i) / 60).toFixed(1) : "?"}분   `); }
}
ff.stdin.end(); await new Promise((r) => ff.on("close", r)); await browser.close(); server.close();

const outF = path.join(OUT, `${name}.mp4`);
const mixed = path.join(OUT, `.${name}-mix.wav`);
mixAudio(from, to, mixed, true);
execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", silent, "-i", mixed, "-map", "0:v", "-map", "1:a", "-c:v", "copy", "-c:a", "aac", "-b:a", "320k", "-t", String(to - from), "-movflags", "+faststart", outF], { stdio: "inherit" });
fs.unlinkSync(silent); fs.unlinkSync(mixed);
console.log(`\n완료 → ${outF}${lines.some((l) => fs.existsSync(l.wav)) ? "" : "  (내레이션 없음: tools/voice.py 를 먼저 실행하세요)"}`);

// ── 소리 섞기 ─────────────────────────────────────────────
// 내레이션: 줄마다 같은 크기(-19 LUFS)로 맞춘 뒤 저역 정리 · 존재감 · 부드러운 압축 · 아주 옅은 공간감
// 배경음악: 목소리보다 12dB 아래로 자동 음량(tools/duck.py), 말이 없을 땐 다시 올라와요 → 전체 2단계 -14 LUFS · 피크 -1 dBTP
function lufs(f) {
  const o = spawnSync("ffmpeg", ["-hide_banner", "-i", f, "-af", "ebur128", "-f", "null", "-"]).stderr.toString();
  const m = [...o.matchAll(/I:\s+(-?[\d.]+) LUFS/g)]; return m.length ? +m[m.length - 1][1] : -20;
}
function mixAudio(from, to, outWav, master) {
  const D = to - from, inputs = [], fl = []; let k = 0;
  const vo = lines.filter((l) => fs.existsSync(l.wav) && l.t0 >= from && l.t0 < to);
  for (const l of vo) {
    inputs.push("-i", l.wav); const ms = Math.round((l.t0 - from) * 1000);
    const g = (-19 - lufs(l.wav)).toFixed(2);
    fl.push(`[${k}:a]aresample=48000,aformat=channel_layouts=mono,volume=${g}dB,highpass=f=75,equalizer=f=200:t=q:w=1:g=-1.5,equalizer=f=3000:t=q:w=1.2:g=2,equalizer=f=10000:t=h:w=0.7:g=1.5,acompressor=threshold=-24dB:ratio=2.2:attack=10:release=180:makeup=1.5,aformat=channel_layouts=stereo,adelay=${ms}|${ms}[v${k}]`); k++;
  }
  fl.push(vo.length ? `${vo.map((_, i) => `[v${i}]`).join("")}amix=inputs=${vo.length}:normalize=0:duration=longest,apad=whole_dur=${D},aecho=0.9:0.9:38|61:0.05|0.03,atrim=0:${D}[vo]` : `anullsrc=r=48000:cl=stereo,atrim=0:${D}[vo]`);
  const off = (SCENE.musicOffset || 0) + from;
  // 1) 내레이션만 먼저 → 2) 그 크기를 보고 음악 음량을 자동으로 그려요(tools/duck.py) → 3) 섞기
  const voWav = outWav + ".vo.wav", muWav = outWav + ".music.wav";
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...inputs, "-filter_complex", fl.join(";"), "-map", "[vo]", "-ar", "48000", "-c:a", "pcm_s24le", voWav], { stdio: "inherit" });
  const spans = vo.map((l) => [+(l.t0 - from).toFixed(3), +(l.t1 - from).toFixed(3)]);
  const MV = process.env.MUSIC_VOL || "1";
  const rep = execFileSync("python3", [path.join(HERE, "tools/duck.py"), path.join(HERE, "audio", SCENE.music || "score.mp3"), String(off), String(D), voWav, JSON.stringify(spans), muWav]).toString();
  if (process.env.SHOW_DUCK) console.log(rep);
  const pre = outWav + ".pre.wav";
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", voWav, "-i", muWav, "-filter_complex",
    `[1:a]volume=${MV},afade=t=out:st=${Math.max(0, D - 3.5)}:d=3.5[m];[0:a][m]amix=inputs=2:normalize=0:duration=longest,atrim=0:${D}[mix]`,
    "-map", "[mix]", "-ar", "48000", "-c:a", "pcm_s24le", pre], { stdio: "inherit" });
  fs.unlinkSync(voWav); fs.unlinkSync(muWav);
  if (!master) { fs.renameSync(pre, outWav); return; }
  const meas = spawnSync("ffmpeg", ["-hide_banner", "-i", pre, "-af", "loudnorm=I=-14:TP=-1:LRA=11:print_format=json", "-f", "null", "-"]).stderr.toString();
  const j = JSON.parse(meas.slice(meas.lastIndexOf("{")));
  const ln = `loudnorm=I=-14:TP=-1:LRA=11:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true`;
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-i", pre, "-af", ln + ",aresample=192000,alimiter=limit=0.79:attack=2:release=60:level=false,aresample=48000", "-c:a", "pcm_s24le", outWav], { stdio: "inherit" });
  fs.unlinkSync(pre);
}
