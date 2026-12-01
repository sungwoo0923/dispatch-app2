// ======================= src/driverSheetCore.js =======================
// 🧾 2026-12-01 기사 운행기록 엑셀 읽기(사용자 요청 — 공장 전속 운송사: 기사님이 차량별 엑셀로 운행 내역을 낸다)
//  양식 예: 맨 위 "차량번호 : 1105 · 기사정보 : 이경수", 머리줄 NO · 운행일자 · 송장번호 · 출발지 · 도착지 · 구분 · 수량 · 원료 · 파렛트(나무 · 플라스틱)
//          · 혼적여부 · 물/드링크 · 이동품 · 추가판수 · 비고, 바로 아래 "예시" 줄(파렛트 아래 칸 이름 나무/플라스틱 · 원료 KG)
//  · 칸 순서가 달라도 머리줄 이름으로 찾는다(출발지=상차지 · 도착지=하차지도 됨)
//  · 운행일자 "10-1" · "10/1" · "10.1" · 엑셀 날짜 → 가장 가까운 지난 날짜(운행이 끝난 기록) — 알아보기 힘든 글자(10/ㅣ)는 고쳐 읽고 확인 표시
//  · 구분이 비어 있으면 제품 · 수량 "7-5"(하차지 두 곳) → 합계 12
//  ⚠ 화면 · firebase 없음(scripts/driverSheet.test.mjs 가 검사)
const cell = (v) => (v == null ? "" : String(v).replace(/ /g, " ").trim());
const key = (v) => cell(v).replace(/[\s:：]/g, "");
const numOf = (v) => { const s = cell(v).replace(/,/g, ""); const n = parseFloat(s); return /^-?\d+(\.\d+)?$/.test(s) && Number.isFinite(n) ? n : 0; };

// 머리줄 이름 → 내부 이름
const HEAD = [
  ["no", /^(no|번호|순번)$/i],
  ["date", /^(운행일자|운행일|일자|날짜|상차일|운송일)$/],
  ["invoice", /^(송장번호|송장|전표번호)$/],
  ["from", /^(출발지|상차지|발신창고|출발)$/],
  ["to", /^(도착지|하차지|수신창고|도착)$/],
  ["kind", /^(구분|품목|화물구분)$/],
  ["qty", /^(수량|제품수량|판수)$/],
  ["raw", /^(원료|원료kg|원료중량)$/i],
  ["pallet", /^(파렛트|파레트|팔레트|빠레트)$/],
  ["mixed", /^(혼적여부|혼적)$/],
  ["drink", /^(물\/?드링크|물드링크|드링크)$/],
  ["move", /^(이동품)$/],
  ["extra", /^(추가판수|추가)$/],
  ["note", /^(비고|메모)$/],
];

// 운행일자 → YYYY-MM-DD (연도 없으면 today 기준 가장 가까운 지난 날짜 · 한 달 뒤까지는 올해)
export function parseRunDate(v, today = new Date()) {
  if (v instanceof Date && !isNaN(v)) return { date: ymd(v), fixed: false };
  if (typeof v === "number" && v > 30000 && v < 80000) { // 엑셀 날짜 일련번호
    const d = new Date(Math.round((v - 25569) * 864e5)); return { date: ymd(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate())), fixed: false };
  }
  let s = cell(v);
  if (!s) return { date: "", fixed: false };
  const raw = s;
  s = s.replace(/[ㅣlI|]/g, "1").replace(/[oOㅇ]/g, "0").replace(/\s+/g, "");
  const fixed = s !== raw.replace(/\s+/g, "");
  let m = s.match(/^(\d{4})[-./년](\d{1,2})[-./월](\d{1,2})일?$/);
  if (m) return { date: `${m[1]}-${pad(m[2])}-${pad(m[3])}`, fixed, ok: valid(+m[2], +m[3]) };
  m = s.match(/^(\d{1,2})[-./월](\d{1,2})일?$/);
  if (!m) return { date: "", fixed: true, raw };
  const mo = +m[1], d = +m[2];
  if (!valid(mo, d)) return { date: "", fixed: true, raw };
  const t = today instanceof Date ? today : new Date(today);
  let y = t.getFullYear();
  if ((mo - 1) - t.getMonth() > 1) y -= 1; // 12월에 1월분을 보면 올해 → 1월에 12월분을 보면 작년
  return { date: `${y}-${pad(mo)}-${pad(d)}`, fixed };
}
const pad = (n) => String(n).padStart(2, "0");
const valid = (mo, d) => mo >= 1 && mo <= 12 && d >= 1 && d <= 31;
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// 수량 "14" · "7-5" · "4-10" → { text, total, parts }
export function parseQty(v) {
  const text = cell(v);
  if (!text) return { text: "", total: 0, parts: [] };
  const parts = text.split(/[-~/+,·]/).map((x) => numOf(x)).filter((n) => n > 0);
  return { text, total: parts.reduce((a, b) => a + b, 0), parts };
}

// 맨 위 칸에서 "차량번호" · "기사" 값 찾기 — 같은 칸("차량번호 : 1105") 또는 오른쪽 첫 칸
function topInfo(rows, upto) {
  const out = { plate: "", name: "" };
  const look = (re) => {
    for (let i = 0; i < Math.max(1, upto); i++) {
      const r = rows[i] || [];
      for (let j = 0; j < r.length; j++) {
        const c = cell(r[j]);
        const m = c.match(re);
        if (!m) continue;
        const same = cell(c.slice(m[0].length)).replace(/^[:：]\s*/, "");
        if (same) return same;
        for (let k = j + 1; k < Math.min(r.length, j + 6); k++) { const x = cell(r[k]).replace(/^[:：]\s*/, ""); if (x && !/^[:：]$/.test(x)) return x; }
      }
    }
    return "";
  };
  out.plate = look(/^차량\s*번호\s*[:：]?/);
  out.name = look(/^(기사\s*정보|기사\s*명|기사\s*이름|기사|성명)\s*[:：]?/);
  return out;
}

// 한 시트(2차원 배열) → { ok, plate, name, rows:[…], warn:[…] }
export function parseDriverSheet(rows = [], { today = new Date() } = {}) {
  rows = (rows || []).map((r) => (Array.isArray(r) ? r : []));
  // 머리줄 — 출발지와 도착지(또는 상차지 · 하차지)가 같이 있는 첫 줄
  let hi = -1;
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const ks = rows[i].map(key);
    if (ks.some((k) => /^(출발지|상차지|발신창고)$/.test(k)) && ks.some((k) => /^(도착지|하차지|수신창고)$/.test(k))) { hi = i; break; }
  }
  if (hi < 0) return { ok: false, error: "머리줄(출발지 · 도착지)을 찾지 못했어요" };
  const head = rows[hi].map(key);
  const col = {};
  head.forEach((k, i) => { const h = HEAD.find(([, re]) => re.test(k)); if (h && col[h[0]] == null) col[h[0]] = i; });
  // 예시 줄(머리줄 바로 아래 "예시") — 파렛트 아래 칸 이름(나무 · 플라스틱)을 읽고 건너뛴다
  let start = hi + 1;
  const sub = rows[hi + 1] || [];
  const isExample = /^예시/.test(cell(sub[0])) || /^예시/.test(cell(sub[col.no ?? 0]));
  const palletCols = [];
  if (col.pallet != null) {
    const nextHead = Object.values(col).filter((i) => i > col.pallet).sort((a, b) => a - b)[0] ?? col.pallet + 2;
    for (let i = col.pallet; i < nextHead; i++) {
      const label = isExample ? cell(sub[i]) : "";
      palletCols.push({ i, label: /플라/.test(label) ? "플라스틱" : /나무|목/.test(label) ? "나무" : (i === col.pallet ? "나무" : "플라스틱") });
    }
  }
  if (isExample) start = hi + 2;
  const info = topInfo(rows, hi);
  const out = []; const warn = [];
  const get = (r, k) => (col[k] == null ? "" : r[col[k]]);
  let lastDate = "";
  for (let i = start; i < rows.length; i++) {
    const r = rows[i];
    const from = cell(get(r, "from")), to = cell(get(r, "to"));
    if (!from && !to) continue;
    if (/^(합계|소계|계)$/.test(key(r[0])) || /^(합계|소계)$/.test(key(from))) continue;
    const dt = parseRunDate(get(r, "date"), today);
    const date = dt.date || "";
    const kind = cell(get(r, "kind")) || "제품";
    const qty = parseQty(get(r, "qty"));
    const rawKg = numOf(get(r, "raw"));
    const pallets = palletCols.map((p) => ({ label: p.label, n: numOf(r[p.i]) })).filter((p) => p.n > 0);
    const extra = numOf(get(r, "extra"));
    const mixed = cell(get(r, "mixed")); const drink = cell(get(r, "drink")); const move = cell(get(r, "move")); const note = cell(get(r, "note"));
    const no = cell(get(r, "no"));
    // 화물내용 — 제품 14 · 제품 7-5(12) · 파렛트 플라스틱 130 · 원료 5,425kg
    let cargo = "";
    if (/원료/.test(kind) || (rawKg && !qty.total && !pallets.length)) cargo = `원료 ${rawKg ? `${rawKg.toLocaleString()}kg` : qty.text}`.trim();
    else if (/파[렛레]트|팔레트|빠레트/.test(kind) || (pallets.length && !qty.total)) cargo = `파렛트 ${pallets.map((p) => `${p.label} ${p.n}`).join(" · ") || qty.text}`.trim();
    else cargo = `${kind} ${qty.parts.length > 1 ? `${qty.text}(${qty.total})` : qty.text}`.trim();
    const mixedAll = [mixed, /혼적/.test(note) ? note : ""].filter(Boolean).join(" · ");
    const memo = [
      no && `NO ${no}`,
      mixedAll && (/혼적/.test(mixedAll) ? mixedAll : `혼적 ${mixedAll}`),
      extra && `추가 ${extra}판`,
      move && `이동품 ${move}`,
      drink && `물/드링크 ${drink}박스`,
      note && !/혼적/.test(note) && note,
    ].filter(Boolean).join(" · ");
    const need = [];
    if (!date) need.push("운행일자");
    if (!from) need.push("출발지");
    if (!to) need.push("도착지");
    out.push({
      line: i + 1, 상차일: date, 하차일: date, 상차지명: from, 하차지명: to, 화물내용: cargo, 메모: memo,
      송장번호: cell(get(r, "invoice")), 화물구분: kind, 수량: qty.text, 수량합계: qty.total, 원료kg: rawKg,
      파렛트나무: pallets.filter((p) => p.label === "나무").reduce((a, p) => a + p.n, 0),
      파렛트플라스틱: pallets.filter((p) => p.label === "플라스틱").reduce((a, p) => a + p.n, 0),
      추가판수: extra, 혼적: mixedAll, 이동품: move, 물드링크: drink,
      _check: [dt.fixed && cell(get(r, "date")) ? `운행일자 "${cell(get(r, "date"))}" 확인` : "", ...need.map((x) => `${x} 없음`)].filter(Boolean),
      _dateGuess: !date && lastDate ? lastDate : "",
    });
    if (date) lastDate = date;
  }
  if (!out.length) warn.push("운행 줄이 없어요");
  return { ok: out.length > 0, plate: info.plate, name: info.name, rows: out, warn, header: hi + 1 };
}

// 기사 찾기 — 차량번호 전체 · 끝 4자리 · 이름
const digits = (s) => String(s || "").replace(/\D/g, "");
const nm = (s) => String(s || "").replace(/\s+/g, "");
export function matchDriver(drivers = [], plate = "", name = "") {
  const list = (drivers || []).filter((d) => d && (d.차량번호 || d.이름));
  const p = nm(plate); const pd = digits(plate); const n = nm(name);
  const byName = (arr) => (n ? arr.filter((d) => nm(d.이름) === n) : arr);
  if (p) {
    const exact = list.filter((d) => nm(d.차량번호) === p);
    if (exact.length) return { driver: byName(exact)[0] || exact[0], how: "차량번호" };
  }
  if (pd.length >= 4) {
    const tail = list.filter((d) => digits(d.차량번호).endsWith(pd.slice(-4)));
    const t2 = byName(tail);
    if (t2.length === 1) return { driver: t2[0], how: n ? "차량번호 끝 4자리 · 이름" : "차량번호 끝 4자리" };
    if (tail.length > 1) return { driver: null, how: "", many: tail };
  }
  if (n) {
    const named = list.filter((d) => nm(d.이름) === n);
    if (named.length === 1) return { driver: named[0], how: "이름" };
    if (named.length > 1) return { driver: null, how: "", many: named };
  }
  return { driver: null, how: "" };
}

// ── 💰 단가 찾기(단가표 메뉴 multiRateSheets) — 2026-12-01
//  기준지 = 상차지(없으면 거래처) · 하차지 줄 · 칸 = 구분(제품 · 파렛트 · 원료 · 필름)
//  칸 이름에 "판당 · 개당 · PLT당"이 있으면 × 수량(파렛트는 나무+플라스틱), "kg당"은 × kg, "톤당"은 × kg/1000, 없으면 1회 운임
//  "추가판" 칸이 있으면 × 추가판수를 더한다 · 단가표에 없으면 지난 오더(같은 상차지 · 하차지 · 구분, 1회 운임일 때만)
const placeN = (s) => String(s || "").replace(/[\s()（）·.\-_/]/g, "").replace(/센타/g, "센터").toLowerCase();
const same = (a, b) => { a = placeN(a); b = placeN(b); return !!a && !!b && (a === b || (Math.min(a.length, b.length) >= 2 && (a.includes(b) || b.includes(a)))); };
const money = (v) => Number(String(v ?? "").replace(/[^\d.-]/g, "")) || 0;
const KIND_RE = { 제품: /제품|일반|기본/, 파렛트: /파[렛레]트|팔레트|빠레트|plt/i, 원료: /원료/, 필름: /필름/ };
export const kindOf = (k) => (Object.keys(KIND_RE).find((x) => KIND_RE[x].test(String(k || ""))) || "제품");
const unitOf = (label) => { const l = String(label || ""); if (/kg당|키로당|kg\)/i.test(l)) return "kg"; if (/톤당|ton당/i.test(l)) return "ton"; if (/판당|개당|plt당|팔레트당|파렛트당|\(판\)|장당/i.test(l)) return "ea"; return "trip"; };
export function qtyFor(unit, r) {
  if (unit === "kg") return Number(r.원료kg) || 0;
  if (unit === "ton") return (Number(r.원료kg) || 0) / 1000;
  if (unit === "ea") return kindOf(r.화물구분) === "파렛트" ? (Number(r.파렛트나무) || 0) + (Number(r.파렛트플라스틱) || 0) || Number(r.수량합계) || 0 : Number(r.수량합계) || 0;
  return 1;
}
export function fareFor(r, { sheets = [], history = [], client = "" } = {}) {
  const kind = kindOf(r.화물구분);
  // near = 기준지나 하차지 이름이 똑같지 않고 한쪽이 다른 쪽을 품은 경우(예: 익산 ↔ 익산센터) — 화면에 "이름 비슷"으로 알린다
  const pick = (sheet, baseExact) => {
    const row = (sheet.rows || []).filter((x) => same(x.name, r.하차지명)).sort((a, b) => (placeN(b.name) === placeN(r.하차지명)) - (placeN(a.name) === placeN(r.하차지명)))[0];
    if (!row) return null;
    const cols = sheet.columns || [];
    // 청구 단가가 없고 기사 지급 단가만 있는 단가표(엘루션 차주 지급단가)도 쓴다
    const priced = cols.filter((c) => (money(row.prices?.[c.id]) > 0 || money(row.buyPrices?.[c.id]) > 0) && !/추가/.test(c.label));
    const col = priced.find((c) => KIND_RE[kind].test(c.label)) || (kind === "제품" ? priced.find((c) => !Object.values(KIND_RE).slice(1).some((re) => re.test(c.label))) : null) || (priced.length === 1 ? priced[0] : null);
    if (!col) return null;
    const unit = unitOf(col.label); const q = qtyFor(unit, r);
    if (!q) return null;
    let sale = Math.round(money(row.prices?.[col.id]) * q), buy = Math.round(money(row.buyPrices?.[col.id]) * q);
    const ex = cols.find((c) => /추가/.test(c.label));
    if (ex && Number(r.추가판수) > 0) { sale += Math.round(money(row.prices?.[ex.id]) * r.추가판수); buy += Math.round(money(row.buyPrices?.[ex.id]) * r.추가판수); }
    const unitTxt = unit === "trip" ? "" : ` × ${q.toLocaleString()}${unit === "kg" ? "kg" : unit === "ton" ? "톤" : "판"}`;
    const near = !baseExact || placeN(row.name) !== placeN(r.하차지명);
    return { sale, buy, how: `단가표 ${sheet.baseName} › ${row.name} · ${col.label}${unitTxt}${near ? ` (적힌 이름: ${r.상차지명 || ""} › ${r.하차지명 || ""})` : ""}`, src: "단가표", near };
  };
  const bases = [r.상차지명, client].filter(Boolean);
  for (const b of bases) {
    const ss = (sheets || []).filter((s) => same(s.baseName, b)).sort((x, y) => (placeN(y.baseName) === placeN(b)) - (placeN(x.baseName) === placeN(b)));
    for (const s of ss) { const hit = pick(s, placeN(s.baseName) === placeN(b)); if (hit) return hit; }
  }
  // 지난 오더 — 1회 운임(제품 · 같은 수량)일 때만 그대로 쓴다
  const last = (history || []).filter((o) => o && same(o.상차지명, r.상차지명) && same(o.하차지명, r.하차지명) && kindOf(o.화물구분 || o.화물내용) === kind && money(o.청구운임) > 0
    && (kind !== "제품" ? String(o.화물내용 || "") === String(r.화물내용 || "") : true))
    .sort((a, b) => String(b.상차일 || "").localeCompare(String(a.상차일 || "")))[0];
  if (last) return { sale: money(last.청구운임), buy: money(last.기사운임), how: `지난 운임 ${last.상차일 || ""}`, src: "지난 운임" };
  return null;
}
