// ======================= src/carrierDeskCore.js =======================
// 🤝 2026-12-04 정산관리 › 운송사정산(일반형) — 다른 운송사에 넘긴(재위탁) 오더의 매입 정산 계산(순수 함수 · node 테스트 scripts/carrierDesk.test.mjs)
//  흐름: A 화주(거래처) → 우리(B) → C 운송사(차를 구해 배차) → C가 우리에게 청구 → 우리가 A에게 청구
//   · 대상 오더 = 운송사가 정해진 오더 — 고정노선(구글시트 '운송업체' 칸 = 추가정보.운송업체) + 일반 배차(오더.운송업체)
//   · 우리 매출 = 청구운임(A에게) · 우리 매입 = 기사운임(C에게 줄 돈) · 마진 = 청구 − 매입
//   · C가 보낸 청구 금액은 운송사회신(태진형과 같은 칸) → [정산 확정] = 기사운임(매입)으로 저장 → [지급 처리] = 장부 기록
//   · 태진형(고정노선 맞춤 · src/CarrierSettlement.jsx)과 같은 오더 칸을 쓰므로 둘을 바꿔 켜도 기록이 그대로 이어진다
import { carrierOfOrder, carrierKey, toInt } from "../functions/carrierFareCore.mjs";
import { monthOf } from "../functions/arCore.mjs";
import { isCancelled, orderIdOf, lineOf, summaryOf, handoffOf, canRecall, replyLocked } from "./carrierSettleCore.js";

export { lineOf, summaryOf, orderIdOf, isCancelled, handoffOf, canRecall, replyLocked };

export const plateKey = (p) => String(p ?? "").replace(/[\s-]/g, "");
export const isRouteOrder = (o) => !!o?.배차표Id;
export const sourceOf = (o) => (isRouteOrder(o) ? "고정노선" : "일반배차");

// 📅 정산월 — "하차일"이면 도착한 날(하차일 → 입고일) 달, 아니면 청구월(마감월 → 상차일 달) · 태진형 "입고일"도 하차일로 본다
export const deskYmOf = (o, basis = "") => (basis === "하차일" || basis === "입고일"
  ? String(o?.하차일 || o?.입고일 || o?.상차일 || "").slice(0, 7)
  : monthOf(o));

// 정산 대상인지 — 취소 아님 · 운송사 있음
const inScope = (o) => o && !isCancelled(o) && !!carrierOfOrder(o);

// 그 달 · 그 운송사 오더(상차일 → 하차지 순) · src: "전체" | "고정노선" | "일반배차"
export function deskRows(orders, carrier, ym, basis = "", src = "전체") {
  const k = carrierKey(carrier);
  return (orders || []).filter((o) => inScope(o) && carrierKey(carrierOfOrder(o)) === k && (!ym || deskYmOf(o, basis) === ym) && (src === "전체" || sourceOf(o) === src))
    .sort((a, b) => String(a.상차일 || "").localeCompare(String(b.상차일 || "")) || String(a.상차시간 || "").localeCompare(String(b.상차시간 || "")) || String(a.하차지명 || "").localeCompare(String(b.하차지명 || ""), "ko"));
}

// 운송사 진행 단계 — 정산 대기 → 청구 대조 → 확인 필요 → 정산 확정 → 지급 완료
export function stageOf(sum, paid) {
  if (!sum.count) return "없음";
  if (paid >= sum.count) return "지급 완료";
  if (sum.done >= sum.count) return "정산 확정";
  if (sum.check) return "확인 필요";
  if (sum.replied) return "청구 대조";
  return "정산 대기";
}
export const STAGES = ["정산 대기", "청구 대조", "확인 필요", "정산 확정", "지급 완료"];

// 🛠 2026-12-04 지급 여부는 오더의 지급상태로 본다 — 운송사정산 [지급 처리]든 용차지급관리(고정노선 기사별 지급)든 이미 준 돈은 미지급 · 단계에서 빠진다
const paidOf = (o) => (o?.지급상태 || "") === "지급완료";

// 그 달 운송사 목록 + 업체별 합계 · 단계 — 금액 큰 순
export function deskCarriers(orders, ym, basisOf = () => "") {
  const m = new Map();
  (orders || []).forEach((o) => {
    if (!inScope(o)) return;
    const n = carrierOfOrder(o);
    if (ym && deskYmOf(o, basisOf(n)) !== ym) return;
    const k = carrierKey(n);
    const e = m.get(k) || { name: n, rows: [] };
    e.rows.push(o); m.set(k, e);
  });
  return [...m.values()].map(({ name, rows }) => {
    const lines = rows.map((o) => lineOf(o, name, ym));
    const sum = summaryOf(lines);
    const paid = rows.filter((o) => paidOf(o)).length;
    const open = lines.filter((l) => !paidOf(l.order));
    const unpaid = open.reduce((a, l) => a + l.eff, 0); // 아직 안 준 돈(업체 청구 반영)
    const noPay = lines.filter((l) => !l.pay && l.amt == null).length; // 우리 금액(기사운임)도 업체 청구도 없는 오더 — 정산 전에 채워야 함
    const route = rows.filter(isRouteOrder).length;
    const bill = billOf(rows, name, ym);
    return { name, count: rows.length, route, general: rows.length - route, sale: sum.sale, pay: sum.pay, margin: sum.margin, replied: sum.replied, check: sum.check, done: sum.done, paid, stage: stageOf(sum, paid), bill, unpaid, unpaidN: open.length, noPay, handoff: handoffOf(rows, name, ym) };
  }).sort((a, b) => b.pay - a.pay || b.count - a.count || a.name.localeCompare(b.name, "ko"));
}

// 전체 요약(상단 숫자)
export function deskTotals(list) {
  return (list || []).reduce((a, c) => ({ carriers: a.carriers + 1, count: a.count + c.count, sale: a.sale + c.sale, pay: a.pay + c.pay, margin: a.margin + c.margin, open: a.open + (c.stage === "지급 완료" ? 0 : 1), check: a.check + c.check, unpaid: a.unpaid + (c.unpaid || 0), unpaidN: a.unpaidN + (c.unpaidN || 0), noPay: a.noPay + (c.noPay || 0) }),
    { carriers: 0, count: 0, sale: 0, pay: 0, margin: 0, open: 0, check: 0, unpaid: 0, unpaidN: 0, noPay: 0 });
}

// 🧾 매입 세금계산서 수취 — 오더의 운송사계산서 = { ym, carrier, date, no, at, by } · 그 달 · 그 업체 오더 중 하나라도 있으면 수취
export function billOf(rows, carrier, ym) {
  let last = null;
  (rows || []).forEach((o) => { const b = o?.운송사계산서; if (b && b.ym === ym && carrierKey(b.carrier) === carrierKey(carrier) && (!last || Number(b.at || 0) > Number(last.at || 0))) last = b; });
  return last;
}

// 🧠 차량번호 → 운송사 이력(이전에 그 차를 어느 운송사로 넣었는지) — 많이 · 최근 쓴 순으로 하나
export function plateHistory(orders) {
  const m = new Map(); // plate -> Map(carrierKey -> { name, n, last })
  (orders || []).forEach((o) => {
    if (!o || isCancelled(o)) return;
    const n = carrierOfOrder(o); const p = plateKey(o.차량번호);
    if (!n || p.length < 4) return;
    const byC = m.get(p) || new Map(); const k = carrierKey(n);
    const e = byC.get(k) || { name: n, n: 0, last: "" };
    e.n += 1; const d = String(o.상차일 || ""); if (d > e.last) e.last = d;
    byC.set(k, e); m.set(p, byC);
  });
  const out = new Map();
  m.forEach((byC, p) => { const best = [...byC.values()].sort((a, b) => b.n - a.n || b.last.localeCompare(a.last))[0]; if (best) out.set(p, best); });
  return out;
}

// 🔎 운송사 지정 후보 — 그 달 · 운송사 없는 일반 배차 오더(배차 완료 · 아직 기사에게 지급 안 함) · 추천(이력) · 외부 차량 추정(우리 기사 목록에 없는 차)
//  ownPlates = 우리 기사(기사관리) 차량번호 Set(plateKey) — 비어 있으면 외부 추정은 하지 않는다
export function assignCandidates(orders, ym, { ownPlates = new Set(), history = null, basis = "" } = {}) {
  const hist = history || plateHistory(orders);
  return (orders || []).filter((o) => o && !isCancelled(o) && !isRouteOrder(o) && !carrierOfOrder(o) && (!ym || deskYmOf(o, basis) === ym) && (o.배차상태 || "") !== "미배차" && (o.지급상태 || "") !== "지급완료" && !o.지급명세서ID && plateKey(o.차량번호))
    .map((o) => {
      const p = plateKey(o.차량번호);
      const sug = hist.get(p) || null;
      const external = ownPlates.size ? !ownPlates.has(p) : false;
      return { order: o, id: orderIdOf(o), plate: o.차량번호 || "", suggest: sug ? sug.name : "", suggestN: sug ? sug.n : 0, external, score: (sug ? 2 : 0) + (external ? 1 : 0) };
    })
    .sort((a, b) => b.score - a.score || String(a.order.상차일 || "").localeCompare(String(b.order.상차일 || "")));
}

// 운송사 이름 정리 — 앞뒤 공백 · 겹친 공백 · (주) 표기 통일
export const cleanCarrierName = (s) => String(s ?? "").replace(/\s+/g, " ").trim().replace(/^\(주\)\s*|\s*\(주\)$/g, "").replace(/^주식회사\s*|\s*주식회사$/g, "").trim();

// 운송사 지정 · 해제 저장값(일반 배차 오더만 — 고정노선은 구글시트 '운송업체' 칸이 정한다)
export function assignPatch(o, carrier) {
  if (isRouteOrder(o)) return null;
  const name = cleanCarrierName(carrier);
  return { 운송업체: name, __system: true };
}

// 🧾 업체에 보내는 운송내역(엑셀) — 거래처 · 구간 · 차량 · 우리 지급액 · 운송사 청구 칸(비워 둠 → 업체가 적어 회신)
export const DESK_HEAD = (carrier) => ["순번", "상차일", "하차일", "구분", "상차지명", "하차지명", "화물내용", "차량번호", "기사명", "청구운임", `${carrier}청구운임`, "비고", "오더ID"];
export function deskExportAoa(rows, { carrier, ym }) {
  const m = String(ym || "").slice(5, 7);
  const rep = (o) => { const r = o?.운송사회신; return r && r.ym === ym && carrierKey(r.carrier) === carrierKey(carrier) ? r : null; };
  const payOf = (o) => { const r = rep(o); return r && toInt(r.amt) > 0 ? toInt(r.amt) : toInt(o.기사운임); };
  // 업체 회신 양식: '청구운임' 칸 = 우리가 업체에 줄 금액(업체 기준 매출) · '○○청구운임' = 업체가 적는 칸(미리 같은 금액)
  const body = rows.map((o, i) => [i + 1, o.상차일 || "", o.하차일 || o.입고일 || "", sourceOf(o), o.상차지명 || "", o.하차지명 || "", o.화물내용 || "", o.차량번호 || "", o.이름 || "", payOf(o), payOf(o), rep(o)?.note || "", orderIdOf(o)]);
  const tot = rows.reduce((a, o) => a + payOf(o), 0);
  return [[`${carrier} ${m ? `${+m}월` : ""} 운송 내역`.trim()], DESK_HEAD(carrier), ...body, ["", "", "", "", "", "", "", "", "합계", tot, tot, "", ""]];
}

// 📨 운송사에 보내는 정산 안내 문구 — 업체용 문체(CLAUDE.md: ~합니다 · 업무 용어)
export function carrierNotice({ carrier, ym, lines, company = "", basis = "" }) {
  const m = +String(ym || "").slice(5, 7);
  const n = (lines || []).length;
  const amt = (lines || []).reduce((a, l) => a + (l.eff || 0), 0);
  const vat = Math.round(amt * 0.1);
  const f = (v) => Number(v || 0).toLocaleString();
  const dates = (lines || []).map((l) => String(l.order?.상차일 || "")).filter(Boolean).sort();
  const range = dates.length ? `${dates[0].slice(5).replace("-", ".")} ~ ${dates[dates.length - 1].slice(5).replace("-", ".")}` : "";
  return [
    `[${company ? `${company} ` : ""}${m}월 운송 정산 안내]`,
    `${carrier} 담당자님께 ${m}월 운송 내역을 송부합니다.`,
    "",
    `· 정산 기준: ${basis === "하차일" || basis === "입고일" ? "하차일" : "상차일"} 기준 ${m}월분${range ? ` (${range})` : ""}`,
    `· 운송 건수: ${n}건`,
    `· 공급가액: ${f(amt)}원`,
    `· 부가세: ${f(vat)}원`,
    `· 합계: ${f(amt + vat)}원`,
    "",
    `첨부한 운송내역의 ‘${carrier}청구운임’ 칸에 청구 금액을 기재하여 회신하여 주십시오. 오더ID 칸은 수정하지 않아야 대조가 정확합니다.`,
    "금액 확정 후 세금계산서를 발행하여 주시면 지급 처리하겠습니다.",
  ].join("\n");
}
