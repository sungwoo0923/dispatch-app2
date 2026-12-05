// ======================= marketing/video/publish-scenes.mjs =======================
// 🎬 2026-12-05 장면 영상 고치기 — 장면 HTML 로 만든 영상을 관리자센터에서 고칠 수 있게 public/videos/scene/<id>/ 로 내보낸다
//  (사용자 요청: "지금까지 만든 모든 영상, 자막 하나하나 · 배경음까지 관리자센터에서 수정 가능해야 해")
//  만드는 것
//   · _lib/ : engine.js · base.css · _premium.css · bridge.js · 로고 (모든 영상 공용)
//   · <id>/index.html : 장면 HTML(그림 주소를 앱 주소로 · 끝에 bridge.js)
//   · <id>/music.m4a · sfx.m4a · orig.m4a · voice.m4a : 따로 떼어 둔 소리(있는 것만) — 배경음악만 바꾸고 효과음 · 목소리는 살린다
//   · <id>/meta.json : 고칠 수 있는 글 · 시간 · 자막 목록 + 소리 정보(scripts/sceneEdits.test.mjs 가 검사)
//   · public/videos/scene/index.json : 영상 목록(관리자센터 목록 화면)
//  사용: node marketing/video/publish-scenes.mjs            → 전부
//        node marketing/video/publish-scenes.mjs fun-fare   → 그 영상만(목록은 다시 씀)
//  안전교육 7편은 marketing/edu/build.mjs --publish 가 index.html 을 만들고, 여기서 meta.json 을 만든다(PAGES)
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import http from "node:http";
import fs from "node:fs"; import path from "node:path"; import url from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");
const ROOT = path.dirname(url.fileURLToPath(import.meta.url));
const REPO = path.resolve(ROOT, "../..");
const PUB = path.join(REPO, "public");
const OUT = path.join(PUB, "videos/scene");
const TMP = path.join(ROOT, "out/.scene-tmp");
const only = process.argv.slice(2);

// 영상 목록 — group: youtube(유튜브) · promo(홍보 숏츠) · safety(안전교육)
//  audio.orig: 완성본 mp4(그 소리를 '원래 소리'로) · origIsMusic: 원래 소리가 음악뿐(효과음 · 목소리 없음)
//  audio.score: 음악 · 효과음 합성 스크립트(STEMS 로 따로 뽑음) · sfxOnly: 효과음만 쓰고 음악은 원래 소리(orig)에서
export const SCENES = [
  { id: "yt-ep01-sample", group: "youtube", title: "배차왕 김대리의 하루 · 예시", src: "scenes/yt-ep01-sample.html", mp4: "marketing/video/out/yt-ep01-sample.mp4",
    audio: { score: "tools/score_yt01.py", len: 48 } },
  { id: "intro-scan", group: "promo", title: "소개형 ① 오더스캔", src: "scenes/intro-scan.html", mp4: "public/videos/promo/intro-scan.mp4", thumb: "/videos/promo/thumb-intro-scan.jpg", audio: { orig: true, origIsMusic: true } },
  { id: "intro-ops", group: "promo", title: "소개형 ② HOME 운영 화면", src: "scenes/intro-ops.html", mp4: "public/videos/promo/intro-ops.mp4", thumb: "/videos/promo/thumb-intro-ops.jpg", audio: { orig: true, origIsMusic: true } },
  { id: "intro-fare", group: "promo", title: "소개형 ③ 운임조회", src: "scenes/intro-fare.html", mp4: "public/videos/promo/intro-fare.mp4", thumb: "/videos/promo/thumb-intro-fare.jpg", audio: { orig: true, origIsMusic: true } },
  { id: "fun-coffee-scan", group: "promo", title: "유쾌형 ① 커피 식기 전에", src: "scenes/fun-coffee-scan.html", mp4: "public/videos/promo/fun-coffee-scan.mp4", thumb: "/videos/promo/thumb-fun-coffee-scan.jpg",
    audio: { orig: true, score: "tools/score_fun.py", len: 26, sfxOnly: true, sfxGain: 0.5 } },
  { id: "fun-pov-monday", group: "promo", title: "유쾌형 ② POV 월요일 오전 9시", src: "scenes/fun-pov-monday.html", mp4: "public/videos/promo/fun-pov-monday.mp4", thumb: "/videos/promo/thumb-fun-pov-monday.jpg",
    audio: { orig: true, score: "tools/score_pov.py", len: 25, sfxOnly: true, sfxGain: 0.5 } },
  { id: "fun-fare", group: "promo", title: "유쾌형 ③ 운임 물어볼 때", src: "scenes/fun-fare.html", mp4: "public/videos/promo/fun-fare.mp4", thumb: "/videos/promo/thumb-fun-fare.jpg",
    audio: { orig: true, score: "tools/score_fare.py", len: 25, sfxOnly: true, sfxGain: 0.5 } },
];
// 안전교육(이미 만든 index.html + 목소리 · 배경음악 소리) — marketing/edu/build.mjs --publish
const SAFETY = [["drv_load", "화물 적재 · 결박 안전"], ["drv_dock", "상하차장 · 도크 안전"], ["staff_safety", "사무실 산업안전보건"], ["staff_sh", "직장 내 성희롱 예방"],
  ["staff_bully", "직장 내 괴롭힘 예방"], ["staff_disab", "장애인 인식 개선"], ["staff_privacy", "개인정보 보호"]];
export const PAGES = SAFETY.map(([id, title]) => ({ id: `safety-${id}`, group: "safety", title, mp4: `public/edu/${id}.mp4`, thumb: `/edu/thumbs/${id}.jpg`,
  audio: { voice: `public/videos/scene/safety-${id}/voice.m4a`, music: `public/videos/scene/safety-${id}/music.m4a`, bedVol: 1 } })); // 목소리 · 음악은 원래 영상에서 나눠 그 자리에 둔다(demucs)

const ff = (...a) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...a], { stdio: "inherit" });
const dur = (f) => +execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString().trim();
const m4a = (src, dst, ch = 2, kbps = 96) => ff("-i", src, "-vn", "-ac", String(ch), "-ar", "44100", "-c:a", "aac", "-b:a", `${kbps}k`, "-movflags", "+faststart", dst);

function lib() {
  const L = path.join(OUT, "_lib"); fs.mkdirSync(L, { recursive: true });
  for (const f of ["engine.js", "base.css", "bridge.js"]) fs.copyFileSync(path.join(ROOT, f), path.join(L, f));
  fs.copyFileSync(path.join(ROOT, "scenes/_premium.css"), path.join(L, "_premium.css"));
  fs.copyFileSync(path.join(REPO, "landing-site/brand/logisweb-mark.svg"), path.join(L, "logisweb-mark.svg"));
}
// 장면 HTML → 앱 주소로
function page(s) {
  let h = fs.readFileSync(path.join(ROOT, s.src), "utf8");
  h = h.replace(/href="\.\.\/base\.css"/g, 'href="../_lib/base.css"').replace(/href="_premium\.css"/g, 'href="../_lib/_premium.css"')
    .replace(/src="\.\.\/engine\.js"/g, 'src="../_lib/engine.js"').replace(/src="\.\.\/\.\.\/\.\.\/landing-site\/brand\/logisweb-mark\.svg"/g, 'src="../_lib/logisweb-mark.svg"')
    .replace(/src="\.\.\/shots\/(\w+)\/([\w-]+)\.png"/g, (m, d, n) => {
      const jpg = path.join(PUB, "promo/shots", `${d}-${n}.jpg`);
      if (!fs.existsSync(jpg)) throw new Error(`화면 그림이 없어요: ${jpg} (shots/${d}/${n}.png 를 jpg 로 바꿔 넣어 주세요)`);
      return `src="/promo/shots/${d}-${n}.jpg"`;
    });
  if (/(src|href)="\.\.?\//.test(h.replace(/"\.\.\/_lib\//g, ""))) throw new Error(`${s.id}: 앱 밖 주소가 남았어요`);
  return h.replace(/<\/body>/i, '<script src="../_lib/bridge.js"></script>\n</body>');
}
// 소리
function sounds(s, dir) {
  const a = s.audio || {}; const out = {};
  if (a.orig) { m4a(path.join(REPO, s.mp4), path.join(dir, a.origIsMusic ? "music.m4a" : "orig.m4a")); out[a.origIsMusic ? "music" : "orig"] = a.origIsMusic ? "music.m4a" : "orig.m4a"; }
  if (a.score) {
    fs.mkdirSync(TMP, { recursive: true });
    execFileSync("python3", [path.join(ROOT, a.score), path.join(TMP, "x.wav"), String(a.len)], { env: { ...process.env, STEMS: TMP }, stdio: "inherit" });
    m4a(path.join(TMP, "sfx.wav"), path.join(dir, "sfx.m4a")); out.sfx = "sfx.m4a";
    if (!a.sfxOnly) { m4a(path.join(TMP, "music.wav"), path.join(dir, "music.m4a")); out.music = "music.m4a"; }
  }
  const cp = (src, name) => { const d = path.join(dir, name); if (path.resolve(REPO, src) !== d) fs.copyFileSync(path.join(REPO, src), d); };
  if (a.voice) { cp(a.voice, "voice.m4a"); out.voice = "voice.m4a"; }
  if (a.music) { cp(a.music, "music.m4a"); out.music = "music.m4a"; }
  return { ...out, sfxGain: a.sfxGain ?? 1, bedVol: a.bedVol ?? 1 };
}

// public/ 을 잠깐 열어 두는 작은 서버(장면 HTML 이 /promo/… 주소를 쓴다)
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".m4a": "audio/mp4", ".mp4": "video/mp4" };
function serve() {
  return new Promise((res) => {
    const srv = http.createServer((q, r) => {
      const f = path.join(PUB, decodeURIComponent(q.url.split("?")[0]));
      if (!f.startsWith(PUB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); r.end(); return; }
      r.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" }); fs.createReadStream(f).pipe(r);
    }).listen(0, "127.0.0.1", () => res(srv));
  });
}

// 고칠 수 있는 글 목록 — 시간이 지나며 스스로 바뀌는 글(시계 · 숫자 카운터 등)은 뺀다(타자 효과 글은 남김)
async function extract(browser, base, id) {
  const pg = await browser.newPage();
  const errs = []; pg.on("pageerror", (e) => errs.push(e.message));
  await pg.goto(`${base}/videos/scene/${id}/index.html`, { waitUntil: "load" });
  const sc = await pg.evaluate(() => window.__scan());
  await pg.setViewportSize({ width: sc.w || 1920, height: sc.h || 1080 });
  await pg.evaluate(() => window.__ready());
  const base0 = await pg.evaluate(() => window.__scanNow());
  const changed = new Set();
  const D = sc.duration || 10;
  for (let k = 0; k <= 16; k++) {
    await pg.evaluate((t) => window.__seek(t), (D * k) / 16 - 0.01);
    const now = await pg.evaluate(() => window.__scanNow());
    now.forEach(([key, txt, typed], i) => { if (!typed && txt !== base0[i][1]) changed.add(key); });
  }
  await pg.close();
  if (errs.length) throw new Error(`${id} 화면 오류: ${errs[0]}`);
  const texts = sc.texts.filter((x) => !changed.has(x.key));
  const used = new Set(texts.map((x) => x.timeKey).filter(Boolean));
  return { texts, nodes: sc.nodes.filter((n) => used.has(n.key)), caps: sc.caps, duration: sc.duration, w: sc.w, h: sc.h, skipped: changed.size };
}

lib();
const server = await serve(); const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch(fs.existsSync("/opt/pw-browsers/chromium") ? { executablePath: "/opt/pw-browsers/chromium" } : {});
const list = [];
for (const s of [...SCENES, ...PAGES]) {
  const dir = path.join(OUT, s.id);
  const todo = !only.length || only.includes(s.id);
  if (todo) {
    fs.mkdirSync(dir, { recursive: true });
    if (s.src) fs.writeFileSync(path.join(dir, "index.html"), page(s));
    if (!fs.existsSync(path.join(dir, "index.html"))) { console.log(`건너뜀 ${s.id} (index.html 없음 — marketing/edu/build.mjs --publish 먼저)`); continue; }
    const audio = sounds(s, dir);
    const ex = await extract(browser, base, s.id);
    const meta = { id: s.id, group: s.group, title: s.title, mp4: "/" + s.mp4.replace(/^public\//, ""), thumb: s.thumb || "", ...ex, audio, published: new Date().toISOString().slice(0, 10) };
    if (s.mp4.startsWith("marketing/")) { // 저장소 안 완성본은 public 으로 복사(내려받기 · 원래 영상 보기)
      fs.copyFileSync(path.join(REPO, s.mp4), path.join(dir, "original.mp4")); meta.mp4 = `/videos/scene/${s.id}/original.mp4`;
    }
    if (!meta.thumb) { ff("-ss", String(Math.min(5, (meta.duration || 10) / 3)), "-i", path.join(REPO, s.mp4), "-frames:v", "1", "-vf", "scale=640:-2", "-q:v", "4", path.join(dir, "thumb.jpg")); meta.thumb = `/videos/scene/${s.id}/thumb.jpg`; }
    fs.writeFileSync(path.join(dir, "meta.json"), JSON.stringify(meta, null, 1));
    console.log(`${s.id}: 글 ${ex.texts.length}개 · 자막 ${ex.caps.length}개 · 시간 ${ex.nodes.length}개 · 소리 ${Object.keys(audio).filter((k) => /m4a$/.test(audio[k])).join("/")} (스스로 바뀌는 글 ${ex.skipped}개 뺌)`);
  }
  const mf = path.join(dir, "meta.json");
  if (fs.existsSync(mf)) { const m = JSON.parse(fs.readFileSync(mf, "utf8")); list.push({ id: m.id, group: m.group, title: m.title, thumb: m.thumb, duration: m.duration, w: m.w, h: m.h }); }
}
await browser.close(); server.close();
fs.rmSync(TMP, { recursive: true, force: true });
fs.writeFileSync(path.join(OUT, "index.json"), JSON.stringify(list, null, 1));
console.log(`목록 ${list.length}편 → public/videos/scene/index.json`);
