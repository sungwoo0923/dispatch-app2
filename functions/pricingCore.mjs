// ======================= functions/pricingCore.mjs =======================
// 💰 2026-11-26 로지스웹 요금 기준 한 곳 — 팝빌 원가(추정) · 판매 단가 · 손해 검사 · 요금제 원가 검산(순수 함수)
//  · 쓰는 곳: functions/smsSend.js(운송사 화면 예상 청구액) · src/PlatformCenter.jsx(관리센터 › 청구 › 문자 · 알림톡 사용량)
//    · src/SalesQuote.jsx(요금제 관리 · 견적서 · 요금 안내 SALES_DEFAULT) · src/planCore.js(요금표) · scripts/pricing.test.mjs
//  · 📨 2026-11-30 팝빌 견적 반영 — 전자세금계산서만 운송사에 청구(파트너 결제 · 건당 300원), 문자 · 알림톡은 로지스웹 부담(무료),
//    계좌조회 · 홈택스 수집은 뺐다. 원가(POPBILL_COST)가 바뀌면 이 값만 고치면 테스트(scripts/pricing.test.mjs)가 손해 없는지 다시 검사한다.

// 팝빌 원가(부가세 별도 · 원) — 📨 2026-11-30 팝빌 견적서(종량제 단가) 그대로
export const POPBILL_COST = {
  sms: 12,            // 단문 문자 1건
  lms: 32,            // 장문 문자 1건
  alimtalk: 8,        // 알림톡 1건(브랜드 메시지 친구 8원 기준)
  alimtalkFallbackRate: 0.05, // 알림톡을 못 받는 번호 → 팝빌이 같은 내용을 장문 문자로 대신 보냄(대체 발송 "C"). 사용량엔 알림톡 1건으로 세지만 원가는 장문
  taxInvoice: 100,    // 전자세금계산서 발행 1건
  accountCheck: 50,   // 예금주 조회 1건
};
// 📨 2026-11-30 사용자 결정 — 문자 · 알림톡은 로지스웹이 내는 서비스(운송사 청구 없음 · 무료)
//  팝빌 정책상 메시징은 회원 결제만 되어, 로지스웹 사업자(연동회원) 하나로 보내고 그 포인트를 로지스웹이 충전한다
//  · 🏦 계좌조회(계좌 1개당 월 10만 원) · 홈택스 수집(월 15만 원)은 원가가 커서 기능째 뺐다
export const FREE_MESSAGE_KEYS = ["sms", "lms", "alimtalk"];
export const FREE_MESSAGE_LABEL = { sms: "문자(SMS)", lms: "장문 문자(LMS)", alimtalk: "카카오 알림톡" };
// 로지스웹이 내는 문자 · 알림톡 원가(관리센터 › 청구 › 문자 · 알림톡 사용량) — counts { sms, lms, alimtalk }
export function messageCost(counts = {}, cost = POPBILL_COST) {
  const lines = FREE_MESSAGE_KEYS.map((k) => ({ key: k, label: FREE_MESSAGE_LABEL[k], qty: n(counts[k]), cost: expectedCost(k, cost) }))
    .filter((l) => l.qty > 0).map((l) => ({ ...l, costAmount: Math.round(l.qty * l.cost) }));
  return { lines, costAmount: lines.reduce((a, l) => a + l.costAmount, 0) };
}

// 판매 단가(원 · 부가세 별도) — 운송사에 청구하는 팝빌 사용료. 최소 마진 MIN_MARGIN 이상, 건당 10원 단위
export const MIN_MARGIN = 0.3; // 판매가의 30% 이상이 남아야 "손해 없음" — 미수 · 결제 수수료를 버틸 여유
export const USAGE_PRICE = {
  taxInvoice: 300,    // 원가 100
  accountCheck: 80,   // 원가 50
};
export const USAGE_LABEL = {
  taxInvoice: ["전자세금계산서 발행", "건"], accountCheck: ["예금주 조회", "건"],
};
export const USAGE_KEYS = Object.keys(USAGE_LABEL);

const n = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };

// 실제로 나가는 1건(1개) 원가 — 알림톡은 대체 발송(장문) 비율을 섞는다
export function expectedCost(key, cost = POPBILL_COST) {
  const c = { ...POPBILL_COST, ...(cost || {}) };
  if (key === "alimtalk") { const r = Math.min(1, Math.max(0, n(c.alimtalkFallbackRate))); return n(c.alimtalk) * (1 - r) + n(c.lms) * r; }
  return n(c[key]);
}
// 마진율(판매가 대비) — 판매가 0이면 -1
export const marginOf = (price, cost) => (n(price) > 0 ? (n(price) - n(cost)) / n(price) : -1);
// 손해 없는 최저 판매가 — 마진 minMargin 이상이 되도록 올림(건당 10원 단위)
export function safePrice(key, cost = POPBILL_COST, minMargin = MIN_MARGIN) {
  const c = expectedCost(key, cost);
  const step = 10;
  return Math.ceil(c / (1 - minMargin) / step) * step;
}
// 단가 검사 — [{ key, label, unit, price, cost, margin, min, ok, loss }] · loss = 원가보다 싸서 팔수록 손해
export function priceCheck(prices = USAGE_PRICE, cost = POPBILL_COST, minMargin = MIN_MARGIN) {
  return USAGE_KEYS.filter((k) => prices?.[k] !== undefined).map((k) => {
    const price = n(prices[k]); const c = expectedCost(k, cost); const margin = marginOf(price, c);
    return { key: k, label: USAGE_LABEL[k][0], unit: USAGE_LABEL[k][1], price, cost: Math.round(c * 10) / 10, margin, min: safePrice(k, cost, minMargin), ok: margin >= minMargin - 1e-9, loss: price < c };
  });
}
// 운송사 한 곳 한 달 사용료 — counts { taxInvoice, accountCheck } (문자 · 알림톡은 무료라 빠진다)
export function usageBill(counts = {}, prices = USAGE_PRICE, cost = POPBILL_COST) {
  const lines = USAGE_KEYS.map((k) => ({ key: k, qty: n(counts[k]), price: n(prices?.[k] ?? USAGE_PRICE[k]), cost: expectedCost(k, cost) }))
    .filter((l) => l.qty > 0).map((l) => ({ ...l, amount: l.qty * l.price, costAmount: Math.round(l.qty * l.cost) }));
  const amount = lines.reduce((a, l) => a + l.amount, 0); const costAmount = lines.reduce((a, l) => a + l.costAmount, 0);
  return { lines, amount, costAmount, profit: amount - costAmount };
}

// ─── 요금제 원가 검산 — 운송사 한 곳에 로지스웹이 매달 쓰는 돈(추정) ───
//  infra: 서버 · DB 읽기쓰기 · 사진 저장 · GPS 기록 · AI(오더 스캔 · AI 비서) · 지도 / supportHours: 상담 · 원격 지원 · 점검 시간
//  payFee: 카드 · 이체 수수료 등(요금의 3%) — 실제 사용량은 관리센터 › 플랫폼 사용량에서 보고 고친다
export const PLAN_COST = {
  lite: { infra: 15000, supportHours: 1 },
  basic: { infra: 30000, supportHours: 2 },
  standard: { infra: 60000, supportHours: 3 },   // 지입차 GPS(15대) 기록 · 사진 늘어남
  pro: { infra: 120000, supportHours: 6 },       // 지입차 40대 · 분기 점검 미팅
};
export const SUPPORT_HOUR_COST = 50000;
export const PAY_FEE_RATE = 0.03;
export function planCostOf(planId, price, cost = PLAN_COST) {
  const c = cost?.[planId] || { infra: 0, supportHours: 0 };
  const total = n(c.infra) + n(c.supportHours) * SUPPORT_HOUR_COST + Math.round(n(price) * PAY_FEE_RATE);
  return { infra: n(c.infra), support: n(c.supportHours) * SUPPORT_HOUR_COST, payFee: Math.round(n(price) * PAY_FEE_RATE), total, profit: n(price) - total, margin: marginOf(price, total) };
}
