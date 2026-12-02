// 🧾 특수운임 '클레임 · 패널티'(청구 차감) 테스트 — node scripts/claim.test.mjs
//  태진 예: 40만 + 40만 오더, 패널티 65만을 한 건에서 차감 → 40만 · −25만 → 청구 합계 15만
import assert from "node:assert/strict";
import { specialApplyAll, orderProfit, specialLines, sfTotals } from "../src/forkliftCore.js";
const o1 = { 청구운임: "400000", 기사운임: "380000", 수수료: "20000" };
const o2 = { 청구운임: "400000", 기사운임: "380000", 수수료: "20000" };
const claim = (m) => ({ 종류: "클레임", 금액: "650000", 부담: m, 받는사람: "없음", 메모: "제품 파손" });
const a = specialApplyAll(o2, { fork: null, items: [claim("청구차감")] }, { asString: true });
assert.equal(a.청구운임, "-250000", "40만 − 65만 = −25만");
assert.equal(a.기사운임, "380000", "기사운임 그대로(태진: 기사운임은 직접 수정)");
assert.equal(+o1.청구운임 + +a.청구운임, 150000, "청구 합계 15만");
assert.equal(orderProfit(a), -630000);
assert.deepEqual(sfTotals(a), { D: 0, C: -650000, ext: 0 });
assert.match(specialLines(a)[0], /클레임 · 패널티 650,000 \(청구 차감 · 지급 없음 · 제품 파손\)/);
const b = specialApplyAll(o2, { fork: null, items: [claim("청구차감기사")] }, { asString: true });
assert.deepEqual([b.청구운임, b.기사운임, orderProfit(b)], ["-250000", "-270000", 20000], "기사운임에서도 차감하면 수익은 그대로");
const back = specialApplyAll(a, { fork: null, items: [] }, { asString: true });
assert.deepEqual([back.청구운임, back.기사운임], ["400000", "380000"], "패널티를 지우면 원래 운임으로");
const twice = specialApplyAll(a, { fork: null, items: [{ ...claim("청구차감"), 금액: "300000" }] }, { asString: true });
assert.equal(twice.청구운임, "100000", "금액을 바꾸면 원래 운임 기준으로 다시(40만 − 30만)");
console.log("claim: 모두 통과");
