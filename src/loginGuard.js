// ======================= src/loginGuard.js =======================
// 🛡 2026-12-02 보안 1단계 — 로그인 무차별 시도 차단(화면 쪽). 판정 · 저장은 서버(functions/loginGuard.js)
//  · guardCheck(email): 로그인 직전 — 이 IP · 계정이 막혀 있으면 { blocked: true, leftText: "28분" }
//  · guardFail(email): 비밀번호가 틀렸을 때 — { blocked, leftText, remain(몇 번 더 틀리면 막히는지) }
//  · guardOk(email): 맞게 로그인했을 때 — 그 계정의 틀린 기록을 지운다
//  서버가 응답하지 않으면(통신 오류 · 3초 넘음) 막지 않는다 — Firebase 자체 제한(too-many-requests)이 뒤에 있다
import { FUNCTIONS_BASE, appCheck } from "./firebase";
import { getToken as getAppCheckToken } from "firebase/app-check";

async function call(action, email) {
  try {
    const headers = { "Content-Type": "application/json" };
    try { if (appCheck) { const t = await Promise.race([getAppCheckToken(appCheck, false), new Promise((r) => setTimeout(() => r(null), 1500))]); if (t?.token) headers["X-Firebase-AppCheck"] = t.token; } } catch { /* 무시 */ }
    const ctl = new AbortController(); const tm = setTimeout(() => ctl.abort(), 3000);
    const r = await fetch(`${FUNCTIONS_BASE}/loginGuard`, { method: "POST", headers, body: JSON.stringify({ action, email: String(email || "").trim().toLowerCase() }), signal: ctl.signal });
    clearTimeout(tm);
    if (!r.ok) return { blocked: false };
    return await r.json();
  } catch { return { blocked: false }; }
}
export const guardCheck = (email) => call("check", email);
export const guardFail = (email) => call("fail", email);
export const guardOk = (email) => { call("ok", email); };
export const blockedText = (left) => `보안을 위해 잠시 로그인을 막았어요. 비밀번호가 여러 번 틀렸어요. ${left || "잠시"} 뒤에 다시 해 주세요. 비밀번호가 기억나지 않으면 [비밀번호 찾기]를 눌러 주세요.`;
