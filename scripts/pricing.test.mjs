// 💰 2026-11-26 요금 손해 검사 — node scripts/pricing.test.mjs
//  · 팝빌 사용료 판매 단가가 원가(추정) 대비 30% 이상 남는지
//  · 📨 2026-11-30 문자 · 알림톡은 로지스웹 부담(판매 단가 없음) · 계좌조회 · 홈택스 수집은 뺐다
//  · 요금제(planCore PLAN_DEFAULTS)가 지원 · 서버 원가를 빼고 30% 이상 남는지
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { USAGE_PRICE, POPBILL_COST, MIN_MARGIN, priceCheck, expectedCost, safePrice, usageBill, planCostOf, messageCost, FREE_MESSAGE_KEYS } from "../functions/pricingCore.mjs";
import { PLAN_DEFAULTS } from "../src/planCore.js";

const require = createRequire(import.meta.url);
let fail = 0;
const t = (name, fn) => { try { fn(); console.log("✓", name); } catch (e) { fail++; console.error("✗", name, "\n ", e.message); } };

t("사용료 단가가 모두 원가 대비 30% 이상", () => {
  for (const c of priceCheck(USAGE_PRICE)) assert.ok(c.ok, `${c.label} ${c.price}원 · 원가 ${c.cost}원 · 남는 돈 ${Math.round(c.margin * 100)}% (최소 ${c.min}원)`);
});
t("알림톡 원가에 대체 문자 발송이 섞인다", () => {
  const e = expectedCost("alimtalk");
  assert.ok(e > POPBILL_COST.alimtalk && e < POPBILL_COST.lms);
  assert.equal(Math.round(expectedCost("alimtalk", { alimtalkFallbackRate: 1 })), POPBILL_COST.lms);
});
t("손해 검사가 싼 단가를 잡아낸다", () => {
  const c = priceCheck({ taxInvoice: 120, accountCheck: 40 });
  assert.equal(c.find((x) => x.key === "taxInvoice").ok, false); // 원가 100원에 120원은 기준 미달
  assert.equal(c.find((x) => x.key === "accountCheck").loss, true); // 원가 50원보다 싸면 팔수록 손해
  assert.equal(safePrice("taxInvoice"), 150);
});
t("견적서 원가 = 팝빌 견적(세금계산서 100 · SMS 12 · LMS 32 · 알림톡 8)", () => {
  assert.deepEqual([POPBILL_COST.taxInvoice, POPBILL_COST.sms, POPBILL_COST.lms, POPBILL_COST.alimtalk], [100, 12, 32, 8]);
  assert.equal(USAGE_PRICE.taxInvoice, 300);
});
t("문자 · 알림톡 · 계좌조회 · 홈택스는 운송사에 청구하지 않는다", () => {
  for (const k of [...FREE_MESSAGE_KEYS, "bankAccount", "hometax"]) assert.equal(USAGE_PRICE[k], undefined, k);
  const b = usageBill({ sms: 100, lms: 10, alimtalk: 200, taxInvoice: 30 });
  assert.equal(b.amount, 30 * USAGE_PRICE.taxInvoice);
  assert.ok(b.profit > 0);
  assert.equal(require("../functions/smsSend.js").DEFAULT_PRICE, undefined);
});
t("로지스웹이 내는 문자 · 알림톡 원가", () => {
  const c = messageCost({ sms: 100, lms: 10, alimtalk: 1000 });
  assert.equal(c.costAmount, 100 * 12 + 10 * 32 + Math.round(1000 * expectedCost("alimtalk")));
  assert.equal(messageCost({}).costAmount, 0);
});
t("요금제가 모두 원가 대비 30% 이상 남는다", () => {
  for (const p of PLAN_DEFAULTS) {
    const c = planCostOf(p.id, p.price);
    assert.ok(c.margin >= MIN_MARGIN, `${p.name} ${p.price}원 · 원가 ${c.total}원 · 남는 돈 ${Math.round(c.margin * 100)}%`);
  }
});
t("요금제 가격이 위로 갈수록 오른다", () => {
  for (let i = 1; i < PLAN_DEFAULTS.length; i++) assert.ok(PLAN_DEFAULTS[i].price > PLAN_DEFAULTS[i - 1].price);
});

if (fail) { console.error(`pricing: ${fail}개 실패`); process.exit(1); }
console.log("pricing: 모두 통과");
