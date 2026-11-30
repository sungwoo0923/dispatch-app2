// ======================= src/tabOpen.js =======================
// ⌨ 2026-11-30 사용자 요청 — Tab 으로 드롭다운 칸에 들어오면 목록이 바로 열린다
//  · cameByTab(): 방금 Tab 키로 포커스가 옮겨졌는지(마우스 클릭 · 코드로 옮긴 포커스는 false)
//  · tabFrom(el, shift): 열린 목록에서 Tab 을 눌렀을 때 — 그 칸(el)에서 Tab 을 누른 것처럼 다음(Shift면 앞) 칸으로
//    화면에 자체 Tab 순서가 있으면(오더등록 [data-kp-order-form]) 그 순서를 따르고, 없으면 문서 순서대로
//  · 기본 <select> 는 Tab 으로 들어오면 showPicker() 로 목록을 연다(지원하는 브라우저만)
let lastTabAt = 0;
export const cameByTab = () => Date.now() - lastTabAt < 600;

const TABBABLE = 'a[href], button, input:not([type=hidden]), select, textarea, [tabindex]';
const visible = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";

export function tabFrom(el, shift = false) {
  if (!el) return;
  try { el.focus({ preventScroll: true }); } catch { /* 무시 */ }
  const ev = new KeyboardEvent("keydown", { key: "Tab", code: "Tab", shiftKey: !!shift, bubbles: true, cancelable: true });
  el.dispatchEvent(ev);
  if (ev.defaultPrevented) return; // 화면 자체 Tab 순서가 처리했다
  const list = [...document.querySelectorAll(TABBABLE)].filter((x) => !x.disabled && x.tabIndex >= 0 && visible(x) && !x.closest("[inert]"));
  const i = list.indexOf(el);
  if (i < 0) return;
  const next = list[i + (shift ? -1 : 1)];
  if (next) next.focus();
}

if (typeof document !== "undefined" && !window.__kpTabOpen) {
  window.__kpTabOpen = true;
  document.addEventListener("keydown", (e) => { if (e.key === "Tab") lastTabAt = Date.now(); }, true);
  document.addEventListener("focusin", (e) => {
    const t = e.target;
    if (!cameByTab() || !t || t.tagName !== "SELECT" || t.disabled || t.multiple || t.size > 1) return;
    try { t.showPicker?.(); } catch { /* 사용자 동작이 없거나 지원하지 않는 브라우저 */ }
  });
}
