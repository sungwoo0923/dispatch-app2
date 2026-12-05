// ======================= src/homepageEditor/aiApi.js =======================
// 🤖 2026-12-05 홈페이지 편집기 AI — 서버 homepageAi(호출형 함수) 부르기(설명: functions/homepageAi.js)
//  호출형 규약 그대로({ data } 보내고 { result } 받기) — src/aiAssistantApi.js 와 같은 방식
import { auth, FUNCTIONS_BASE } from "../firebase";

export async function homepageAi(task, data = {}, { timeoutMs = 100000 } = {}) {
  const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), timeoutMs) : null;
  let token = "";
  try { token = (await auth.currentUser?.getIdToken()) || ""; } catch { token = ""; }
  try {
    const res = await fetch(`${FUNCTIONS_BASE}/homepageAi`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify({ data: { ...data, task } }),
      signal: ctl?.signal,
    });
    let j = {};
    try { j = await res.json(); } catch { /* 무시 */ }
    if (!res.ok || j.error) throw new Error(j.error?.message || `AI 요청 실패(${res.status})`);
    return j.result || {};
  } catch (e) {
    if (e?.name === "AbortError") throw new Error("AI 답이 늦어지고 있어요. 잠시 뒤 다시 눌러 주세요.");
    if (e instanceof TypeError) throw new Error("AI 서버에 연결하지 못했어요");
    throw e;
  } finally { if (timer) clearTimeout(timer); }
}
// 글 고치기 방식(서버 STYLES 와 같은 이름)
export const AI_STYLES = [["polish", "매끄럽게"], ["fix", "맞춤법"], ["shorter", "짧게"], ["longer", "길게"], ["friendly", "친근하게"], ["formal", "전문적으로"], ["punchy", "광고 문구처럼"], ["easy", "쉽게"]];
export const AI_LANGS = [["en", "영어"], ["ja", "일본어"], ["zh", "중국어"], ["vi", "베트남어"]];
