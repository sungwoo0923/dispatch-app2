// ======================= src/photoTable.js =======================
// 📸 2026-11-30 사진으로 등록 — 표 사진(운행내역서 · 운행일지)을 낱말 위치로 다시 맞춘다(사용자 요청: 상차지가 안 읽히고 느림)
//  Google Vision 은 표를 "세로 칸" 단위로 읽어서 글 순서만 보면 줄이 어긋난다(날짜 20개 → 송장 20개 → …).
//  그래서 서버가 준 낱말 위치(words: { t, b:[x0,y0,x1,y1], c })로
//   ① 머리글 줄(운행일자 · 출발지 · 도착지 · 수량 …)을 찾아 칸 경계를 정하고 ② 사진 기울기를 머리글로 바로잡은 뒤
//   ③ NO 칸 숫자(001 · 002 …)나 글 높이로 줄을 나눠 ④ 낱말마다 줄 · 칸에 넣는다.
//  머리글을 알아보면 AI 없이 바로 표가 된다(몇 초) — 못 알아보면 줄 단위 글(rowsText)만 만들어 AI 에 나눠 보낸다.

const HEAD = [
  ["no", /^(no\.?|번호|순번)$/i],
  ["date", /(운행일자|운행일|일자|날짜|상차일|운송일)/],
  ["invoice", /(송장|전표|오더번호)/],
  ["from", /(출발지|출발|상차지|상차처|발신)/],
  ["to", /(도착지|도착|하차지|하차처|수신|납품처)/],
  ["kind", /^(구분|품목)$/],
  ["qty", /^(수량|파렛트수|박스수)$/],
  ["weight", /^(원료|중량|무게|kg)$/i],
  ["client", /(거래처|화주)/],
  ["memo", /^(비고|메모)$/],
];
const DITTO = /^(〃|″|"|''|“|”|ㄲ|11|ll|\/\/|=|-|ㅡ)$/;
const clean = (s) => String(s || "").replace(/\s+/g, "");
const median = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
const cx = (w) => (w.b[0] + w.b[2]) / 2;
const cy = (w) => (w.b[1] + w.b[3]) / 2;
const hh = (w) => Math.max(1, w.b[3] - w.b[1]);

// 머리글 칸 이름
export function headKind(text) {
  const t = clean(text);
  if (!t) return "";
  for (const [k, re] of HEAD) if (re.test(t)) return k;
  return "";
}

// 같은 줄에서 가까이 붙은 낱말을 한 칸으로(머리글 "운행 일자" · "출 발 지")
function mergeCells(ws) {
  const s = [...ws].sort((a, b) => a.b[0] - b.b[0]);
  const out = [];
  for (const w of s) {
    const last = out[out.length - 1];
    const gap = last ? w.b[0] - last.b[2] : Infinity;
    // 둘 다 이미 머리글 이름이면(NO · 운행일자) 붙이지 않는다
    if (last && gap < Math.max(hh(w), hh(last)) * 0.6 && !(headKind(last.t) && headKind(w.t))) {
      last.t += w.t; last.b = [Math.min(last.b[0], w.b[0]), Math.min(last.b[1], w.b[1]), Math.max(last.b[2], w.b[2]), Math.max(last.b[3], w.b[3])];
    } else out.push({ t: w.t, b: [...w.b] });
  }
  return out;
}

// 기울기(머리글 칸들의 y = a + slope·x)
function fitSlope(cells) {
  if (cells.length < 2) return 0;
  const xs = cells.map(cx), ys = cells.map(cy);
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length, my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0, den = 0;
  xs.forEach((x, i) => { num += (x - mx) * (ys[i] - my); den += (x - mx) ** 2; });
  const k = den ? num / den : 0;
  return Math.abs(k) < 0.25 ? k : 0; // 너무 기울면(잘못 고른 칸) 무시
}

// 머리글 찾기 → { cols: [{ kind, x0, x1, label }], slope, headY, headH } | null
export function findHeader(words) {
  const ws = (words || []).filter((w) => w?.t && Array.isArray(w.b));
  const anchors = ws.filter((w) => ["from", "to"].includes(headKind(w.t)) || /^(출|도|발|착)/.test(w.t) && /(지)$/.test(w.t));
  let best = null;
  for (const a of anchors) {
    const band = ws.filter((w) => Math.abs(cy(w) - cy(a)) < hh(a) * 1.6);
    let cells = mergeCells(band);
    const known = cells.filter((c) => headKind(c.t));
    const slope = fitSlope(known);
    // 기울기를 반영해 머리글 줄만 다시 고른다
    const y0 = cy(a) - slope * cx(a);
    cells = mergeCells(ws.filter((w) => Math.abs(cy(w) - slope * cx(w) - y0) < hh(a) * 0.75));
    const kinds = new Set(cells.map((c) => headKind(c.t)).filter(Boolean));
    const score = kinds.size + (kinds.has("from") ? 2 : 0) + (kinds.has("to") ? 2 : 0);
    if (!best || score > best.score) best = { score, cells, slope, y0, h: hh(a), kinds };
  }
  if (!best || !(best.kinds.has("from") && best.kinds.has("to")) || best.kinds.size < 3) return null;
  const cells = best.cells.sort((p, q) => cx(p) - cx(q));
  const cols = cells.map((c, i) => ({
    kind: headKind(c.t) || "", label: c.t,
    x0: i ? (cx(cells[i - 1]) + cx(c)) / 2 : -Infinity,
    x1: i < cells.length - 1 ? (cx(c) + cx(cells[i + 1])) / 2 : Infinity,
  }));
  // 같은 이름 칸이 둘이면(예: 파렛트 아래 나무 · 플라스틱) 앞의 것만 쓴다
  const seen = new Set();
  cols.forEach((c) => { if (c.kind && seen.has(c.kind)) c.kind = ""; else if (c.kind) seen.add(c.kind); });
  return { cols, slope: best.slope, headY: best.y0, headH: best.h };
}

// 낱말 → 줄(위에서 아래) · 칸
export function buildRows(words, head) {
  const ws = (words || []).filter((w) => w?.t && Array.isArray(w.b));
  const yOf = (w) => cy(w) - head.slope * cx(w); // 기울기 바로잡은 높이
  const below = ws.filter((w) => yOf(w) > head.headY + head.headH * 0.8);
  if (!below.length) return [];
  const colOf = (w) => head.cols.findIndex((c) => cx(w) >= c.x0 && cx(w) < c.x1);
  // 줄 기준: NO 칸에 찍힌 숫자(001 …)가 3개 이상이면 그 높이 · 아니면 글 높이로 묶는다
  const noIdx = head.cols.findIndex((c) => c.kind === "no");
  const noMarks = noIdx >= 0 ? below.filter((w) => colOf(w) === noIdx && /^(\d{1,3}|예시)$/.test(clean(w.t))).map((w) => ({ y: yOf(w), label: clean(w.t) })).sort((a, b) => a.y - b.y) : [];
  const medH = median(below.map(hh));
  let centers;
  if (noMarks.length >= 3) centers = noMarks;
  else {
    centers = [];
    [...below].sort((a, b) => yOf(a) - yOf(b)).forEach((w) => {
      const y = yOf(w); const last = centers[centers.length - 1];
      if (last && y - last.y < medH * 0.7) { last.n += 1; last.y += (y - last.y) / last.n; } else centers.push({ y, n: 1, label: "" });
    });
  }
  const pitch = centers.length > 1 ? median(centers.slice(1).map((c, i) => c.y - centers[i].y)) : medH * 2;
  const rows = centers.map((c) => ({ y: c.y, label: c.label || "", cells: {} }));
  below.forEach((w) => {
    const y = yOf(w);
    let bi = -1, bd = Infinity;
    rows.forEach((r, i) => { const d = Math.abs(r.y - y); if (d < bd) { bd = d; bi = i; } });
    if (bi < 0 || bd > Math.max(pitch * 0.6, medH)) return;
    const ci = colOf(w);
    if (ci < 0) return;
    const key = head.cols[ci].kind || `c${ci}`;
    const cell = rows[bi].cells[key] || (rows[bi].cells[key] = { parts: [], c: 1 });
    cell.parts.push(w);
    cell.c = Math.min(cell.c, Number.isFinite(w.c) && w.c > 0 ? w.c : 1);
  });
  return rows.map((r) => {
    const cells = {};
    Object.entries(r.cells).forEach(([k, v]) => {
      const t = v.parts.sort((a, b) => a.b[0] - b.b[0]).map((p) => p.t).join(" ").replace(/\s+([,./])/g, "$1").trim();
      cells[k] = { t, c: v.c };
    });
    return { label: r.label, cells };
  }).filter((r) => Object.keys(r.cells).some((k) => k !== "no"));
}

// "10/1" · "1o/2" · "10.1" → YYYY-MM-DD (연도는 오늘 기준 가장 가까운 지난 날)
export function dateOf(text, today) {
  const t = String(text || "").replace(/[lIi|]/g, "1").replace(/[oO]/g, "0").replace(/\s+/g, "");
  const m = t.match(/(\d{1,2})[/.\-,월](\d{1,2})/);
  if (!m) return "";
  const mo = Number(m[1]), d = Number(m[2]);
  if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31)) return "";
  const [ty, tm, td] = String(today).split("-").map(Number);
  const y = mo > tm || (mo === tm && d > td + 1) ? ty - 1 : ty;
  return `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

// 줄 → 오더 칸(사진으로 등록 표 한 줄과 같은 이름)
//  { 상차일, 상차지명, 하차지명, 화물내용, 화물수량, 화물단위, 중량, 거래처명, 메모, _conf: { 칸: 0~1 } }
export function ordersFromRows(rows, today) {
  const out = [];
  let prev = null;
  for (const r of rows) {
    if (/예시/.test(r.label) || Object.values(r.cells).some((c) => /^예시$/.test(clean(c.t)))) continue;
    if (headKind(r.cells.from?.t) === "from" || headKind(r.cells.to?.t) === "to") continue; // 머리글이 또 잡힌 줄
    const get = (k) => {
      const c = r.cells[k];
      if (!c || !clean(c.t)) return { v: "", c: 1 };
      if (DITTO.test(clean(c.t)) && prev) return { v: prev[k]?.v || "", c: 0.8 };
      return { v: c.t.trim(), c: c.c };
    };
    const cur = { date: get("date"), from: get("from"), to: get("to"), qty: get("qty"), kind: get("kind"), weight: get("weight"), invoice: get("invoice"), client: get("client"), memo: get("memo") };
    const qn = (cur.qty.v.replace(/[oO]/g, "0").match(/\d+/) || [])[0] || "";
    if (!clean(cur.from.v) && !clean(cur.to.v) && !qn) continue;
    let date = dateOf(cur.date.v, today);
    let dc = cur.date.c;
    if (!date && prev?._date) { date = prev._date; dc = 0.5; }
    const raw = clean(cur.kind.v);
    const unit = /원료|원로|원료/.test(raw) ? "원료" : /박스|box/i.test(raw) ? "박스" : "파렛트";
    const kg = (cur.weight.v.replace(/[,\s]/g, "").match(/\d{2,6}/) || [])[0] || "";
    const memo = [cur.invoice.v && /\d/.test(cur.invoice.v) ? `송장 ${cur.invoice.v.replace(/\s+/g, "")}` : "", cur.memo.v].filter(Boolean).join(" · ");
    const o = {
      상차일: date, 상차지명: cur.from.v, 하차지명: cur.to.v,
      화물내용: qn ? (unit === "원료" ? `원료 ${qn}` : `${qn}${unit}`) : "", 화물수량: qn, 화물단위: unit,
      중량: kg ? `${kg}kg` : "", 거래처명: cur.client.v, 메모: memo,
      _conf: { 상차일: date ? dc : 0, 상차지명: cur.from.c, 하차지명: cur.to.c, 화물내용: cur.qty.c, 거래처명: 1, 메모: cur.invoice.c },
    };
    out.push(o);
    prev = { ...cur, _date: date };
  }
  return out;
}

// 머리글을 못 찾을 때 — 높이로 줄을 묶은 글(왼쪽 → 오른쪽, 칸 사이 " | ") · AI 에 나눠 보낸다
export function rowsText(words) {
  const ws = (words || []).filter((w) => w?.t && Array.isArray(w.b));
  if (!ws.length) return [];
  const medH = median(ws.map(hh));
  const rows = [];
  [...ws].sort((a, b) => cy(a) - cy(b)).forEach((w) => {
    const last = rows[rows.length - 1];
    if (last && cy(w) - last.y < medH * 0.6) { last.ws.push(w); last.y += (cy(w) - last.y) / last.ws.length; } else rows.push({ y: cy(w), ws: [w] });
  });
  return rows.map((r) => mergeCells(r.ws).map((c) => c.t).join(" | ")).filter(Boolean);
}

// 한 번에: 표로 읽히면 { head, orders }, 아니면 { head: null, lines }
export function readPhotoTable(words, today) {
  const head = findHeader(words);
  if (head) {
    const rows = buildRows(words, head);
    const orders = ordersFromRows(rows, today);
    if (orders.length) return { head, orders, rows };
  }
  return { head: null, orders: [], lines: rowsText(words) };
}
