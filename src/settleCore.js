// ======================= src/settleCore.js =======================
// 🧭 2026-11-14 정산 홈 계산(순수 함수) — 화면은 src/SettleHome.jsx · 테스트 scripts/settleHome.test.mjs
//  명세서 단계 순서는 src/SettleDesk.jsx STMT_STAGES 와 같다(미작성 → 작성 → 발송 → 확인 → 계산서요청 → 계산서발행 → 마감)
import { paidOut, orderProfit } from "./forkliftCore.js";
import { isSalesOrder, fixedSalesRows } from "../functions/salesRule.mjs"; // 📏 2026-11-27 정산 홈 매출도 한 규칙(배차완료 + 고정거래처) // ⭐ 2026-11-17 회사가 따로 지급(지게차·외부 특수운임) — functions/profitCore.mjs
const STAGE_ORDER = ["미작성", "작성", "발송", "확인", "계산서요청", "계산서발행", "마감"];
export const stageIdx = (k) => Math.max(0, STAGE_ORDER.indexOf(k));
export const n = (v) => Number(String(v ?? "").replace(/[^\d.-]/g, "")) || 0;
export const won = (v) => Math.round(v || 0).toLocaleString("ko-KR");
export const short = (v) => { const a = Math.abs(v || 0); return a >= 1e8 ? `${(v / 1e8).toFixed(1)}억` : a >= 1e4 ? `${Math.round(v / 1e4).toLocaleString("ko-KR")}만` : won(v); };
// 🗓 2026-11-25 청구월(마감월 → 없으면 상차일 달) 정의는 functions/arCore.mjs 한 곳 — 미수금 · 은행 입금 매칭(서버) · 거래명세서 · 회계가 같은 식
import { monthOf, statementRowsOf, stmtIncludePrepaidOf, isSettledIn } from "../functions/arCore.mjs";
// 🛠 2026-11-27 받은 오더 = 입금 확인 [입금완료] 또는 그 청구월 정산완료(미수금관리 [정산완료] · 은행 자동 매칭 · 회계 [입금 처리])
const paidOrder = (o, ym) => o?.입금상태 === "입금완료" || isSettledIn(o, ym || monthOf(o));
export { monthOf };
export const kstYm = (off = 0) => { const d = new Date(Date.now() + 9 * 3600e3); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + off); return d.toISOString().slice(0, 7); };
const kstToday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const daysBetween = (a, b) => Math.round((new Date(`${b}T00:00:00Z`) - new Date(`${a}T00:00:00Z`)) / 86400000);
const isCancel = (o) => o?.배차상태 === "배차취소" || ["취소", "배차취소", "오더취소", "취소됨"].includes(o?.상태);

// 거래처 × 월 명세서 단계 찾기(arDesk stmts 의 키 = "사업자|거래처|YYYYMM")
export function stageFinder(stmts) {
  const m = new Map();
  (stmts ? [...stmts.values()] : []).forEach((d) => { const k = `${d.client}|${String(d.yyyymm || "").replace("-", "")}`; const cur = m.get(k); if (!cur || stageIdx(d.stage) > stageIdx(cur)) m.set(k, d.stage || "미작성"); });
  return (client, ym) => m.get(`${client}|${String(ym).replace("-", "")}`) || "미작성";
}

// ── 계산(순수 함수) ──────────────────────────────────────────────
//  orders: 오더 목록 · ym: "YYYY-MM" · stageOf(client, ym) → 명세서 단계 · today: "YYYY-MM-DD"
//  🔗 2026-11-25 opts.fleetPlates: 지입·직영·임대 차량번호(Set) — ⑤ 기사 지급은 용차지급관리 목록과 같은 오더만 센다(배차완료 · 지입차 제외)
//   지입차 운임은 지입차관리 › 일괄 지급명세서로 따로 주고 [지급완료]를 누르지 않아서, 예전엔 정산 홈 "기사 지급"이 끝까지 0이 되지 않았다
export const plateKeyOf = (v) => String(v ?? "").toUpperCase().replace(/\s+/g, "").replace(/[-.]/g, "");
export function fleetPlateSet(drivers, isFleet) {
  const set = new Set();
  (drivers || []).forEach((d) => { if (!isFleet(d?.등급)) return; const p = plateKeyOf(d?.차량번호 || d?.carNo); if (p && p !== "-") set.add(p); });
  return set;
}
//  📏 2026-11-27 opts.fixedRows: 고정거래처 매출(fixedClients) — 위 표의 매출 · 매입 · 매출이익은 운송 HOME · 경리 HOME · 매출관리와 같은 규칙
//   (배차완료 오더 + 고정거래처 · 청구월). 시뮬레이션에서 정산 홈만 배차중(운행 전) 오더까지 매출로 잡아 552만 vs 441만이었다.
//   진행 중(배차중 · 미배차) 오더 청구액은 pendingSale 로 따로 알려 준다. 거래처별 정산 목록(clients)은 예전처럼 청구할 오더 전부.
//  🧾 2026-12-03 opts.stmtOf(거래처, 청구월 → 명세서 문서) 를 주면 거래처별 건수 · 금액을 거래처정산 명세서와 같은 규칙으로 센다
//   (배차완료 · 선불·착불 포함 여부(명세서마다 · 없으면 회사 기본 prepaidDefault) · 명세서에서 뺀 오더 제외).
//   예전엔 배차중 오더와 선불 · 착불까지 다 세어 정산 홈 28건 ↔ 명세서 25건처럼 달랐다. 진행 중 오더는 pendingSale · ① 오더 확정에서 따로 보여 준다.
export function summarizeSettle(orders, ym, stageOf = () => "미작성", today = kstToday(), { fleetPlates = null, fixedRows = null, stmtOf = null, prepaidDefault = false } = {}) {
  const rows = (orders || []).filter((o) => !isCancel(o) && o?.source !== "transport_transmit");
  const mine = rows.filter((o) => monthOf(o) === ym);
  const billable = mine.filter((o) => n(o.청구운임) !== 0 && String(o.거래처명 || "").trim()); // 🧾 2026-12-02 패널티로 마이너스가 된 오더 포함
  // 거래처별
  const byClient = new Map();
  const addRow = (o) => { const c = String(o.거래처명).trim(); const x = byClient.get(c) || { client: c, count: 0, sale: 0, paid: 0 }; x.count += 1; x.sale += n(o.청구운임); if (paidOrder(o, ym)) x.paid += n(o.청구운임); byClient.set(c, x); };
  if (typeof stmtOf === "function") {
    const byC = new Map(); billable.forEach((o) => { const c = String(o.거래처명).trim(); if (!byC.has(c)) byC.set(c, []); byC.get(c).push(o); });
    byC.forEach((list, c) => stmtRowsNow(list, c, ym, stmtOf(c, ym), prepaidDefault).forEach(addRow));
  } else billable.forEach(addRow);
  const clients = [...byClient.values()].map((x) => ({ ...x, stage: stageOf(x.client, ym) })).sort((a, b) => b.sale - a.sale);
  const idx = (c) => stageIdx(c.stage);
  const total = clients.length;
  const sumOf = (list) => list.reduce((a, c) => a + c.sale, 0);
  // ① 오더 확정 — 이 달 오더 중 운임이 비었거나 아직 배차가 안 된 것
  const noFare = mine.filter((o) => n(o.청구운임) <= 0 && !/유류|지원/.test(String(o.화물내용 || "")) && o.지급방식 !== "착불");
  const unassigned = mine.filter((o) => o.배차상태 === "배차중");
  // ② 명세서 발송 전 ③ 계산서 발행 전 ⑥ 마감 전
  const needSend = clients.filter((c) => idx(c) < 1); // 🧾 2026-11-16 발송은 순서에서 뺐다 — 명세서 작성 여부로 본다
  const needTax = clients.filter((c) => idx(c) < 5);
  const needClose = clients.filter((c) => idx(c) < 6);
  // ④ 입금 — 마감한 거래처는 받은 것으로 본다(입금 확인을 안 쓰는 회사)
  const unpaidOf = (c) => (idx(c) >= 6 ? 0 : Math.max(0, c.sale - c.paid));
  const unpaidClients = clients.filter((c) => unpaidOf(c) > 0);
  // ⑤ 기사 지급
  const withDrv = mine.filter((o) => n(o.기사운임) > 0);
  const payable = withDrv.filter((o) => o.배차상태 === "배차완료" && !(fleetPlates && fleetPlates.has(plateKeyOf(o.차량번호))));
  const unpaidDrv = payable.filter((o) => (o.지급상태 || "지급중") !== "지급완료");
  const steps = [
    { key: "orders", label: "오더 확정", go: "거래처정산", total: mine.length, left: new Set([...noFare, ...unassigned].map((o) => o._id || o.id || o)).size, unit: "건", hint: `운임 미입력 ${noFare.length} · 미배차 ${unassigned.length}`, amount: 0 },
    { key: "send", label: "명세서 작성", go: "거래처정산", total, left: needSend.length, unit: "곳", hint: "미작성", amount: sumOf(needSend) },
    { key: "tax", label: "계산서 발행", go: "거래처정산", total, left: needTax.length, unit: "곳", hint: "미발행", amount: sumOf(needTax) },
    { key: "deposit", label: "입금 확인", go: "입금확인", total, left: unpaidClients.length, unit: "곳", hint: "미입금", amount: unpaidClients.reduce((a, c) => a + unpaidOf(c), 0) },
    { key: "payout", label: "기사 지급", go: "지급관리", total: payable.length, left: unpaidDrv.length, unit: "건", hint: "미지급", amount: unpaidDrv.reduce((a, o) => a + n(o.기사운임), 0) },
    { key: "close", label: "정산 완료", go: "거래처정산", total, left: needClose.length, unit: "곳", hint: "미마감", amount: sumOf(needClose) },
  ];
  // ⭐ 2026-11-17 매입 = 기사운임 + 회사가 따로 지급(지게차·외부 특수운임) → 매출이익 = 청구 − 기사 − 지게차 등(배차표 수수료와 같은 식)
  const salesMine = [...mine.filter(isSalesOrder), ...fixedSalesRows(fixedRows).filter((r) => monthOf(r) === ym)];
  const drv = salesMine.reduce((a, o) => a + n(o.기사운임), 0), paid = salesMine.reduce((a, o) => a + paidOut(o), 0);
  const sale = salesMine.reduce((a, o) => a + n(o.청구운임), 0);
  const profitAll = salesMine.reduce((a, o) => a + orderProfit(o), 0), buy = sale - profitAll;
  const pendingSale = billable.filter((o) => !isSalesOrder(o)).reduce((a, o) => a + n(o.청구운임), 0);
  // 미수 경과(전체 기간) — 입금 안 됐고 그 달을 마감하지 않은 청구
  const aging = new Map();
  rows.forEach((o) => {
    const c = String(o.거래처명 || "").trim(); const s = n(o.청구운임); const d0 = String(o.상차일 || ""); const bym = monthOf(o);
    const d = d0 && bym && d0.slice(0, 7) < bym ? `${bym}-01` : d0; // 🗓 이월 오더(상차일이 청구월보다 앞)는 청구월 1일부터 센다(functions/arCore.mjs 와 같게)
    if (!c || s <= 0 || !d || paidOrder(o, bym) || stageIdx(stageOf(c, monthOf(o))) >= 6) return;
    const age = daysBetween(d, today); if (age < 0) return;
    const x = aging.get(c) || { client: c, d30: 0, d60: 0, d90: 0, over: 0, total: 0 };
    if (age <= 30) x.d30 += s; else if (age <= 60) x.d60 += s; else if (age <= 90) x.d90 += s; else x.over += s;
    x.total += s; aging.set(c, x);
  });
  return { ym, steps, clients, sale, buy, drv, paid, profit: sale - buy, pendingSale, aging: [...aging.values()].sort((a, b) => (b.over + b.d90) - (a.over + a.d90) || b.total - a.total) };
}
// 거래처 원장 — 달마다 청구 · 입금 · 잔액(오래된 달부터 잔액을 쌓는다)
export function clientLedger(orders, client, stageOf = () => "미작성") {
  const m = new Map();
  (orders || []).forEach((o) => { if (isCancel(o) || o?.source === "transport_transmit" || String(o.거래처명 || "").trim() !== client || n(o.청구운임) <= 0) return; const ym = monthOf(o); if (!ym) return; const x = m.get(ym) || { ym, count: 0, sale: 0, paid: 0 }; x.count += 1; x.sale += n(o.청구운임); if (paidOrder(o, ym)) x.paid += n(o.청구운임); m.set(ym, x); });
  let bal = 0;
  return [...m.values()].sort((a, b) => a.ym.localeCompare(b.ym)).map((x) => { const stage = stageOf(client, x.ym); const paid = stageIdx(stage) >= 6 ? x.sale : x.paid; bal += x.sale - paid; return { ...x, paid, stage, balance: bal }; });
}


// ── 🧾 2026-11-17 청구 현황판 — 미청구 · 청구완료 · 입금완료(지급완료)를 화주사(명세서 단위) + 개별오더(OUT 콜) 한 번에 ──────────
//  받을 돈(mode "ar"):
//   · 화주사 = 거래처 × 정산월 한 줄(OUT 콜이 아닌 오더). 명세서 단계(viewStage) 마감 또는 다 입금 → 입금완료 / 계산서발행 → 청구완료 / 그 외 → 미청구
//   · 개별오더 = OUT 콜(외부 콜을 잡은 오더) 한 건씩. 입금상태 입금완료 → 입금완료 / 계산서일 있음 → 청구완료 / 그 외 → 미청구
//  줄 돈(mode "ap"): 기사운임이 있는 오더 한 건씩. 지급완료 → 지급완료 / 계산서일(기사 계산서 받음) → 청구받음 / 그 외 → 미청구
//  stageOf(client, ym) → "미작성" | "작성" | "계산서발행" | "마감" (화면 단계)
export const BILL_STATUS = { unbilled: "미청구", billed: "청구완료", paid: "입금완료" };
export const PAY_STATUS = { unbilled: "계산서 전", billed: "계산서 받음", paid: "지급완료" };
const outCall = (o) => o?.콜구분 === "OUT" || o?.콜구분 === "잡은콜";
const inRange = (ym, from, to) => !!ym && (!from || ym >= from) && (!to || ym <= to);
export function billingBoard(orders, { from = "", to = "", mode = "ar", stageOf = () => "미작성" } = {}) {
  const rows = (orders || []).filter((o) => !isCancel(o) && o?.source !== "transport_transmit" && inRange(monthOf(o), from, to));
  const items = [];
  if (mode === "ap") {
    rows.forEach((o) => {
      const amt = n(o.기사운임); if (amt <= 0) return;
      const status = o.지급상태 === "지급완료" ? "paid" : o.계산서일 ? "billed" : "unbilled";
      items.push({ kind: "order", key: `ap:${o._id || o.id}`, order: o, client: String(o.기사명 || o.차량번호 || "기사 미정").trim(), sub: String(o.거래처명 || "").trim(), ym: monthOf(o), date: String(o.상차일 || ""), count: 1, amount: amt, vat: Math.round(amt * 1.1), paid: status === "paid" ? amt : 0, status, note: status === "paid" ? String(o.지급일 || "") : o.계산서일 ? `계산서 ${o.계산서일}` : "" });
    });
  } else {
    const groups = new Map();
    rows.forEach((o) => {
      const c = String(o.거래처명 || "").trim(); const amt = n(o.청구운임); if (!c || amt <= 0) return;
      if (outCall(o)) {
        const status = o.입금상태 === "입금완료" ? "paid" : o.계산서일 ? "billed" : "unbilled";
        items.push({ kind: "order", key: `o:${o._id || o.id}`, order: o, client: c, ym: monthOf(o), date: String(o.상차일 || ""), count: 1, amount: amt, vat: Math.round(amt * 1.1), paid: status === "paid" ? amt : 0, status, note: status === "paid" ? String(o.입금일 || "") : o.계산서일 ? `계산서 ${o.계산서일}` : "" });
        return;
      }
      const ym = monthOf(o); const k = `${c}|${ym}`;
      const g = groups.get(k) || { kind: "client", key: `c:${k}`, client: c, ym, date: "", count: 0, amount: 0, paid: 0, orders: [] };
      g.count += 1; g.amount += amt; if (o.입금상태 === "입금완료") g.paid += amt; g.orders.push(o); groups.set(k, g);
    });
    groups.forEach((g) => {
      const st = stageOf(g.client, g.ym);
      const status = st === "마감" || (g.amount > 0 && g.paid >= g.amount) ? "paid" : st === "계산서발행" ? "billed" : "unbilled";
      items.push({ ...g, vat: Math.round(g.amount * 1.1), stage: st, status, note: status === "billed" && g.paid > 0 ? `부분입금 ${won(g.paid)}` : st === "작성" ? "명세서 작성" : "" });
    });
  }
  const order = { unbilled: 0, billed: 1, paid: 2 };
  items.sort((a, b) => order[a.status] - order[b.status] || a.ym.localeCompare(b.ym) || b.amount - a.amount);
  const sum = (st) => { const l = items.filter((x) => x.status === st); return { count: l.length, orders: l.reduce((a, x) => a + x.count, 0), amount: l.reduce((a, x) => a + x.amount, 0), vat: l.reduce((a, x) => a + x.vat, 0) }; };
  return { items, totals: { unbilled: sum("unbilled"), billed: sum("billed"), paid: sum("paid") } };
}


// ── ⚠ 2026-11-25 명세서 작성 뒤 금액이 바뀌었는지 ──────────────────────────────
//  명세서 문서(arDesk stmt)는 작성할 때 공급가(supply) · 건수(count) · 뺀 오더(excludedIds) · 선불·착불 포함(includePrepaid)을 남긴다.
//  지금 오더로 같은 식(배차완료 · 청구운임 > 0 · 그 거래처 · 청구월 = monthOf · 뺀 오더 빼기 · 선불·착불 규칙)을 다시 더해 다르면 알려 준다.
//  저장은 막지 않는다 — 명세서 · 정산 홈 · 청구 현황판에 배지만. 문구 예) "명세서 작성 뒤 금액이 바뀌었어요: 작성 1,200,000 → 지금 1,250,000"
export function stmtRowsNow(orders, client, ym, doc, prepaidDefault = false) {
  const ex = new Set(doc?.excludedIds || []);
  const rows = (orders || []).filter((o) => !isCancel(o) && o?.source !== "transport_transmit" && (o.배차상태 || "") === "배차완료" && n(o.청구운임) !== 0 && String(o.거래처명 || "").trim() === client && monthOf(o) === ym); // 🧾 마이너스(패널티) 오더 포함
  return statementRowsOf(rows, stmtIncludePrepaidOf(doc, prepaidDefault)).rows.filter((o) => !ex.has(o._id));
}
// doc: 명세서 문서 · now: { supply, count } 또는 오더 목록(rows) — 결과 null(같음 · 작성 전) | { was, now, diff, countWas, countNow, stage, issued }
export function stmtDrift(doc, now) {
  if (!doc || stageIdx(doc.stage) < 1 || typeof doc.supply !== "number") return null;
  const cur = Array.isArray(now) ? { supply: now.reduce((a, o) => a + n(o.청구운임), 0), count: now.length } : (now || { supply: 0, count: 0 });
  const countWas = typeof doc.count === "number" ? doc.count : null;
  if (Math.round(cur.supply) === Math.round(doc.supply) && (countWas == null || countWas === cur.count)) return null;
  return { was: doc.supply, now: cur.supply, diff: cur.supply - doc.supply, countWas, countNow: cur.count, stage: doc.stage, issued: stageIdx(doc.stage) >= 5 };
}
export const stmtDriftText = (d) => (!d ? "" : d.was === d.now
  ? `명세서 작성 뒤 건수가 바뀌었어요: 작성 ${d.countWas}건 → 지금 ${d.countNow}건`
  : `명세서 작성 뒤 금액이 바뀌었어요: 작성 ${won(d.was)} → 지금 ${won(d.now)}`);
export const stmtDriftHint = (d) => (!d ? "" : d.issued ? "세금계산서를 이미 발행했어요. 명세서를 다시 확인하고 필요하면 수정 계산서를 발행해 주세요." : "명세서를 열어 다시 확인하고 [명세서 작성]을 한 번 더 누르면 지금 금액으로 맞춰져요.");
// 거래처 × 청구월 명세서 문서 찾기(사업자 여러 개면 단계가 가장 앞선 것 · 구분별 명세서는 빼고)
export function stmtDocFinder(stmts) {
  const m = new Map();
  (stmts ? [...stmts.values()] : []).forEach((d) => { if (!d || d.sub) return; const k = `${d.client}|${String(d.yyyymm || "").replace("-", "")}`; const cur = m.get(k); if (!cur || stageIdx(d.stage) > stageIdx(cur.stage)) m.set(k, d); });
  return (client, ym) => m.get(`${client}|${String(ym).replace("-", "")}`) || null;
}
