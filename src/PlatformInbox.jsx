// ======================= src/PlatformInbox.jsx =======================
// 🔔 2026-11-30 플랫폼 접수함(사용자 요청) — 최고관리자 · 부관리자(role totalMaster)만
//  · 운송사 가입 신청(transportApplications · 대기) · 화주사 가입 신청(companyApplications · 대기) · 홈페이지 도입 문의 · 무료 체험(landingInquiries · 신규)
//  · usePlatformInbox(on) → { apps, inquiries, total, latest } — 배차 프로그램의 [관리센터] 버튼 숫자(PC 상단 · 모바일 메뉴)
//  · <PlatformInboxPopup> — 프로그램을 켜 둔 동안 새로 들어오면 오른쪽 아래에 카드가 뜬다(누르면 관리센터의 그 메뉴로)
//  · 휴대폰 · 꺼진 화면 알림은 서버 푸시(functions/index.js notifyPlatformTransportApp · notifyPlatformShipperApp · notifyPlatformInquiry)
import React from "react";
import { collection, onSnapshot, query, where, limit } from "firebase/firestore";
import { db } from "./firebase";

const LABEL = { transport: "운송사 가입 신청", shipper: "화주사 가입 신청", inquiry: "도입 문의", trial: "무료 체험 신청" };

export function usePlatformInbox(on) {
  const [t, setT] = React.useState([]);
  const [c, setC] = React.useState([]);
  const [q, setQ] = React.useState([]);
  const [loaded, setLoaded] = React.useState(0); // 세 목록이 한 번씩 다 오면 7
  React.useEffect(() => {
    setLoaded(0);
    if (!on) { setT([]); setC([]); setQ([]); return undefined; }
    let bit = 1;
    const sub = (ref, set, kind) => { const b = bit; bit *= 2; const done = () => setLoaded((v) => v | b); return onSnapshot(ref, (s) => { set(s.docs.map((d) => ({ id: d.id, ...d.data(), kind: kind(d.data()) }))); done(); }, () => { set([]); done(); }); };
    const u1 = sub(query(collection(db, "transportApplications"), where("status", "==", "pending"), limit(200)), setT, () => "transport");
    const u2 = sub(query(collection(db, "companyApplications"), where("status", "==", "pending"), limit(200)), setC, () => "shipper");
    const u3 = sub(query(collection(db, "landingInquiries"), where("status", "==", "신규"), limit(300)), setQ, (x) => (x.type === "무료체험" ? "trial" : "inquiry"));
    return () => { u1(); u2(); u3(); };
  }, [on]);
  return React.useMemo(() => ({ ready: loaded === 7, apps: t.length + c.length, inquiries: q.length, total: t.length + c.length + q.length, items: [...t, ...c, ...q] }), [t, c, q, loaded]);
}

export const goPlatform = (tab) => {
  try { sessionStorage.setItem("kpEntry", "platform"); if (tab) localStorage.setItem("pcTab", tab); } catch { /* 무시 */ }
  window.location.assign(`/platform${tab ? `?tab=${encodeURIComponent(tab)}` : ""}`);
};

// 숫자 배지(관리센터 버튼 옆)
export function InboxCount({ n, className = "" }) {
  if (!n) return null;
  return <span className={`ml-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#E5484D] text-white text-[10.5px] font-black inline-flex items-center justify-center align-middle ${className}`} style={{ fontVariantNumeric: "tabular-nums" }}>{n > 99 ? "99+" : n}</span>;
}

// 새로 들어온 건 알림 카드 — 처음 불러온 목록은 알리지 않고, 그 뒤에 생긴 것만
export function PlatformInboxPopup({ inbox }) {
  const seen = React.useRef(null);
  const [cards, setCards] = React.useState([]);
  React.useEffect(() => {
    if (!inbox.ready) return;
    const ids = new Set(inbox.items.map((x) => `${x.kind}:${x.id}`));
    if (seen.current === null) { seen.current = ids; return; } // 처음 불러온 목록은 알리지 않는다
    const fresh = inbox.items.filter((x) => !seen.current.has(`${x.kind}:${x.id}`));
    seen.current = new Set([...seen.current, ...ids]);
    if (!fresh.length) return;
    setCards((cs) => [...fresh.map((x) => ({ key: `${x.kind}:${x.id}`, kind: x.kind, name: x.companyName || x.name || "-", where: x.location || "" })), ...cs].slice(0, 4));
    try { if (document.hidden && "Notification" in window && Notification.permission === "granted") new Notification(`새 ${LABEL[fresh[0].kind]}`, { body: fresh[0].companyName || "", tag: `kp-inbox-${fresh[0].id}` }); } catch { /* 무시 */ }
  }, [inbox.items, inbox.ready]);
  if (!cards.length) return null;
  const close = (k) => setCards((cs) => cs.filter((c) => c.key !== k));
  return (
    <div className="fixed right-4 bottom-4 z-[100050] flex flex-col gap-2 w-[min(340px,calc(100vw-32px))]">
      {cards.map((c) => {
        const tab = c.kind === "transport" || c.kind === "shipper" ? "applications" : "inquiries";
        return (
          <div key={c.key} role="alert" className="rounded-2xl bg-[#0F1A30] text-white shadow-[0_18px_40px_rgba(0,0,0,0.35)] border border-[#D7BC82]/40 p-4">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#E5484D] animate-pulse" />
              <span className="text-[12px] font-extrabold text-[#D7BC82]">새 {LABEL[c.kind]}</span>
              <button type="button" onClick={() => close(c.key)} className="ml-auto text-white/50 hover:text-white text-[13px]" aria-label="닫기">✕</button>
            </div>
            <div className="mt-1.5 text-[15px] font-black truncate">{c.name}</div>
            {c.where && <div className="text-[12.5px] text-white/60 truncate">📍 {c.where}</div>}
            <button type="button" onClick={() => { close(c.key); goPlatform(tab); }} className="mt-3 w-full h-9 rounded-xl bg-[#D7BC82] text-[#1B1405] text-[13px] font-black">관리센터에서 확인</button>
          </div>
        );
      })}
    </div>
  );
}
