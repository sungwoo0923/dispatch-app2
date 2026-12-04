// 🛠 2026-12-04 정밀점검 — JY 시트 실시간 반영 보호 규칙
//  ① 정산 · 지급이 끝난 오더: 시트 금액 · 마감월이 바뀌어도 오더는 그대로(시트반영보류에 기록) · 시트에서 줄이 없어져도 지우지 않음(missingLocked)
//  ② 금액 칸 수식 오류(#REF! 등): 그 줄의 금액으로 이미 있는 오더 금액을 바꾸지 않음
//  ③ 금액 글 읽기: "191.000" · "(191,000)" · "₩191,000" · 운송료 칸이 비고 합계만 있는 줄
//  ④ 연도 없는 마감월 "1월" — 12/31 줄이면 다음 해
//  ⑤ 시트에 못 쓴 프로그램 수정(회전 줄 등)은 _programKeys 로 남겨 다음 반영이 되돌리지 않음
//  실행: node scripts/sheetLiveLock.test.mjs
import assert from "node:assert/strict";
const M = await import("../functions/carrierMigrateCore.mjs");
const C = await import("../functions/sheetPushCore.mjs");
const JY = { ...M.DEFAULT_PRESET, ...M.PRESET_SUGGESTIONS.JY로지스틱스, year: 2026, dispatchAliases: { ...M.DEFAULT_PRESET.dispatchAliases, ...M.PRESET_SUGGESTIONS.JY로지스틱스.dispatchAliases }, vehicleGrades: { ...M.DEFAULT_PRESET.vehicleGrades, ...M.PRESET_SUGGESTIONS.JY로지스틱스.vehicleGrades } };
const HEAD = ["상차일자", "출발지", "도착지", "비고", "입고시간", "차종", "", "", "", "", "", "", "", "", "이익", "마감월", "운송사", "차량번호", "이름", "연락처"];
const row = (d, to, sg, si, sj, bk, bl, bn, close, car) => [d, "에이제이", to, si ? "대행료/50,000" : "", "당착", "11톤", sg, "", si, sj, bk, bl, "", bn, "", close, "기사직통", car, "기사", "010-1234-5678"];
const tab = () => [["AJ-베베숲"], ["충남 아산시 영인면 아산호로 496번길35"], ["", "", "", "", "", "", "매출", "", "", "", "매입"], HEAD,
  row("2026. 11. 2", "에브리데이 시화", "191,000", "50,000", "241,000", "180,000", "50,000", "230,000", "26년11월", "경북87아6032"),
  row("2026. 11. 3", "평택초저온", "145,000", "", "145,000", "140,000", "", "140,000", "26년11월", "충남80아4135"),
  row("2026. 12. 31", "구성리창고", "100,000", "", "100,000", "90,000", "", "90,000", "26년12월", "경기22나2222"),
  Array(20).fill(""), Array(20).fill("")];
const build = (t) => M.buildMigration([{ title: "에이제이", rows: t }], JY).orders;
const docs = build(tab()).map((o, i) => ({ id: `d${i}`, data: M.forOrderDoc(o, { company: "JY로지스틱스", batchId: "t", me: "test" }) }));
const find = (r, id) => r.update.find((u) => u.id === id);
let n = 0; const ok = (c, m) => { assert.ok(c, m); n += 1; };

// 기준: 그대로 읽으면 바뀔 것 없음
{ const r = M.reconcileOrders(docs, build(tab()), { lockSettled: true }); ok(r.update.length === 0 && r.create.length === 0 && r.missing.length === 0, "그대로면 변화 없음"); }

// ③ 금액 글
ok(M.parseMoney("191.000").n === 191000, "191.000 → 191000");
ok(M.parseMoney("(191,000)").n === -191000, "(191,000) → 음수");
ok(M.parseMoney("₩191,000").n === 191000 && !M.parseMoney("₩191,000").note, "₩ 기호");
ok(M.parseMoney("#REF!").error === true, "#REF! = 못 읽음");
ok(M.parseMoney("3.5만").n === 35000 && M.parseMoney("180,000 착불").note === "착불", "기존 규칙 그대로");

// ② 운송료 #REF! → 금액 안 바뀜, 보류 기록
{ const t = tab(); t[4][6] = "#REF!"; const r = M.reconcileOrders(docs, build(t), { lockSettled: true });
  const u = find(r, "d0"); ok(!u || !("청구운임" in u.patch), "#REF! 줄은 청구운임을 바꾸지 않음"); }
// 운송료 칸이 비고 합계만 있으면 합계를 따름(대행료만 청구되던 문제)
{ const t = tab(); t[4][6] = ""; const o = build(t)[0]; ok(o.청구운임 === "241000", `운송료 빈칸 · 합계 241,000 → ${o.청구운임}`); }

// ① 정산 끝난 오더
const paid = docs.map((d) => (d.id === "d0" ? { id: d.id, data: { ...d.data, 지급상태: "지급완료", 지급일: "2026-12-01", 정산상태: "정산완료" } } : d));
ok(M.settledLockOf(paid[0].data) && !M.settledLockOf(docs[1].data), "settledLockOf");
ok(!M.settledLockOf({ 마감월: "2026-11" }), "마감월만 있는 오더는 잠그지 않음(JY 시트 오더는 늘 마감월이 있다)");
{ const t = tab(); t[4][6] = "300,000"; t[4][9] = "350,000"; t[4][15] = "26년12월";
  const r = M.reconcileOrders(paid, build(t), { lockSettled: true }); const u = find(r, "d0");
  ok(u && !("청구운임" in u.patch) && !("마감월" in u.patch), "정산 끝난 오더 금액 · 마감월 그대로");
  ok(u.patch.시트반영보류 && u.patch.시트반영보류.keys.includes("청구운임"), "무엇을 미뤘는지 기록");
  const r2 = M.reconcileOrders(paid, build(t)); ok(find(r2, "d0")?.patch.청구운임 === "350000", "lockSettled 없이는 예전처럼 따름(수동 [시트 금액으로 맞추기] 등)"); }
{ const t = tab(); t.splice(4, 1); t.push(Array(20).fill(""));
  const r = M.reconcileOrders(paid, build(t), { lockSettled: true });
  ok(!r.missing.some((e) => e.id === "d0") && r.missingLocked.some((e) => e.id === "d0"), "정산 끝난 오더는 지울 목록에서 빠짐"); }
// 정산 안 끝난 오더는 그대로 시트를 따름
{ const t = tab(); t[5][6] = "150,000"; t[5][9] = "150,000"; const r = M.reconcileOrders(paid, build(t), { lockSettled: true });
  ok(find(r, "d1")?.patch.청구운임 === "150000", "일반 오더는 시트 금액을 따름"); }

// 날짜 칸만 지운 줄 — 지울 오더가 아니라 '날짜 없음'(functions/sheetLiveOrders.js 가 이 줄의 오더는 지우지 않는다)
{ const t = tab(); t[4][0] = ""; const b = M.buildMigration([{ title: "에이제이", rows: t }], JY);
  ok(b.noDateRows.includes("에이제이!5"), "날짜만 빈 줄 → noDateRows");
  const t2 = tab(); t2[4] = Array(20).fill(""); t2[4][15] = "26년11월"; t2[4][6] = "0";
  ok(!M.buildMigration([{ title: "에이제이", rows: t2 }], JY).noDateRows.length, "0원 · 마감월만 있는 줄은 그냥 빈 줄"); }
// 하차일 탭(에이제이) 마감월 칸이 비면 청구월 = 하차월
{ const t = tab(); t[4][15] = ""; t[4][0] = "2026. 12. 1"; t[4][4] = "야상"; const o = build(t)[0]; ok(o.마감월 === "2026-12" && o.상차일 === "2026-11-30", `빈 마감월 → 하차월(${o.상차일} · ${o.마감월})`); }

// ④ 연도 없는 마감월
{ const t = tab(); t[6][15] = "1월"; ok(build(t)[2].마감월 === "2027-01", "12/31 줄 '1월' → 2027-01"); }
{ const t = tab(); t[5][15] = "11월"; ok(build(t)[1].마감월 === "2026-11", "'11월' → 2026-11"); }

// ⑤ 시트에 못 쓴 수정 — 회전 줄처럼 쓸 수 없으면 _programKeys 로 남긴다
{ const ctx = C.makePushContext([{ title: "에이제이", rows: tab() }], JY, {});
  const cur = ctx.built.orders[1]; cur.이전줄수 = 2; // 회전으로 묶인 줄로 가정
  const before = docs[1].data; const after = { ...before, 청구운임: "170000" };
  const plan = C.planUpdate(ctx, before, after, {});
  ok(!plan.ok && plan.docPatch && plan.docPatch._programKeys.includes("청구운임"), "못 쓴 칸을 _programKeys 로");
  const r = M.reconcileOrders([{ id: "d1", data: { ...after, ...plan.docPatch } }], build(tab()));
  ok(!find(r, "d1") || !("청구운임" in find(r, "d1").patch), "다음 실시간 반영이 되돌리지 않음"); }

console.log(`sheetLiveLock: 모두 통과(${n})`);
