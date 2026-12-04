// node scripts/mobileSaveRules.test.mjs — 모바일 저장 전 돈 규칙(src/mobile/mobileSaveRules.js)이 PC patchDispatch 와 같은지
import assert from "node:assert/strict";
import { mobilePreSave, mobileDeleteOk, setMobileSaveCtx, mobileFinalBypass, blackDriverMsg, warnBlackDriver, _resetPaidAck } from "../src/mobile/mobileSaveRules.js";
import { PAID_FARE_LOCK_MSG } from "../src/payCore.js";

let alerts = [], asks = [], answer = true;
setMobileSaveCtx({ alert: (m) => alerts.push(m), confirm: async (m) => { asks.push(m); return answer; }, by: "a@b.c" });
const reset = () => { alerts = []; asks = []; answer = true; _resetPaidAck(); };
let n = 0; const t = async (name, fn) => { reset(); await fn(); n += 1; console.log("✓", name); };

const paid = { 지급상태: "지급완료", 기사운임: 100000, 청구운임: 150000, 차량번호: "서울12가3456", 이름: "홍길동", 배차상태: "배차완료" };

await t("경리 예외 기준 = PC finalBypass", () => {
  assert.equal(mobileFinalBypass(["user"], ""), false);
  assert.equal(mobileFinalBypass(["user", "acctStaff"], ""), true);
  assert.equal(mobileFinalBypass(["admin"], "경리팀"), true);
  assert.equal(mobileFinalBypass(["totalMaster"]), true);
});

await t("사무원(user)은 지급완료 오더 기사운임 변경 막힘", async () => {
  setMobileSaveCtx({ role: "user", bypass: false });
  const r = await mobilePreSave(paid, { 기사운임: 120000 });
  assert.equal(r, null);
  assert.deepEqual(alerts, [PAID_FARE_LOCK_MSG]);
});

await t("관리자는 묻고 지급액 고정 · 운임 변경 표시", async () => {
  setMobileSaveCtx({ role: "admin", bypass: false });
  const p = { 기사운임: 120000 };
  const r = await mobilePreSave(paid, p);
  assert.equal(r, p);
  assert.equal(asks.length, 1);
  assert.equal(p.지급액, 100000);
  assert.deepEqual(p.운임변경.기사, [100000, 120000]);
  assert.equal(p.운임변경.by, "a@b.c");
});

await t("관리자가 취소하면 저장 안 함", async () => {
  setMobileSaveCtx({ role: "admin", bypass: false }); answer = false;
  assert.equal(await mobilePreSave(paid, { 차량번호: "" }), null);
});

await t("여러 건은 한 번만 묻는다(10초)", async () => {
  setMobileSaveCtx({ role: "admin", bypass: false });
  await mobilePreSave(paid, { 차량번호: "" });
  const p2 = { 차량번호: "" };
  await mobilePreSave({ ...paid }, p2);
  assert.equal(asks.length, 1);
  assert.ok(p2.지급후취소);
});

await t("고정노선 금액을 지우면 비움 표시", async () => {
  const p = { 청구운임: 0 };
  await mobilePreSave({ 배차표Id: "rb1", 청구운임: 50000 }, p);
  assert.equal(p.청구운임비움, true);
});

await t("지급 안 한 오더는 묻지 않음", async () => {
  const p = { 기사운임: 1 };
  assert.equal(await mobilePreSave({ 기사운임: 2 }, p), p);
  assert.equal(asks.length + alerts.length, 0);
});

await t("삭제 전 확인", async () => {
  assert.equal(await mobileDeleteOk([{ 기사운임: 1 }]), true);
  assert.equal(asks.length, 0);
  answer = false;
  assert.equal(await mobileDeleteOk([paid]), false);
  assert.equal(asks.length, 1);
});

await t("블랙 기사 경고", () => {
  const drivers = [{ 차량번호: "서울 12가 3456", 등급: "블랙", 이름: "김" }, { 차량번호: "11나1111", 등급: "일반" }];
  assert.ok(blackDriverMsg(drivers, "서울12가3456"));
  assert.equal(blackDriverMsg(drivers, "11나1111"), "");
  assert.equal(warnBlackDriver(drivers, "서울12가3456", "서울12가 3456"), false); // 같은 차량은 다시 알리지 않음
  assert.equal(warnBlackDriver(drivers, "서울12가3456", ""), true);
  assert.equal(alerts.length, 1);
});

console.log(`mobileSaveRules: ${n}개 통과`);
