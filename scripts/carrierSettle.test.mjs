// 🚚 운송사정산(정산관리 › 운송사정산) 계산 테스트 — node scripts/carrierSettle.test.mjs
//  회신 엑셀은 태진 · 나연이 주고받는 모양(제목 한 줄 · 'OO청구운임' 칸 · 이름 없는 비고 칸 · 차량번호 끝 4자리만)을 흉내 낸 가짜 자료
import assert from "node:assert/strict";
import { carrierRows, carriersOfMonth, lineOf, summaryOf, exportAoa, replyColumns, matchReply, ymdOf, handoffOf, pendingHandoffs, ymOf, canRecall, replyLocked } from "../src/carrierSettleCore.js";

const O = (id, load, place, plate, name, sale, pay, carrier = "나연", extra = {}) => ({ _id: id, 배차표Id: "rb1", 상차일: load, 입고일: load, 하차지명: place, 차량번호: plate, 이름: name, 청구운임: String(sale), 기사운임: String(pay), 추가정보: { 운송업체: carrier }, ...extra });
const orders = [
  O("a", "2026-11-02", "(6기)CJ여주센터", "전남91바7865", "기사A", 420660, 411804),
  O("b", "2026-11-02", "(6기)CJ여주센터", "전남80바4895", "기사B", 420660, 411804),
  O("c", "2026-11-03", "광동온라인쿠팡(WF16대전)", "제주97아8600", "기사C", 342000, 334800),
  O("d", "2026-10-30", "(6기)CJ여주센터", "전남80바1198", "기사D", 420660, 411804, "나연", { 마감월: "2026-11" }), // 10/30 상차 · 11월로 이월
  O("e", "2026-10-30", "(6기)CJ여주센터", "전남91바1315", "기사E", 420660, 411804), // 10월분
  O("f", "2026-11-04", "롯데마트(이천외주)", "전남91바1315", "기사E", 405270, 396738, "한라"),
  O("g", "2026-11-05", "이마트(시화)", "전남91바1315", "기사E", 412110, 403434, "나연", { 배차상태: "배차취소" }),
];

// 대상 · 업체 목록
assert.deepEqual(carrierRows(orders, " 나 연", "2026-11").map((o) => o._id), ["d", "a", "b", "c"], "11월 나연 — 이월 포함 · 10월분 · 다른 업체 · 취소 제외 · 상차일 순");
assert.deepEqual(carriersOfMonth(orders, "2026-11"), [{ name: "나연", count: 4 }, { name: "한라", count: 1 }]);

// 내보내기
const rows = carrierRows(orders, "나연", "2026-11");
const aoa = exportAoa(rows, { carrier: "나연", ym: "2026-11", title: "삼다수" });
assert.equal(aoa[0][0], "삼다수 나연 11월 운송 내역");
assert.deepEqual(aoa[1].slice(11, 15), ["청구운임", "나연청구운임", "비고", "오더ID"]);
assert.deepEqual(aoa.at(-1).slice(10, 13), ["합계", 420660 * 3 + 342000, 411804 * 3 + 334800]);

// ✏️ 회신 · 수정 금액이 있으면 발송 파일에 그 금액 · 비고(태진이 고쳐서 다시 보낼 때)
{
  const ed = rows.map((o, i) => (i === 0 ? { ...o, 운송사회신: { ym: "2026-11", carrier: "나연", amt: 400000, note: "협의 금액", edited: true } } : o));
  const a2 = exportAoa(ed, { carrier: "나연", ym: "2026-11", title: "삼다수" });
  assert.deepEqual(a2[2].slice(12, 14), [400000, "협의 금액"]);
  assert.equal(a2.at(-1)[12], 400000 + 411804 * 2 + 334800);
  assert.equal(lineOf(ed[0], "나연", "2026-11").edited, true);
  assert.equal(lineOf(ed[0], "나연", "2026-11").eff, 400000);
}
// 회신 — 우리 양식 그대로(오더ID 있음)
{
  const back = aoa.map((r) => [...r]);
  back[2][12] = 420000; back[3][12] = 420000; back[4][12] = 334800; back[5][12] = 0; back[5][13] = "10월청구";
  const m = matchReply(back, rows, "나연");
  assert.equal(m.cols.label, "나연청구운임");
  assert.deepEqual(m.matched, [{ id: "d", amt: 420000, note: "" }, { id: "a", amt: 420000, note: "" }, { id: "b", amt: 334800, note: "" }, { id: "c", amt: 0, note: "10월청구" }]);
  assert.equal(m.unmatched.length, 0);
}
// 회신 — 업체가 다시 만든 표(오더ID 없음 · 칸 순서 다름 · 차량번호 끝 4자리 · 날짜 숫자 · 이름 없는 비고 칸)
{
  const back = [[], ["        삼다수 나연  11월"], ["순번", "상차일", "하차일", "상차지명", "하차지명", "하차지주소", "화물내용", "차량번호", "기사명", "전화번호", "배차상태", "청구운임", "나연청구운임", null],
    [1, "2026-10-30", "2026-11-02", "대양", "(6기)CJ여주센터", "", "", "1198", "기사D", "", "배차완료", null, 0, "10월청구"],
    [2, 46328, "", "대양", "(6기)CJ여주센터", "", "", "4895", "기사B", "", "배차완료", 420660, 420000, null],
    [3, "2026.11.2", "", "대양", "(6기)CJ여주센터", "", "", "전남91바7865", "기사A", "", "배차완료", 420660, "420,000", null],
    [4, "2026-11-03", "", "1센터", "광동온라인쿠팡(WF16대전)", "", "", "8600", "기사C", "", "배차완료", 342000, 334800, null],
    [5, "2026-11-09", "", "대양", "없는곳", "", "", "9999", "누구", "", "배차완료", 1, 1, null],
    [null, null, null, null, null, null, null, null, null, null, "합계금액", null, "=SUM(M4:M70)", null]];
  const m = matchReply(back, rows, "나연");
  assert.deepEqual(m.matched.map((x) => [x.id, x.amt, x.note]), [["d", 0, "10월청구"], ["b", 420000, ""], ["a", 420000, ""], ["c", 334800, ""]], "끝 4자리 · 날짜 숫자 · 쉼표 금액도 맞춘다");
  assert.deepEqual(m.unmatched.map((u) => u.place), ["없는곳"]);
  assert.deepEqual(m.missing, []);
  // 줄 상태 · 합계
  const withReply = rows.map((o) => { const r = m.matched.find((x) => x.id === o._id); return r ? { ...o, 운송사회신: { ym: "2026-11", carrier: "나연", amt: r.amt, note: r.note } } : o; });
  const lines = withReply.map((o) => lineOf(o, "나연", "2026-11"));
  assert.deepEqual(lines.map((l) => l.reason), ["미청구", "금액 상이", "금액 상이", ""]);
  assert.deepEqual(lines.map((l) => [l.state, l.diff]), [["확인 필요", 0], ["확인 필요", 8196], ["확인 필요", 8196], ["일치", 0]]);
  assert.deepEqual([lines[1].eff, lines[1].margin], [420000, 660], "지급액 = 회신 금액 · 차이 = 청구 − 지급액");
  const s = summaryOf(lines);
  assert.deepEqual([s.count, s.replied, s.diff, s.zero, s.reply], [4, 4, 2, 1, 840000 + 334800]);
  // 확정 후 = 지급액이 회신 금액과 같으면 '확정'
  const done = { ...withReply[1], 기사운임: "420000", 운송사확정: { ym: "2026-11", carrier: "나연", amt: 420000 } };
  assert.equal(lineOf(done, "나연", "2026-11").state, "확정");
  assert.equal(lineOf({ ...done, 기사운임: "1" }, "나연", "2026-11").state, "확인 필요", "확정 뒤 금액이 바뀌면 다시 확인 필요");
  const z = lineOf({ ...withReply[1], 기사운임: "" }, "나연", "2026-11");
  assert.deepEqual([z.state, z.eff, z.margin], ["회신 완료", 420000, 660], "기사운임이 비었으면(정산 기준 없음) 회신 금액이 지급액 · 상태 '회신 완료'");
}
assert.equal(replyColumns([["상차일", "하차지명", "금액"]], "나연"), null, "청구운임 칸이 없으면 못 읽음");
assert.equal(ymdOf("26.11.3"), "2026-11-03"); assert.equal(ymdOf(46328), "2026-11-02");
// 🤝 배차팀 → 경리 넘기기
{
  const H = { ym: "2026-11", carrier: "나연", at: 1000, by: "dispatch@x", replied: 4, diff: 2, count: 4 };
  const rs = rows.map((o, i) => ({ ...o, 운송사넘김: H, 운송사회신: { ym: "2026-11", carrier: "나연", amt: 420000, at: i === 0 ? 2000 : 500 } }));
  const h = handoffOf(rs, "나연", "2026-11");
  assert.equal(h.by, "dispatch@x"); assert.equal(h.changedAfter, 1, "넘긴 뒤 회신이 바뀐 줄");
  assert.equal(handoffOf(rs, "한라", "2026-11"), null);
  assert.deepEqual(pendingHandoffs(rs).map((x) => [x.ym, x.carrier, x.open]), [["2026-11", "나연", 4]], "경리 할 일: 확정 전 1곳");
  const done = rs.map((o) => ({ ...o, 운송사확정: { ym: "2026-11", carrier: "나연", amt: 420000 } }));
  assert.equal(pendingHandoffs(done).length, 0, "다 확정하면 할 일 없음");
  // ↩️ 요청 회수 — 확정 전에만 · 회수하면 경리 할 일에서 빠짐
  assert.equal(canRecall(rs, "나연", "2026-11").ok, true);
  assert.equal(canRecall(done, "나연", "2026-11").ok, false, "확정된 건이 있으면 회수 불가");
  const rc = rs.map((o) => ({ ...o, 운송사넘김: { ...H, recalled: true, recalledAt: 3000, recalledBy: "dispatch@x" } }));
  assert.equal(handoffOf(rc, "나연", "2026-11").recalled, true);
  assert.equal(pendingHandoffs(rc).length, 0, "회수하면 경리 할 일 없음");
  assert.equal(canRecall(rc, "나연", "2026-11").ok, false, "이미 회수됨");
  const re = rc.map((o) => ({ ...o, 운송사넘김: { ...H, at: 4000 } }));
  assert.equal(pendingHandoffs(re).length, 1, "재요청하면 다시 할 일");
  // ✏️ 표에서 바로 고친 금액(editedAt)도 요청 후 변경에 센다
  const ed = rs.map((o, i) => ({ ...o, 운송사회신: { ...o.운송사회신, at: 500, ...(i === 1 ? { edited: true, editedAt: 1500 } : {}) } }));
  assert.equal(handoffOf(ed, "나연", "2026-11").changedAfter, 1, "바로 수정도 요청 후 변경");
}
// 📅 달 기준 — 입고일(도착한 날)로 묶기(태진 · 나연)
{
  const a = O("q1", "2026-10-30", "농협서산", "제주97아8601", "양성만", 365940, 358236); a.입고일 = "2026-11-02";
  const b = O("q2", "2026-11-30", "이마트(시화)", "전남80바1198", "김관식", 412110, 403434); b.입고일 = "2026-12-01";
  assert.equal(ymOf(a), "2026-10"); assert.equal(ymOf(a, "입고일"), "2026-11");
  assert.deepEqual(carrierRows([a, b], "나연", "2026-11").map((o) => o._id), ["q2"], "상차일 기준: 11/30 상차만 11월");
  assert.deepEqual(carrierRows([a, b], "나연", "2026-11", "입고일").map((o) => o._id), ["q1"], "입고일 기준: 11/2 입고만 11월");
  assert.deepEqual(carriersOfMonth([a, b], "2026-12", (n) => (n === "나연" ? "입고일" : "")), [{ name: "나연", count: 1 }]);
}
// 🛠 2026-12-04 정산 확정 뒤 회신이 다시 들어와도 지급액 = 확정 금액 · 확정 · 지급 완료 오더는 회신을 덮지 않음
{
  const c = O("z1", "2026-11-05", "CJ여주", "5102", "기사", 420660, 420000, "나연", { 운송사확정: { ym: "2026-11", carrier: "나연", amt: 420000 }, 운송사회신: { ym: "2026-11", carrier: "나연", amt: 430000 } });
  const l = lineOf(c, "나연", "2026-11");
  assert.equal(l.eff, 420000, "확정 뒤 새 회신이 있어도 지급액 = 확정 금액");
  assert.equal(l.margin, 660);
  assert.equal(summaryOf([l]).pay, 420000);
  assert.equal(replyLocked(c, "나연", "2026-11"), true, "확정 오더 = 회신 잠금");
  assert.equal(replyLocked(O("z2", "2026-11-05", "A", "1", "b", 1, 1, "나연", { 지급상태: "지급완료" }), "나연", "2026-11"), true, "지급 완료 = 회신 잠금");
  assert.equal(replyLocked(O("z3", "2026-11-05", "A", "1", "b", 1, 1), "나연", "2026-11"), false);
  assert.equal(replyLocked(c, "나연", "2026-10"), false, "다른 달 확정은 상관없음");
}
console.log("carrierSettle: 모두 통과");
