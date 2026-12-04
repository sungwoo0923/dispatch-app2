// 🤝 운송사정산(일반형) 계산 테스트 — node scripts/carrierDesk.test.mjs
//  A 화주 → 우리 → C 운송사: 일반 배차(오더.운송업체) + 고정노선(추가정보.운송업체)을 같이 정산
import assert from "node:assert/strict";
import { carrierNotice, deskRows, deskCarriers, deskTotals, deskYmOf, plateHistory, assignCandidates, assignPatch, cleanCarrierName, deskExportAoa, stageOf, billOf, lineOf, summaryOf } from "../src/carrierDeskCore.js";
import { matchReply } from "../src/carrierSettleCore.js";

const G = (id, load, drop, plate, sale, pay, carrier, extra = {}) => ({ _id: id, 상차일: load, 하차일: drop, 하차지명: `하차${id}`, 차량번호: plate, 이름: `기사${id}`, 청구운임: String(sale), 기사운임: String(pay), 배차상태: "배차완료", ...(carrier ? { 운송업체: carrier } : {}), ...extra });
const R = (id, load, plate, sale, pay, carrier) => ({ _id: id, 배차표Id: "rb", 상차일: load, 입고일: load, 하차지명: `하차${id}`, 차량번호: plate, 이름: "", 청구운임: String(sale), 기사운임: String(pay), 추가정보: { 운송업체: carrier } });
const orders = [
  G("a", "2026-11-03", "2026-11-03", "경기12가3456", 300000, 270000, "씨로지스"),
  G("b", "2026-11-05", "2026-11-06", "서울34나5678", 500000, 460000, "씨로지스"),
  G("c", "2026-10-31", "2026-11-01", "경기12가3456", 200000, 180000, "씨로지스"), // 상차 10월 · 하차 11월
  R("d", "2026-11-07", "전남81바6691", 420660, 420000, "씨로지스"),
  G("e", "2026-11-08", "2026-11-08", "인천77다1111", 250000, 230000, "디트랜스"),
  G("f", "2026-11-09", "2026-11-09", "경기12가3456", 300000, 0, ""), // 운송사 미지정 · 예전에 씨로지스로 쓴 차
  G("g", "2026-11-10", "2026-11-10", "부산11라2222", 300000, 280000, ""), // 미지정 · 우리 기사 아님
  G("h", "2026-11-10", "2026-11-10", "대구22마3333", 300000, 280000, ""), // 미지정 · 우리 기사
  G("j", "2026-11-12", "2026-11-12", "광주33바4444", 300000, 280000, "", { 지급상태: "지급완료" }), // 이미 기사에게 지급 → 후보 아님
  G("i", "2026-11-11", "2026-11-11", "경기12가3456", 300000, 270000, "씨로지스", { 배차상태: "배차취소" }),
];

// 정산월 — 기본(상차일 · 마감월) / 하차일
assert.equal(deskYmOf(orders[2]), "2026-10");
assert.equal(deskYmOf(orders[2], "하차일"), "2026-11");
assert.equal(deskYmOf(orders[3], "입고일"), "2026-11", "태진형 입고일 기준도 하차일로 본다");

// 대상 — 일반 + 고정노선 · 취소 제외 · 상차일 순
assert.deepEqual(deskRows(orders, "씨로지스", "2026-11").map((o) => o._id), ["a", "b", "d"]);
assert.deepEqual(deskRows(orders, " 씨 로지스", "2026-11", "하차일").map((o) => o._id), ["c", "a", "b", "d"], "하차일 기준이면 10/31 상차 · 11/1 하차도 11월");
assert.deepEqual(deskRows(orders, "씨로지스", "2026-11", "", "일반배차").map((o) => o._id), ["a", "b"]);
assert.deepEqual(deskRows(orders, "씨로지스", "2026-11", "", "고정노선").map((o) => o._id), ["d"]);

// 업체 목록 — 매입 큰 순 · 합계 · 단계
const list = deskCarriers(orders, "2026-11");
assert.deepEqual(list.map((c) => [c.name, c.count, c.route, c.general, c.sale, c.pay, c.margin, c.stage]), [
  ["씨로지스", 3, 1, 2, 1220660, 1150000, 70660, "정산 대기"],
  ["디트랜스", 1, 0, 1, 250000, 230000, 20000, "정산 대기"],
]);
const tot = deskTotals(list);
assert.deepEqual([tot.carriers, tot.count, tot.sale, tot.pay, tot.margin, tot.open], [2, 4, 1470660, 1380000, 90660, 2]);

// 단계
assert.equal(stageOf({ count: 0 }, 0), "없음");
assert.equal(stageOf({ count: 2, done: 0, check: 0, replied: 1 }, 0), "청구 대조");
assert.equal(stageOf({ count: 2, done: 0, check: 1, replied: 2 }, 0), "확인 필요");
assert.equal(stageOf({ count: 2, done: 2, check: 0, replied: 2 }, 0), "정산 확정");
assert.equal(stageOf({ count: 2, done: 2, check: 0, replied: 2 }, 2), "지급 완료");

// 회신 · 확정 · 지급 → 단계
const ym = "2026-11";
const withReply = orders.map((o) => (o._id === "a" ? { ...o, 운송사회신: { ym, carrier: "씨로지스", amt: 270000 } } : o._id === "b" ? { ...o, 운송사회신: { ym, carrier: "씨로지스", amt: 470000 } } : o));
const c1 = deskCarriers(withReply, ym).find((c) => c.name === "씨로지스");
assert.equal(c1.stage, "확인 필요", "b 금액 상이");
assert.equal(c1.replied, 2);
const sum = summaryOf(deskRows(withReply, "씨로지스", ym).map((o) => lineOf(o, "씨로지스", ym)));
assert.equal(sum.pay, 270000 + 470000 + 420000, "지급 합계는 회신 금액 반영");
const allDone = deskRows(orders, "씨로지스", ym).map((o) => ({ ...o, 운송사확정: { ym, carrier: "씨로지스", amt: o.기사운임 }, 지급상태: "지급완료", 운송사지급: { ym, carrier: "씨로지스" } }));
assert.equal(deskCarriers(allDone, ym)[0].stage, "지급 완료");

// 계산서 수취
assert.equal(billOf([{ 운송사계산서: { ym, carrier: "씨로지스", date: "2026-12-05", at: 1 } }, { 운송사계산서: { ym, carrier: "씨로지스", date: "2026-12-06", at: 2 } }], "씨 로지스", ym).date, "2026-12-06");
assert.equal(billOf([{ 운송사계산서: { ym: "2026-10", carrier: "씨로지스", at: 1 } }], "씨로지스", ym), null);

// 차량 이력 · 지정 후보
const hist = plateHistory(orders);
assert.equal(hist.get("경기12가3456").name, "씨로지스");
assert.equal(hist.get("경기12가3456").n, 2, "취소 오더는 이력에서 빼고 운송사 없는 오더도 뺀다");
const cand = assignCandidates(orders, ym, { ownPlates: new Set(["대구22마3333"]) });
assert.deepEqual(cand.map((c) => [c.id, c.suggest, c.external]), [["f", "씨로지스", true], ["g", "", true], ["h", "", false]], "추천 있는 오더 → 외부 차량 → 나머지");

// 이름 정리 · 지정 저장값
assert.equal(cleanCarrierName("  (주)씨  로지스 "), "씨 로지스");
assert.equal(cleanCarrierName("주식회사 디트랜스"), "디트랜스");
assert.deepEqual(assignPatch(orders[5], "씨로지스"), { 운송업체: "씨로지스", __system: true });
assert.deepEqual(assignPatch(orders[5], ""), { 운송업체: "", __system: true }, "해제");
assert.equal(assignPatch(orders[3], "x"), null, "고정노선은 시트가 정한다");

// 내보내기 → 업체 회신(같은 파일에 금액만 고쳐서) → 대조
const rows = deskRows(orders, "씨로지스", ym);
const aoa = deskExportAoa(rows, { carrier: "씨로지스", ym });
assert.deepEqual(aoa[1].slice(9, 11), ["청구운임", "씨로지스청구운임"]);
assert.equal(aoa[2][9], 270000, "청구운임 칸 = 우리가 줄 금액(화주 청구 금액은 내보내지 않음)");
assert.ok(!aoa.flat().includes(300000), "화주 청구운임(300,000)은 파일에 없다");
assert.equal(aoa.at(-1)[9], 1150000);
const reply = aoa.map((r, i) => (i === 3 ? r.map((v, j) => (j === 10 ? 470000 : j === 11 ? "대기료 1만" : v)) : r));
const mr = matchReply(reply, rows, "씨로지스");
assert.equal(mr.matched.length, 3);
assert.deepEqual(mr.matched.find((m) => m.id === "b"), { id: "b", amt: 470000, note: "대기료 1만" });

// 미지급 · 미입력
{
  const c = deskCarriers([...orders, G("k", "2026-11-15", "2026-11-15", "경기99가0000", 300000, 0, "씨로지스")], ym).find((x) => x.name === "씨로지스");
  assert.equal(c.noPay, 1, "우리 금액 · 업체 청구 둘 다 없는 오더");
  assert.equal(c.unpaid, 1150000);
  assert.equal(c.unpaidN, 4);
  assert.equal(deskTotals([c]).noPay, 1);
}
// 안내 문구 — 업체용 문체 · 부가세 · 기간
{
  const t = carrierNotice({ carrier: "씨로지스", ym, lines: deskRows(orders, "씨로지스", ym).map((o) => lineOf(o, "씨로지스", ym)), company: "우리운송" });
  assert.ok(t.includes("· 운송 건수: 3건") && t.includes("공급가액: 1,150,000원") && t.includes("부가세: 115,000원") && t.includes("(11.03 ~ 11.07)"));
  assert.ok(!/해요|돼요/.test(t), "업체에 보내는 글은 ~합니다 체");
}

// ↩️ 정산 요청 · 회수 — 운송사 카드에 요청 상태
{
  const h = { ym, carrier: "씨로지스", at: 10, by: "a" };
  const req = orders.map((o) => (["a", "b", "d"].includes(o._id) ? { ...o, 운송사넘김: h } : o));
  assert.equal(deskCarriers(req, ym).find((c) => c.name === "씨로지스").handoff.recalled, undefined);
  const rec = req.map((o) => (o.운송사넘김 ? { ...o, 운송사넘김: { ...h, recalled: true, recalledAt: 20 } } : o));
  assert.equal(deskCarriers(rec, ym).find((c) => c.name === "씨로지스").handoff.recalled, true);
  assert.equal(deskCarriers(req, ym).find((c) => c.name === "디트랜스").handoff, null);
}

// 용차지급관리에서 이미 지급한 오더(운송사지급 없음)도 지급 완료로 본다
{
  const viaPayout = deskRows(orders, "디트랜스", ym).map((o) => ({ ...o, 지급상태: "지급완료" }));
  const c = deskCarriers(viaPayout, ym)[0];
  assert.equal(c.stage, "지급 완료");
  assert.equal(c.unpaid, 0);
}

console.log("carrierDesk.test.mjs — 모두 통과");
