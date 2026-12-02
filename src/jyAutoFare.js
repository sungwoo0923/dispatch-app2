// ======================= src/jyAutoFare.js =======================
// 💰 2026-12-02 JY로지스틱스 오더등록 운임 자동 입력 — PC(src/dispatch/DispatchManagement.jsx) · 모바일(src/mobile/MobileApp.jsx MobileOrderForm)이 같이 쓴다
//  ① 만세보령 = 지역 × 수량 단가표 + 비고 · 경유 · 계근비(src/manseRateCore.js)
//  ② 그 밖 = 지난 오더에서 가장 많이 나간 금액(src/jyFareLearn.js) → 없는 칸만 다목적지 단가표(src/fareQuoteCore.js findRate)
//  → null | { sale, buy, label, jy?(지난 오더 결과) }
//  ⚠ 화면 · firebase 없음
import { findRate } from "./fareQuoteCore.js";
import { isManse, quoteManse } from "./manseRateCore.js";
import { lookupJyFare } from "./jyFareLearn.js";

// form: 오더 폼(PC 차량톤수 · 모바일 톤수) · ton: 톤수 글자("11톤") · sheets: 다목적지 단가표 · jy: learnJyFares 결과 · manse: learnManse 결과
export function jyAutoFare(form = {}, { ton = "", sheets = [], jy = null, manse = null } = {}) {
  if (isManse(form)) {
    const m = manse ? quoteManse({ ...form, 차량톤수: form.차량톤수 || ton }, manse) : null;
    if (!m || !m.sale) return null;
    // 계근비(오뚜기 8,000)는 계산에 들어 있다 — 노선 규칙으로 이미 붙은 계근비가 있으면 빼고 넣는다(두 번 더하지 않게)
    const w = (form.특수운임 || []).some((x) => /계근/.test(String(x?.이름 || ""))) ? (m.lines.find((l) => l.key === "weigh")?.sale || 0) : 0;
    return { sale: m.sale - w, buy: m.buy ? m.buy - w : 0, label: `만세보령 ${m.tier.label}` };
  }
  const r0 = findRate(sheets, { 거래처명: form.거래처명, 상차지명: form.상차지명, 하차지명: form.하차지명, 하차지주소: form.하차지주소, 톤수: ton }, { aliases: true });
  const r = r0 && !r0.ambiguous ? r0 : null;
  // 지난 오더 기록이 3건 이상이면 가장 많이 나간 금액 → 없는 칸만 단가표
  const h = lookupJyFare(jy, { 거래처명: form.거래처명, 상차지명: form.상차지명, 하차지명: form.하차지명, 차량톤수: ton, 상차시간: form.상차시간, 하차시간: form.하차시간, 상차일: form.상차일, 하차일: form.하차일, 메모: form.메모 || form.적요 });
  if (h) return { sale: h.sale || r?.sale || 0, buy: h.buy || r?.buy || 0, label: `지난 오더 · ${h.label}`, jy: h };
  if (!r) return null;
  return { ...r, label: `${r.sheetName || ""} → ${r.rowName} · ${r.tonUp ? `${ton} → ${r.ton} 단가` : r.ton}` }; // 📏 단가표에 없는 톤수는 바로 위 톤수
}

// 자동 입력 금액을 폼에 넣을지 — PC · 모바일 같은 규칙
//  cur: 지금 칸 값(특수운임 · 지게차로 더하고 뺀 몫을 되돌린 단가 부분) · last: 지난번에 자동으로 넣은 값 → 비었거나 0이거나 지난번 자동 값 그대로면 바꾼다
export const autoFree = (cur, last) => !cur || cur === "0" || cur === last;
