// 화물 단위 규칙(src/cargoUnitCore.js) — 개수 × 1개 무게 → 중량 · 차량톤수
//  2026-12-02 사용자 요청: 만세보령은 화물내용에 숫자만(10 · 100) — 1포 20kg 쌀, 가끔 10kg. 누구나 설정할 수 있게
//  실행: node scripts/cargoUnit.test.mjs
import assert from "node:assert/strict";
import { cargoCalc, parseCargo, tonText, rulesFor, cleanRule, ruleError, ruleDocId, suggestRules, tonFree } from "../src/cargoUnitCore.js";
import { bagsOf } from "../src/manseRateCore.js";

const rules = [
  { 거래처명: "만세보령", 단위: "포", 무게: 20, 다른무게: [10], 화물이름: "쌀", 톤수: "raw" },
  { 거래처명: "에이제이", 하차지명: "애터미 이천", 단위: "파렛트", 무게: 760, 톤수: "grade" },
  { 거래처명: "에이제이", 단위: "박스", 무게: 15, 톤수: "none" },
  { 거래처명: "꺼둔곳", 단위: "포", 무게: 20, 사용: false },
];
const ms = { 거래처명: "만세보령", 상차지명: "만세보령", 하차지명: "웰스토리" };

// ── 화물내용 읽기 ──
assert.deepEqual(parseCargo("600"), { count: 600, unit: "", kgPer: 0 });
assert.deepEqual(parseCargo("쌀 1,200포"), { count: 1200, unit: "포", kgPer: 0 });
assert.deepEqual(parseCargo("쌀 600포(10kg)"), { count: 600, unit: "포", kgPer: 10 });
assert.deepEqual(parseCargo("14파레트"), { count: 14, unit: "파렛트", kgPer: 0 });
assert.equal(parseCargo("5000kg"), null, "무게를 적은 것은 개수가 아님");
assert.equal(parseCargo("변압기"), null);

// ── 만세보령: 숫자만 → 쌀 600포 · 12,000kg · 12톤 ──
let c = cargoCalc(rules, { ...ms, 화물내용: "600" });
assert.deepEqual([c.cargo, c.kg, c.ton], ["쌀 600포", 12000, "12톤"]);
assert.match(c.why, /600포 × 20kg = 12,000kg → 무게 그대로 12톤/);
c = cargoCalc(rules, { ...ms, 화물내용: "315" });
assert.deepEqual([c.kg, c.ton], [6300, "6.3톤"], "시트 소계 6,300kg → 6.3톤(구글시트 가져오기와 같음)");
c = cargoCalc(rules, { ...ms, 화물내용: "600" }, { kgPer: 10 });
assert.deepEqual([c.cargo, c.kg, c.ton, c.alts], ["쌀 600포(10kg)", 6000, "6톤", [20, 10]], "10kg 버튼: 이 오더만 · 화물내용에 남김");
c = cargoCalc(rules, { ...ms, 화물내용: "쌀 600포(10kg)" });
assert.deepEqual([c.kg, c.ton], [6000, "6톤"], "다시 열어도 10kg 계산");
assert.equal(bagsOf({ 화물내용: cargoCalc(rules, { ...ms, 화물내용: "600" }).cargo }), 600, "만세보령 운임 계산이 읽는 포 수와 같다");

// ── 애터미 파렛트: 톤급으로 올림 · 하차지가 맞을 때만 ──
c = cargoCalc(rules, { 거래처명: "에이제이", 상차지명: "에이제이", 하차지명: "애터미 이천", 화물내용: "14파레트" });
assert.deepEqual([c.cargo, c.kg, c.ton], ["14파렛트", 10640, "11톤"]);
assert.equal(cargoCalc(rules, { 거래처명: "에이제이", 하차지명: "평택초저온", 화물내용: "14파레트" }), null, "다른 하차지는 파렛트 규칙 없음");
c = cargoCalc(rules, { 거래처명: "에이제이", 하차지명: "평택초저온", 화물내용: "300박스" });
assert.deepEqual([c.kg, c.ton], [4500, ""], "톤수 비워 두기 = 중량만");
assert.equal(cargoCalc(rules, { 거래처명: "꺼둔곳", 화물내용: "10" }), null, "사용 끈 규칙");
assert.equal(cargoCalc(rules, { 거래처명: "다른거래처", 화물내용: "10" }), null, "규칙 없는 거래처는 그대로");
assert.equal(rulesFor(rules, { 거래처명: "에이제이", 하차지명: "애터미 이천" })[0].단위, "파렛트", "하차지 규칙이 거래처 전체보다 먼저");
assert.equal(rulesFor(rules, { 거래처명: "제이글로벌", 하차지명: "애터미 이천" }).length, 2, "제이글로벌 = 에이제이");

// ── 톤수 · 저장 모양 ──
assert.deepEqual([tonText(10640, "grade"), tonText(26000, "grade"), tonText(1000, "grade"), tonText(5000, "none")], ["11톤", "25톤", "1톤", ""]);
assert.deepEqual(cleanRule({ 거래처명: " 만세보령 ", 무게: "20", 다른무게: "10, 20, 0", 톤수: "x" }), { 거래처명: "만세보령", 상차지명: "", 하차지명: "", 단위: "개", 무게: 20, 다른무게: [10], 화물이름: "", 톤수: "raw", 사용: true });
assert.deepEqual([ruleError({ 무게: 20 }), ruleError({ 거래처명: "a" }), ruleError({ 거래처명: "a", 무게: 20 })], ["거래처를 넣어 주세요", "1개 무게(kg)를 넣어 주세요", ""]);
assert.equal(ruleDocId("JY로지스틱스", { 거래처명: "만세보령", 단위: "포" }), "JY로지스틱스__cu__만세보령________포");
assert.deepEqual([tonFree("", ""), tonFree("12톤", "12톤"), tonFree("11톤", "12톤")], [true, true, false], "사람이 고친 톤수는 그대로");

// ── 지난 오더로 추천 ──
const os = [...Array(6)].map((_, i) => ({ 거래처명: "롯데", 화물내용: `${10 + i}파렛트`, 차량톤수: `${((10 + i) * 0.5)}톤` }));
assert.deepEqual(suggestRules(os).map((x) => [x.거래처명, x.단위, x.무게, x.n]), [["롯데", "파렛트", 500, 6]]);
assert.equal(suggestRules(os, { have: [{ 거래처명: "롯데", 단위: "파렛트" }] }).length, 0, "이미 있는 규칙은 추천 안 함");

console.log("cargoUnit: 모든 검사 통과");
