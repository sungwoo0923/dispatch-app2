// node scripts/orderSpendPreset.test.mjs — 배차현황 오더 → 지출결의서 지출 내역(src/orderSpendPreset.js)
import { orderSpendPreset, orderSpendLines } from "../src/orderSpendPreset.js";
let fail = 0;
const ok = (c, m) => { console.log(`${c ? "✓" : "✗"} ${m}`); if (!c) fail++; };
const drivers = [{ 차량번호: "서울90바5968", 정산계좌: { bank: "국민", acct: "123456789", holder: "강병조" } }];
// 업체 문의 오더 — 청구 656,193 · 영진 10% · 지게차 180,000(기사 차감, 회사가 지급) · 수작업 500,000(기사 차감, 회사가 따로 지급)
const a = { _id: "a", 상차일: "2026-11-28", 상차지명: "경동 화성터미널", 하차지명: "목포대양1187", 기사명: "강병조", 차량번호: "서울90바5968", 청구운임: "656193", 기사운임: "-89426",
  지게차비용: "180000", 지게차부담: "기사", 지게차회사: "화성지게차",
  특수운임: [{ 종류: "수작업", 이름: "수작업·인력 상하차비", 금액: 500000, 부담: "기사", 받는사람: "외부", 메모: "인력사무소" }] };
// 대기료를 기사에게 더 준 오더 — 기사운임 안에 이미 들어 있어 따로 줄이 생기면 안 된다
const b = { _id: "b", 상차일: "2026-11-27", 상차지명: "평택", 하차지명: "이천", 기사명: "김민수", 차량번호: "경기12가3456", 기사운임: "330000",
  특수운임: [{ 종류: "대기료", 이름: "대기료", 금액: 30000, 부담: "회사", 받는사람: "기사" }] };
const L = orderSpendLines([a, b], drivers);
ok(L.length === 4, `줄 4개(b 기사운임 · a 기사운임 · a 지게차 · a 인력) — ${L.length}`);
ok(L[0].orderId === "b", "상차일 순서(11/27 먼저)");
const aDrv = L.find((l) => l.orderId === "a" && l.kind === "driver");
ok(aDrv.total === "-89426" && /받을 금액/.test(aDrv.note), "기사운임 음수는 그대로 + 비고");
ok(aDrv.bank.acct === "123456789" && aDrv.bank.holder === "강병조", "기사 정산계좌 채움");
ok(L.some((l) => l.kind === "forklift" && l.total === "180000" && l.vendor === "화성지게차"), "지게차비 줄");
ok(L.some((l) => l.kind === "special" && l.total === "500000" && l.vendor === "인력사무소"), "회사가 따로 주는 특수운임 줄");
ok(!L.some((l) => l.orderId === "b" && l.kind === "special"), "기사에게 더 준 대기료는 따로 줄 없음");
const P = orderSpendPreset([a, b], drivers);
const sum = P.data.lines.reduce((s, l) => s + Number(l.total), 0);
ok(sum === 330000 - 89426 + 180000 + 500000, `합계 = 회사가 실제로 나가는 돈 ${sum.toLocaleString()}`);
ok(P.cat === "expense" && P.form === "spend" && P.data.account === "운반비" && P.data.pay === "계좌이체", "지출결의서 · 운반비 · 계좌이체");
ok(P.title === "11월 운송비 지급 (오더 2건)", `제목 — ${P.title}`);
ok(JSON.stringify(P.data.orderIds) === '["a","b"]', "오더 번호 기록");
ok(orderSpendPreset([a], drivers).title === "11/28 경동 화성터미널→목포대양1187 운송비 지급", "한 건 제목");
ok(orderSpendLines([{ _id: "z", 기사운임: "0" }], drivers).length === 0, "금액 없는 오더는 줄 없음");
ok(orderSpendLines([{ _id: "n", 상차일: "2026-11-30", 차량번호: "서울90바5968", 기사운임: "100000" }], [{ 차량번호: "서울 90바 5968", 이름: "강병조" }])[0].vendor === "강병조 서울90바5968", "기사명이 비면 기사관리 이름");
console.log(fail ? `\n${fail}개 실패` : "\norderSpendPreset: 모두 통과");
process.exit(fail ? 1 : 0);
