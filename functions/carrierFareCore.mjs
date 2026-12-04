// ======================= functions/carrierFareCore.mjs =======================
// 💸 2026-11-09 운송업체별 수수료율 → 기사운임 자동 계산 (서버 routeBoardSync.js · 화면 FixedRouteStatus.jsx 공용, 순수 함수)
//  · 설정: routeCarrierSettings/{회사}.carriers[] = { name, on, rate, fixed? }   rate = 수수료율(%) 0~100, 소수 4자리 · 없으면 자동 계산 안 함
//    🚚 2026-12-02 태진 · 나연 — 소수 4자리(2.1053% = 청구 × 18.6/19) · fixed = 정액 예외 [{ sale, pay }](청구운임이 sale 이면 기사운임 pay)
//    (켜기/끄기와 상관없이 업체마다 따로 정한다)
//  · 규칙: 고정노선 오더(배차표Id)에서 운송업체 수수료율이 있고 청구운임이 있으면
//      기사운임 = 청구운임 × (1 − 수수료율 ÷ 100) (원 단위 반올림) · 수수료 = 청구운임 − 기사운임
//    - 기사운임이 비어 있을 때만 채운다 → 채운 오더에는 기사운임자동: true 표시
//    - 기사운임자동인 오더는 청구운임·운송업체·수수료율이 바뀌면 다시 계산한다
//    - 사람이 넣은 기사운임(자동 표시 없음 · 시트에서 들어온 값 포함)은 절대 덮어쓰지 않는다
//  ⚠ 이 파일은 node 테스트(scripts/carrierFare.test.mjs)와 서버도 읽으므로 다른 파일을 가져오지 않는다.

const CARRIER_KEY_RE = /운송업체|운송사/;
export const toInt = (v) => parseInt(String(v ?? "").replace(/[^\d-]/g, ""), 10) || 0;
export const carrierKey = (s) => String(s ?? "").replace(/\s+/g, "").toLowerCase();

// 오더의 운송업체(시트 "운송업체" 칸 = 추가정보[...]) — src/routeCarriers.js carrierOf 와 같은 기준
export function carrierOfOrder(o) {
  const ex = o?.추가정보;
  if (ex && typeof ex === "object") {
    const direct = String(ex.운송업체 ?? "").trim();
    if (direct) return direct;
    for (const k of Object.keys(ex)) {
      if (CARRIER_KEY_RE.test(k)) { const v = String(ex[k] ?? "").trim(); if (v) return v; }
    }
  }
  return String(o?.운송업체 ?? "").trim();
}

// 수수료율 입력값 정리 — 0~100, 소수 4자리(🚚 2026-12-02 예전 1자리) · 비었거나 잘못된 값은 null(= 자동 계산 안 함)
export function cleanRate(v) {
  if (v === "" || v == null) return null;
  const s = String(v).replace(/[^\d.]/g, "");
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  return Math.min(100, Math.max(0, Math.round(n * 10000) / 10000));
}
// 🚚 2026-12-02 정액 예외 정리 — [{ sale, pay }] (청구운임 sale 원 → 지급 pay 원) · 잘못된 줄 · 같은 sale 두 번은 뺀다
export function cleanFixed(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).map((x) => ({ sale: toInt(x?.sale), pay: toInt(x?.pay) }))
    .filter((x) => x.sale > 0 && x.pay > 0 && !seen.has(x.sale) && seen.add(x.sale)).sort((a, b) => a.sale - b.sale);
}
// 🚚 2026-12-02 지급 방식 — payMode "업체" = 업체에 한 번에 지급(정산관리 › 운송사정산) · 그 업체 오더는 용차지급관리(기사별 지급)에서 뺀다
export const cleanPayMode = (v) => (v === "업체" ? "업체" : "");
// 📅 2026-12-02 운송사정산 달 기준 — ymBasis "입고일"이면 입고일(도착한 날) 달로 묶는다(태진 · 나연: 인수증 = 입고일). 비면 상차일(마감월) 기준
export const cleanYmBasis = (v) => (v === "입고일" ? "입고일" : "");
export function bulkPayKeysOf(setting) {
  return new Set((Array.isArray(setting?.carriers) ? setting.carriers : []).filter((c) => cleanPayMode(c?.payMode) === "업체").map((c) => carrierKey(c?.name)).filter(Boolean));
}
// 이 오더가 업체 일괄 지급 대상인지(고정노선 오더 · 운송업체 칸이 그 업체)
//  🤝 2026-12-04 일반 배차 오더에 운송사(오더.운송업체)를 지정했으면 그 운송사에 한 번에 지급(정산관리 › 운송사정산 일반형) → 기사별 지급에서 뺀다
export const isBulkPaidOrder = (o, keys) => !!(o && (o.배차표Id ? (keys && keys.size && keys.has(carrierKey(carrierOfOrder(o)))) : String(o.운송업체 ?? "").trim()));
// 🚚 2026-12-02 운송사정산 [확정] 저장 — 매입(기사운임 · 수수료)만 바꾸고 운송사확정을 남기는 저장이면 거래처 최종마감과 상관없이 저장한다
//  (청구운임 · 날짜 · 거래처처럼 명세서에 들어가는 칸이 하나라도 있으면 예외 아님)
const BUY_KEYS = new Set(["기사운임", "기사운임자동", "수수료", "운송사확정", "운송사회신", "운송사지급"]);
export const isBuyConfirmPatch = (p) => !!(p && p.운송사확정 && Object.keys(p).every((k) => k.startsWith("__") || BUY_KEYS.has(k)));
// 업체의 정액 예외 목록
export function fixedOf(setting, name) {
  const k = carrierKey(name); if (!k) return [];
  const c = (Array.isArray(setting?.carriers) ? setting.carriers : []).find((x) => carrierKey(x?.name) === k);
  return cleanFixed(c?.fixed);
}

// 설정 → 업체 열쇠 → 수수료율 Map
export function rateMapOf(setting) {
  const m = new Map();
  (Array.isArray(setting?.carriers) ? setting.carriers : []).forEach((c) => {
    const k = carrierKey(c?.name); const r = cleanRate(c?.rate);
    if (k && r != null) m.set(k, r);
  });
  return m;
}
export const rateFor = (setting, name, map = null) => {
  const k = carrierKey(name); if (!k) return null;
  const m = map || rateMapOf(setting);
  return m.has(k) ? m.get(k) : null;
};

import { orderProfit } from "./profitCore.mjs"; // ⭐ 2026-11-17 수수료 = 청구 − 기사 − 회사가 따로 지급(지게차·외부 특수운임)

export const autoDriverFare = (sale, rate, fixed = []) => {
  const hit = (fixed || []).find((x) => toInt(x.sale) === toInt(sale)); // 🚚 정액 예외가 먼저
  return hit ? toInt(hit.pay) : Math.round(toInt(sale) * (1 - Number(rate) / 100));
};

// 🛠 2026-12-04 정산이 시작된 오더(운송사 확정 · 지급 · 정산 요청 · 입금 · 계산서 · 마감월 지정) — 서버 시트 맞춤(routeBoardSync settledOf)과
//  배차표 화면(RouteBoard 저장 때 지우기)이 같은 기준을 쓴다
export const settleStartedOf = (o) => !!(o && (o.운송사확정 || o.운송사지급 || o.운송사넘김 || String(o.지급상태 || "") === "지급완료" || o.지급일 || o.지급명세서ID
  || o.입금상태 === "입금완료" || o.입금일 || o.계산서일 || o.계산서일자 || o.정산완료 || o.마감월
  || o.정산상태 === "정산완료" || (o.정산상태 && typeof o.정산상태 === "object" && Object.values(o.정산상태).includes("정산완료"))));

// 오더(바뀐 값을 합친 모습)에 수수료율 자동 계산을 적용한 변경분 — 바꿀 것이 없으면 null
//  o: { 배차표Id, 청구운임, 기사운임, 기사운임자동, 추가정보 … }
export function carrierFarePatch(o, setting, map = null) {
  if (!o || !o.배차표Id) return null; // 일반 오더는 그대로
  const auto = o.기사운임자동 === true;
  const drv = toInt(o.기사운임);
  if (drv && !auto) return null; // 사람이 넣은 기사운임은 지킨다
  if (!drv && o.기사운임비움) return null; // 🛠 2026-12-04 사람이 일부러 지운 기사운임은 다시 채우지 않는다
  // 🛠 2026-12-04 정밀점검 — 지급을 마쳤거나 운송사정산에서 확정한 오더의 기사운임은 자동으로 다시 계산하지 않는다
  //  (예전: 기사별 지급 업체 오더를 지급완료한 뒤 시트 청구운임이 바뀌면 475,000 → 494,000 으로 말없이 바뀌고 지급한 금액 기록도 없었다)
  if (drv && (String(o.지급상태 || "") === "지급완료" || o.운송사확정 || o.운송사지급 || o.지급명세서ID)) return null;
  const rate = rateFor(setting, carrierOfOrder(o), map);
  const sale = toInt(o.청구운임);
  if (rate == null || !sale) {
    // 수수료율을 지웠거나 청구운임이 없어졌으면 자동으로 넣었던 기사운임만 비운다
    if (auto && drv) return { 기사운임: "", 수수료: sale ? String(orderProfit({ ...o, 기사운임: 0 })) : "", 기사운임자동: false };
    return null;
  }
  const next = autoDriverFare(sale, rate, fixedOf(setting, carrierOfOrder(o)));
  const fee = String(orderProfit({ ...o, 기사운임: next })); // ⭐ 2026-11-17 지게차·특수운임 없으면 청구 − 기사 그대로
  if (auto && drv === next && String(o.수수료 ?? "") === fee) return null;
  return { 기사운임: String(next), 수수료: fee, 기사운임자동: true };
}

// 화면·서버에서 바뀐 값(patch)을 오더에 합쳐 본 모습 — "추가정보.이름" 형태의 점 표기도 합친다
export function mergedOrder(o, patch = {}) {
  const out = { ...(o || {}) };
  const ex = { ...((o && o.추가정보) || {}) };
  let exTouched = false;
  Object.entries(patch || {}).forEach(([k, v]) => {
    if (k.startsWith("추가정보.")) { ex[k.slice(5)] = v; exTouched = true; }
    else if (k === "추가정보" && v && typeof v === "object") { Object.assign(ex, v); exTouched = true; }
    else out[k] = v;
  });
  if (exTouched || o?.추가정보) out.추가정보 = ex;
  return out;
}

// 수수료율을 바꾼 뒤 다시 계산할 오더 — [{ order, patch }]
export function recalcTargets(rows, setting) {
  const map = rateMapOf(setting);
  const out = [];
  (rows || []).forEach((o) => { const p = carrierFarePatch(o, setting, map); if (p) out.push({ order: o, patch: p }); });
  return out;
}

// 🛠 2026-12-04 금액을 일부러 지운 고정노선 오더 표시(청구운임비움 · 기사운임비움) — 서버 시트 맞춤 · 단가표 · 수수료율이 빈 칸을 다시 채우지 않게
//  (태진: 10월에 정산 끝난 오더 금액을 배차현황에서 지웠는데 정산 요청 뒤 되살아남)
//  · 배차현황 등(patchDispatch): 값이 있던 칸을 비우면 true, 금액을 넣으면 false
//  · 고정노선현황(resume): 빈 칸 = "자동으로 다시" 라는 뜻이라 표시를 지운다(예전 동작 그대로)
export function fareClearFlags(prev, patch, { resume = false } = {}) {
  if (!prev?.배차표Id || !patch) return {};
  const out = {};
  for (const [f, flag] of [["청구운임", "청구운임비움"], ["기사운임", "기사운임비움"]]) {
    if (!(f in patch)) continue;
    const now = toInt(patch[f]);
    if (resume || now) { if (prev[flag]) out[flag] = false; }
    else if (toInt(prev[f])) { out[flag] = true; if (f === "기사운임") out.기사운임자동 = false; }
  }
  return out;
}
