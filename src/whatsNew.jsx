// ======================= src/whatsNew.jsx =======================
// ✨ 2026-12-01 새 기능 · 이름 변경 안내(NEW 표시) — 사용자 요청
//  · 새로 생기거나 이름이 바뀐 버튼 · 메뉴에 <NewMark id="..."> 를 씌우면 NEW 표시와 빛이 지나가는 효과가 붙는다.
//  · 처음 누르면 설명 창(전문 문체)을 먼저 띄우고, [확인]을 누르면 원래 동작이 이어진다. 한 번 본 항목은 그 계정에서 다시 뜨지 않는다.
//  · 기록: users/{uid}.seenNew.{id} = 본 시각(계정마다 · 기기 상관없음) + 이 기기 localStorage(화면이 먼저 뜨도록).
//  · 새 항목은 아래 WHATS_NEW 에 한 줄 추가하고 화면에서 <NewMark id> 로 감싼다. 이름 변경은 from(이전 이름)만 적으면 된다.
//  · ⚠ 30일이 지나면 저절로 표시하지 않는다(오래된 NEW 가 화면에 남지 않게).
import React from "react";
import { createPortal } from "react-dom";
import { doc, onSnapshot, setDoc } from "firebase/firestore";
import { auth, db } from "./firebase";

export const WHATS_NEW = {
  "settle-sheet-cmp": { date: "2026-12-04", kind: "new", title: "시트와 대조",
    body: ["구글시트와 연동된 회사에서, 해당 월 · 해당 거래처의 오더를 시트와 한 줄씩 대조하는 기능입니다.", "금액 다름 · 시트에만 있는 줄 · 프로그램에만 있는 오더 · 청구 없이 매입만 있는 줄(손실)을 나누어 보여 줍니다.", "금액이 다른 오더는 선택 후 [시트 금액으로 맞추기]로 시트 금액에 맞출 수 있습니다(관리자). 시트 내용은 변경되지 않습니다."] },
  "settle-carry": { date: "2026-12-01", kind: "new", title: "이월",
    body: ["거래명세서에서 오더를 익월 정산으로 이월할 수 있습니다.", "이월할 오더의 체크를 해제한 후 [이월]을, 거래처 전체는 [전체 이월]을 누릅니다. 이월할 정산월은 익월이 기본이며 2 · 3개월 뒤 또는 직접 입력으로 지정할 수 있습니다. 해당 월 명세서에 ‘이월’ 표시와 함께 포함됩니다.", "이월한 오더는 익월 명세서에서 체크 해제 후 [이월 취소]로 되돌릴 수 있습니다. 정산 담당자는 최종마감 상태에서도 일시해제 없이 처리됩니다."] },
  "settle-done": { date: "2026-12-01", kind: "rename", from: "마감", title: "정산 완료",
    body: ["명세서 마지막 단계의 명칭이 변경되었습니다.", "수정 잠금을 뜻하는 ‘최종마감’과 구분하기 위한 변경이며, 기능은 동일합니다."] },
  "settle-bulk-done": { date: "2026-12-01", kind: "rename", from: "일괄 마감", title: "일괄 정산 완료",
    body: ["선택한 거래처의 해당 월 정산을 한 번에 완료 처리하는 기능입니다. 기능은 동일합니다."] },
  "settle-upload": { date: "2026-12-01", kind: "rename", from: "업체 명세서 비교", title: "명세서 업로드",
    body: ["거래처가 보낸 명세서(엑셀 · CSV · 캡처)를 올려 당사 오더와 한 줄씩 대조하는 기능입니다.", "차이가 있는 항목은 빨간 테두리로 표시되며, 바로 수정할 수 있습니다."] },
  "settle-query": { date: "2026-12-01", kind: "rename", from: "다른 조회", title: "직접 조회",
    body: ["거래처 · 기사명 · 기간을 직접 지정하여 명세서를 조회하는 기능입니다. 기능은 동일합니다."] },
  "settle-form": { date: "2026-12-01", kind: "rename", from: "양식", title: "맞춤 서식",
    body: ["거래처별로 명세서에 표시할 항목 · 순서 · 명칭을 지정하는 기능입니다.", "거래처 전용 서식이 적용된 경우 ‘전용’으로 표시됩니다."] },
  "settle-layout": { date: "2026-12-01", kind: "new", title: "3단 명세서 화면 · 월 선택",
    body: ["거래처 목록 · 명세서 내역 · 미리보기를 한 화면에서 확인할 수 있습니다.", "정산월은 명세서 화면 상단에서 바로 변경할 수 있으며, 단계 보드로 이동하지 않아도 됩니다.", "진행 단계와 처리 버튼은 한 줄로 정리되어, 현재 단계에 맞는 버튼 하나만 표시됩니다."] },
  "settle-home-deposit": { date: "2026-12-01", kind: "rename", from: "입금 확인", title: "거래처 입금",
    body: ["정산 홈 공정 04의 명칭이 변경되었습니다.", "거래처로부터의 입금 현황을 나타내며, 왼쪽 메뉴 ‘OUT 오더 입금’과 구분됩니다."] },
  "settle-home-end": { date: "2026-12-01", kind: "rename", from: "정산 마감", title: "정산 완료",
    body: ["정산 홈 공정 06의 명칭이 변경되었습니다.", "명세서 마지막 단계 ‘정산 완료’와 명칭을 통일하였으며, 기능은 동일합니다."] },
  "settle-out-deposit": { date: "2026-12-01", kind: "rename", from: "입금 확인", title: "OUT 오더 입금",
    body: ["외부 콜을 받아 당사 기사가 운송한 오더(OUT 오더)의 업체 입금을 확인하는 메뉴입니다.", "거래처 입금 현황(정산 홈 · 미수금관리)과 구분하기 위해 명칭이 변경되었습니다."] },
  "dispatch-carrier": { date: "2026-12-02", kind: "new", title: "운송사정산(배차팀)",
    body: ["고정노선 운송업체에 월 운송 내역 엑셀을 보내고, 업체 회신 엑셀을 올려 금액을 맞춥니다.", "다 맞추면 [정산 요청]을 누릅니다. 경리가 정산관리 › 운송사정산에서 확정 · 지급합니다."] },
  "settle-carrier": { date: "2026-12-02", kind: "new", title: "운송사정산",
    body: ["고정노선 운송업체(협력 운송사)별로 그 달 오더를 모아 봅니다.", "[운송내역 발송]으로 업체에 보내고, 업체가 금액을 적어 보내면 [회신 등록]으로 넣습니다.", "금액이 다른 줄만 표시되며, [확정]을 누르면 회신 금액이 기사운임(매입)으로 반영됩니다."] },
  "retire-split": { date: "2026-12-01", kind: "new", title: "퇴직정산 상세 화면",
    body: ["퇴직정산을 누르면 화면이 좌우로 나뉘어 목록과 상세 내용을 함께 확인할 수 있습니다."] },
};
const LIFE_MS = 30 * 864e5;

// ── 본 기록(계정 + 이 기기) ──
const lsKey = (uid) => `kpSeenNew:v1:${uid || "anon"}`;
let seen = {}; let curUid = null; let unsub = null; const subs = new Set();
const emit = () => subs.forEach((f) => f());
function bind(uid) {
  if (uid === curUid) return;
  curUid = uid; unsub?.(); unsub = null;
  try { seen = JSON.parse(localStorage.getItem(lsKey(uid)) || "{}") || {}; } catch { seen = {}; }
  emit();
  if (!uid) return;
  unsub = onSnapshot(doc(db, "users", uid), (s) => {
    const r = s.data()?.seenNew || {};
    seen = { ...seen, ...r };
    try { localStorage.setItem(lsKey(uid), JSON.stringify(seen)); } catch { /* 무시 */ }
    emit();
  }, () => {});
}
try { auth.onAuthStateChanged?.((u) => bind(u?.uid || null)); } catch { /* 무시 */ }
export function markSeen(id) {
  if (seen[id]) return;
  seen = { ...seen, [id]: Date.now() }; emit();
  const uid = curUid || auth.currentUser?.uid;
  try { localStorage.setItem(lsKey(uid), JSON.stringify(seen)); } catch { /* 무시 */ }
  if (uid) setDoc(doc(db, "users", uid), { seenNew: { [id]: Date.now() } }, { merge: true }).catch(() => {});
}
const isLive = (id) => { const it = WHATS_NEW[id]; if (!it) return false; const t = Date.parse(`${it.date}T00:00:00+09:00`); return !(Date.now() - t > LIFE_MS); };
export function useIsNew(id) {
  const [, tick] = React.useReducer((x) => x + 1, 0);
  React.useEffect(() => { subs.add(tick); bind(auth.currentUser?.uid || null); return () => subs.delete(tick); }, []);
  return isLive(id) && !seen[id];
}

// ── 설명 창 ──
let openFn = null;
export function showWhatsNew(id, after) { if (openFn) openFn({ id, after }); else after?.(); }
export function WhatsNewHost() {
  const [cur, setCur] = React.useState(null);
  React.useEffect(() => { openFn = setCur; return () => { if (openFn === setCur) openFn = null; }; }, []);
  const close = React.useCallback((go) => { const c = cur; setCur(null); if (!c) return; markSeen(c.id); if (go) setTimeout(() => c.after?.(), 0); }, [cur]);
  React.useEffect(() => {
    if (!cur) return undefined;
    const k = (e) => { if (e.key === "Escape") { e.preventDefault(); close(false); } if (e.key === "Enter") { e.preventDefault(); close(true); } };
    window.addEventListener("keydown", k, true); return () => window.removeEventListener("keydown", k, true);
  }, [cur, close]);
  if (!cur) return null;
  const it = WHATS_NEW[cur.id]; if (!it) return null;
  return createPortal(
    <div className="fixed inset-0 z-[100070] flex items-center justify-center p-4" data-kp="whats-new" onMouseDown={(e) => { if (e.target === e.currentTarget) close(false); }} style={{ background: "rgba(11,19,36,.45)", backdropFilter: "blur(2px)" }}>
      <div className="kp-wn-pop w-full max-w-[460px] rounded-[22px] overflow-hidden bg-white shadow-[0_30px_80px_rgba(11,20,40,0.45)]">
        <div className="relative px-6 pt-5 pb-4 text-white overflow-hidden" style={{ background: "linear-gradient(120deg,#0B1428 0%,#1B2B4B 60%,#2D4C82 100%)" }}>
          <span className="kp-wn-sweep" aria-hidden />
          <div className="flex items-center gap-2">
            <span className="h-6 px-2 rounded-md text-[11px] font-black tracking-[0.14em] inline-flex items-center" style={{ background: "linear-gradient(135deg,#3D7BFF,#5AA2FF)", color: "#fff" }}>{it.kind === "rename" ? "RENAMED" : "NEW"}</span>
            <span className="text-[11.5px] font-extrabold tracking-[0.24em] text-[#8FB0F0]">WHAT’S NEW · {it.date.replace(/-/g, ".")}</span>
          </div>
          <div className="mt-2.5 text-[21px] font-black leading-snug">{it.kind === "rename" ? "명칭 변경 안내" : it.title}</div>
          {it.kind === "rename" && (
            <div className="mt-3 flex items-center gap-2 flex-wrap">
              <span className="h-9 px-3 rounded-lg bg-white/10 ring-1 ring-white/20 text-[15px] font-bold text-white/70 line-through decoration-white/40 inline-flex items-center">{it.from}</span>
              <span className="text-[#8FB0F0] text-[18px] font-black">→</span>
              <span className="h-9 px-3 rounded-lg bg-white text-[#0F1A30] text-[15px] font-black inline-flex items-center">{it.title}</span>
            </div>
          )}
        </div>
        <div className="px-6 py-5 space-y-2">
          {it.body.map((t, i) => <p key={i} className="text-[14.5px] leading-relaxed text-[#3A4A66] break-keep">{t}</p>)}
        </div>
        <div className="px-6 pb-5 flex gap-2">
          <button type="button" onClick={() => close(false)} className="h-11 px-4 rounded-xl border border-[#D5DDEA] text-[14px] font-black text-[#5B6B85] hover:bg-[#F4F6FA]">닫기</button>
          <button type="button" onClick={() => close(true)} className="flex-1 h-11 rounded-xl text-white text-[14.5px] font-black" style={{ background: "linear-gradient(90deg,#0F1A30,#2D4C82)" }} data-kp="whats-new-ok">확인</button>
        </div>
      </div>
    </div>, document.body);
}

// ── NEW 표시 · 빛 지나감 ──
//  block: 메뉴처럼 한 줄 가득 쓰는 버튼 · dark: 어두운 바탕(배지 위치 · 색)
export function NewMark({ id, children, block = false, dark = false, className = "", badge = true }) {
  const isNew = useIsNew(id);
  const ref = React.useRef(null);
  // 본 뒤에도 같은 감싸개(display: contents)를 남겨 둔다 — 감싸개가 사라지면 버튼이 새로 그려져 [확인] 뒤 이어지는 클릭이 빈 곳에 간다
  if (!isNew) return <span ref={ref} className="kp-new-off">{children}</span>;
  const onCap = (e) => {
    const btn = e.target.closest?.("button, a, [role=button]"); if (!btn || !ref.current?.contains(btn)) return;
    e.preventDefault(); e.stopPropagation();
    showWhatsNew(id, () => { try { btn.click(); } catch { /* 무시 */ } });
  };
  return (
    <span ref={ref} onClickCapture={onCap} data-kp-new={id} className={`kp-new ${block ? "kp-new-block" : ""} ${dark ? "kp-new-dark" : ""} ${className}`}>
      {children}
      <span className="kp-new-sheen" aria-hidden />
      {badge && <span className="kp-new-badge" aria-hidden>NEW</span>}
    </span>
  );
}

export const WHATS_NEW_CSS = `
.kp-new { position: relative; display: inline-flex; border-radius: 12px; }
.kp-new-off { display: contents; }
.kp-new-block { display: block; }
.kp-new > :first-child { position: relative; }
.kp-new-sheen { position: absolute; inset: 0; border-radius: inherit; overflow: hidden; pointer-events: none; z-index: 2; }
.kp-new-sheen::before { content: ""; position: absolute; top: -20%; bottom: -20%; left: -60%; width: 45%; transform: skewX(-20deg);
  background: linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(207,226,255,.55) 45%, rgba(255,255,255,.9) 50%, rgba(207,226,255,.55) 55%, rgba(255,255,255,0) 100%);
  animation: kpNewSheen 2.8s cubic-bezier(.4,0,.2,1) infinite; }
.kp-new-dark .kp-new-sheen::before { background: linear-gradient(90deg, rgba(90,162,255,0) 0%, rgba(90,162,255,.25) 45%, rgba(170,205,255,.5) 50%, rgba(90,162,255,.25) 55%, rgba(90,162,255,0) 100%); }
@keyframes kpNewSheen { 0% { left: -60%; } 55%, 100% { left: 130%; } }
/* 배지 색은 기존 메뉴 NEW(src/NewMark.jsx)와 같은 하늘빛 그라데이션 */
.kp-new-badge { position: absolute; top: -8px; right: -6px; z-index: 3; height: 16px; padding: 0 6px; border-radius: 999px; font-size: 9.5px; font-weight: 900; letter-spacing: .06em; line-height: 16px;
  color: #fff; background: linear-gradient(135deg,#3D7BFF,#5AA2FF); box-shadow: 0 0 0 1px rgba(255,255,255,.35), 0 2px 8px rgba(61,123,255,.45); pointer-events: none; }
.kp-new-block .kp-new-badge { top: 50%; right: 10px; transform: translateY(-50%); }
.kp-wn-pop { animation: kpWnPop .22s cubic-bezier(.2,.8,.2,1) both; }
@keyframes kpWnPop { from { opacity: 0; transform: translateY(10px) scale(.98); } to { opacity: 1; transform: none; } }
.kp-wn-sweep { position: absolute; inset: 0; pointer-events: none; }
.kp-wn-sweep::before { content: ""; position: absolute; top: 0; bottom: 0; left: -40%; width: 30%; transform: skewX(-20deg); background: linear-gradient(90deg, transparent, rgba(255,255,255,.18), transparent); animation: kpNewSheen 3.2s ease-in-out infinite; }
@media (prefers-reduced-motion: reduce) { .kp-new-sheen::before, .kp-wn-sweep::before { animation: none; display: none; } }
`;
