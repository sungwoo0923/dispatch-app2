// ======================= src/rateSheetImport.js =======================
// 💰 2026-11-12 단가표 엑셀 읽기(다목적지 단가표 업로드) — 양식이 달라도 알아서 찾는다
//  · 머리줄: 톤수 이름(11톤 · 5톤 · 2.5T …)이 2개 이상 있는 첫 줄 — 맨 윗줄이 아니어도 되고, 앞에 빈 칸 · 빈 줄이 있어도 된다
//  · 하차지명: 톤수 칸 왼쪽에서 글자가 가장 많이 들어 있는 칸 · 주소: 머리줄에 "주소"가 있으면 그 칸(없어도 됨)
//  · 매입(기사) 단가: 같은 톤수 이름이 한 번 더 나오면 두 번째 묶음 = 매입 단가(buy) — 오더등록에서 기사운임 자동 입력에 쓴다
//  · baseHint: 머리줄 바로 윗줄에 적힌 이름(예: "제이글로벌") — 기준지 이름이 비어 있을 때 쓴다
//  · 🛠 2026-11-26 "1 TON" · "5 TONS" 도 톤수로(예전엔 "1톤on"으로 읽혀 오더 톤수와 안 맞았다) · "26년 3분기 제출가" 같은 제목은 기준지 이름으로 안 씀
//  ⚠ 다른 파일을 가져오지 않는다(node 테스트에서 그대로 읽음)
const cell = (v) => String(v ?? "").trim();
const tonKey = (v) => { const m = cell(v).replace(/\s+/g, "").toLowerCase().match(/^(\d+(?:\.\d+)?)(톤|tons?|t)(.*)$/); return m ? `${m[1]}톤${m[3] || ""}` : ""; };
const money = (v) => { const s = cell(v).replace(/[^\d]/g, ""); return s ? Number(s) : 0; };

export function parseRateMatrix(rows = []) {
  let hi = -1;
  for (let i = 0; i < Math.min(rows.length, 40); i++) { if ((rows[i] || []).filter((c) => tonKey(c)).length >= 2) { hi = i; break; } }
  if (hi < 0) return null;
  const head = rows[hi] || [];
  // 프로그램 양식(1열 하차지 · 2열 주소)이면 3열부터는 톤수 모양이 아니어도 단가 칸으로 본다(예: "F/C·T/C")
  const tpl = /하차지/.test(cell(head[0])) && /주소/.test(cell(head[1]));
  const tonCols = []; head.forEach((c, i) => { const k = tonKey(c) || (tpl && i >= 2 ? cell(c) : ""); if (k) tonCols.push({ i, label: k }); });
  // 같은 톤수가 다시 나오면 그때부터 매입 묶음
  const seen = new Set(); const sale = []; const buy = []; let inBuy = false;
  tonCols.forEach((c) => { if (!inBuy && seen.has(c.label)) inBuy = true; if (inBuy) buy.push(c); else { seen.add(c.label); sale.push(c); } });
  const first = sale[0].i;
  const body = rows.slice(hi + 1);
  // 하차지명 칸 — 톤수 칸 왼쪽에서 글자(숫자 아님)가 가장 많은 칸
  let nameCol = -1, best = 0;
  for (let c = 0; c < first; c++) { const n = body.filter((r) => { const v = cell(r?.[c]); return v && !/^[\d,.\s]+$/.test(v); }).length; if (n > best) { best = n; nameCol = c; } }
  if (nameCol < 0) return null;
  const addrCol = head.findIndex((c, i) => i < first && /주소/.test(cell(c)));
  const up = rows[hi - 1] || [];
  const baseHint = cell(up[first]) || cell(up.find((c, i) => i >= first && cell(c)) || "");
  const out = [];
  body.forEach((r) => {
    const name = cell(r?.[nameCol]); if (!name) return;
    const prices = {}; sale.forEach((c) => { const n = money(r[c.i]); if (n) prices[c.label] = n; });
    const buyP = {}; buy.forEach((c) => { const n = money(r[c.i]); if (n) buyP[c.label] = n; });
    if (!Object.keys(prices).length && !Object.keys(buyP).length) return;
    out.push({ name, address: addrCol >= 0 ? cell(r[addrCol]) : "", prices, buy: buyP });
  });
  return { labels: [...new Set(tonCols.map((c) => c.label))], rows: out, baseHint: /매출|매입|청구|운송료|단가|제출가|분기|견적|요율|구분/.test(baseHint) ? "" : baseHint, hasBuy: buy.length > 0 };
}

// 📋 2026-12-01 구간 목록형 단가표(엘루션 "수송차 단가표") — 한 줄 = 발지 · 착지 · 금액
//  · 머리줄: 발지(출발지 · 상차지) 칸과 착지(도착지 · 하차지) 칸이 함께 있는 첫 줄
//  · 금액 칸: 착지 오른쪽에서 숫자가 들어 있는 칸(비고 제외) — 칸 이름 그대로 구간 이름(예: "14판 기준")
//  · 매입(기사 지급) 단가: 칸 이름이나 시트 이름 · 제목에 지급 · 차주 · 기사 · 매입이 있으면 buy, 청구 · 매출이 있으면 sale
//    금액 칸이 둘이고 하나는 청구, 하나는 지급이면 둘 다 읽는다
//  · 발지 이름에 "(톤당)"이 있으면 기준지 이름에서 떼고 칸 이름을 "톤당"으로(원료 톤 단위 운임)
//  · 결과: 발지마다 단가표 하나 → [{ base, rows:[{ name, address:"", prices:{label:n}, buy:{label:n} }], hasBuy }]
export function parseRouteList(rows = [], { title = "" } = {}) {
  const FROM = /^(발지|출발지?|상차지?(명)?|발신창고)$/, TO = /^(착지|도착지?|하차지?(명)?|수신창고)$/;
  let hi = -1, fc = -1, tc = -1;
  for (let i = 0; i < Math.min(rows.length, 30); i++) {
    const r = (rows[i] || []).map((c) => cell(c).replace(/\s+/g, ""));
    const f = r.findIndex((c) => FROM.test(c)), t = r.findIndex((c) => TO.test(c));
    if (f >= 0 && t >= 0) { hi = i; fc = f; tc = t; break; }
  }
  if (hi < 0) return null;
  const head = rows[hi] || [];
  const body = rows.slice(hi + 1).filter((r) => cell(r?.[fc]) && cell(r?.[tc]));
  const ctx = `${title} ${rows.slice(0, hi).flat().map(cell).join(" ")}`;
  const BUY = /지급|차주|기사|매입/, SALE = /청구|매출|고객|화주/;
  const cols = [];
  head.forEach((c, i) => {
    if (i === fc || i === tc || /비\s*고|메모|주소/.test(cell(c))) return;
    if (!body.some((r) => money(r[i]) > 0)) return;
    const raw = cell(c).replace(/\s+/g, " ") || "운임";
    const side = BUY.test(raw) ? "buy" : SALE.test(raw) ? "sale" : BUY.test(ctx) && !SALE.test(ctx) ? "buy" : "sale";
    const label = raw.replace(/(청구|매출|지급|차주|기사|매입)\s*(단가|운임|금액)?/g, "").trim() || "운임";
    cols.push({ i, label, side });
  });
  if (!cols.length) return null;
  const groups = new Map();
  body.forEach((r) => {
    let base = cell(r[fc]); const ton = /\(?\s*톤\s*당\s*\)?/.test(base);
    if (ton) base = base.replace(/\(?\s*톤\s*당\s*\)?/g, "").trim();
    const name = cell(r[tc]);
    const prices = {}, buy = {};
    cols.forEach((c) => { const n = money(r[c.i]); if (n) (c.side === "buy" ? buy : prices)[ton ? "톤당" : c.label] = n; });
    if (!Object.keys(prices).length && !Object.keys(buy).length) return;
    if (!groups.has(base)) groups.set(base, []);
    const list = groups.get(base);
    const old = list.find((x) => x.name === name);
    if (old) { Object.assign(old.prices, prices); Object.assign(old.buy, buy); } else list.push({ name, address: "", prices, buy });
  });
  return [...groups.entries()].map(([base, list]) => ({ base, rows: list, hasBuy: list.some((x) => Object.keys(x.buy).length) }));
}
