// JY — 지난 오더에서 가장 많이 나간 청구 · 기사운임(src/jyFareLearn.js) + 월착(금 상차 → 월 하차) 규칙
//  2026-12-02 사용자 요청: 에이제이 시트 2,987건 분석 — 평택초저온 11톤 145,000 / 140,000(야상 +2만 청구만) · 금일야상월착 +10만(청구 · 기사)
//  실행: node scripts/jyFareLearn.test.mjs
import assert from "node:assert/strict";
import { learnJyFares, lookupJyFare, placeId } from "../src/jyFareLearn.js";
import { parsePresetDoc, presetDocData, isFriToMon } from "../functions/routePresetCore.mjs";
import { applyRoutePresets } from "../src/routePresetApply.js";
import { NIGHT_ITEM, MONDAY_ITEM, AGENCY_ITEM, simpleRulesOf } from "../src/rateRulesCore.js";
import { quoteFare } from "../src/fareQuoteCore.js";
import { jyAutoFare, autoFree } from "../src/jyAutoFare.js";
import { learnManse } from "../src/manseRateCore.js";

const TODAY = "2026-12-02";
let seq = 0;
const O = (p) => ({ 거래처명: "에이제이", 상차지명: "에이제이", 차량톤수: "11톤", 상차일: "2026-11-20", 하차일: "2026-11-20", 상차시간: "09:00", 배차상태: "배차완료", ...p, id: `o${seq++}` });
const many = (n, p) => Array.from({ length: n }, (_, i) => O({ ...p, 상차일: p.상차일 || `2026-11-${String(10 + (i % 18)).padStart(2, "0")}` }));

// ── 같은 곳 다른 이름 · 톤수 숫자 ──
assert.equal(placeId("베베숲 평택"), placeId("평택초저온"));
assert.equal(placeId("에이제이 후문"), placeId("제이글로벌"));

// ── ① 가장 많이 나간 금액 — 용차로 다르게 나간 건이 있어도 ──
const orders = [
  ...many(20, { 하차지명: "평택초저온", 청구운임: "145000", 기사운임: "140000" }),
  O({ 하차지명: "평택초저온", 청구운임: "145000", 기사운임: "200000", 배차방식: "전국특송" }), // 용차
  O({ 하차지명: "평택초저온", 청구운임: "145000", 기사운임: "160000" }),
  O({ 하차지명: "평택초저온", 청구운임: "145000", 기사운임: "140000", 배차상태: "취소" }),
  // 야상 — 시트에서 들어온 오더(청구 16.5만 = 14.5만 + 야상 2만 특수운임) · 기사 14만
  ...many(12, { 하차지명: "베베숲 평택", 청구운임: "165000", 특수청구추가: 20000, 기사운임: "140000", 상차시간: "18:00", 하차일: "2026-11-21", 메모: "야상" }),
  // 금일야상월착 — 기사운임에 10만이 섞여 있어 배우지 않는다
  ...Array.from({ length: 7 }, () => O({ 하차지명: "평택초저온", 상차일: "2026-11-13", 하차일: "2026-11-16", 상차시간: "18:00", 청구운임: "245000", 특수청구추가: 100000, 기사운임: "240000" })),
  // 애터미 이천 — 기사 19만 · 21만이 섞여 있어도 확정 20만
  ...many(6, { 하차지명: "애터미 이천", 청구운임: "210000", 기사운임: "190000" }),
  ...many(2, { 하차지명: "애터미 이천", 청구운임: "210000", 기사운임: "200000" }),
  // 칠곡 — 기사운임이 자주 바뀌는 노선
  ...["360000", "370000", "380000", "350000", "360000"].map((b) => O({ 하차지명: "트레이더스 칠곡", 청구운임: "387000", 특수청구추가: 35000, 기사운임: String(+b + 35000), 특수기사차감: -35000 })),
  // 기록 2건뿐 — 단가표로
  ...many(2, { 하차지명: "다코넷", 청구운임: "130000", 기사운임: "120000" }),
  // 오래된 기록(120일 전) — 안 센다
  ...many(5, { 하차지명: "B마트", 상차일: "2026-07-01", 청구운임: "220000", 기사운임: "210000" }),
];
const L = learnJyFares(orders, { today: TODAY });

const day = lookupJyFare(L, { 상차지명: "에이제이", 하차지명: "평택초저온", 차량톤수: "11톤" });
assert.deepEqual([day.sale, day.buy, day.count, day.buyHit, day.steady], [145000, 140000, 22, 20, true], "평택초저온 당착: 14.5만 / 14만(용차 2건 · 취소 · 월착은 빼고)");
const night = lookupJyFare(L, { 상차지명: "에이제이 후문", 하차지명: "베베숲평택", 차량톤수: "11톤장축", 상차시간: "야상" });
assert.deepEqual([night.sale, night.buy, night.night, night.merged], [145000, 140000, true, false], "야상: 기본 운임 14.5만(야상 2만은 규칙이 더함) · 11톤장축 = 11톤");
const atomy = lookupJyFare(L, { 상차지명: "에이제이", 하차지명: "애터미 이천", 차량톤수: "11톤" });
assert.deepEqual([atomy.sale, atomy.buy, atomy.fixed], [210000, 200000, true], "애터미 이천 11톤: 기사 20만 확정");
const atomyN = lookupJyFare(L, { 상차지명: "에이제이", 하차지명: "애터미 이천", 차량톤수: "11톤", 상차시간: "20:00" });
assert.deepEqual([atomyN.buy, atomyN.merged], [200000, true], "애터미 야상: 기록이 적으면 당착과 합쳐 보고 · 기사 20만 확정");
const chilgok = lookupJyFare(L, { 상차지명: "에이제이", 하차지명: "에브리데이 칠곡", 차량톤수: "11톤" });
assert.deepEqual([chilgok.sale, chilgok.buy, chilgok.steady], [352000, 360000, false], "칠곡: 대행료 뺀 기본 운임 · 기사 36만(2건) · 자주 바뀌는 노선");
assert.equal(lookupJyFare(L, { 상차지명: "에이제이", 하차지명: "다코넷", 차량톤수: "11톤" }), null, "기록 3건 미만 → 단가표");
assert.equal(lookupJyFare(L, { 상차지명: "에이제이", 하차지명: "B마트", 차량톤수: "11톤" }), null, "120일보다 오래된 기록은 안 센다");
assert.equal(lookupJyFare(L, { 상차지명: "에이제이", 하차지명: "평택초저온", 차량톤수: "5톤" }), null, "톤수가 다르면 다른 노선");

// ── 최근 금액이 바뀐 노선 — 최근 45일 기록이 3건 이상이면 그것만 ──
const L2 = learnJyFares([...many(10, { 하차지명: "유심물류", 상차일: "2026-09-01", 청구운임: "205000", 기사운임: "190000" }), ...many(4, { 하차지명: "유심물류", 청구운임: "205000", 기사운임: "195000" })], { today: TODAY });
assert.equal(lookupJyFare(L2, { 상차지명: "에이제이", 하차지명: "유심물류", 차량톤수: "11톤" }).buy, 195000, "요즘 금액");

// ── ② 규칙과 합치면 시트 금액 그대로 ──
const P = (p) => parsePresetDoc(presetDocData(p), `${p.하차지명 || "_"}|${p.거래처명}`);
const presets = [P({ 거래처명: "에이제이", items: [NIGHT_ITEM(20000), MONDAY_ITEM(100000)] }), P({ 거래처명: "에이제이", 하차지명: "트레이더스 칠곡", items: [AGENCY_ITEM(35000)] })];
const fill = (o) => { const f = lookupJyFare(L, o); return applyRoutePresets({ ...o, 청구운임: String(f.sale), 기사운임: String(f.buy) }, presets); };
const base = { 거래처명: "에이제이", 상차지명: "에이제이", 하차지명: "평택초저온", 차량톤수: "11톤" };
let r = fill({ ...base, 상차일: "2026-12-01", 하차일: "2026-12-01", 상차시간: "09:00" });
assert.deepEqual([r.청구운임, r.기사운임], ["145000", "140000"], "당착 14.5만 / 14만");
r = fill({ ...base, 상차일: "2026-12-01", 하차일: "2026-12-02", 상차시간: "18:00" });
assert.deepEqual([r.청구운임, r.기사운임], ["165000", "140000"], "야상: 청구 +2만 · 기사 그대로");
r = fill({ ...base, 상차일: "2026-11-27", 하차일: "2026-11-30", 상차시간: "18:00" });
assert.deepEqual([r.청구운임, r.기사운임, r.특수운임.length], ["245000", "240000", 1], "금요일 밤 상차 → 월요일 하차: 야상 2만 대신 청구 · 기사 +10만");
r = fill({ ...base, 상차일: "2026-11-27", 하차일: "2026-11-30", 상차시간: "10:00" });
assert.deepEqual([r.청구운임, r.기사운임], ["245000", "240000"], "금요일 낮 상차 → 월요일 하차도 +10만");
r = fill({ ...base, 상차일: "2026-11-28", 하차일: "2026-11-30", 상차시간: "18:00" });
assert.deepEqual([r.청구운임, r.기사운임], ["165000", "140000"], "토요일 야상 → 월요일 하차(토야상월착)는 야상 2만만");
r = fill({ ...base, 하차지명: "애터미 이천", 상차일: "2026-11-27", 하차일: "2026-11-30", 상차시간: "09:00" });
assert.deepEqual([r.청구운임, r.기사운임], ["310000", "300000"], "월착은 에이제이 모든 노선(애터미 21만 + 10만 · 20만 + 10만)");
r = fill({ ...base, 하차지명: "트레이더스 칠곡", 상차일: "2026-12-01", 하차일: "2026-12-01" });
assert.deepEqual([r.청구운임, r.기사운임], ["387000", "395000"], "칠곡 당착: 35.2만 + 대행료 3.5만 · 기사 36만 + 3.5만");
assert.equal(isFriToMon({ 상차일: "2026-11-27", 하차일: "2026-11-30" }), true);
assert.equal(isFriToMon({ 상차일: "2026-11-26", 하차일: "2026-11-30" }), false);
assert.equal(isFriToMon({ 상차일: "2026-11-27", 하차일: "2026-11-28", 메모: "월착" }), true, "메모 꼬리표 월착");

// ── ③ 쉬운 규칙 — 야상 · 월착 따로 읽기 ──
const sr = simpleRulesOf(presets, "에이제이");
assert.deepEqual([sr.night, sr.monday, sr.nightMessy, sr.mondayMessy], [20000, 100000, false, false], "쉬운 규칙: 야상 2만 · 월착 10만");

// ── ④ 운임조회(운임 산출)도 같은 값 ──
const q = quoteFare({ q: { 거래처명: "에이제이", 상차지명: "에이제이", 하차지명: "평택초저온", 톤수: "11톤", 도착: "월착" }, presets, jy: L, aliases: true, today: TODAY });
assert.deepEqual([q.base.src, q.total.sale, q.total.driver], ["jy", 245000, 240000], "운임조회 월착: 24.5만 / 24만");
const q2 = quoteFare({ q: { 거래처명: "에이제이", 상차지명: "에이제이", 하차지명: "평택초저온", 톤수: "11톤", 도착: "야상" }, presets, jy: L, aliases: true, today: TODAY });
assert.deepEqual([q2.total.sale, q2.total.driver], [165000, 140000], "운임조회 야상: 16.5만 / 14만");

// ── ⑤ 오더등록 자동 입력(PC · 모바일 공용 jyAutoFare) ──
const sheets = [{ baseName: "제이글로벌", columns: [{ id: "a", label: "11톤" }], rows: [{ name: "다코넷", prices: { a: 130000 }, buyPrices: { a: 120000 } }, { name: "베베숲 평택", prices: { a: 150000 } }] }];
const af = (f) => jyAutoFare({ 거래처명: "에이제이", 상차지명: "에이제이", ...f }, { ton: "11톤", sheets, jy: L });
assert.deepEqual([af({ 하차지명: "평택초저온" }).sale, af({ 하차지명: "평택초저온" }).buy, !!af({ 하차지명: "평택초저온" }).jy], [145000, 140000, true], "지난 오더가 단가표(15만)보다 먼저");
assert.deepEqual([af({ 하차지명: "다코넷" }).sale, af({ 하차지명: "다코넷" }).buy, !!af({ 하차지명: "다코넷" }).jy], [130000, 120000, false], "기록 적으면 단가표");
const ML = learnManse([{ 거래처명: "만세보령", 상차지명: "만세보령", 하차지명: "오뚜기", 하차지주소: "충북 음성군", 수량: 1000, 청구운임: "518000", 기사운임: "488000" }, { 거래처명: "만세보령", 상차지명: "만세보령", 하차지명: "오뚜기", 하차지주소: "충북 음성군", 수량: 1000, 청구운임: "510000", 기사운임: "480000" }]);
const mf = { 거래처명: "만세보령", 상차지명: "만세보령", 하차지명: "오뚜기", 하차지주소: "충북 음성군", 화물내용: "쌀 1000포" };
assert.deepEqual([jyAutoFare(mf, { manse: ML }).sale, jyAutoFare(mf, { manse: ML }).buy], [518000, 488000], "만세보령 오뚜기 + 계근비");
assert.equal(jyAutoFare({ ...mf, 특수운임: [{ 이름: "계근비", 금액: 8000 }] }, { manse: ML }).sale, 510000, "노선 규칙 계근비가 붙어 있으면 한 번만");
assert.deepEqual([autoFree("", "1"), autoFree("0", ""), autoFree("145000", "145000"), autoFree("150000", "145000")], [true, true, true, false], "사람이 고친 금액은 그대로");

console.log("jyFareLearn: 모든 검사 통과");
