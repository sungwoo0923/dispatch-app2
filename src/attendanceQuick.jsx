// src/attendanceQuick.jsx
// ⭐ 2026-11-01 출퇴근 — 회사별 자동 출퇴근 반경 + 직접 누르는 출근/퇴근 버튼(PC 상단 · 모바일 상단)
//  · 반경: companySettings/{회사}.officeLocation.radius(자동 출근, m) · outRadius(자동 퇴근, m)
//    값이 없으면 예전과 같은 100m / 300m
//  · 버튼: 출근 전 → [출근] / 출근 중 → [퇴근] / 퇴근 후 → [퇴근 HH:MM] + [되돌리기](다시 출근 상태로)
import React from "react";
import { doc, onSnapshot, setDoc, deleteField, getDoc } from "firebase/firestore";
import { db, auth } from "./firebase";
import { kpConfirm } from "./kpDialog";
import { checkInsideOffice, HALF_LEAVES, workWindow, kstNowMin } from "./autoAttendance";
import MultiCompanySwitch, { useMultiCompany } from "./MultiCompanySwitch"; // 🏢 2026-11-24 다른 회사로 들어가 있으면 출퇴근은 원래 회사에서

export const DEFAULT_IN_RADIUS = 100;
export const DEFAULT_OUT_RADIUS = 300;
export const MIN_RADIUS = 10;
export const RADIUS_PRESETS = [10, 20, 30, 50, 100, 200, 300, 500];

// 회사 설정 → { inM, outM } (퇴근 거리는 출근 반경보다 최소 20m 크게)
export function officeRadii(loc) {
  const inM = Math.min(5000, Math.max(MIN_RADIUS, Math.round(Number(loc?.radius) || DEFAULT_IN_RADIUS)));
  const outRaw = Math.round(Number(loc?.outRadius) || (loc?.radius ? Math.max(inM * 3, inM + 100) : DEFAULT_OUT_RADIUS));
  return { inM, outM: Math.min(10000, Math.max(inM + 20, outRaw)) };
}

const kstToday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const hm = (iso) => { if (!iso) return ""; const d = new Date(iso); return isNaN(d) ? "" : d.toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Seoul" }); }; // 🕘 2026-12-03 출근 시각은 한국 시간으로(다른 화면 · 시계와 같게)

function useTodayAttendance(uid) {
  const [rec, setRec] = React.useState(undefined); // undefined=불러오는 중, null=기록 없음
  const [today, setToday] = React.useState(kstToday());
  React.useEffect(() => { const t = setInterval(() => setToday(kstToday()), 60000); return () => clearInterval(t); }, []);
  // 🛠 2026-12-03 오늘 기록이 아직 없으면 보안 규칙이 읽기를 막아(빈 문서) 구독이 끊긴다 → 자동 출근이 기록돼도 '아직 출근 전'으로 남고,
  //  [출근하기]를 누르면 자동 출근 시각을 지금 시각으로 덮어썼다. 끊기면 15초 뒤 다시 구독한다
  const [retry, setRetry] = React.useState(0);
  React.useEffect(() => {
    if (!uid) { setRec(null); return undefined; }
    let t = null;
    const un = onSnapshot(doc(db, "attendance", `${today}_${uid}`), (s) => setRec(s.exists() ? s.data() : null), () => { setRec(null); t = setTimeout(() => setRetry((n) => n + 1), 15000); });
    return () => { un(); if (t) clearTimeout(t); };
  }, [uid, today, retry]);
  return { rec, today };
}

// ⏰ 2026-11-03 퇴근 시간 다가옴 — 근무 중(출근O·퇴근X)일 때 퇴근시간(직원별 workEndTime, 반차 반영)까지 남은 분
//  phase: "none" | "soon"(10분 전~) | "now"(1분 전~ — 퇴근 버튼 깜빡임, 퇴근 누를 때까지)
export function useCheckoutPhase(uid, rec) {
  const [me, setMe] = React.useState(null);
  const [nowMin, setNowMin] = React.useState(kstNowMin());
  React.useEffect(() => { if (!uid) return undefined; return onSnapshot(doc(db, "users", uid), (s) => setMe(s.data() || {}), () => setMe({})); }, [uid]);
  React.useEffect(() => { const t = setInterval(() => setNowMin(kstNowMin()), 15000); return () => clearInterval(t); }, []);
  const half = HALF_LEAVES.includes(rec?.status) ? rec.status : rec?.halfDay;
  const working = !!rec?.checkInTime && !rec?.checkOutTime && (rec?.status === "출근" || HALF_LEAVES.includes(rec?.status));
  if (!working || !me) return { phase: "none", left: null, endHm: "" };
  const { end } = workWindow(me, half);
  const left = end - nowMin;
  const endHm = `${String(Math.floor(end / 60)).padStart(2, "0")}:${String(end % 60).padStart(2, "0")}`;
  return { phase: left <= 1 ? "now" : left <= 10 ? "soon" : "none", left, endHm };
}
// 화면 어디에 있든(홈이 아니어도) 퇴근 10분 전에 한 번 알림 배너 — 푸시는 보내지 않는다(매일이라 번거로움)
//  PC·모바일 모두 BannerCenter("kp-banner")로 띄운다 · 하루 한 번(이 기기)
export function CheckoutReminderHost(props) {
  const st = useMultiCompany();
  return st.guest ? null : <CheckoutReminderHostInner {...props} />;
}
function CheckoutReminderHostInner({ uid, role, email }) {
  const { rec, today } = useTodayAttendance(uid);
  const { phase, endHm } = useCheckoutPhase(uid, rec);
  const isTM = role === "totalMaster" || email === "tjddnqkf@naver.com";
  React.useEffect(() => {
    if (isTM || !uid || phase === "none") return;
    const key = `kpCheckoutRemind:${uid}:${today}`;
    try { if (localStorage.getItem(key)) return; localStorage.setItem(key, "1"); } catch { /* 무시 */ }
    window.dispatchEvent(new CustomEvent("kp-banner", { detail: {
      id: `checkout-${today}`, kind: "attendance", label: "퇴근 알림",
      title: phase === "now" ? `퇴근 시간(${endHm})입니다` : `퇴근 10분 전입니다 (${endHm} 퇴근)`,
      body: "퇴근하실 때 [퇴근하기] 버튼을 꼭 눌러 주세요.", duration: 20000,
    } }));
  }, [phase, uid, today, isTM, endHm]);
  return null;
}

// 출근/퇴근 버튼 — variant: "pc"(상단 칩) | "mobile"(상단 작은 버튼)
// 🏢 2026-11-24 다른 회사 화면에서는 출퇴근을 찍지 않는다(근태는 원래 소속 회사에만) — 누르면 회사 전환 창
export function AttendanceQuickButton(props) {
  const st = useMultiCompany();
  const [open, setOpen] = React.useState(false);
  if (!st.guest) return <AttendanceQuickButtonInner {...props} />;
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} data-kp="att-guest" title={`출퇴근은 ${st.home}에만 기록돼요`}
        className={`inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border text-[12.5px] font-black whitespace-nowrap ${props.dark ? "border-white/20 text-white/80" : "border-[#DCE3EE] text-[#5B6B84] bg-white"}`}>
        출퇴근 · {st.home}에서
      </button>
      {open && <MultiCompanySwitch onClose={() => setOpen(false)} />}
    </>
  );
}
function AttendanceQuickButtonInner({ company, uid, name, role, email, variant = "pc", dark = false }) {
  const { rec: recLive, today } = useTodayAttendance(uid);
  // 🛠 2026-11-16 [출근하기]를 누르면 바로 [퇴근하기]로 — 예전엔 저장이 끝날 때까지 그대로라 두 번 누를 수 있었다
  //  누르는 순간 화면에 먼저 반영(opt)하고, 서버 기록이 같아지면 지운다. 잠금은 ref로(같은 순간 두 번 눌러도 한 번만)
  const [opt, setOpt] = React.useState(null);
  React.useEffect(() => { if (!opt || !recLive) return; if (Object.keys(opt).every((k) => (opt[k] === null ? !recLive[k] : !!recLive[k]))) setOpt(null); }, [recLive, opt]);
  const rec = opt ? { ...(recLive || {}), ...Object.fromEntries(Object.entries(opt).map(([k, v]) => [k, v === null ? undefined : v])) } : recLive;
  const lockRef = React.useRef(false);
  const { phase, left: leftMin, endHm } = useCheckoutPhase(uid, rec);
  const blink = phase === "now"; // ⭐ 2026-11-03 퇴근 1분 전부터 퇴근 버튼 깜빡임(누를 때까지)
  const [busy, setBusy] = React.useState(false);
  // ⭐ 2026-11-02 휴대폰은 출근지 반경 안에서만 출근·퇴근(PC는 시간 기준이라 반경 검사 없음)
  const [office, setOffice] = React.useState(null);
  React.useEffect(() => { if (!company) return undefined; return onSnapshot(doc(db, "companySettings", company), (d) => setOffice(d.data()?.officeLocation || null), () => setOffice(null)); }, [company]);
  const isTM = role === "totalMaster" || email === "tjddnqkf@naver.com";
  if (!uid || !company || isTM || rec === undefined) return null;
  const isPhone = typeof navigator !== "undefined" && /iphone|ipod|android/i.test(navigator.userAgent || "");
  const inside = async (what) => {
    if (!isPhone || !office?.lat) return true;
    const r = await checkInsideOffice(office, officeRadii(office).inM);
    if (r.ok) return true;
    alert(r.error ? `위치를 확인하지 못했습니다. 휴대폰 위치 권한을 켜고 다시 눌러 주세요.\n(${what}는 출근지 반경 안에서만 할 수 있습니다)` : `출근지 반경 밖입니다(현재 약 ${r.dist}m · 반경 ${r.inM}m).\n${what}는 출근지 반경 안에서만 할 수 있습니다.`);
    return false;
  };
  // ⭐ 2026-11-02 반차로 출근한 날도 근무 중으로 본다(예전엔 "출근하기"가 떠서 누르면 반차 기록을 출근으로 덮어썼다)
  const half = HALF_LEAVES.includes(rec?.status);
  const working = (rec?.status === "출근" || half) && !!rec?.checkInTime;
  const done = working && !!rec?.checkOutTime;
  const ref = doc(db, "attendance", `${today}_${uid}`);
  const toast = (m) => { try { if (window.__sflowShowToast) window.__sflowShowToast(m, "success"); } catch { /* 무시 */ } };
  const run = (fn) => async () => { if (lockRef.current) return; lockRef.current = true; setBusy(true); try { await fn(); } catch (e) { setOpt(null); alert(`처리하지 못했습니다: ${e?.message || e}`); } finally { lockRef.current = false; setBusy(false); } };

  const checkIn = run(async () => {
    if (!(await inside("출근"))) return;
    if (rec?.status && rec.status !== "출근" && rec.status !== "결근" && !HALF_LEAVES.includes(rec.status)) {
      if (!(await kpConfirm(`오늘은 "${rec.status}"(으)로 기록되어 있습니다.\n출근으로 바꿀까요?`))) return;
    }
    const now = new Date().toISOString();
    setOpt({ status: HALF_LEAVES.includes(rec?.status) ? rec.status : "출근", checkInTime: rec?.checkInTime || now, checkOutTime: null }); // 화면 먼저
    // 🛠 2026-12-03 화면이 놓친 자동 출근 기록이 있으면 그 출근 시각을 지킨다(지금 서버 값을 한 번 더 읽는다)
    const cur = (await getDoc(ref).catch(() => null))?.data() || rec;
    const inAt = (cur?.status === "출근" || HALF_LEAVES.includes(cur?.status)) && cur?.checkInTime ? cur.checkInTime : now;
    await setDoc(ref, {
      uid, name: name || auth.currentUser?.displayName || "", date: today, month: today.slice(0, 7),
      status: HALF_LEAVES.includes(cur?.status) ? cur.status : "출근", checkInTime: inAt,
      source: cur?.source && cur?.status === "출근" ? cur.source : "manual", companyName: company,
      checkOutTime: deleteField(),
    }, { merge: true });
    toast(`출근 처리되었습니다 (${hm(inAt)})`);
  });
  const checkOut = run(async () => {
    if (!(await inside("퇴근"))) return;
    // 🛠 2026-11-27 정해진 퇴근 시간보다 이르면 조퇴라고 먼저 알려 준다(예전엔 3시간 일찍 눌러도 아무 안내가 없었다)
    const early = Number.isFinite(leftMin) && leftMin > 10;
    const earlyMsg = early ? `정해진 퇴근 시간(${endHm})보다 ${leftMin >= 60 ? `${Math.floor(leftMin / 60)}시간 ` : ""}${leftMin % 60 ? `${leftMin % 60}분 ` : ""}일러요. 지금 퇴근하면 조퇴예요.\n조퇴는 전자결재 › 근태·휴가 신청 › [조퇴·지각]으로 사유서를 올려 주세요.\n\n` : "";
    if (!(await kpConfirm(`${earlyMsg}지금 퇴근 처리할까요?\n(잘못 눌렀으면 '되돌리기'로 다시 출근 상태로 돌릴 수 있습니다)`, early ? { title: "조퇴 확인", okText: "조퇴하고 퇴근" } : {}))) return;
    const now = new Date().toISOString();
    setOpt({ checkOutTime: now }); // 화면 먼저
    await setDoc(ref, { checkOutTime: now, checkOutSource: "manual" }, { merge: true });
    toast(`퇴근 처리되었습니다 (${hm(now)})`);
  });
  const undo = run(async () => {
    if (!(await kpConfirm(`${hm(rec?.checkOutTime)} 퇴근을 취소하고 다시 출근 상태로 돌릴까요?`))) return;
    await setDoc(ref, { checkOutTime: deleteField(), checkOutSource: deleteField(), checkOutUndoneAt: new Date().toISOString() }, { merge: true });
    toast("퇴근을 취소했습니다. 다시 출근 상태입니다");
  });

  if (variant === "deck") {
    // 홈 관제 데크(남색 디지털) — 시계 왼쪽의 근태 카드
    const MONO = "'Noto Sans KR','Apple SD Gothic Neo','맑은 고딕','Malgun Gothic',sans-serif";
    const state = done ? "OFF DUTY" : working ? "ON DUTY" : "CHECK-IN";
    const color = done ? "#9AA9C3" : working ? "#4ADE80" : "#F7B955";
    const label = done ? `퇴근 ${hm(rec.checkOutTime)}` : working ? `출근 ${hm(rec.checkInTime)} · 근무 중` : (rec?.status && rec.status !== "출근" ? `오늘 ${rec.status}` : "아직 출근 전입니다");
    const btnBase = { height: 44, padding: "0 20px", borderRadius: 12, fontSize: 15, fontWeight: 900, whiteSpace: "nowrap", cursor: busy ? "default" : "pointer", opacity: busy ? 0.6 : 1, border: "none" };
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 14, padding: "10px 12px 10px 16px", borderRadius: 16, background: "rgba(143,176,240,0.08)", border: "1px solid rgba(143,176,240,0.28)", boxShadow: working && !done ? "0 0 24px rgba(74,222,128,0.12)" : "none" }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 7, fontFamily: MONO, fontVariantNumeric: "tabular-nums", fontSize: 10.5, fontWeight: 800, letterSpacing: "0.22em", color }}>
            <span style={{ width: 7, height: 7, borderRadius: "50%", background: color, boxShadow: `0 0 8px ${color}` }} />{state}
          </div>
          <div style={{ marginTop: 4, fontSize: 14, fontWeight: 800, color: "#fff", whiteSpace: "nowrap" }}>{label}</div>
        </div>
        {done ? (
          <button type="button" disabled={busy} onClick={undo} style={{ ...btnBase, background: "rgba(255,255,255,0.1)", color: "#fff", border: "1px solid rgba(255,255,255,0.25)" }} title="잘못 누른 퇴근을 취소하고 다시 출근 상태로">되돌리기</button>
        ) : working ? (
          <button type="button" disabled={busy} onClick={checkOut} className={blink ? "kp-blink" : ""} style={{ ...btnBase, background: "#fff", color: "#0F1A30" }}>퇴근하기</button>
        ) : (
          <button type="button" disabled={busy} onClick={checkIn} style={{ ...btnBase, background: "linear-gradient(135deg,#8FB0F0,#CFE0FF)", color: "#0B1428", boxShadow: "0 8px 22px rgba(143,176,240,0.35)" }}>{busy ? "확인 중…" : "출근하기"}</button>
        )}
      </div>
    );
  }
  if (variant === "mobile") {
    // 모바일 — 머리줄 아래 얇은 한 줄(어느 화면에서든 바로 보이게)
    const wrap = `mx-3 mb-2 flex items-center gap-2 rounded-xl px-3 h-10 ${dark ? "bg-white/10 ring-1 ring-white/15 text-white" : "bg-white ring-1 ring-[#E3E8F0] text-[#0F1A30] shadow-[0_1px_2px_rgba(16,24,40,0.05)]"}`;
    const dot = (c) => <span className="w-2 h-2 rounded-full shrink-0" style={{ background: c }} />;
    const btn = (primary) => `ml-auto h-7 px-3 rounded-lg text-[12px] font-black whitespace-nowrap disabled:opacity-50 ${primary ? (dark ? "bg-white text-[#0F1A30]" : "bg-[#0F1A30] text-white") : (dark ? "bg-white/15 text-white ring-1 ring-white/25" : "bg-[#F1F4F9] text-[#1B2B4B] ring-1 ring-[#DCE3EE]")}`;
    if (done) return (
      <div className={wrap}>
        {dot("#9AA9C3")}<span className="text-[12.5px] font-bold truncate">퇴근 {hm(rec.checkOutTime)} <span className="opacity-60">· 출근 {hm(rec.checkInTime)}</span></span>
        <button type="button" disabled={busy} onClick={undo} className={btn(false)}>되돌리기</button>
      </div>
    );
    if (working) return (
      <div className={wrap}>
        {dot("#12B76A")}<span className="text-[12.5px] font-bold truncate">근무 중 <span className="opacity-60">· 출근 {hm(rec.checkInTime)}</span></span>
        <button type="button" disabled={busy} onClick={checkOut} className={`${btn(true)} ${blink ? "kp-blink" : ""}`}>퇴근하기</button>
      </div>
    );
    return (
      <div className={wrap}>
        {dot("#F79009")}<span className="text-[12.5px] font-bold truncate">{rec?.status && rec.status !== "출근" ? `오늘 ${rec.status}` : "아직 출근 전"}</span>
        <button type="button" disabled={busy} onClick={checkIn} className={btn(true)}>{busy ? "확인 중…" : "출근하기"}</button>
      </div>
    );
  }
  // PC
  if (done) return (
    <div className="flex items-center gap-1">
      <span className="kp-chip-btn text-[12px] opacity-80 cursor-default" title={`출근 ${hm(rec.checkInTime)} · 퇴근 ${hm(rec.checkOutTime)}`}>퇴근 {hm(rec.checkOutTime)}</span>
      <button type="button" disabled={busy} onClick={undo} className="kp-chip-btn text-[12px] transition disabled:opacity-50" title="잘못 누른 퇴근을 취소하고 다시 출근 상태로">되돌리기</button>
    </div>
  );
  return (
    <button type="button" disabled={busy} onClick={working ? checkOut : checkIn}
      className={`kp-chip-btn text-[12px] transition disabled:opacity-50 ${working ? (blink ? "kp-blink" : "") : "!bg-[#8FB0F0] !text-[#0B1428]"}`}
      title={working ? `출근 ${hm(rec?.checkInTime)} · 누르면 퇴근 처리` : "누르면 출근 처리"}>
      {working ? `퇴근하기 · ${hm(rec?.checkInTime)} 출근` : busy ? "확인 중…" : "출근하기"}
    </button>
  );
}

// 출근지 설정 화면의 반경 입력 — value: { inM, outM }
export function RadiusEditor({ value, onChange, compact = false }) {
  const v = value || { inM: DEFAULT_IN_RADIUS, outM: DEFAULT_OUT_RADIUS };
  const chip = (on) => `px-2.5 h-8 rounded-lg text-[12px] font-bold border transition ${on ? "bg-[#1B2B4B] text-white border-[#1B2B4B]" : "border-gray-200 text-[#1B2B4B] bg-white"}`;
  // ⭐ 2026-11-01 반경 버튼을 누르면 퇴근 거리도 그에 맞게 같이 바뀐다(직접 고친 퇴근 거리는 유지)
  const outTouched = React.useRef(false);
  const recommendOut = (inM) => Math.max(inM * 3, inM + 100);
  const setIn = (n) => {
    const inM = Math.max(MIN_RADIUS, Math.round(Number(n) || 0));
    const outM = outTouched.current ? Math.max(Number(v.outM) || 0, inM + 20) : recommendOut(inM);
    onChange({ inM, outM });
  };
  const setOut = (n) => { outTouched.current = true; onChange({ ...v, outM: n === "" ? "" : Math.round(Number(n) || 0) }); };
  return (
    <div className={`rounded-xl border border-gray-200 bg-gray-50 ${compact ? "p-2.5" : "p-3"} space-y-2`}>
      <div className="text-[12px] font-bold text-[#1B2B4B]">자동 출근 반경 <span className="text-gray-400 font-semibold">(출근지에서 이 거리 안으로 들어오면 출근)</span></div>
      <div className="flex flex-wrap items-center gap-1.5">
        {RADIUS_PRESETS.map((n) => <button key={n} type="button" onClick={() => setIn(n)} className={chip(v.inM === n)}>{n}m</button>)}
        <input type="number" min={MIN_RADIUS} step="1" value={v.inM} onChange={(e) => onChange({ ...v, inM: e.target.value === "" ? "" : Number(e.target.value) })} onBlur={(e) => { if (Number(e.target.value) !== Number(v.inM) || e.target.value === "") setIn(e.target.value || MIN_RADIUS); else setIn(v.inM); }}
          className="w-20 h-8 px-2 rounded-lg border-2 border-gray-200 text-[12px] font-bold text-[#1B2B4B] outline-none focus:border-[#1B2B4B]" /><span className="text-[12px] text-gray-500">m</span>
      </div>
      <div className="text-[12px] font-bold text-[#1B2B4B]">자동 퇴근 거리 <span className="text-gray-400 font-semibold">(출근지에서 이만큼 멀어지면 퇴근)</span></div>
      <div className="flex items-center gap-1.5">
        <input type="number" min={(Number(v.inM) || MIN_RADIUS) + 20} step="1" value={v.outM} onChange={(e) => setOut(e.target.value)} onBlur={() => { const inM = Number(v.inM) || MIN_RADIUS; if (!(Number(v.outM) >= inM + 20)) onChange({ ...v, outM: inM + 20 }); }}
          className="w-24 h-8 px-2 rounded-lg border-2 border-gray-200 text-[12px] font-bold text-[#1B2B4B] outline-none focus:border-[#1B2B4B]" /><span className="text-[12px] text-gray-500">m (출근 반경보다 20m 이상 크게)</span>
      </div>
      {Number(v.inM) <= 30 && (
        <div className="text-[11px] text-[#B54708] font-semibold leading-relaxed">※ 휴대폰 GPS는 실내·건물 사이에서 10~30m 정도 오차가 날 수 있어, 반경을 아주 작게 잡으면 자동 출근이 늦거나 안 될 수 있습니다. 그럴 땐 상단 [출근하기] 버튼을 눌러 주세요.</div>
      )}
    </div>
  );
}
