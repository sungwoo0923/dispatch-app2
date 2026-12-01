// ======================= marketing/helpvid/build.mjs =======================
// 🎬 2026-11-30 교육 영상 한 편 만들기 — 대본(episodes/epXX.mjs) + 찍은 화면(out/epXX/shots.json) + 목소리 → tl.json · 소리 · mp4
//  순서: node marketing/helpvid/shoot.mjs ep02   (화면 찍기)
//        node marketing/helpvid/build.mjs ep02   (새 문장 목소리 → 시간표 → 소리 → mp4 → public/videos 에 넣기)
//   --no-render : 시간표 · 소리만(그리기 생략) · --still 10,40 : 그 시각 PNG 만 · --no-install : public 에 넣지 않음
//  목소리
//   · reuse: "a1"  → 기존 영상(public/videos/edit/epXX/tl.json voices) 그 문장 자리를 음악 뺀 목소리(VOICE_DIR/epXX.wav)에서 잘라 쓴다(돈 안 듦)
//   · say: "…"     → tts.py(Chatterbox · 기존 나레이터 본보기)로 새로 읽는다(캐시: marketing/helpvid/.tts-cache)
//  음악 뺀 목소리 만들기(한 번): python3 -m demucs --two-stems=vocals -n htdemucs -o sep full/epXX.wav → ffmpeg -ac 1 -ar 24000 VOICE_DIR/epXX.wav
import { spawnSync } from "node:child_process";
import fs from "node:fs"; import path from "node:path"; import url from "node:url"; import crypto from "node:crypto";

const HERE = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../..");
const ep = process.argv[2];
const has = (k) => process.argv.includes("--" + k);
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const VOICE_DIR = process.env.VOICE_DIR || path.join(HERE, ".voice");
const TTS_CACHE = path.join(HERE, ".tts-cache");
const PY = process.env.TTS_PY || "/root/cbx/bin/python";
const { default: EP } = await import(url.pathToFileURL(path.join(HERE, "episodes", `${ep}.mjs`)).href);
const OUT = path.join(HERE, "out", ep);
const shots = JSON.parse(fs.readFileSync(path.join(OUT, "shots.json"), "utf8"));
const OLD = JSON.parse(fs.readFileSync(path.join(ROOT, "public/videos/edit", ep, "tl.json"), "utf8"));
const oldVoice = Object.fromEntries(OLD.voices.map((v) => [v.id, v]));
const oldSay = Object.fromEntries(OLD.segs.map((s) => [s.id, s.say]));
const ttsKey = (t) => crypto.createHash("sha1").update("cbx2|" + t).digest("hex").slice(0, 16);
const durOf = (f) => Number(spawnSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).stdout.toString().trim());

// ── 1. 목소리 조각 정하기 ──
const items = [{ id: "intro", ...(EP.intro || { reuse: "intro" }) }, ...EP.segs, { id: "outro", ...(EP.outro || { reuse: "outro" }) }];
const need = items.filter((x) => x.say && !x.reuse).map((x) => x.say);
if (need.length) {
  const ref = path.join(HERE, ".voice", "ref.wav");
  if (!fs.existsSync(ref)) throw new Error("본보기 목소리가 없어요: " + ref);
  const lf = path.join(OUT, "tts-list.json"); fs.writeFileSync(lf, JSON.stringify(need));
  const r = spawnSync(PY, [path.join(HERE, "tts.py"), ref, TTS_CACHE, lf], { stdio: "inherit" });
  if (r.status) throw new Error("목소리 만들기 실패");
}
const voiceWav = path.join(VOICE_DIR, `${ep}.wav`);
for (const x of items) {
  if (x.reuse) {
    const v = oldVoice[x.reuse]; if (!v) throw new Error(`기존 목소리 없음: ${x.reuse}`);
    x.clip = { src: voiceWav, ss: Math.max(0, v.t - 0.05), d: v.d + 0.15 }; x.D = v.d + 0.1;
    if (!x.say) x.say = oldSay[x.reuse] || "";
  } else if (x.say) {
    const f = path.join(TTS_CACHE, ttsKey(x.say) + ".wav"); x.clip = { src: f }; x.D = durOf(f);
  } else x.D = x.dur || 3;
}

// ── 2. 시간표 ──
const CH = EP.meta.chapters || [];
const T = { meta: EP.meta, segs: [], events: [], cams: [], hls: [], caps: [], cards: [], clicks: [], types: [], cursor: [], keys: [], chips: [], voices: [], panels: [], outro: null, total: 0, ep };
const clips = [];
let t = 0;
T.cards.push({ kind: "brand", t0: 0, t1: 3.4 }); t = 3.4;
const intro = items[0];
const iv = t + 1.0; clips.push({ ...intro.clip, t: iv }); T.voices.push({ id: "intro", t: iv, d: intro.D });
capsFor(intro.caps || OLD.caps.filter((c) => !c.seg && c.t0 < (OLD.cards.find((k) => k.kind === "intro")?.t1 || 20)).map((c) => c.text), iv, intro.D);
t = iv + intro.D + 0.9; T.cards.push({ kind: "intro", t0: 3.4, t1: t });
let lastCh = 0; let cur = [800, 450];
function capsFor(lines, t0, D, seg) { // 자막 — 글자 수 비율로 나눠 띄운다
  if (!lines?.length) return;
  const w = lines.map((l) => Math.max(6, l.replace(/<[^>]+>/g, "").length)); const sum = w.reduce((a, b) => a + b, 0);
  let a = t0 - 0.12; lines.forEach((l, n) => { const d = (D + 0.2) * w[n] / sum; T.caps.push({ text: l, tip: false, t0: a, t1: a + d, ...(seg ? { seg, n } : {}) }); a += d; });
}
for (const s of EP.segs) {
  if (s.ch !== lastCh) { // 장 제목 카드
    const c0 = t; t += 2.8; T.cards.push({ kind: "chapter", n: s.ch, title: CH[s.ch - 1], sub: (EP.chapterSubs || [])[s.ch - 1] || "", t0: c0, t1: t }); lastCh = s.ch;
  }
  const t0 = t, vt = t0 + 0.45, D = s.D, t1 = vt + D + 0.55;
  const at = (f, def) => vt + D * (f ?? def);
  T.segs.push({ id: s.id, t0, t1, say: s.say, ch: s.ch });
  T.chips.push({ t0, t1, n: s.ch, title: CH[s.ch - 1] });
  if (s.clip) { clips.push({ ...s.clip, t: vt }); T.voices.push({ id: s.id, t: vt, d: D }); }
  capsFor(s.caps, vt, D, s.id);
  const rec = shots[s.id]?.steps || [];
  const withFile = rec.filter((r) => r.file);
  let k = 0; let firstEv = true;
  const cam0 = rec.find((r) => r.do === "cam" && r.at === 0); // 문장 시작부터 확대한 화면이면 전체 화면으로 돌아갔다 오지 않게
  T.cams.push({ t: t0, c: s.cam || cam0?.c || [0, 0, 1600, 900], d: 0.9, seg: s.id });
  for (const r of rec) {
    if (r.file) {
      const def = withFile.length > 1 ? 0.05 + 0.85 * (k / (withFile.length - 1)) : 0.02; k++;
      const te = firstEv && r.at == null ? t0 + 0.05 : at(r.at, def); firstEv = false;
      if (r.frames?.length) { // 글자 치는 장면 — 0.09초 간격
        r.frames.forEach((f, i) => { const tt = te + 0.15 + i * 0.09; T.events.push({ t: tt, id: `${r.id}_f${i}`, file: f, sy: 0, fade: 0, seg: s.id }); T.types.push({ t: tt }); });
        T.events.push({ t: te + 0.15 + r.frames.length * 0.09 + 0.3, id: r.id, file: r.file, sy: 0, fade: 0.3, seg: s.id });
      } else T.events.push({ t: te, id: r.id, file: r.file, sy: 0, fade: r.do === "shot" ? 0.3 : 0.14, seg: s.id });
      if (r.atxy) { // 누르기 — 커서가 0.7초 동안 옮겨 가서 누른다
        const tc = Math.max(t0 + 0.1, te - 0.17);
        T.cursor.push({ t0: tc - 0.69, t1: tc - 0.02, from: cur, to: r.atxy }); T.clicks.push({ t: tc, at: r.atxy, seg: s.id, kf: r.id }); cur = r.atxy;
      }
    } else if (r.do === "hl") T.hls.push({ b: r.b, t0: at(r.at, 0.35), t1: r.to != null ? at(r.to) : t1 - 0.3, seg: s.id, name: r.name });
    else if (r.do === "cam" && r !== cam0) T.cams.push({ t: at(r.at, 0), c: r.c, d: 0.9, seg: s.id });
    else if (r.do === "key") T.keys.push({ seg: s.id, k: r.k, label: r.label, t0: at(r.at, 0.25), t1: r.to != null ? at(r.to) : t1 - 0.25 });
    else if (r.do === "panel") T.panels.push({ seg: s.id, kind: r.kind || "tip", ...(r.pos ? { pos: r.pos } : {}), title: r.title, ...(r.lines ? { lines: r.lines } : {}), ...(r.items ? { items: r.items, eyebrow: r.eyebrow || "CONNECTED" } : {}), t0: at(r.at, 0) - 0.2, t1: t1 - 0.1, vt: at(r.at, 0), d: D * (1 - (r.at || 0)) });
  }
  t = t1;
}
const outro = items[items.length - 1];
const o0 = t + 0.2; const ov = o0 + 0.8;
clips.push({ ...outro.clip, t: ov }); T.voices.push({ id: "outro", t: ov, d: outro.D });
T.outro = { t: ov, d: outro.D };
const o1 = ov + outro.D + 1.2;
T.cards.push({ kind: "outro", t0: o0, t1: o1 });
T.cards.push({ kind: "brand", end: true, t0: o1, t1: o1 + 3.8 });
T.total = o1 + 3.8 + 0.1;
T.cams.sort((a, b) => a.t - b.t); T.events.sort((a, b) => a.t - b.t);
fs.writeFileSync(path.join(OUT, "tl.json"), JSON.stringify(T));
console.log(`시간표 ✓ ${T.total.toFixed(1)}초 · 장면 ${T.events.length} · 문장 ${T.voices.length}(새로 ${need.length})`);

// ── 3. 소리 ──
const plan = { total: T.total, bgm: path.join(ROOT, "public/promo/bgm", (EP.bgm || "calm_piano") + ".mp3"), clips };
fs.writeFileSync(path.join(OUT, "audio-plan.json"), JSON.stringify(plan));
const wav = path.join(OUT, "audio.wav");
if (spawnSync("python3", [path.join(HERE, "mix.py"), path.join(OUT, "audio-plan.json"), wav], { stdio: "inherit" }).status) throw new Error("소리 합치기 실패");

// ── 4. 그리기 ──
if (has("no-render")) process.exit(0);
const rargs = [path.join(HERE, "render.mjs"), ep, "--tl", path.join(OUT, "tl.json"), "--kf", path.join(OUT, "kf")];
if (arg("still")) { spawnSync("node", [...rargs, "--still", arg("still"), "--out", path.join(OUT, "still")], { stdio: "inherit" }); process.exit(0); }
const mp4 = path.join(OUT, `${ep}.mp4`);
if (spawnSync("node", [...rargs, "--audio", wav, "--out", mp4], { stdio: "inherit", env: { ...process.env, NODE_PATH: process.env.NODE_PATH || "/usr/lib/node_modules" } }).status) throw new Error("그리기 실패");

// ── 5. public 에 넣기(영상 · 표지 · 타임라인 · 그림) ──
if (has("no-install")) process.exit(0);
const EDIT = path.join(ROOT, "public/videos/edit", ep);
fs.copyFileSync(mp4, path.join(ROOT, "public/videos", `${ep}.mp4`));
spawnSync("ffmpeg", ["-v", "error", "-y", "-ss", String(T.cards[1].t0 + 2.5), "-i", mp4, "-frames:v", "1", "-q:v", "4", path.join(ROOT, "public/videos", `${ep}.jpg`)]);
fs.rmSync(path.join(EDIT, "kf"), { recursive: true, force: true }); fs.mkdirSync(path.join(EDIT, "kf"), { recursive: true });
const used = new Set(T.events.map((e) => e.file));
for (const f of used) fs.copyFileSync(path.join(OUT, "kf", f), path.join(EDIT, "kf", f));
fs.writeFileSync(path.join(EDIT, "tl.json"), JSON.stringify(T));
console.log("✓ public/videos 에 넣었어요:", ep);
