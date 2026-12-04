// ======================= src/carrierSettleCore.js =======================
// 🚚 2026-12-02 정산관리 › 운송사정산 — 고정노선 운송업체(협력 운송사)별 매입 정산 계산(순수 함수 · node 테스트 scripts/carrierSettle.test.mjs)
//  흐름(태진 · 나연): 월 + 운송업체 고르기 → [엑셀 내보내기](업체에 보냄) → 업체가 '○○청구운임' 칸을 적어 회신
//    → [회신 엑셀 올리기] → 우리 지급액(기사운임)과 다른 줄만 표시 → [확정] = 회신 금액을 기사운임(매입)으로
//  · 대상: 고정노선 오더(배차표Id) · 운송업체 칸(추가정보.운송업체)이 그 업체 · 청구월(마감월 → 상차일 달)이 그 달 · 배차취소 제외
//  · 오더에 남기는 값: 운송사회신 = { ym, carrier, amt, note, file, at, by } · 운송사확정 = { ym, carrier, amt, at, by }
import { carrierOfOrder, carrierKey, toInt } from "../functions/carrierFareCore.mjs";
import { monthOf } from "../functions/arCore.mjs";

const cell = (v) => String(v ?? "").trim();
const nk = (s) => cell(s).replace(/\s+/g, "").toLowerCase();
const digits = (s) => cell(s).replace(/\D/g, "");
export const isCancelled = (o) => o?.배차상태 === "배차취소" || ["취소", "배차취소", "오더취소", "취소됨"].includes(o?.상태);
export const orderIdOf = (o) => String(o?._id || o?.id || "");

// 📅 2026-12-02 달 기준 — "입고일"이면 도착한 날(입고일) 달, 아니면 청구월(마감월 → 상차일 달)
export const ymOf = (o, basis = "") => (basis === "입고일" ? String(o?.입고일 || o?.하차일 || o?.상차일 || "").slice(0, 7) : monthOf(o));
// 그 달 · 그 업체 오더(시트 순서: 상차일 → 묶음 → 시트 줄)
export function carrierRows(orders, carrier, ym, basis = "") {
  const k = carrierKey(carrier);
  return (orders || []).filter((o) => o?.배차표Id && !isCancelled(o) && carrierKey(carrierOfOrder(o)) === k && (!ym || ymOf(o, basis) === ym))
    .sort((a, b) => String(a.상차일 || "").localeCompare(String(b.상차일 || "")) || String(a.배차표묶음 || "").localeCompare(String(b.배차표묶음 || ""), "ko") || (toInt(a.시트줄) - toInt(b.시트줄)) || String(a.하차지명 || "").localeCompare(String(b.하차지명 || ""), "ko"));
}

// 그 달 고정노선 운송업체 목록 — [{ name, count }] 많은 순
export function carriersOfMonth(orders, ym, basisOf = () => "") {
  const m = new Map();
  (orders || []).forEach((o) => {
    if (!o?.배차표Id || isCancelled(o)) return;
    const n = carrierOfOrder(o); if (!n) return;
    if (ym && ymOf(o, basisOf(n)) !== ym) return;
    const k = carrierKey(n); const e = m.get(k) || { name: n, count: 0 }; e.count += 1; m.set(k, e);
  });
  return [...m.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "ko"));
}

// 회신이 이 달 · 이 업체 것인지
export const replyOf = (o, carrier, ym) => { const r = o?.운송사회신; return r && r.ym === ym && carrierKey(r.carrier) === carrierKey(carrier) ? r : null; };
export const confirmedOf = (o, carrier, ym) => { const r = o?.운송사확정; return r && r.ym === ym && carrierKey(r.carrier) === carrierKey(carrier) ? r : null; };
// 🛠 2026-12-04 정산 확정 · 지급 완료한 오더는 회신 파일을 다시 올려도 회신 금액을 덮지 않는다(확정 금액과 화면 지급액이 달라지던 문제)
export const replyLocked = (o, carrier, ym) => !!confirmedOf(o, carrier, ym) || String(o?.지급상태 || "") === "지급완료";

// 줄 상태 — 🛠 2026-12-02 태진 요청: "회신 금액이 지급액에 들어가고, 차이는 청구운임 − 지급액"
//  · pay = 지금 기사운임(지급 규칙으로 자동 계산했거나 사람이 넣은 값) · amt = 업체 회신 금액
//  · eff(지급액) = 회신 금액이 있으면 회신 금액, 없으면 기사운임 · margin(차이) = 청구운임 − 지급액
//  · gap = 회신 금액 − 우리 계산(기사운임이 있을 때만) → 0이 아니면 '금액 다름'
//  · 상태: 확정 · 회신 전 · 회신 0원 · 금액 다름(우리 계산과 다름) · 회신(우리 계산 없음 — 회신 금액으로 확정 대기) · 일치
export function lineOf(o, carrier, ym) {
  const pay = toInt(o.기사운임); const rep = replyOf(o, carrier, ym); const conf = confirmedOf(o, carrier, ym);
  const amt = rep ? toInt(rep.amt) : null;
  const sale = toInt(o.청구운임);
  const eff = conf ? toInt(conf.amt) : amt != null && amt > 0 ? amt : pay; // 🛠 2026-12-04 확정했으면 지급액 = 확정 금액(확정 뒤 회신이 바뀌어도)
  const gap = amt != null && amt > 0 && pay > 0 ? amt - pay : 0;
  // 🧭 2026-12-02 상태 단순화 — 미회신 · 일치 · 확인 필요(금액 상이 · 미청구) · 회신 완료(당사 산정 없음) · 확정
  const state = conf && toInt(conf.amt) === pay ? "확정" : amt == null ? "미회신" : amt === 0 || gap ? "확인 필요" : pay === 0 ? "회신 완료" : "일치";
  const reason = state !== "확인 필요" ? "" : amt === 0 ? "미청구" : "금액 상이";
  return { order: o, id: orderIdOf(o), sale, pay, amt, eff, margin: sale - eff, gap, diff: gap, note: rep?.note || "", edited: !!rep?.edited, state, reason };
}

export function summaryOf(lines) {
  return lines.reduce((a, l) => ({ count: a.count + 1, sale: a.sale + l.sale, pay: a.pay + l.eff, rule: a.rule + l.pay, margin: a.margin + l.margin, reply: a.reply + (l.amt || 0), replied: a.replied + (l.amt != null ? 1 : 0), diff: a.diff + (l.reason === "금액 상이" ? 1 : 0), wait: a.wait + (l.state === "회신 완료" ? 1 : 0), zero: a.zero + (l.reason === "미청구" ? 1 : 0), check: a.check + (l.state === "확인 필요" ? 1 : 0), done: a.done + (l.state === "확정" ? 1 : 0) }),
    { count: 0, sale: 0, pay: 0, rule: 0, margin: 0, reply: 0, replied: 0, diff: 0, wait: 0, zero: 0, check: 0, done: 0 });
}

// ── 엑셀 내보내기(업체에 보내는 양식 — 태진이 나연에 보내던 모양) ──
export const EXPORT_HEAD = (carrier) => ["순번", "상차일", "하차일", "상차지명", "하차지명", "하차지주소", "화물내용", "차량번호", "기사명", "전화번호", "배차상태", "청구운임", `${carrier}청구운임`, "비고", "오더ID"];
export function exportAoa(rows, { carrier, ym, title = "" }) {
  const m = String(ym || "").slice(5, 7);
  const head = EXPORT_HEAD(carrier);
  // ✏️ 2026-12-02 회신 · 수정한 금액이 있으면 그 금액(태진이 고친 뒤 다시 보낼 때) · 없으면 당사 산정(기사운임) · 비고도 같이
  // 📊 2026-12-04 확정한 줄은 확정 금액(화면 지급액과 같게)
  const payOf = (o) => { const c = confirmedOf(o, carrier, ym); if (c) return toInt(c.amt); const r = replyOf(o, carrier, ym); return r && toInt(r.amt) > 0 ? toInt(r.amt) : toInt(o.기사운임); };
  const noteOf = (o) => replyOf(o, carrier, ym)?.note || "";
  const body = rows.map((o, i) => [i + 1, o.상차일 || "", o.입고일 || o.하차일 || "", o.상차지명 || "", o.하차지명 || "", o.하차지주소 || "", o.화물내용 || "", o.차량번호 || "", o.이름 || "", o.전화번호 || "", o.배차상태 || "", toInt(o.청구운임), payOf(o), noteOf(o), orderIdOf(o)]);
  const tot = rows.reduce((a, o) => [a[0] + toInt(o.청구운임), a[1] + payOf(o)], [0, 0]);
  return [[`${title ? `${title} ` : ""}${carrier} ${m ? `${+m}월` : ""} 운송 내역`.trim()], head, ...body, ["", "", "", "", "", "", "", "", "", "", "합계", tot[0], tot[1], "", ""]];
}

// ── 회신 엑셀 읽기 ──
const DATE_RE = /(\d{2,4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})/;
export function ymdOf(v) {
  if (typeof v === "number" && v > 30000 && v < 80000) { const d = new Date(Math.round((v - 25569) * 86400e3)); return d.toISOString().slice(0, 10); } // 엑셀 날짜 숫자
  if (v instanceof Date && !isNaN(v)) return new Date(v.getTime() + 9 * 3600e3).toISOString().slice(0, 10);
  const m = cell(v).match(DATE_RE); if (!m) return "";
  const y = m[1].length === 2 ? 2000 + +m[1] : +m[1];
  return `${y}-${String(m[2]).padStart(2, "0")}-${String(m[3]).padStart(2, "0")}`;
}
// 제목줄 찾기 + 칸 위치 — 금액 칸 = 업체 이름이 든 '…청구운임/금액/운임' 칸 → 없으면 '청구운임' 오른쪽의 금액 칸(지급 · 회신 · 확정 · 매입)
export function replyColumns(aoa, carrier) {
  const rows = (aoa || []).map((r) => (r || []).map(cell));
  const ck = nk(carrier);
  for (let hi = 0; hi < Math.min(rows.length, 30); hi++) {
    const h = rows[hi].map(nk);
    const sale = h.findIndex((x) => x === "청구운임");
    if (sale < 0) continue;
    const find = (re) => h.findIndex((x) => re.test(x));
    let amt = ck ? h.findIndex((x, i) => i !== sale && x.includes(ck) && /운임|금액|청구|지급/.test(x)) : -1;
    if (amt < 0) amt = h.findIndex((x, i) => i > sale && /지급|회신|확정|매입|운송사|청구/.test(x) && x !== "청구운임");
    if (amt < 0) continue;
    const idOf = find(/^오더id$/);
    const note = h.findIndex((x, i) => i > amt && /^(비고|메모|참고)$/.test(x));
    return { hi, sale, amt, note: note >= 0 ? note : amt + 1, id: idOf, load: find(/^상차일/), drop: find(/^(하차일|입고일)/), place: find(/^하차지명?$/), plate: find(/^차량번호$/), name: find(/^(기사명|이름|기사)$/), label: rows[hi][amt] };
  }
  return null;
}
// 회신 줄 → 오더 맞추기: 오더ID → (상차일 · 하차지 · 차량번호 끝 4자리 · 기사) 순서로
export function matchReply(aoa, rows, carrier, rowOffset = 0) { // rowOffset = 시트 맨 위 빈 줄 수(엑셀 행 번호를 맞게 보여 주려고)
  const C = replyColumns(aoa, carrier);
  if (!C) return { error: "제목줄에서 '청구운임' 칸과 업체 금액 칸(예: " + (carrier || "업체") + "청구운임)을 찾지 못했어요." };
  const byId = new Map(rows.map((o) => [orderIdOf(o), o]));
  const used = new Set(); const out = []; const unmatched = [];
  const keyOf = (load, place, plate, name) => [load, nk(place), digits(plate).slice(-4), nk(name)];
  const raw = (aoa || []).slice(C.hi + 1);
  raw.forEach((r0, i) => {
    const r = r0 || [];
    const v = (c) => (c >= 0 ? r[c] : "");
    const place = cell(v(C.place)); const load = ymdOf(v(C.load));
    if (!place && !load && !cell(v(C.id))) return; // 합계 · 빈 줄
    if (/합계|소계|총계/.test(r.map(cell).join(""))) return;
    const amtRaw = v(C.amt); const amt = typeof amtRaw === "number" ? Math.round(amtRaw) : toInt(amtRaw);
    const note = cell(v(C.note)).replace(/^0$/, "");
    let o = null;
    const id = cell(v(C.id));
    if (id && byId.has(id) && !used.has(id)) o = byId.get(id);
    if (!o) {
      const [l, p, pl, nm] = keyOf(load, place, v(C.plate), v(C.name));
      const cand = rows.filter((x) => !used.has(orderIdOf(x)) && String(x.상차일 || "") === l && nk(x.하차지명) === p);
      o = cand.find((x) => pl && digits(x.차량번호).slice(-4) === pl) || cand.find((x) => nm && nk(x.이름) === nm) || (cand.length === 1 ? cand[0] : null);
    }
    if (!o) { unmatched.push({ row: rowOffset + C.hi + 2 + i, load, place, plate: cell(v(C.plate)), name: cell(v(C.name)), amt, note }); return; }
    used.add(orderIdOf(o));
    out.push({ id: orderIdOf(o), amt, note });
  });
  return { cols: C, matched: out, unmatched, missing: rows.filter((o) => !used.has(orderIdOf(o))).map(orderIdOf) };
}

// 🤝 2026-12-02 배차팀 → 경리 넘기기 — 오더의 운송사넘김 = { ym, carrier, at, by, replied, diff }
//  같은 달 · 같은 업체 오더 중 가장 최근 넘김 · 넘긴 뒤 회신이 다시 바뀌었는지
//  ↩️ 2026-12-04 요청 회수(태진) — 운송사넘김에 recalled · recalledAt · recalledBy 를 남긴다(수정 중 · 경리 할 일에서 빠짐)
//  · 표에서 바로 고친 금액(editedAt)도 '요청 후 회신 변경'에 센다
const replyTime = (r) => Math.max(Number(r?.at || 0), Number(r?.editedAt || 0));
export function handoffOf(rows, carrier, ym) {
  let last = null; let after = 0;
  (rows || []).forEach((o) => { const h = o?.운송사넘김; if (h && h.ym === ym && carrierKey(h.carrier) === carrierKey(carrier) && (!last || h.at > last.at)) last = h; });
  if (last) (rows || []).forEach((o) => { const r = replyOf(o, carrier, ym); if (r && replyTime(r) > Number(last.at || 0)) after += 1; });
  return last ? { ...last, changedAfter: after } : null;
}
// 회수 가능? — 요청 중이고 아직 정산 확정된 줄이 없을 때만
export function canRecall(rows, carrier, ym) {
  const h = handoffOf(rows, carrier, ym);
  if (!h || h.recalled) return { ok: false, why: "정산 요청 상태가 아닙니다." };
  const done = (rows || []).filter((o) => confirmedOf(o, carrier, ym)).length;
  return done ? { ok: false, why: `이미 정산 확정된 건이 ${done}건 있어 회수할 수 없습니다.\n정산 담당자에게 수정을 요청하십시오.`, done } : { ok: true };
}
// 정산관리 쪽 할 일 — 넘겨받았는데 아직 확정 안 한 (달 · 업체) 수
export function pendingHandoffs(orders) {
  const m = new Map();
  (orders || []).forEach((o) => {
    const h = o?.운송사넘김; if (!h || !h.ym || !h.carrier || h.recalled || isCancelled(o)) return;
    const k = `${h.ym}|${carrierKey(h.carrier)}`;
    const done = !!confirmedOf(o, h.carrier, h.ym);
    const e = m.get(k) || { ym: h.ym, carrier: h.carrier, open: 0 };
    if (!done && toInt(o.운송사회신?.amt) > 0) e.open += 1;
    m.set(k, e);
  });
  return [...m.values()].filter((e) => e.open > 0);
}
