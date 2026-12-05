// ======================= marketing/helpvid/homepage/build.mjs =======================
// 🎬 2026-12-05 홈페이지 편집기 사용법 영상 — 찍은 장면(out/scenes.json · sNN.png)에 자막 · 분홍 표시 · 마우스를 얹어 mp4 로 묶는다
//  실행: node marketing/helpvid/homepage/build.mjs   → public/videos/homepage-editor.mp4 · homepage-editor.jpg(표지)
//   --still 3 : 3번째 장면 그림만(out/still.png) · --no-install : public 에 넣지 않음(out/homepage-editor.mp4)
//  · 장면마다 앞 1초는 화면만, 그다음 표시가 나타난다(무엇을 눌러야 하는지 눈에 들어오게)
//  · 목소리는 아직 없다(자막 영상) — 음성 모델을 쓸 수 있게 되면 장면 lines 를 읽혀 붙이면 된다
//  · 글꼴: 테스트 서버(vite 5362)의 Pretendard — 프로그램 화면과 같은 글꼴
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import fs from "node:fs"; import path from "node:path"; import url from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const HERE = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../../..");
const OUT = path.join(HERE, "out");
const FR = path.join(OUT, "frames"); fs.rmSync(FR, { recursive: true, force: true }); fs.mkdirSync(FR, { recursive: true });
const arg = (k) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : null; };
const has = (k) => process.argv.includes("--" + k);
const scenes = JSON.parse(fs.readFileSync(path.join(OUT, "scenes.json"), "utf8"));
const FONT = process.env.FONT_CSS || "http://127.0.0.1:5362/src/fonts/pretendard-variable.css";
const TITLE = "홈페이지 편집기 사용법";
const PATH = "관리자센터 › 브랜드 · 화면 › 홈페이지";

const b = await chromium.launch({ executablePath: process.env.PW_CHROME || (fs.existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined) });
const pg = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const css = `<link rel="stylesheet" href="${FONT}"><style>
*{box-sizing:border-box;margin:0}body{width:1920px;height:1080px;overflow:hidden;font-family:"Pretendard Variable",Pretendard,"WenQuanYi Zen Hei",sans-serif;letter-spacing:-.02em;background:#0B1428}
.shot{position:absolute;inset:0;width:1920px;height:1080px}
.dim{position:absolute;inset:0;background:rgba(8,14,30,.42)}
.hole{position:absolute;border-radius:12px;box-shadow:0 0 0 4px #FF3D7F,0 0 0 9px rgba(255,61,127,.28)}
.tag{position:absolute;background:#FF3D7F;color:#fff;font-weight:800;font-size:26px;padding:6px 14px;border-radius:10px;white-space:nowrap;box-shadow:0 8px 24px rgba(0,0,0,.35)}
.cur{position:absolute;width:44px;height:44px;filter:drop-shadow(0 6px 10px rgba(0,0,0,.45))}
.cap{position:absolute;left:50%;transform:translateX(-50%);width:1500px;background:rgba(11,20,40,.94);border:1px solid rgba(255,255,255,.12);border-radius:22px;padding:22px 34px 24px;color:#fff;box-shadow:0 18px 50px rgba(0,0,0,.45)}
.cap .h{display:flex;align-items:center;gap:14px;font-size:34px;font-weight:900;color:#FFD48A}
.cap .n{font-size:22px;font-weight:900;color:#0B1428;background:#FFD48A;border-radius:999px;padding:4px 14px}
.cap .l{font-size:31px;font-weight:700;line-height:1.5;margin-top:8px;color:#EEF3FF}
.pathbar{position:absolute;left:28px;top:24px;background:rgba(11,20,40,.88);color:#CFE0FF;font-size:22px;font-weight:800;padding:8px 16px;border-radius:12px}
</style>`;
const CUR = `<svg class="cur" viewBox="0 0 24 24"><path d="M4 2l15 10-7 1.4L8.6 21z" fill="#fff" stroke="#0B1428" stroke-width="1.6" stroke-linejoin="round"/></svg>`;

function sceneHtml(s, i, marks) {
  const img = "data:image/png;base64," + fs.readFileSync(path.join(OUT, s.f)).toString("base64");
  const R = s.rects;
  // 자막은 표시와 겹치지 않는 쪽(아래 · 위)
  const low = R.some((r) => r.y + r.h > 790 && r.w < 1500);
  const capPos = low ? "top:96px" : "bottom:36px";
  let h = `<img class="shot" src="${img}">`;
  if (marks && R.length) {
    // 표시 바깥을 살짝 어둡게(구멍 뚫기)
    const holes = R.map((r) => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" rx="12" fill="black"/>`).join("");
    h += `<svg style="position:absolute;inset:0" width="1920" height="1080"><defs><mask id="m"><rect width="1920" height="1080" fill="white"/>${holes}</mask></defs><rect width="1920" height="1080" fill="rgba(8,14,30,.45)" mask="url(#m)"/></svg>`;
    R.forEach((r) => {
      h += `<div class="hole" style="left:${r.x}px;top:${r.y}px;width:${r.w}px;height:${r.h}px"></div>`;
      if (r.label) {
        const above = r.y > 60; const tx = Math.min(Math.max(8, r.x), 1900 - r.label.length * 26);
        h += `<div class="tag" style="left:${tx}px;${above ? `top:${r.y - 50}px` : `top:${r.y + r.h + 10}px`}">${esc(r.label)}</div>`;
      }
    });
    const c = R[s.cursor];
    if (c) h += `<div style="position:absolute;left:${Math.min(c.x + c.w / 2, 1870)}px;top:${Math.min(c.y + c.h / 2, 1030)}px">${CUR}</div>`;
  }
  if (s.path) h += `<div class="pathbar">${esc(s.path)}</div>`;
  h += `<div class="cap" style="${capPos}"><div class="h"><span class="n">${i + 1} / ${scenes.length}</span>${esc(s.title)}</div>${s.lines.map((l) => `<div class="l">${esc(l)}</div>`).join("")}</div>`;
  return h;
}
const card = (big, small, sub) => `<div style="position:absolute;inset:0;background:radial-gradient(1200px 600px at 30% 20%,#1E3A73,#0B1428 70%);display:flex;flex-direction:column;justify-content:center;padding:0 160px;color:#fff">
  <div style="font-size:30px;font-weight:800;color:#8FB0F0;letter-spacing:.18em">LOGISWEB · 교육 영상</div>
  <div style="font-size:96px;font-weight:900;margin-top:22px">${esc(big)}</div>
  <div style="font-size:38px;font-weight:700;color:#CFE0FF;margin-top:26px;line-height:1.5">${small}</div>
  ${sub ? `<div style="display:inline-block;margin-top:40px;font-size:30px;font-weight:800;color:#0B1428;background:#FFD48A;border-radius:14px;padding:12px 22px;align-self:flex-start">${esc(sub)}</div>` : ""}</div>`;

async function frame(html, name) {
  await pg.setContent(`<!doctype html><html><head><meta charset="utf-8">${css}</head><body>${html}</body></html>`, { waitUntil: "load" });
  await pg.evaluate(() => document.fonts.ready); await pg.waitForTimeout(150);
  const f = path.join(FR, name); await pg.screenshot({ path: f }); return f;
}

const st = arg("still");
if (st) { const i = Number(st) - 1; await frame(sceneHtml(scenes[i], i, true), "still.png"); fs.copyFileSync(path.join(FR, "still.png"), path.join(OUT, "still.png")); console.log(path.join(OUT, "still.png")); await b.close(); process.exit(0); }

// 장면 목록(그림 · 길이)
const list = [];
const secs = (s) => Math.max(6.5, 2.2 + s.lines.join("").length * 0.11);
list.push({ f: await frame(card(TITLE, "메뉴 · 글 고치기 · 요소 넣기 · 복제 · 오른쪽 마우스 메뉴<br>배경 없애기 · 레이어 · AI · 게시하기까지 한 번에 배워요", PATH), "c0.png"), d: 5 });
for (let i = 0; i < scenes.length; i++) {
  const s = scenes[i];
  list.push({ f: await frame(sceneHtml(s, i, false), `a${i}.png`), d: 1.0 });
  list.push({ f: await frame(sceneHtml(s, i, true), `b${i}.png`), d: secs(s) });
  process.stdout.write(`\r그림 ${i + 1}/${scenes.length}`);
}
list.push({ f: await frame(card("이렇게 쓰면 돼요", "고치고 → 미리보기로 확인하고 → [게시하기]<br>잘못 바꿔도 Ctrl+Z 로 되돌리고, [사이트 › 이력 · 백업]에서 예전 게시본으로 돌아갈 수 있어요"), "c9.png"), d: 6 });
await b.close();
console.log("");

// 이어 붙이기 — 장면 사이 0.35초 부드럽게(xfade)
const inputs = list.flatMap((x) => ["-loop", "1", "-t", String(x.d), "-i", x.f]);
let fc = "", last = "[0:v]", acc = list[0].d;
for (let i = 1; i < list.length; i++) {
  const fd = list[i - 1].f.includes("/a") ? 0.2 : 0.35; // 화면만 → 표시는 짧게
  const off = (acc - fd).toFixed(2);
  fc += `${last}[${i}:v]xfade=transition=fade:duration=${fd}:offset=${off}[v${i}];`;
  last = `[v${i}]`; acc = acc - fd + list[i].d;
}
fc += `${last}format=yuv420p[out]`;
const total = acc;
const mp4 = has("no-install") ? path.join(OUT, "homepage-editor.mp4") : path.join(ROOT, "public/videos/homepage-editor.mp4");
// 소리 없는 영상이라도 재생기가 헷갈리지 않게 조용한 소리 트랙을 넣는다
const r = spawnSync("ffmpeg", ["-y", "-loglevel", "error", ...inputs, "-f", "lavfi", "-t", String(total), "-i", "anullsrc=r=44100:cl=stereo",
  "-filter_complex", fc, "-map", "[out]", "-map", `${list.length}:a`, "-r", "30", "-c:v", "libx264", "-preset", "medium", "-crf", "24", "-tune", "stillimage",
  "-c:a", "aac", "-b:a", "64k", "-shortest", "-movflags", "+faststart", mp4], { stdio: "inherit" });
if (r.status) throw new Error("ffmpeg 실패");
const jpg = mp4.replace(/\.mp4$/, ".jpg");
spawnSync("ffmpeg", ["-y", "-loglevel", "error", "-i", list[0].f, "-vf", "scale=1280:-1", "-q:v", "4", jpg]);
console.log(`완성 ${mp4} · ${total.toFixed(1)}초 · ${(fs.statSync(mp4).size / 1e6).toFixed(1)}MB`);
