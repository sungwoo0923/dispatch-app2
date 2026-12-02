// 2026-12-02 프로그램이 시트에 새 줄을 쓰면 합계 · 이익 수식과 칸 모양을 가까운 오더 줄에서 이어 붙이는지(JY: 80000 → 80,000)
const assert = require("assert");
const { makeSheetPush } = require("../functions/sheetPushOrders.js");
const calls = [];
const P = makeSheetPush({ db: {}, FieldValue: {}, sheetsApiFor: async (id, m, path, opt) => { calls.push(opt.data.requests); return {}; }, parseSpreadsheetId: (x) => x, quoteTab: (t) => t });
// 1줄 머리줄(위 합계 수식) · 2~3줄 오더(J · K · L 수식) · 4줄 = 방금 쓴 줄(수식 없음)
const F = [["날짜", "", "", "", "", "", "", "", "", "=SUM(J2:J)"], ["2026-12-01", "", "", "", "", "", "", "", "", "=H2+I2", "=K0", "=J2-K2"], ["2026-12-01", "", "", "", "", "", "", "", "", "=H3+I3", "", "=J3-K3"], ["2026-12-02"]];
const book = { formulas: { 탭: F }, grid: { 탭: { sheetId: 7 } } };
const ctx = { built: { orders: [{ __tab: "탭", __row: 2 }, { __tab: "탭", __row: 3 }, { __tab: "탭", __row: 4 }] } };
(async () => {
  await P.fillFromNeighbor("x", book, ctx, "JY", "탭", 4, { format: true });
  const r = calls[0];
  assert.strictEqual(r[0].copyPaste.pasteType, "PASTE_FORMAT"); assert.strictEqual(r[0].copyPaste.source.startRowIndex, 2); assert.strictEqual(r[0].copyPaste.destination.startRowIndex, 3);
  const f = r.filter((x) => x.copyPaste.pasteType === "PASTE_FORMULA").map((x) => [x.copyPaste.destination.startColumnIndex, x.copyPaste.source.startRowIndex]);
  assert.deepStrictEqual(f, [[9, 2], [10, 1], [11, 2]]); // J · L 은 바로 위 줄, K 는 수식이 있는 2줄에서(머리줄 합계는 오더 줄이 아니라 안 씀)
  assert.ok(String(book.formulas.탭[3][9]).startsWith("="));
  calls.length = 0; await P.fillFromNeighbor("x", book, ctx, "JY", "탭", 4, { format: false });
  assert.strictEqual(calls.length, 0); // 이미 수식이 있으면 아무것도 안 한다
  console.log("sheetFillFormula: 모두 통과");
})().catch((e) => { console.error(e); process.exit(1); });
