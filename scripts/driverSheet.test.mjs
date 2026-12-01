// 기사 운행기록 엑셀(공장 전속 운송사 양식) 읽기 — src/driverSheetCore.js
//  실행: node scripts/driverSheet.test.mjs
import assert from "node:assert/strict";
import * as XLSX from "xlsx";
import { parseDriverSheet, parseRunDate, parseQty, matchDriver } from "../src/driverSheetCore.js";

const today = new Date(2026, 11, 1); // 2026-12-01

// ── 날짜 ──
assert.equal(parseRunDate("10-1", today).date, "2026-10-01");
assert.equal(parseRunDate("10/6", today).date, "2026-10-06");
assert.equal(parseRunDate("10.12", today).date, "2026-10-12");
const typo = parseRunDate("10/ㅣ", today);
assert.equal(typo.date, "2026-10-01"); assert.equal(typo.fixed, true, "알아보기 힘든 글자는 확인 표시");
assert.equal(parseRunDate("12-28", new Date(2027, 0, 5)).date, "2026-12-28", "1월에 12월분 → 작년");
assert.equal(parseRunDate("", today).date, "");
assert.equal(parseRunDate("13-40", today).date, "");
assert.equal(parseRunDate(45931, today).date, "2025-10-01", "엑셀 날짜 일련번호");

// ── 수량 ──
assert.deepEqual(parseQty("7-5"), { text: "7-5", total: 12, parts: [7, 5] });
assert.equal(parseQty(14).total, 14);
assert.equal(parseQty("").total, 0);

// ── 업체 양식 그대로(사진과 같은 모양) → xlsx → 다시 읽기 ──
const H = ["NO", "운행일자", "송장번호", "출발지", "도착지", "구분", "수량", "원료", "파렛트", "", "혼적여부", "물/드링크", "이동품", "추가판수", "비고"];
const aoa = [
  ["차량번호 :", "1105", "", "기사정보 :", "이경수", "", "", "", "", "", "", "", "", "", ""],
  ["", "", "", "발신창고, 수신창고 이름 그대로 적어주세요!", "", "", "", "[제품x빈칸으로 / 파렛트 / 원료 / 파렛트]"],
  H,
  ["예시", 1, 68, "발신창고", "수신창고", "파렛트/원료/필름", 14, "KG", "나무", "플라스틱", "상차혼적 / 하차혼적", "1 (박스기준)", "1 (숫자만기입)", "1 (숫자만기입)", ""],
  ["001", "10-1", "", "남양주창고", "스낵", "파렛트", "", "", "", 130, "", "", "이동품1", "", ""],
  ["002", "10/ㅣ", "", "농협", "익센/3공장", "", 16, "", "", "", "", "", "", 2, "하차혼적"],
  ["003", "10-2", 13, "2공장", "수지", "", 14, "", "", "", "", "", "", "", ""],
  ["011", "10-6", 836, "스낵", "진주/김해창고", "", "7-5", "", "", "", "", "", "", "", "하차혼적"],
  ["016", "10-8", "", "평택창고", "스낵", "파렛트", "", "", 9, 109, "", "", "", "", ""],
  ["022", "10-9", 233, "영진", "스낵", "원료", "", 5425, "", "", "", "", "", "", ""],
  ["", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
];
const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), "Sheet1");
const back = XLSX.read(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }), { type: "buffer" });
const rows = XLSX.utils.sheet_to_json(back.Sheets.Sheet1, { header: 1, defval: "", raw: true });
const r = parseDriverSheet(rows, { today });
assert.equal(r.ok, true);
assert.equal(r.plate, "1105"); assert.equal(r.name, "이경수");
assert.equal(r.rows.length, 6, "예시 줄 · 빈 줄은 건너뜀");
const [a, b, c, d, e, f] = r.rows;
assert.equal(a.상차일, "2026-10-01"); assert.equal(a.상차지명, "남양주창고"); assert.equal(a.하차지명, "스낵");
assert.equal(a.화물내용, "파렛트 플라스틱 130"); assert.equal(a.파렛트플라스틱, 130); assert.match(a.메모, /이동품 이동품1/);
assert.equal(b.상차일, "2026-10-01"); assert.ok(b._check.some((x) => /운행일자/.test(x)), "10/ㅣ 확인 표시");
assert.equal(b.화물구분, "제품"); assert.equal(b.화물내용, "제품 16"); assert.equal(b.추가판수, 2); assert.match(b.메모, /하차혼적/); assert.match(b.메모, /추가 2판/);
assert.equal(c.송장번호, "13"); assert.equal(c._check.length, 0);
assert.equal(d.화물내용, "제품 7-5(12)"); assert.equal(d.수량합계, 12); assert.equal(d.혼적, "하차혼적");
assert.equal(e.화물내용, "파렛트 나무 9 · 플라스틱 109"); assert.equal(e.파렛트나무, 9);
assert.equal(f.화물내용, "원료 5,425kg"); assert.equal(f.원료kg, 5425);

// 머리줄이 없으면
assert.equal(parseDriverSheet([["a", "b"], [1, 2]]).ok, false);

// ── 기사 찾기 ──
const drivers = [
  { 차량번호: "경기91바1105", 이름: "이경수", 전화번호: "010-1111-2222" },
  { 차량번호: "서울80아2201", 이름: "박민수" },
  { 차량번호: "경기12가2201", 이름: "최영호" },
];
assert.equal(matchDriver(drivers, "1105", "이경수").driver.이름, "이경수");
assert.equal(matchDriver(drivers, "경기91바1105", "").how, "차량번호");
assert.equal(matchDriver(drivers, "2201", "").driver, null, "끝 4자리가 둘이면 못 고름");
assert.equal(matchDriver(drivers, "2201", "최영호").driver.이름, "최영호");
assert.equal(matchDriver(drivers, "", "박민수").driver.차량번호, "서울80아2201");
assert.equal(matchDriver(drivers, "9999", "없는사람").driver, null);

console.log("✓ driverSheet 테스트 통과");

// ── 단가 찾기 ──
import { fareFor } from "../src/driverSheetCore.js";
const sheets = [{ baseName: "2공장", columns: [{ id: "a", label: "제품" }, { id: "b", label: "파렛트(판당)" }, { id: "c", label: "원료(kg당)" }, { id: "d", label: "추가판" }],
  rows: [{ name: "수지", prices: { a: "120,000", b: "1000", d: "5000" }, buyPrices: { a: "100000", b: "800", d: "4000" } }, { name: "스낵", prices: { c: "20" }, buyPrices: { c: "15" } }] }];
const run = (o) => ({ 상차지명: "2공장", 하차지명: "수지", 화물구분: "제품", 수량합계: 14, ...o });
let fr = fareFor(run({}), { sheets }); assert.equal(fr.sale, 120000); assert.equal(fr.buy, 100000); assert.equal(fr.src, "단가표");
fr = fareFor(run({ 추가판수: 2 }), { sheets }); assert.equal(fr.sale, 130000, "추가판 2 × 5,000"); assert.equal(fr.buy, 108000);
fr = fareFor(run({ 화물구분: "파렛트", 파렛트나무: 9, 파렛트플라스틱: 109 }), { sheets }); assert.equal(fr.sale, 118000); assert.match(fr.how, /× 118판/);
fr = fareFor(run({ 하차지명: "스낵", 화물구분: "원료", 원료kg: 5425 }), { sheets }); assert.equal(fr.sale, 108500); assert.equal(fr.buy, 81375);
assert.equal(fareFor(run({ 하차지명: "부산창고" }), { sheets }), null);
fr = fareFor(run({ 하차지명: "부산창고" }), { sheets, history: [{ 상차지명: "2공장", 하차지명: "부산창고", 화물내용: "제품 14", 청구운임: "450000", 기사운임: "400000", 상차일: "2026-09-01" }, { 상차지명: "2공장", 하차지명: "부산창고", 화물내용: "제품 14", 청구운임: "440000", 기사운임: "390000", 상차일: "2026-08-01" }] });
assert.equal(fr.sale, 450000); assert.equal(fr.src, "지난 운임");
console.log("✓ 단가 찾기 테스트 통과");

// ── 구간 목록형 단가표(발지 · 착지 · 금액) — src/rateSheetImport.js ──
import { parseRouteList } from "../src/rateSheetImport.js";
const rl = parseRouteList([["수송차 단가표"], [], ["회사 : 테스트", "", "적용 : 26년 1월 1일"], ["발지", "착지", "14판 기준", "비  고"],
  ["청주센타", "서브웨이", "150,000", ""], ["청주센타", "익산", "200000", "단가조정"], ["양산원료(톤당)", "청주", "12000", ""], ["", "", "", ""]], { title: "차주 지급단가(계약서 첨부)" });
assert.equal(rl.length, 2);
assert.equal(rl[0].base, "청주센타"); assert.deepEqual(rl[0].rows[0].buy, { "14판 기준": 150000 }); assert.deepEqual(rl[0].rows[0].prices, {});
assert.equal(rl[1].base, "양산원료"); assert.deepEqual(rl[1].rows[0].buy, { 톤당: 12000 });
const rs = rl.map((g) => ({ baseName: g.base, columns: [{ id: "x", label: Object.keys(g.rows[0].buy)[0] }], rows: g.rows.map((x) => ({ name: x.name, prices: {}, buyPrices: { x: String(Object.values(x.buy)[0]) } })) }));
fr = fareFor({ 상차지명: "청주센터", 하차지명: "서브웨이", 수량합계: 14 }, { sheets: rs }); assert.equal(fr.buy, 150000); assert.equal(fr.sale, 0); assert.equal(fr.near, false, "센타 = 센터");
fr = fareFor({ 상차지명: "양산원료", 하차지명: "청주", 화물구분: "원료", 원료kg: 5000 }, { sheets: rs }); assert.equal(fr.buy, 60000);
fr = fareFor({ 상차지명: "청주센타", 하차지명: "익산센터", 수량합계: 14 }, { sheets: rs }); assert.equal(fr.near, true, "익산센터 → 익산은 이름 비슷");
const both = parseRouteList([["발지", "착지", "청구단가", "지급단가"], ["A", "B", "100", "80"]]);
assert.deepEqual(both[0].rows[0].prices, { 운임: 100 }); assert.deepEqual(both[0].rows[0].buy, { 운임: 80 });
console.log("✓ 구간 목록 단가표 테스트 통과");
