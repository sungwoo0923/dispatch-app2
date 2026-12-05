// ======================= src/saveTracker.js =======================
// 💾 2026-12-03 "저장 중" 표시(사용자 요청) — 배차 · 상태 변경 등은 화면에 먼저 바꿔 보여 주고 서버 저장은 뒤에서 한다(patchDispatch).
//  서버가 느리면 저장이 끝나기 전에 창을 닫아 저장이 안 된 일이 있었다(점검 중 발견).
//  · 뒤에서 저장하는 동안 화면 오른쪽 아래에 "저장 중입니다…"를 띄우고, 끝나면 "저장되었습니다"를 잠깐 보여 준다
//  · 실패하면 "저장하지 못했습니다"를 남긴다(닫기 전까지)
//  · 저장이 남아 있는 동안 창을 닫거나 새로고침하면 브라우저가 한 번 더 묻는다
let pending = 0;
let failed = 0;
let lastWhy = "net"; // 🛠 2026-12-04 정밀점검 — 실패 이유를 나눠 보여 준다(예전엔 권한 · 잠금 거부도 전부 "인터넷 연결" 문구)
// 실패 이유 → "net"(연결) · "perm"(권한) · "lock"(마감 · 지급 잠금) · "other"
export function saveFailKind(e) {
  const code = String(e?.code || "").replace(/^firestore\//, "");
  const msg = String(e?.message || e || "");
  if (/마감|지급완료|잠금|잠긴|확정/.test(msg)) return "lock";
  if (code === "permission-denied" || /permission|권한/i.test(msg)) return "perm";
  if (!code || ["unavailable", "deadline-exceeded", "cancelled", "resource-exhausted"].includes(code) || /network|offline|연결/i.test(msg)) return "net";
  return "other";
}
const FAIL_TEXT = {
  net: "인터넷 연결을 확인한 뒤 다시 저장해 주십시오",
  perm: "이 작업을 할 권한이 없습니다(관리자에게 문의해 주십시오)",
  lock: "최종마감 · 지급완료 등으로 잠긴 오더입니다",
  other: "잠시 뒤 다시 저장해 주십시오",
};
let el = null;
let hideT = null;
let showT = null;

const BOX = "position:fixed;right:18px;bottom:18px;z-index:2147483500;display:flex;align-items:center;gap:8px;height:36px;padding:0 14px;border-radius:12px;font:700 13px 'Pretendard','Noto Sans KR','Malgun Gothic',sans-serif;box-shadow:0 10px 26px rgba(11,20,40,.28);pointer-events:auto";
const SPIN = '<span style="width:13px;height:13px;border-radius:50%;border:2px solid rgba(207,224,255,.35);border-top-color:#CFE0FF;display:inline-block;animation:kpSaveSpin .8s linear infinite"></span>';

function ensure() {
  if (el || typeof document === "undefined") return el;
  if (!document.getElementById("kp-save-css")) {
    const st = document.createElement("style");
    st.id = "kp-save-css";
    st.textContent = "@keyframes kpSaveSpin{to{transform:rotate(360deg)}}";
    document.head.appendChild(st);
  }
  el = document.createElement("div");
  el.setAttribute("data-kp", "save-status");
  el.setAttribute("role", "status");
  el.style.cssText = BOX + ";display:none";
  (document.body || document.documentElement).appendChild(el);
  return el;
}

function render(kind) {
  const b = ensure();
  if (!b) return;
  clearTimeout(hideT);
  if (kind === "hide") { b.style.display = "none"; return; }
  b.style.display = "flex";
  if (kind === "saving") {
    b.style.background = "#0F1A30"; b.style.color = "#fff";
    b.innerHTML = `${SPIN}<span>저장 중입니다…${pending > 1 ? ` (${pending}건)` : ""}</span>`;
  } else if (kind === "done") {
    b.style.background = "#0F1A30"; b.style.color = "#fff";
    b.innerHTML = '<span style="color:#7FE0A8">✓</span><span>저장되었습니다</span>';
    hideT = setTimeout(() => render("hide"), 1600);
  } else if (kind === "fail") {
    b.style.background = "#9A1F15"; b.style.color = "#fff";
    b.innerHTML = `<span>저장하지 못했습니다${failed > 1 ? ` (${failed}건)` : ""} · ${FAIL_TEXT[lastWhy] || FAIL_TEXT.net}</span>`;
    const x = document.createElement("button");
    x.type = "button"; x.textContent = "✕"; x.setAttribute("aria-label", "닫기");
    x.style.cssText = "border:0;background:transparent;color:rgba(255,255,255,.8);cursor:pointer;font-size:13px;margin-left:4px";
    x.onclick = () => { failed = 0; render(pending ? "saving" : "hide"); };
    b.appendChild(x);
  }
}

function onBeforeUnload(e) {
  if (pending > 0) { e.preventDefault(); e.returnValue = ""; return ""; }
  return undefined;
}

// 뒤에서 하는 저장(promise)을 넘기면 표시를 관리한다. 같은 promise 를 그대로 돌려준다.
export function trackSave(promise) {
  if (!promise || typeof promise.then !== "function") return promise;
  pending += 1;
  if (pending === 1 && typeof window !== "undefined") window.addEventListener("beforeunload", onBeforeUnload);
  // 바로 끝나는 저장(대부분)은 깜빡이지 않게 0.4초 뒤에만 띄운다
  clearTimeout(showT);
  showT = setTimeout(() => { if (pending > 0 && !failed) render("saving"); }, 400);
  const end = (ok, err) => {
    pending = Math.max(0, pending - 1);
    if (!ok) { failed += 1; lastWhy = saveFailKind(err); }
    if (pending === 0 && typeof window !== "undefined") window.removeEventListener("beforeunload", onBeforeUnload);
    if (failed) render("fail");
    else if (pending > 0) { if (el && el.style.display !== "none") render("saving"); }
    else if (el && el.style.display !== "none") render("done");
    else clearTimeout(showT);
  };
  promise.then(() => end(true), (e) => end(false, e));
  return promise;
}
export const pendingSaves = () => pending;
