// ======================= src/sceneEdits.js =======================
// 🎬 2026-12-05 관리자센터 › 홍보 영상 › 영상 고치기 — 장면 영상(유튜브 · 홍보 숏츠 · 안전교육) 수정 계산
//  (사용자 요청: "지금까지 만든 모든 영상, 자막 하나하나 · 배경음까지 관리자센터에서 수정 가능해야 해")
//  ⚠ 화면 · 파이어베이스 없이 순수 계산만(node 테스트 scripts/sceneEdits.test.mjs · 영상 다시 만들기 marketing/video/render-edits.mjs 도 같이 쓴다)
//  영상 묶음: public/videos/scene/<id>/ (index.html · meta.json · 소리) — marketing/video/publish-scenes.mjs 가 만든다
//  저장: Firestore siteConfig/sceneEdits { [id]: { items, audio, updatedAt, updatedBy } }
//   items = { t3: { text?, off? } (화면 글) · n12: { t0?, t1? } (등장 · 사라지는 시각) · c4: { text?, t0?, t1?, off? } (자막) }
//   audio = { music: "original" | "none" | 주소, name?, musicVol, sfxVol, voiceVol }
//  교육 영상 1~14편(siteConfig/videoEdits)의 배경음악도 같은 audio 모양을 쓴다(eduAudioPlan)

export const SCENE_BASE = "/videos/scene";
export const sceneDir = (id) => `${SCENE_BASE}/${id}/`;
export const GROUPS = [["youtube", "유튜브"], ["promo", "홍보 숏츠"], ["safety", "안전교육"]];
export const EMPTY_EDITS = () => ({ items: {}, audio: null });

const num = (v) => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 100) / 100 : null);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ── 소리 ──
export const DEFAULT_AUDIO = { music: "original", name: "", musicVol: 1, sfxVol: 1, voiceVol: 1 };
export const audioOf = (ed) => ({ ...DEFAULT_AUDIO, ...((ed && ed.audio) || {}) });
export const audioChanged = (ed) => {
  const a = audioOf(ed);
  return a.music !== "original" || a.musicVol !== 1 || a.sfxVol !== 1 || a.voiceVol !== 1;
};
// 새 곡을 고를 때 알맞은 크기 — 목소리가 있으면 작게(안전교육 원래 배경음악은 목소리의 20% 크기)
export const suggestVol = (meta) => (meta?.audio?.voice ? 0.22 : 0.85);
// 이 영상이 어떤 소리를 따로 갖고 있는지 — 화면에 보여 줄 크기 조절 칸
export function soundParts(meta) {
  const a = meta?.audio || {};
  return { music: !!(a.music || a.orig), origMix: !a.music && !!a.orig, sfx: !!a.sfx, voice: !!a.voice };
}
// 재생할 소리 목록 → [{ role, url, vol, loop }]
//  · 원래 음악: music(따로 있음) 또는 orig(음악 + 효과음이 섞인 원래 소리 — 이때는 효과음을 따로 틀지 않는다)
//  · 음악 없음 / 새 곡: 효과음(sfx) · 목소리(voice)는 그대로 두고 음악만 빼거나 바꾼다
export function audioPlan(meta, ed) {
  const a = meta?.audio || {}; const A = audioOf(ed); const dir = sceneDir(meta?.id);
  const out = [];
  const g = Number(a.sfxGain) || 1;
  if (A.music === "original") {
    if (a.music) out.push({ role: "music", url: dir + a.music, vol: A.musicVol, loop: false });
    else if (a.orig) out.push({ role: "orig", url: dir + a.orig, vol: A.musicVol, loop: false });
    if (a.sfx && (a.music || !a.orig)) out.push({ role: "sfx", url: dir + a.sfx, vol: A.sfxVol * g, loop: false });
  } else {
    if (A.music && A.music !== "none") out.push({ role: "music", url: A.music, vol: A.musicVol, loop: true });
    if (a.sfx) out.push({ role: "sfx", url: dir + a.sfx, vol: A.sfxVol * g, loop: false });
  }
  if (a.voice) out.push({ role: "voice", url: dir + a.voice, vol: A.voiceVol, loop: false });
  return out.map((x) => ({ ...x, vol: clamp(Number(x.vol) || 0, 0, 2) }));
}
// 교육 영상 1~14편 — 원래 mp4 소리 하나 또는 (목소리 + 음악) 따로
//  dir = /videos/edit/epXX/ (voice.m4a · music.m4a 는 marketing/helpvid/split-voice.sh 가 만든다)
export function eduAudioPlan(ep, ed) {
  const A = audioOf(ed);
  if (!audioChanged(ed)) return [{ role: "orig", url: `/videos/${ep}.mp4`, vol: 1, loop: false }];
  const dir = `/videos/edit/${ep}/`;
  const out = [{ role: "voice", url: dir + "voice.m4a", vol: clamp(A.voiceVol, 0, 2), loop: false }];
  if (A.music === "original") out.push({ role: "music", url: dir + "music.m4a", vol: clamp(A.musicVol, 0, 2), loop: false });
  else if (A.music && A.music !== "none") out.push({ role: "music", url: A.music, vol: clamp(A.musicVol, 0, 2), loop: true });
  return out;
}

// ── 글 · 시간 · 자막 ──
// 한 항목 고치기(빈 값 · 원래와 같은 값은 지운다) — patch 에 null 을 넣으면 그 칸을 원래대로
export function setItem(ed, key, patch, orig = {}) {
  const items = { ...((ed && ed.items) || {}) };
  const cur = { ...(items[key] || {}), ...patch };
  for (const k of Object.keys(cur)) {
    const v = cur[k];
    if (v == null || v === "" || v === false) delete cur[k];
    else if (k === "text" && String(v) === String(orig.text ?? "")) delete cur[k];
    else if ((k === "t0" || k === "t1") && (num(v) == null || num(v) === num(orig[k]))) delete cur[k];
    else if (k === "t0" || k === "t1") cur[k] = num(v);
  }
  if (Object.keys(cur).length) items[key] = cur; else delete items[key];
  return { ...(ed || EMPTY_EDITS()), items };
}
export const editCount = (ed) => Object.keys((ed && ed.items) || {}).length + (audioChanged(ed) ? 1 : 0);

// 편집 화면 목록 — 글(시간은 그 글이 속한 조각의 시각) + 자막, 등장 순
export function editRows(meta, ed) {
  if (!meta) return [];
  const it = (ed && ed.items) || {};
  const nodes = new Map((meta.nodes || []).map((n) => [n.key, n]));
  const rows = [];
  for (const x of meta.texts || []) {
    const n = nodes.get(x.timeKey) || null; const ni = (n && it[n.key]) || {}; const e = it[x.key] || {};
    rows.push({ kind: "text", key: x.key, timeKey: n ? n.key : null, orig: x.text, text: e.text ?? x.text, off: !!e.off,
      t0: ni.t0 ?? n?.t0 ?? 0, t1: ni.t1 ?? n?.t1 ?? null, o0: n?.t0 ?? 0, o1: n?.t1 ?? null, changed: !!(it[x.key] || (n && it[n.key])) });
  }
  for (const c of meta.caps || []) {
    const e = it[c.key] || {};
    rows.push({ kind: "cap", key: c.key, timeKey: c.key, orig: c.text, text: e.text ?? c.text, off: !!e.off, t0: e.t0 ?? c.t0, t1: e.t1 ?? c.t1, o0: c.t0, o1: c.t1, changed: !!it[c.key] });
  }
  return rows.sort((a, b) => a.t0 - b.t0 || (a.kind === b.kind ? 0 : a.kind === "cap" ? 1 : -1) || a.key.localeCompare(b.key, "en", { numeric: true }));
}
// 지금 시각에 화면에 있는 글인지
export const rowActive = (r, t) => !r.off && t >= r.t0 - 0.05 && (r.t1 == null || t <= r.t1 + 0.05);
// 저장할 모양으로 다듬기(숫자 · 글만, 모르는 key 는 버림)
export function cleanEdits(meta, ed) {
  const keys = new Set([...(meta?.texts || []).map((x) => x.key), ...(meta?.nodes || []).map((x) => x.key), ...(meta?.caps || []).map((x) => x.key)]);
  const items = {};
  for (const [k, v] of Object.entries((ed && ed.items) || {})) {
    if (!keys.has(k) || !v) continue;
    const o = {};
    if (typeof v.text === "string" && v.text.trim()) o.text = v.text.slice(0, 500);
    if (num(v.t0) != null) o.t0 = clamp(num(v.t0), 0, 3600);
    if (num(v.t1) != null) o.t1 = clamp(num(v.t1), 0, 3600);
    if (v.off) o.off = true;
    if (Object.keys(o).length) items[k] = o;
  }
  const A = audioOf(ed);
  const audio = { music: typeof A.music === "string" && A.music ? A.music.slice(0, 1000) : "original", name: String(A.name || "").slice(0, 120),
    musicVol: clamp(Number(A.musicVol) || 0, 0, 2), sfxVol: clamp(Number(A.sfxVol) || 0, 0, 2), voiceVol: clamp(Number(A.voiceVol) || 0, 0, 2) };
  return { items, audio };
}
export const fmtSec = (s) => { const x = Math.max(0, Number(s) || 0); return `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, "0")}.${Math.floor((x % 1) * 10)}`; };
