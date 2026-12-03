// ======================= src/SecurityBadge.jsx =======================
// 🛡 2026-12-02 보안 1단계 — 상단 "보호 중" 방패 · 누르면 작은 창 · (관리자) 보안 현황 창
//  · 숫자는 서버 securityStatus(functions/loginGuard.js)가 우리 회사 것만 준다 — 5분마다 새로 읽는다
//  · 초록 "보호 중" / 노랑 "주의"(오늘 막은 시도 · 확인 안 한 이상 접속) / 빨강 "확인 필요"(24시간 안 높음 단계 알림 · 관리자에게만 빨강)
//  · 직원: 방패 · 작은 창(보호 장치 · 내 접속) / 관리자: + 최근 기록 · 막아 둔 IP · [풀기]
import React from "react";
import { createPortal } from "react-dom";
import { auth, FUNCTIONS_BASE, appCheck } from "./firebase";
import { getToken as getAppCheckToken } from "firebase/app-check";
import { isPreviewMode } from "./fsTenant";

const won = (n) => Math.round(Number(n) || 0).toLocaleString("ko-KR");
const DEMO = { level: "ok", today: { fail: 2, blocked: 0 }, alerts7: 0, checkedAt: Date.now(), protections: { loginGuard: true, appCheck: "monitor", headers: true, anomaly: true }, me: { country: "KR", ua: "Windows · Chrome" }, recent: [], blocks: [] };
async function callFn(name, data) {
  const u = auth.currentUser; if (!u) throw new Error("로그인이 필요해요");
  const token = await u.getIdToken();
  const headers = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
  try { if (appCheck) { const t = await getAppCheckToken(appCheck, false); if (t?.token) headers["X-Firebase-AppCheck"] = t.token; } } catch { /* 무시 */ }
  const r = await fetch(`${FUNCTIONS_BASE}/${name}`, { method: "POST", headers, body: JSON.stringify({ data: data || {} }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) throw new Error(j?.error?.message || `서버 오류(${r.status})`);
  return j.result;
}
const ago = (ms) => { const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? "방금 전" : m < 60 ? `${m}분 전` : m < 1440 ? `${Math.round(m / 60)}시간 전` : `${Math.round(m / 1440)}일 전`; };
const hhmm = (ms) => { const d = new Date(ms + 9 * 3600e3); return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${String(d.getUTCHours()).padStart(2, "0")}:${String(d.getUTCMinutes()).padStart(2, "0")}`; };
const COUNTRY = { KR: "대한민국" };
const LOOK = {
  ok: { label: "보호 중", pill: "bg-[#133A2C] text-[#A7F3D0] border-[#2F6B52]", icon: "check" },
  warn: { label: "주의", pill: "bg-[#4A3A0E] text-[#FDE68A] border-[#7A5F14]", icon: "dot" },
  alert: { label: "확인 필요", pill: "bg-[#4C1D1D] text-[#FECACA] border-[#7F2D2D]", icon: "dot" },
};
function Shield({ kind = "check", size = 15 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      {kind === "check" ? <path d="m9 12 2 2 4-4" /> : <><path d="M12 8v4" /><path d="M12 16h.01" /></>}
    </svg>
  );
}

// 메뉴를 옮길 때마다 다시 부르지 않게 — 5분 동안 기억(왼쪽 메뉴는 메뉴마다 새로 그려진다)
let cached = null;
export function useSecurityStatus(enabled = true) {
  const [st, setSt] = React.useState(cached?.v || null);
  const load = React.useCallback(async (force = false) => {
    if (!force && cached && cached.at > Date.now() - 5 * 60 * 1000) { setSt(cached.v); return; }
    if (isPreviewMode()) { cached = { v: { ...DEMO, checkedAt: Date.now() }, at: Date.now() }; setSt(cached.v); return; }
    try { const v = await callFn("securityStatus"); cached = { v, at: Date.now() }; setSt(v); } catch { /* 서버가 안 되면 방패를 숨긴다(거짓 "보호 중"을 보이지 않게) */ }
  }, []);
  React.useEffect(() => {
    if (!enabled) return undefined;
    load();
    const t = setInterval(load, 5 * 60 * 1000);
    return () => clearInterval(t);
  }, [enabled, load]);
  return [st, () => load(true)];
}

// ── 방패 ── 왼쪽 메뉴 아래 버전 옆(PC) · 메뉴 서랍 버전 옆(모바일)
//  alignRight: 휴대폰 메뉴 — 작은 창을 화면 아래 가운데에 띄운다(버튼 옆에 붙이면 화면 밖으로 나간다)
//  관리자인지는 서버가 정한다(관리자에게만 최근 기록 · 막아 둔 곳을 준다) · compact: 아이콘만(메뉴를 접었을 때) · up: 작은 창을 위로
export default function SecurityBadge({ isAdmin: isAdminProp, compact = false, dark = true, up = false, alignRight = false }) {
  const [st, reload] = useSecurityStatus(true);
  const [open, setOpen] = React.useState(false);
  const [detail, setDetail] = React.useState(false);
  const boxRef = React.useRef(null);
  const popRef = React.useRef(null);
  React.useEffect(() => {
    if (!open) return undefined;
    const close = (e) => { if (boxRef.current && !boxRef.current.contains(e.target) && !(popRef.current && popRef.current.contains(e.target))) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", close); window.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", close); window.removeEventListener("keydown", esc); };
  }, [open]);
  if (!st) return null;
  const isAdmin = isAdminProp ?? Array.isArray(st.recent);
  const level = st.level === "alert" && !isAdmin ? "warn" : st.level || "ok";
  const look = LOOK[level];
  const p = st.protections || {};
  const pop = (
        <div ref={popRef} className={`${alignRight ? "fixed left-3 right-3 bottom-24 mx-auto" : `absolute ${up ? "left-0 bottom-9" : "right-0 top-9"}`} z-[100040] w-[320px] max-w-[calc(100vw-24px)] rounded-2xl border border-[#E3E8F0] bg-white p-4 text-[#0F1A30] shadow-[0_16px_40px_rgba(15,26,48,0.18)]`} role="dialog" aria-label="보안 상태">
          <div className="flex items-center gap-2.5">
            <span className={`w-9 h-9 rounded-xl grid place-items-center ${level === "ok" ? "bg-[#E7F6EF] text-[#0F7B5F]" : level === "warn" ? "bg-[#FEF3C7] text-[#B45309]" : "bg-[#FEE2E2] text-[#B91C1C]"}`}><Shield kind={look.icon} size={19} /></span>
            <div className="flex flex-col"><span className="text-[15px] font-black">{look.label}</span><span className="text-[12px] text-[#5B6B85]">마지막 점검 · {ago(st.checkedAt || Date.now())}</span></div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <div className="rounded-xl bg-[#F7F9FC] px-3 py-2"><div className="text-[11.5px] text-[#5B6B85]">오늘 막은 로그인 시도</div><div className="text-[19px] font-black">{won(st.today?.blocked)}건</div></div>
            <div className="rounded-xl bg-[#F7F9FC] px-3 py-2"><div className="text-[11.5px] text-[#5B6B85]">이상 접속 알림(7일)</div><div className="text-[19px] font-black">{won(st.alerts7)}건</div></div>
          </div>
          <div className="mt-3 text-[12.5px] leading-[1.9] text-[#3D4C66]">
            <div className="flex justify-between"><span>로그인 시도 제한</span><b className="text-[#0F7B5F]">{p.loginGuard ? "켜짐" : "꺼짐"}</b></div>
            <div className="flex justify-between"><span>앱 확인(App Check)</span><b className={p.appCheck === "enforce" ? "text-[#0F7B5F]" : "text-[#5B6B85]"}>{p.appCheck === "enforce" ? "차단 중" : p.appCheck === "off" ? "꺼짐" : "기록 중"}</b></div>
            <div className="flex justify-between"><span>화면 보호(보안 헤더)</span><b className="text-[#0F7B5F]">{p.headers ? "켜짐" : "꺼짐"}</b></div>
            <div className="flex justify-between"><span>이상 접속 알림</span><b className="text-[#0F7B5F]">{p.anomaly ? "켜짐" : "꺼짐"}</b></div>
            <div className="flex justify-between gap-3"><span className="shrink-0">내 접속</span><span className="truncate">{st.me?.ua || "-"}{st.me?.country ? ` · ${COUNTRY[st.me.country] || st.me.country}` : ""}</span></div>
          </div>
          {isAdmin && <button type="button" onClick={() => { setOpen(false); setDetail(true); }} className="mt-3 w-full h-10 rounded-xl bg-[#0F1A30] text-white text-[13px] font-bold">보안 현황 자세히</button>}
        </div>
  );
  return (
    <div ref={boxRef} className="relative" data-security-badge="1">
      <button type="button" onClick={() => setOpen((x) => !x)} aria-expanded={open} aria-label={`보안 상태: ${look.label}`}
        className={`h-7 ${compact ? "w-7 justify-center" : "px-2.5"} inline-flex items-center gap-1.5 rounded-full border text-[11.5px] font-bold ${dark ? look.pill : "bg-white text-[#0F7B5F] border-[#CDEBDD]"}`}>
        <Shield kind={look.icon} size={13} />{!compact && look.label}
      </button>
      {open && (alignRight ? createPortal(pop, document.body) : pop)}{/* 🛠 휴대폰 메뉴 서랍 안에서는 화면 맨 위 층에 */}
      {detail && <SecurityStatusModal st={st} onClose={() => setDetail(false)} reload={reload} />}
    </div>
  );
}

// ── 관리자 보안 현황 창 ── 바깥을 눌러도 닫히지 않는다(× · Esc)
function SecurityStatusModal({ st, onClose, reload }) {
  const [busy, setBusy] = React.useState("");
  React.useEffect(() => { const k = (e) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  const unblock = async (key) => {
    setBusy(key);
    try { if (!isPreviewMode()) await callFn("securityUnblock", { key }); await reload(); } catch (e) { window.alert(`풀지 못했어요: ${e?.message || e}`); } finally { setBusy(""); }
  };
  const recent = st.recent || []; const blocks = st.blocks || [];
  const Card = ({ label, value, sub }) => (
    <div className="rounded-xl border border-[#E3E8F0] bg-white p-3"><div className="text-[12px] text-[#5B6B85]">{label}</div><div className="text-[22px] font-black">{value}</div>{sub && <div className="text-[11.5px] text-[#7A89A3]">{sub}</div>}</div>
  );
  // 🛠 2026-12-03 화면 맨 위 층(document.body)에 — 왼쪽 메뉴 · 메뉴 서랍 안에 그리면 감싼 틀에 갇힌다
  return createPortal(
    <div className="fixed inset-0 z-[100060] bg-[#0B1428]/50 flex items-center justify-center p-4" data-security-modal="1">
      <div role="dialog" aria-modal="true" aria-label="보안 현황" className="w-full max-w-[860px] max-h-[86vh] overflow-y-auto rounded-2xl bg-[#F4F6FA] text-[#0F1A30] shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 h-14 bg-white border-b border-[#EEF1F6]">
          <span className="text-[17px] font-black">보안 현황</span>
          <button type="button" onClick={onClose} aria-label="닫기" className="w-11 h-11 -mr-2 grid place-items-center text-[24px] leading-none text-[#5B6B85]">×</button>
        </div>
        <div className="p-5 flex flex-col gap-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <Card label="오늘 막은 로그인 시도" value={`${won(st.today?.blocked)}건`} />
            <Card label="비밀번호 틀림(오늘)" value={`${won(st.today?.fail)}건`} />
            <Card label="이상 접속 알림(7일)" value={`${won(st.alerts7)}건`} />
            <Card label="지금 막아 둔 곳" value={`${won(blocks.length)}곳`} sub="IP · 계정" />
          </div>
          {st.platform && (
            <div className="rounded-xl border border-[#E3E8F0] bg-white p-3 text-[12.5px] text-[#3D4C66]">
              <b className="text-[#0F1A30]">플랫폼 전체(최고관리자) · 7일</b> — 로그인 틀림 {won(st.platform.loginFail7)}건 · 막은 시도 {won(st.platform.loginBlocked7)}건 · 앱 확인 실패 {won(st.platform.appCheckFail7)}건
            </div>
          )}
          <div className="rounded-xl border border-[#E3E8F0] bg-white overflow-hidden">
            <div className="px-4 h-11 flex items-center text-[14px] font-black border-b border-[#EEF1F6]">지금 막아 둔 곳</div>
            {blocks.length === 0 && <div className="px-4 py-4 text-[13px] text-[#7A89A3]">없어요</div>}
            {blocks.map((b) => (
              <div key={b.key} className="px-4 py-2.5 flex items-center gap-3 border-t border-[#EEF1F6] first:border-t-0 text-[13px]">
                <span className="w-12 text-[12px] font-bold text-[#5B6B85]">{b.kind === "email" ? "계정" : "IP"}</span>
                <span className="flex-1 min-w-0 truncate">{b.who || "-"}{b.country ? ` · ${COUNTRY[b.country] || b.country}` : ""}</span>
                <span className="text-[12px] text-[#5B6B85]">{hhmm(b.until)}까지</span>
                <button type="button" disabled={!!busy} onClick={() => unblock(b.key)} className="h-8 px-3 rounded-lg border border-[#DCE3EE] bg-white text-[12.5px] font-bold">{busy === b.key ? "푸는 중…" : "풀기"}</button>
              </div>
            ))}
          </div>
          <div className="rounded-xl border border-[#E3E8F0] bg-white overflow-hidden">
            <div className="px-4 h-11 flex items-center text-[14px] font-black border-b border-[#EEF1F6]">최근 기록(7일)</div>
            {recent.length === 0 && <div className="px-4 py-4 text-[13px] text-[#7A89A3]">이상한 접속이 없었어요</div>}
            {recent.map((e) => (
              <div key={e.id} className="px-4 py-2.5 grid grid-cols-[84px_minmax(0,1fr)_minmax(0,1.6fr)] gap-3 border-t border-[#EEF1F6] first:border-t-0 text-[13px] items-center">
                <span className="text-[12px] text-[#5B6B85]">{hhmm(e.atMs)}</span>
                <span className="truncate"><b className={e.level === "high" ? "text-[#B91C1C]" : e.level === "medium" ? "text-[#B45309]" : "text-[#0F1A30]"}>{e.label}</b> <span className="text-[#5B6B85]">{e.who}{e.country ? ` · ${COUNTRY[e.country] || e.country}` : ""}</span></span>
                <span className="truncate text-[#5B6B85]" title={e.detail}>{e.detail}</span>
              </div>
            ))}
          </div>
          <div className="text-[12px] leading-relaxed text-[#7A89A3]">로그인 시도 제한: 같은 IP에서 5분 안에 10번 틀리면 30분, 한 계정에 15분 안에 10번 틀리면 15분 막아요. 막히면 최고관리자에게 알림이 가요.</div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
