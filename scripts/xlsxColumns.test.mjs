// 📑 엑셀 '칸 고르기' 계산 테스트 — node scripts/xlsxColumns.test.mjs
import assert from "node:assert/strict";
import * as X from "xlsx/xlsx.mjs";
import { headerOf, pickableSheets, applyPick, rebuildSheet, skipByName, memoryKey, hasFormula } from "../src/xlsxColumnsCore.js";

// 제목 한 줄(합침) + 제목줄 + 숫자 서식
const aoa = [["삼다수 나연 11월 운송 내역"], ["순번", "상차일", "하차지명", "차량번호", "기사명", "청구운임", "나연청구운임"], [1, "2026-11-02", "CJ여주", "전남91바7865", "기사A", 420660, 420000], [2, "2026-11-03", "쿠팡대전", "제주97아8600", "기사C", 342000, 334800]];
const ws = X.utils.aoa_to_sheet(aoa);
ws["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 6 } }];
ws["!cols"] = [6, 11, 24, 14, 8, 12, 14].map((w) => ({ wch: w }));
ws.F3.z = "#,##0";
const wb = { SheetNames: ["s"], Sheets: { s: ws } };
const hd = headerOf(X, ws);
assert.equal(hd.h, 1, "제목줄 = 두 번째 줄");
assert.deepEqual(hd.cols.map((c) => c.label), aoa[1]);
// 차량번호 · 기사명 · 청구운임만, 기사명을 맨 앞으로
const out = applyPick(X, wb, { s: [4, 3, 5] });
const back = X.utils.sheet_to_json(out.Sheets.s, { header: 1, defval: null });
assert.deepEqual(back, [["삼다수 나연 11월 운송 내역", null, null], ["기사명", "차량번호", "청구운임"], ["기사A", "전남91바7865", 420660], ["기사C", "제주97아8600", 342000]]);
assert.deepEqual(out.Sheets.s["!merges"], [{ s: { r: 0, c: 0 }, e: { r: 0, c: 2 } }], "제목 합치기는 새 너비로");
assert.deepEqual(out.Sheets.s["!cols"].map((c) => c.wch), [8, 14, 12], "칸 너비도 같이");
assert.equal(out.Sheets.s.C3.z, "#,##0", "숫자 서식 그대로");
assert.equal(wb.Sheets.s.A2.v, "순번", "원래 통합문서는 그대로");
// 전부 고르면 시트를 바꾸지 않음
assert.equal(applyPick(X, wb, { s: [0, 1, 2, 3, 4, 5, 6] }).Sheets.s, ws);
// 고르지 않는 경우
assert.equal(skipByName("대용량업로드_양식.xlsx"), true); assert.equal(skipByName("배차현황_2026-12-02.xlsx"), false);
const f = X.utils.aoa_to_sheet([["a", "b"], [1, 2]]); f.C2 = { t: "n", f: "A2+B2", v: 3 }; f["!ref"] = "A1:C2";
assert.equal(hasFormula(f), true); assert.equal(pickableSheets(X, { SheetNames: ["f"], Sheets: { f } }).length, 0, "수식 시트는 고르지 않음");
assert.equal(headerOf(X, X.utils.aoa_to_sheet([["제목만"], [1]])), null, "제목줄이 없으면 창 없음");
// 기억 열쇠: 날짜가 달라도 같은 엑셀
const s0 = pickableSheets(X, wb)[0];
assert.equal(memoryKey("배차현황_2026-12-02.xlsx", s0), memoryKey("배차현황_2026-11-30.xlsx", s0));
// 표 안 합치기(이어진 칸만 옮김)
const m = X.utils.aoa_to_sheet([["a", "b", "c"], ["x", null, "y"]]); m["!merges"] = [{ s: { r: 1, c: 0 }, e: { r: 1, c: 1 } }];
assert.deepEqual(rebuildSheet(X, m, 0, [0, 1])["!merges"], [{ s: { r: 1, c: 0 }, e: { r: 1, c: 1 } }]);
assert.equal(rebuildSheet(X, m, 0, [1, 0])["!merges"], undefined, "순서가 뒤집히면 합치기 뺌");
// 🛠 2026-12-03 너비가 앞 몇 칸에만 있으면(배차현황 · 고정노선현황) 나머지 칸은 너비 없이 — 빈 {} 로 넣으면 엑셀이 숨김으로 연다
const p = X.utils.aoa_to_sheet([["순번", "상차일", "하차일", "하차지명", "차량번호"], [1, "a", "b", "c", "d"]]);
p["!cols"] = [{ wch: 6 }, { wch: 12 }];
const pOut = rebuildSheet(X, p, 0, [0, 3, 1, 4]);
assert.ok(!(pOut["!cols"] || []).some((c) => c && !(c.wch || c.wpx || c.width)), "너비 없는 {} 칸이 없음");
const re = X.read(X.write({ SheetNames: ["p"], Sheets: { p: pOut } }, { type: "array", bookType: "xlsx" }), { type: "array" });
assert.ok(!(re.Sheets.p["!cols"] || []).some((c) => c && c.hidden), "다시 열어도 숨긴 칸 없음");
console.log("xlsxColumns: 모두 통과");
