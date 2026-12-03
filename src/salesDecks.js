// ======================= src/salesDecks.js =======================
// 🎤 2026-12-03 관리자센터 › 영업 · 계약 › 발표자료 — 회사 소개 · 요금 안내 · 사업계획서를 모아 보고 고친다(사용자 요청)
//  · 발표자료 1개 = { id, kind, title, audience, date, link, desc, css, slides:[{ id, html, notes }] }
//  · 슬라이드는 1920×1080 HTML 한 장(<section> … </section>) — 화면에서는 iframe(스크립트 안 돎)에 줄여 그린다
//  · 처음 들어 있는 자료는 src/salesDeckSeeds.js, 고친 내용은 Firestore salesDecks/{id}(최고관리자만)
//  · 순수 JS(firebase 없음) — scripts/salesDecks.test.mjs 가 검사한다
export const DECK_KINDS = [
  { id: "intro", label: "회사 소개" },
  { id: "pricing", label: "요금 안내" },
  { id: "plan", label: "사업계획서" },
  { id: "proposal", label: "제안서" },
  { id: "etc", label: "기타" },
];
export const kindLabel = (k) => DECK_KINDS.find((x) => x.id === k)?.label || "기타";
export const SLIDE_W = 1920;
export const SLIDE_H = 1080;
export const FONT_HREF = "https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700;900&display=swap";

// 기본 자료(seeds) 위에 저장된 문서(docs)를 덮어 한 목록으로 — 지운 기본 자료(deleted)는 뺀다 · 최근 날짜가 위
export function mergeDecks(seeds = [], docs = []) {
  const byId = new Map((docs || []).map((d) => [d.id, d]));
  const out = [];
  for (const s of seeds || []) {
    const d = byId.get(s.id);
    if (d?.deleted) continue;
    out.push(d ? { ...s, ...d, seed: true, edited: true } : { ...s, seed: true, edited: false });
    byId.delete(s.id);
  }
  for (const d of byId.values()) if (!d.deleted) out.push({ ...d, seed: false, edited: true });
  return out.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")) || String(a.title || "").localeCompare(String(b.title || ""), "ko"));
}

export function filterDecks(list = [], { kind = "all", q = "" } = {}) {
  const words = String(q || "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  return (list || []).filter((d) => (kind === "all" || d.kind === kind)
    && words.every((w) => [d.title, d.audience, d.desc, kindLabel(d.kind), ...(d.slides || []).map((s) => stripTags(s.html))].join(" ").toLowerCase().includes(w)));
}

export const stripTags = (h) => String(h || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
// 슬라이드 제목(목록 · 검색용) — h1 · h2 첫 글, 없으면 첫 글줄
export function slideTitle(html) {
  const m = String(html || "").match(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/i);
  const t = stripTags(m ? m[1] : html);
  return t ? (t.length > 40 ? `${t.slice(0, 40)}…` : t) : "(영상 · 그림)";
}
export const hasVideo = (html) => /data-video\s*=/.test(String(html || ""));

// 🔒 저장 · 인쇄 전에 위험한 것을 뺀다 — script · iframe · object · on…= · javascript: 주소
export function sanitizeSlide(html) {
  return String(html || "")
    .replace(/<\s*(script|style|iframe|object|embed|template)\b[\s\S]*?<\/\s*\1\s*>/gi, "")
    .replace(/<\/?\s*(script|style|iframe|object|embed|template|link|meta|base|form)\b[^>]*>/gi, "")
    .replace(/\s(on[a-z]+)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src|data-video)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"')
    .replace(/\scontenteditable(\s*=\s*("[^"]*"|'[^']*'|[^\s>]+))?/gi, "")
    .replace(/\sspellcheck\s*=\s*("[^"]*"|'[^']*')/gi, "");
}
export const sanitizeCss = (css) => String(css || "").replace(/<\/?style[^>]*>/gi, "").replace(/@import[^;]*;/gi, "").replace(/expression\s*\(/gi, "(").replace(/javascript:/gi, "");

// 발표(재생) 때 — <img data-video> 를 소리 나는 영상으로 · 인쇄 때는 그림(첫 화면) 그대로
export function withVideos(html, { autoplay = true } = {}) {
  return String(html || "").replace(/<img([^>]*?)\sdata-video="([^"]+)"([^>]*)>/gi, (all, a, src, b) => {
    const attrs = `${a} ${b}`;
    const poster = (attrs.match(/\ssrc="([^"]+)"/) || [])[1] || "";
    const cls = (attrs.match(/\sclass="([^"]+)"/) || [])[1] || "";
    return `<video class="${cls}" src="${src}" poster="${poster}" controls playsinline${autoplay ? " autoplay" : ""}></video>`;
  });
}

// 한 장(또는 여러 장)을 그리는 문서 — pageNo: 쪽 번호(.pn) 시작값
export function deckHtml(css, sections, { pageNo = 1, print = false, editing = false } = {}) {
  const body = (Array.isArray(sections) ? sections : [sections]).map(sanitizeSlide).join("\n");
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><link rel="stylesheet" href="${FONT_HREF}"><style>
*{margin:0;padding:0;box-sizing:content-box}
html,body{background:${print ? "#fff" : "transparent"};overflow:hidden}
body{counter-reset:page ${Math.max(0, pageNo - 1)}}
section{width:${SLIDE_W}px;height:${SLIDE_H}px;position:relative;overflow:hidden;box-sizing:border-box}
video.vid{position:absolute;left:0;top:0;width:${SLIDE_W}px;height:${SLIDE_H}px;object-fit:contain;background:#0B1324}
${print ? `@page{size:${SLIDE_W}px ${SLIDE_H}px;margin:0} html,body{overflow:visible} section{break-after:page;page-break-after:always} .rv{animation:none!important}` : ""}
${editing ? `[contenteditable]:focus{outline:none} section *:hover{outline:2px dashed rgba(45,91,216,.35);outline-offset:4px} img{cursor:pointer} img.kp-pick{outline:6px solid #E8912D!important;outline-offset:6px} .rv{animation:none!important}` : ""}
${sanitizeCss(css)}
</style></head><body>${body}</body></html>`;
}

// 새 슬라이드 id — 같은 자료 안에서 겹치지 않게
export function newSlideId(slides = [], base = "s") {
  const ids = new Set((slides || []).map((s) => s.id));
  let i = (slides || []).length + 1;
  while (ids.has(`${base}${i}`)) i += 1;
  return `${base}${i}`;
}
// 슬라이드 HTML 의 section id 를 바꾼다(복제할 때)
export const setSectionId = (html, id) => {
  const h = String(html || "");
  return /<section\b[^>]*\sid="[^"]*"/i.test(h) ? h.replace(/(<section\b[^>]*\sid=")[^"]*(")/i, `$1${id}$2`) : h.replace(/<section\b/i, `<section id="${id}"`);
};
export function moveItem(list, from, to) {
  const a = [...(list || [])];
  if (from < 0 || from >= a.length || to < 0 || to >= a.length) return a;
  const [x] = a.splice(from, 1); a.splice(to, 0, x); return a;
}

// 빈 슬라이드 모양(새로 넣기) — 기존 발표자료와 같은 디자인(deck.css 의 클래스)
export const SLIDE_TEMPLATES = [
  { id: "cover", label: "표지(어두운 바탕)", html: `<section class="dark"><div class="head" style="margin-top:180px"><p class="eyebrow">LOGISWEB · 2026</p><h2 class="t" style="font-size:84px;line-height:1.25">발표 제목을 적어 주세요</h2><p class="lead">부제목 · 날짜 · 대상</p></div><div class="foot"><span>주식회사 피앤케이프로젝트</span><span>www.logisweb.co.kr</span></div></section>` },
  { id: "points", label: "제목 + 핵심 3가지", html: `<section><div class="head"><p class="eyebrow">01 · 소제목</p><h2 class="t">한 문장으로 핵심을 적어 주세요</h2></div><div class="grid3"><div class="card"><h3>첫째</h3><p class="txt">설명을 적어 주세요.</p></div><div class="card"><h3>둘째</h3><p class="txt">설명을 적어 주세요.</p></div><div class="card"><h3>셋째</h3><p class="txt">설명을 적어 주세요.</p></div></div><div class="foot"><span>로지스웹</span><span class="pn"></span></div></section>` },
  { id: "screen", label: "설명 + 화면 그림", html: `<section><div class="head"><p class="eyebrow">기능</p><h2 class="t">기능 제목을 적어 주세요</h2></div><div class="feat"><div class="col"><p class="path">메뉴 › 화면</p><div class="pts"><div class="pt"><b>핵심 1</b><span>설명</span></div><div class="pt"><b>핵심 2</b><span>설명</span></div></div></div><img class="shot" src="/decks/pc-board.jpg" alt="화면"></div><div class="foot"><span>실제 프로그램 화면(예시 데이터)</span><span class="pn"></span></div></section>` },
  { id: "table", label: "표", html: `<section><div class="head"><p class="eyebrow">표</p><h2 class="t">표 제목을 적어 주세요</h2></div><table class="tb"><tbody><tr class="hd"><th style="padding:14px 18px">항목</th><th style="padding:14px 18px">내용</th><th style="padding:14px 18px">비고</th></tr><tr><td style="padding:14px 18px">항목 1</td><td style="padding:14px 18px">내용</td><td style="padding:14px 18px">-</td></tr><tr><td style="padding:14px 18px">항목 2</td><td style="padding:14px 18px">내용</td><td style="padding:14px 18px">-</td></tr></tbody></table><div class="foot"><span>로지스웹</span><span class="pn"></span></div></section>` },
  { id: "statement", label: "큰 문장(파란 바탕)", html: `<section class="accent"><div class="head" style="margin-top:200px"><p class="eyebrow">핵심</p><p class="statement">강조하고 싶은 한 문장을 적어 주세요</p></div><div class="foot"><span>로지스웹</span><span class="pn"></span></div></section>` },
];

// 새 발표자료 — 기존 자료의 디자인(css)을 그대로 쓰고 표지 + 핵심 3가지로 시작
export function blankDeck(css, { kind = "plan", title = "새 발표자료", date = "" } = {}) {
  const t = SLIDE_TEMPLATES;
  return { kind, title, audience: "", date, link: "", desc: "", css: css || "",
    slides: [{ id: "s1", html: setSectionId(t[0].html, "s1").replace("발표 제목을 적어 주세요", title), notes: "" }, { id: "s2", html: setSectionId(t[1].html, "s2"), notes: "" }] };
}

// 저장용으로 정리(필요 없는 칸 빼기)
export function deckForSave(d) {
  return {
    kind: d.kind || "etc", title: String(d.title || "").trim() || "제목 없음", audience: String(d.audience || ""), date: String(d.date || ""),
    link: /^https:\/\//.test(String(d.link || "")) ? String(d.link) : "", desc: String(d.desc || ""), css: sanitizeCss(d.css),
    slides: (d.slides || []).map((s) => ({ id: String(s.id), html: sanitizeSlide(s.html), notes: String(s.notes || "") })),
  };
}
// Firestore 문서 1MB 제한 — 그림을 data: 로 넣으면 금방 찬다
export const deckBytes = (d) => new TextEncoder().encode(JSON.stringify(deckForSave(d))).length;
export const DECK_MAX_BYTES = 900 * 1024;
