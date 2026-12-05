// ===================== 오더 저장 공용 래퍼 =====================
// ⭐ 여러 사용자 실시간 일치용 — orders/dispatch 오더 문서를 고칠 때마다 수정시각(_lastModified)을
// 자동으로 남긴다. 다른 사용자 화면은 "앱을 연 뒤 수정된 오더"를 이 시각으로 실시간으로 받으므로,
// 최근 7일보다 예전 날짜 오더를 고쳐도 모두에게 바로 반영된다(저장 코드마다 따로 넣지 않아도 됨).
// 그 외 컬렉션·하위 컬렉션(첨부 등)은 그대로 저장한다.
// ⚠️ 로그인 없이 쓰는 업로드 링크 페이지는 보안규칙상 정해진 필드만 바꿀 수 있어 이 래퍼를 쓰지 않는다.
import { updateDoc as fbUpdateDoc, setDoc as fbSetDoc } from "firebase/firestore";

const ORDER_COLS = new Set(["orders", "dispatch"]);
const isOrderDocRef = (ref) => !!(ref && ref.parent && ORDER_COLS.has(ref.parent.id) && !ref.parent.parent);
// 🛠 2026-12-04 정밀점검 — 화면끼리 주고받는 표시(__system: 정산 · 자동 기록)는 오더 문서에 남기지 않는다
const stamp = (ref, data) => {
  if (!(isOrderDocRef(ref) && data && typeof data === "object" && !Array.isArray(data))) return data;
  let out = data;
  if ("__system" in out) { out = { ...out }; delete out.__system; }
  if (!("_lastModified" in out)) out = { ...out, _lastModified: Date.now() };
  return out;
};

// 🔒 2026-11-16 최종마감 잠금(PC · 모바일 공통) — 화면이 setOrderGuard(fn)로 검사기를 넣어 둔다(src/closeInbox.jsx useFinalLockGuard)
//  fn(ref, data) → 막을 때 안내 문구 · 아니면 null. 막히면 저장하지 않고 오류(code "final-locked")를 낸다
let GUARD = null;
export const setOrderGuard = (fn) => { GUARD = typeof fn === "function" ? fn : null; };
const guardOf = async (ref, data) => {
  if (!GUARD || !isOrderDocRef(ref) || !data || typeof data !== "object" || Array.isArray(data)) return;
  const msg = await GUARD(ref, data);
  // 자동 기록(__system)은 사람이 누른 저장이 아니라 알림 창을 띄우지 않는다(배차현황을 열기만 해도 알림이 여러 번 떴다)
  if (msg) { if (!data.__system) { try { window.alert(msg); } catch { /* 무시 */ } } throw Object.assign(new Error(msg), { code: "final-locked" }); }
};

// 🚛 2026-11-23 저장 직전에 값을 고쳐 넣는 자리(PC · 모바일 공통) — 지입차 배차 시 배차방식 자동(src/fleetDispatchWay.jsx)
//  fn(ref, data, { merge }) → 고친 data(그대로면 같은 객체). 실패하면 원래 값으로 저장한다(저장 자체는 막지 않음)
let TRANSFORM = null;
export const setOrderTransform = (fn) => { TRANSFORM = typeof fn === "function" ? fn : null; return () => { if (TRANSFORM === fn) TRANSFORM = null; }; };
const transformOf = async (ref, data, opts) => {
  if (!TRANSFORM || !isOrderDocRef(ref) || !data || typeof data !== "object" || Array.isArray(data)) return data;
  try { return (await TRANSFORM(ref, data, opts)) || data; } catch { return data; }
};

export async function updateDoc(ref, data, ...rest) {
  // updateDoc(ref, "필드", 값, ...) 형태는 그대로 통과
  if (typeof data === "string") return fbUpdateDoc(ref, data, ...rest);
  data = await transformOf(ref, data, { update: true });
  await guardOf(ref, data);
  return fbUpdateDoc(ref, stamp(ref, data), ...rest);
}

export async function setDoc(ref, data, options) {
  data = await transformOf(ref, data, { merge: !!options?.merge });
  await guardOf(ref, data);
  return options === undefined ? fbSetDoc(ref, stamp(ref, data)) : fbSetDoc(ref, stamp(ref, data), options);
}
// 지우기 전에 — [{ col, id }] 중 최종마감 오더가 있으면 안내 문구(삭제 진행 창이 부른다)
let DEL_GUARD = null;
export const setDeleteGuard = (fn) => { DEL_GUARD = typeof fn === "function" ? fn : null; };
export const deleteGuardOf = async (items) => (DEL_GUARD ? DEL_GUARD(items) : null);
