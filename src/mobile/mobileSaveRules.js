// ======================= src/mobile/mobileSaveRules.js =======================
// 🛠 2026-12-04 PC와 같게 — 모바일 오더 저장 전 돈 규칙(PC patchDispatch · removeDispatch와 같은 src/payCore.js 함수)
//  · 지급완료 오더의 기사운임 — 사무원(user)은 못 바꾼다(PAID_FARE_LOCK_MSG) · 관리자는 한 번 묻고 지급액 고정(extra)
//  · 고정노선 금액을 일부러 지우면 표시(fareClearFlags) · 배차완료 오더 운임 변경 표시(fareChangeMark)
//  · 지급완료 오더 삭제 전 확인(paidDeleteWarn) · 블랙 기사 차량번호 경고
//  권한(role) · 경리 예외(bypass)는 MobileApp 이 setMobileSaveCtx 로 넣어 둔다(작은 화면 컴포넌트들은 props 없이 같이 쓴다)
import { paidEditGuard, paidDeleteWarn, fareChangeMark, paidFareLocked, PAID_FARE_LOCK_MSG } from "../payCore.js";
import { fareClearFlags } from "../../functions/carrierFareCore.mjs";

const dlgAlert = (m) => { try { window.alert(m); } catch { /* 무시 */ } };
const dlgConfirm = async (m) => { try { return window.confirm(m); } catch { return false; } };
let CTX = { role: "", bypass: false, by: "", alert: dlgAlert, confirm: dlgConfirm };
export const setMobileSaveCtx = (c = {}) => { CTX = { ...CTX, ...c }; };
export const getMobileSaveCtx = () => CTX;

// PC finalBypass 와 같은 기준(통합관리자 · 경리 역할 · 경리/회계/정산 부서)
const BYPASS_ROLES = ["hrAcct", "allMgr", "acct", "accounting", "test", "acctStaff"];
export const mobileFinalBypass = (roles = [], team = "") =>
  roles.some((r) => r === "totalMaster" || BYPASS_ROLES.includes(r)) || /경리|회계|정산/.test(String(team || ""));

export const kstToday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);

// 여러 건을 한 번에 고쳐도 창이 줄줄이 뜨지 않게(PC confirmPaidEdit 과 같게 — 한 번 [네]면 10초 동안 다시 묻지 않는다)
let ackUntil = 0; let asking = null;
const confirmPaid = (msg) => {
  if (Date.now() < ackUntil) return Promise.resolve(true);
  if (asking) return asking;
  asking = Promise.resolve(CTX.confirm(msg, { title: "이미 지급한 오더예요", okText: "네", cancelText: "취소" }))
    .then((ok) => { if (ok) ackUntil = Date.now() + 10000; return !!ok; })
    .finally(() => { setTimeout(() => { asking = null; }, 0); });
  return asking;
};
export const _resetPaidAck = () => { ackUntil = 0; asking = null; }; // 테스트용

// 저장 직전 — patch 를 그대로 고쳐(지급액 고정 · 표시 칸) 돌려준다. 막히거나 취소하면 null(저장하지 않음)
//  prev: 고치기 전 오더 · patch: 이번에 저장할 칸(Firestore 에 그대로 쓰는 객체)
export async function mobilePreSave(prev, patch) {
  if (!patch || !prev) return patch;
  if (!("지급상태" in patch) || patch.지급상태 === prev.지급상태) {
    if (paidFareLocked(CTX.role, CTX.bypass, prev, patch)) { CTX.alert(PAID_FARE_LOCK_MSG); return null; }
    const g = paidEditGuard(prev, patch, kstToday());
    if (g.warn && !(await confirmPaid(g.warn))) return null;
    Object.assign(patch, g.extra);
  }
  Object.assign(patch, fareClearFlags(prev, patch));
  const fc = fareChangeMark(prev, patch, { by: CTX.by || "" });
  if (fc) patch.운임변경 = fc.clear ? null : fc;
  return patch;
}

// 지우기 전 — 지급완료 오더가 있으면 한 번 묻는다(false 면 지우지 않음)
export async function mobileDeleteOk(list = []) {
  // 🛠 2026-12-04 정밀점검 — 최종마감 오더는 여기서 먼저 막는다(기사 알림 · 운행기록 보관 · 화주사 사본 삭제 · '삭제 완료'가 먼저 나가고 실제 삭제만 조용히 막히던 문제)
  try {
    const { deleteGuardOf } = await import("../orderWrite.js");
    const items = (list || []).filter(Boolean).map((o) => ({ col: o.__col || "orders", id: o.id || o._id })).filter((x) => x.id);
    const lockMsg = items.length ? await deleteGuardOf(items) : null;
    if (lockMsg) { CTX.alert(lockMsg); return false; }
  } catch { /* 검사기를 못 불러오면 아래 삭제 단계가 한 번 더 막는다 */ }
  const w = paidDeleteWarn((list || []).filter(Boolean));
  if (!w) return true;
  return !!(await CTX.confirm(w, { title: "이미 지급한 오더예요", okText: "지우기", cancelText: "취소", danger: true }));
}

// 🚫 블랙 기사 차량번호 — 경고 문구(아니면 "") · PC patchDispatch 와 같은 기준(차량번호 공백 무시 · 등급 "블랙")
export function blackDriverMsg(drivers = [], plate = "") {
  const p = String(plate || "").replace(/\s+/g, "");
  if (!p) return "";
  const d = (drivers || []).find((x) => String(x?.차량번호 || "").replace(/\s+/g, "") === p);
  if (!d || d.등급 !== "블랙") return "";
  return `블랙 기사 알림\n\n차량번호: ${d.차량번호}\n이름: ${d.이름 || "-"}\n전화번호: ${d.전화번호 || "-"}\n\n블랙 등급 기사입니다. 배차에 주의해 주세요.`;
}
export function warnBlackDriver(drivers, plate, prevPlate = "") {
  const n = (v) => String(v || "").replace(/\s+/g, "");
  if (n(plate) === n(prevPlate)) return false;
  const m = blackDriverMsg(drivers, plate);
  if (m) CTX.alert(m);
  return !!m;
}
