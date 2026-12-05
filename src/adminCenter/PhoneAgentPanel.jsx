// ======================= src/adminCenter/PhoneAgentPanel.jsx =======================
// ☎️ 2026-12-01 관리자센터 › 관제 › AI 전화 상담원 — 1단계(시범: 테스트운송사)
//  · 운송사를 고르면 그 운송사 설정(phoneAgentSettings/{회사})을 보고 고친다: 첫인사 · 받는 시간 · 운임 공개 · 완료 처리 · 직원 연결 번호
//  · [테스트 통화]: 기사 번호를 골라 전화를 건 것처럼 시험한다 — 마이크로 말하고 [보내기](또는 글로 쓰기) → AI 대답을 소리로 읽어 준다
//    서버 phoneAgentTest(functions/phoneAgent.js)가 그 번호의 오더만 찾아 대답한다. [실제로 오더 바꾸기]를 켰을 때만 상차완료 · 운송완료를 쓴다
//  · [통화 기록]: phoneAgentLogs(서버만 씀) — 운송사별 최근 통화 · 직원 연결 · 전달 메모 · 처리한 일
//  · 실제 전화 회선(070 등) 연결은 2단계 — 그때 [AI 상담 번호] · [실제 전화 받기]를 쓴다
import React from "react";
import { collection, doc, getDocs, limit, onSnapshot, query, serverTimestamp, setDoc, where } from "firebase/firestore";
import { auth, db, FUNCTIONS_BASE } from "../firebase";
import { usePlatformLive } from "../PlatformLive";
import { TimeSelect } from "../kpInputs";
import { G, NUM, AdmPanel, AdmBtn, AdmEmpty, Seg } from "./admUi";

import { Mic, Phone } from "lucide-react";
export const PILOT_COMPANY = "테스트운송사";
const DAYS = ["일", "월", "화", "수", "목", "금", "토"];
const DEFAULTS = { enabled: false, greeting: "", hours: "always", officeStart: "09:00", officeEnd: "18:00", officeDays: [1, 2, 3, 4, 5], allowFare: false, allowStatus: true, transferPhone: "", lineNumber: "" };
const UNKNOWN_PHONE = "010-0000-0000";
const kstToday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const digits = (s) => String(s || "").replace(/[^\d]/g, "");
const fmtPhone = (s) => { const d = digits(s); return d.length === 11 ? `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}` : d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : s || ""; };
const fmtTime = (ms) => (ms ? new Date(ms).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "");
const newCallId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

const callTest = (data) => callFn("phoneAgentTest", data);
async function callFn(name, data) {
  const token = await auth.currentUser?.getIdToken?.();
  let res;
  try {
    res = await fetch(`${FUNCTIONS_BASE}/${name}`, { method: "POST", headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ data }) });
  } catch { throw new Error("서버에 닿지 않았어요. 잠시 뒤 다시 해 주세요"); }
  let j = {};
  try { j = await res.json(); } catch { /* 무시 */ }
  if (res.status === 404) throw new Error(`서버에 기능이 아직 없어요. 함수 ${name} 을(를) 배포해 주세요`);
  if (!res.ok || j.error) throw new Error(j.error?.message || `요청이 실패했어요 (${res.status})`);
  return j.result;
}

const pickVoice = () => {
  try {
    const ko = (window.speechSynthesis?.getVoices?.() || []).filter((v) => /^ko/i.test(v.lang));
    return ko.find((v) => /google|natural|neural|premium|enhanced/i.test(v.name)) || ko[0] || null;
  } catch { return null; }
};
function speak(text, onEnd) {
  try {
    if (!window.speechSynthesis) return onEnd?.();
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "ko-KR"; u.rate = 1.05;
    const v = pickVoice(); if (v) u.voice = v;
    u.onend = () => onEnd?.(); u.onerror = () => onEnd?.();
    window.speechSynthesis.speak(u);
  } catch { onEnd?.(); }
}

const inp = "h-10 rounded-xl px-3 text-[13.5px] font-bold outline-none";
const inpSt = { background: "#0A1226", border: "1px solid rgba(215,188,130,.22)", color: G.ink };
function Toggle({ on, onChange, label, desc, disabled }) {
  return (
    <button type="button" disabled={disabled} onClick={() => onChange(!on)} className="w-full flex items-start gap-3 text-left py-2 disabled:opacity-50">
      <span className="mt-0.5 w-10 h-6 rounded-full relative shrink-0 transition" style={{ background: on ? G.gold : "rgba(201,213,236,.18)" }}>
        <span className="absolute top-[3px] w-[18px] h-[18px] rounded-full bg-white transition-all" style={{ left: on ? 19 : 3 }} />
      </span>
      <span className="min-w-0">
        <span className="block text-[14px] font-black" style={{ color: G.ink }}>{label}</span>
        {desc && <span className="block text-[12.5px] font-bold mt-0.5" style={{ color: G.dim }}>{desc}</span>}
      </span>
    </button>
  );
}
const Chip = ({ children, tone = "gold" }) => {
  const c = { gold: [G.goldHi, "rgba(215,188,130,.16)", "rgba(215,188,130,.4)"], ok: [G.ok, "rgba(127,209,174,.12)", "rgba(127,209,174,.4)"], bad: [G.bad, "rgba(255,138,122,.12)", "rgba(255,138,122,.45)"], dim: [G.dim, "transparent", G.line] }[tone];
  return <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[12px] font-black whitespace-nowrap" style={{ color: c[0], background: c[1], border: `1px solid ${c[2]}` }}>{children}</span>;
};

// ── 운송사 설정 ──
function SettingsCard({ co }) {
  const [s, setS] = React.useState(null);
  const [saved, setSaved] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    setS(null);
    return onSnapshot(doc(db, "phoneAgentSettings", co), (snap) => { const v = { ...DEFAULTS, ...(snap.exists() ? snap.data() : {}) }; setS(v); setSaved(v); }, () => { setS({ ...DEFAULTS }); setSaved({ ...DEFAULTS }); });
  }, [co]);
  if (!s) return <AdmPanel code="SETTINGS" title="운송사 설정"><AdmEmpty /></AdmPanel>;
  const set = (k, v) => setS((p) => ({ ...p, [k]: v }));
  const dirty = JSON.stringify(s) !== JSON.stringify(saved);
  const save = async () => {
    setBusy(true);
    try {
      const { enabled, greeting, hours, officeStart, officeEnd, officeDays, allowFare, allowStatus, transferPhone, lineNumber } = s;
      await setDoc(doc(db, "phoneAgentSettings", co), { companyName: co, enabled, greeting: greeting.trim(), hours, officeStart, officeEnd, officeDays, allowFare, allowStatus, transferPhone: transferPhone.trim(), lineNumber: lineNumber.trim(), updatedAt: serverTimestamp(), updatedBy: auth.currentUser?.email || "" }, { merge: true });
    } catch (e) { alert(`저장하지 못했어요: ${e?.message || e}`); } finally { setBusy(false); }
  };
  return (
    <AdmPanel code="SETTINGS" title={`${co} 설정`} right={<AdmBtn gold disabled={!dirty || busy} onClick={save}>{busy ? "저장 중…" : dirty ? "저장" : "저장됨"}</AdmBtn>}>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-3">
          <label className="block">
            <span className="block text-[13px] font-black mb-1.5" style={{ color: G.sub }}>첫인사</span>
            <textarea value={s.greeting} onChange={(e) => set("greeting", e.target.value.slice(0, 200))} rows={3} placeholder={`비워 두면: 안녕하세요, ${co} AI 상담원입니다. 통화 내용은 업무 확인을 위해 기록됩니다. ○○ 기사님, 무엇을 도와드릴까요?`}
              className="w-full rounded-xl px-3 py-2.5 text-[13.5px] font-bold outline-none resize-none" style={inpSt} />
          </label>
          <div>
            <span className="block text-[13px] font-black mb-1.5" style={{ color: G.sub }}>AI가 받는 시간</span>
            <Seg value={s.hours} onChange={(v) => set("hours", v)} items={[["always", "항상"], ["afterHours", "업무시간 외에만"]]} />
            {s.hours === "afterHours" && (
              <div className="mt-2.5 space-y-2">
                <div className="flex items-center gap-2 flex-wrap" style={{ color: G.sub }}>
                  <span className="text-[13px] font-bold">업무시간</span>
                  <TimeSelect value={s.officeStart} onChange={(v) => set("officeStart", v || "09:00")} emptyLabel="09:00" compact />
                  <span>~</span>
                  <TimeSelect value={s.officeEnd} onChange={(v) => set("officeEnd", v || "18:00")} emptyLabel="18:00" compact />
                </div>
                <div className="flex gap-1.5">
                  {DAYS.map((d, i) => {
                    const on = s.officeDays.includes(i);
                    return <button key={d} type="button" onClick={() => set("officeDays", on ? s.officeDays.filter((x) => x !== i) : [...s.officeDays, i].sort())}
                      className="w-9 h-9 rounded-lg text-[13px] font-black" style={on ? { background: G.gold, color: G.goldInk } : { color: G.dim, border: `1px solid ${G.line}` }}>{d}</button>;
                  })}
                </div>
                <p className="text-[12.5px] font-bold" style={{ color: G.dim }}>업무시간에 온 전화는 AI 없이 바로 직원에게 연결돼요.</p>
              </div>
            )}
          </div>
          <label className="block">
            <span className="block text-[13px] font-black mb-1.5" style={{ color: G.sub }}>직원 연결 번호</span>
            <input value={s.transferPhone} onChange={(e) => set("transferPhone", fmtPhone(e.target.value))} placeholder="예: 031-123-4567 (배차실 · 담당자)" className={`${inp} w-full`} style={inpSt} />
          </label>
        </div>
        <div className="space-y-1">
          <Toggle on={s.allowStatus} onChange={(v) => set("allowStatus", v)} label="상차완료 · 운송완료를 말로 처리" desc="기사님이 '상차 끝났어요 · 다 내렸어요'라고 하면 배차현황 상태가 바로 바뀌어요(기사 앱 버튼과 같아요)." />
          <Toggle on={s.allowFare} onChange={(v) => set("allowFare", v)} label="기사운임 · 지급방식 알려 주기" desc="끄면 운임을 물을 때 직원에게 연결해요. 거래처에 받는 청구운임은 켜도 절대 말하지 않아요." />
          <div className="pt-3 mt-2 border-t" style={{ borderColor: G.line }}>
            <span className="block text-[13px] font-black mb-1.5" style={{ color: G.sub }}>AI 상담 전화번호 <Chip tone="dim">2단계</Chip></span>
            <input value={s.lineNumber} onChange={(e) => set("lineNumber", fmtPhone(e.target.value))} placeholder="회선을 연결하면 여기에 이 운송사 번호를 넣어요" className={`${inp} w-full`} style={inpSt} />
            <Toggle on={s.enabled} onChange={(v) => set("enabled", v)} disabled={!s.lineNumber.trim()} label="실제 전화 받기" desc={s.lineNumber.trim() ? "켜면 이 번호로 온 기사 전화를 AI가 받아요." : "AI 상담 전화번호를 넣어야 켤 수 있어요. 지금은 아래 테스트 통화로 시험해요."} />
          </div>
        </div>
      </div>
    </AdmPanel>
  );
}

// ── 2단계: 실제 전화 회선 연결 ──
//  회선 업체(Twilio 또는 Twilio 웹훅 방식의 국내 SIP 회선)에 아래 주소를 "전화가 오면 부를 주소"로 넣고, 그 업체 키를 여기 넣는다.
//  키는 서버(adminSecrets)에만 저장되고 화면에는 끝 4자리만 보인다. 키가 없으면 서버가 모든 전화 요청을 거절한다.
const VOICE_URL = `${FUNCTIONS_BASE}/phoneAgentVoice`;
function LineCard() {
  const [st, setSt] = React.useState(null);
  const [tok, setTok] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [copied, setCopied] = React.useState(false);
  const load = React.useCallback(async (data = {}) => {
    setBusy(true); setErr("");
    try { setSt(await callFn("phoneAgentLineConfig", data)); } catch (e) { setErr(e?.message || String(e)); setSt((p) => p || { hasToken: false }); } finally { setBusy(false); }
  }, []);
  React.useEffect(() => { load(); }, [load]);
  const save = async () => { if (!tok.trim()) return; await load({ authToken: tok.trim(), publicUrl: VOICE_URL }); setTok(""); };
  const copy = () => { try { navigator.clipboard?.writeText(VOICE_URL); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* 무시 */ } };
  const steps = [
    "회선 업체에서 070 번호(또는 전화 착신용 번호)를 받아요 — 운송사마다 번호 1개",
    "업체 설정의 '전화가 오면 부를 주소(Voice webhook · POST)'에 아래 주소를 넣어요",
    "업체 키(Auth Token)를 아래에 넣고 [저장]",
    "위 운송사 설정에 그 번호를 [AI 상담 전화번호]로 넣고 [실제 전화 받기]를 켜요",
    "기사님 폰으로 그 번호에 걸어 보면 끝 — 통화 기록에 '시험' 표시 없이 쌓여요",
  ];
  return (
    <AdmPanel code="PHONE LINE" title="실제 전화 회선 연결" right={st ? (st.hasToken ? <Chip tone="ok">회선 키 등록됨 ··{st.tokenTail}</Chip> : <Chip tone="dim">회선 키 없음 — 전화는 아직 안 받아요</Chip>) : null}>
      <div className="grid gap-5 lg:grid-cols-2">
        <ol className="space-y-1.5">
          {steps.map((t, i) => (
            <li key={i} className="flex gap-2.5 text-[13.5px] font-bold" style={{ color: G.sub }}>
              <span className="w-6 h-6 rounded-full shrink-0 inline-flex items-center justify-center text-[12px] font-black" style={{ background: "rgba(215,188,130,.16)", color: G.goldHi }}>{i + 1}</span>{t}
            </li>
          ))}
        </ol>
        <div className="space-y-3">
          <div>
            <span className="block text-[13px] font-black mb-1.5" style={{ color: G.sub }}>전화가 오면 부를 주소</span>
            <div className="flex gap-2">
              <input readOnly value={VOICE_URL} className={`${inp} flex-1 min-w-0`} style={{ ...inpSt, ...NUM, color: G.iceHi }} onFocus={(e) => e.target.select()} />
              <AdmBtn onClick={copy}>{copied ? "복사됨" : "복사"}</AdmBtn>
            </div>
          </div>
          <div>
            <span className="block text-[13px] font-black mb-1.5" style={{ color: G.sub }}>회선 키(Auth Token)</span>
            <div className="flex gap-2">
              <input value={tok} onChange={(e) => setTok(e.target.value.replace(/\s/g, ""))} type="password" autoComplete="off" placeholder={st?.hasToken ? "바꿀 때만 새 키를 넣어요" : "회선 업체 화면에서 복사해 넣어요"} className={`${inp} flex-1 min-w-0`} style={inpSt} />
              <AdmBtn gold onClick={save} disabled={busy || !tok.trim()}>저장</AdmBtn>
              {st?.hasToken && <AdmBtn onClick={() => load({ clear: true })} disabled={busy}>지우기</AdmBtn>}
            </div>
            <p className="mt-1.5 text-[12.5px] font-bold" style={{ color: G.dim }}>키는 서버에만 저장돼요(화면엔 끝 4자리만). 키가 맞는 요청만 받아서, 다른 곳에서 이 주소를 불러도 응대하지 않아요.</p>
          </div>
          {err && <p className="text-[13px] font-bold" style={{ color: G.bad }}>{err}</p>}
        </div>
      </div>
    </AdmPanel>
  );
}

// ── 테스트 통화 ──
function TestCall({ co }) {
  const [phone, setPhone] = React.useState("");
  const [picks, setPicks] = React.useState(null);
  const [apply, setApply] = React.useState(false);
  const [call, setCall] = React.useState(null); // { id, turns:[{role,text,meta}], caller, ended }
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const [heard, setHeard] = React.useState("");
  const [typed, setTyped] = React.useState("");
  const [listening, setListening] = React.useState(false);
  const recRef = React.useRef(null);
  const heardRef = React.useRef("");
  const endRef = React.useRef(null);
  const SR = typeof window !== "undefined" ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;

  // 오늘 · 내일 오더가 있는 기사 번호(빠르게 고르기)
  React.useEffect(() => {
    let alive = true;
    setPicks(null); setPhone("");
    (async () => {
      const today = kstToday();
      const tm = new Date(Date.parse(`${today}T00:00:00Z`) + 864e5).toISOString().slice(0, 10);
      const map = new Map();
      for (const col of ["orders", "dispatch"]) {
        const snap = await getDocs(query(collection(db, col), where("companyName", "==", co), where("상차일", ">=", today), where("상차일", "<=", tm), limit(300))).catch(() => ({ docs: [] }));
        snap.docs.forEach((d) => { const r = d.data(); const p = digits(r.전화번호); if (p.length >= 10 && !map.has(p)) map.set(p, { phone: p, name: r.이름 || r.기사명 || "", plate: r.차량번호 || "", where: `${r.상차지명 || ""} → ${r.하차지명 || ""}` }); });
      }
      if (alive) setPicks([...map.values()].slice(0, 12));
    })();
    return () => { alive = false; };
  }, [co]);
  React.useEffect(() => { endRef.current?.scrollIntoView?.({ block: "nearest" }); }, [call?.turns?.length]);
  React.useEffect(() => () => { stopMic(); try { window.speechSynthesis?.cancel(); } catch { /* 무시 */ } }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const stopMic = () => { try { recRef.current?.stop(); } catch { /* 무시 */ } recRef.current = null; setListening(false); };
  const startMic = () => {
    if (!SR) return;
    stopMic();
    heardRef.current = ""; setHeard("");
    const rec = new SR();
    rec.lang = "ko-KR"; rec.continuous = true; rec.interimResults = true;
    let finalText = "";
    rec.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) { const t = e.results[i][0].transcript; if (e.results[i].isFinal) finalText += `${t} `; else interim += t; }
      heardRef.current = `${finalText}${interim}`.trim(); setHeard(heardRef.current);
    };
    rec.onend = () => { if (recRef.current === rec) { recRef.current = null; setListening(false); } };
    rec.onerror = () => {};
    try { rec.start(); recRef.current = rec; setListening(true); } catch { setListening(false); }
  };

  const turn = async (text, cur) => {
    setBusy(true); setErr("");
    try {
      const history = (cur.turns || []).map((t) => ({ role: t.role, text: t.text }));
      const r = await callTest({ company: co, callerPhone: cur.phone, callId: cur.id, history, text, applyUpdates: apply });
      const turns = [...(cur.turns || []), ...(text ? [{ role: "driver", text }] : []), { role: "ai", text: r.reply, meta: r }];
      const next = { ...cur, turns, caller: r.caller || cur.caller, aiHoursNow: r.aiHoursNow, transferPhone: r.transferPhone, ended: r.action === "end" || r.action === "transfer" };
      setCall(next);
      speak(r.reply, () => { if (!next.ended) startMic(); });
    } catch (e) { setErr(e?.message || String(e)); } finally { setBusy(false); }
  };
  const dial = () => {
    const p = digits(phone);
    if (p.length < 10) { setErr("기사 전화번호를 넣거나 아래에서 골라 주세요"); return; }
    const c = { id: newCallId(), phone: p, turns: [], caller: null, ended: false };
    setCall(c); turn("", c);
  };
  const send = () => {
    const text = (typed.trim() || heardRef.current || "").trim();
    if (!text || !call || busy) return;
    stopMic(); setTyped(""); setHeard(""); heardRef.current = "";
    turn(text, call);
  };
  const hangUp = () => { stopMic(); try { window.speechSynthesis?.cancel(); } catch { /* 무시 */ } setCall((c) => (c ? { ...c, ended: true } : c)); };

  return (
    <AdmPanel code="TEST CALL" title="테스트 통화" right={<Chip tone="dim">기사님이 전화한 것처럼 시험</Chip>}>
      {!call || call.ended ? (
        <div className="space-y-3 mb-4">
          <div className="flex flex-wrap items-center gap-2">
            <input value={phone} onChange={(e) => setPhone(fmtPhone(e.target.value))} placeholder="기사 전화번호 (발신번호)" className={`${inp} w-[230px]`} style={{ ...inpSt, ...NUM }} />
            <AdmBtn gold onClick={dial} disabled={busy}><Phone size={14} strokeWidth={2.2} className="inline-block align-[-2px] mr-1 shrink-0" />전화 걸기</AdmBtn>
            <button type="button" onClick={() => setApply(!apply)} className="inline-flex items-center gap-2 text-[13px] font-bold" style={{ color: apply ? G.warn : G.dim }}>
              <span className="w-9 h-[22px] rounded-full relative shrink-0 transition" style={{ background: apply ? G.warn : "rgba(201,213,236,.18)" }}>
                <span className="absolute top-[3px] w-4 h-4 rounded-full bg-white transition-all" style={{ left: apply ? 17 : 3 }} />
              </span>
              실제로 오더 바꾸기(상차완료 · 운송완료){apply ? " — 켜짐" : ""}
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {picks === null ? <span className="text-[12.5px] font-bold" style={{ color: G.dim }}>오늘 · 내일 오더가 있는 기사를 찾는 중…</span> : (
              <>
                {picks.map((p) => (
                  <button key={p.phone} type="button" onClick={() => setPhone(fmtPhone(p.phone))} className="px-2.5 py-1.5 rounded-lg text-left text-[12.5px] font-bold" style={{ border: `1px solid ${digits(phone) === p.phone ? G.gold : G.line}`, color: G.sub }}>
                    <b style={{ color: G.ink }}>{p.name || "이름 없음"}</b> {p.plate} <span style={{ ...NUM, color: G.dim }}>{fmtPhone(p.phone)}</span>
                    <span className="block text-[11.5px]" style={{ color: G.dim }}>{p.where}</span>
                  </button>
                ))}
                <button type="button" onClick={() => setPhone(UNKNOWN_PHONE)} className="px-2.5 py-1.5 rounded-lg text-[12.5px] font-bold" style={{ border: `1px dashed ${G.line}`, color: G.dim }}>등록 안 된 번호로 걸기</button>
                {!picks.length && <span className="text-[12.5px] font-bold self-center" style={{ color: G.dim }}>오늘 · 내일 기사 배정된 오더가 없어요. 번호를 직접 넣어 주세요.</span>}
              </>
            )}
          </div>
        </div>
      ) : null}

      {call && (
        <div className="rounded-2xl p-3 sm:p-4" style={{ background: "#0A1226", border: `1px solid ${G.line}` }}>
          <div className="flex items-center justify-between gap-2 flex-wrap mb-3">
            <div className="flex items-center gap-2 flex-wrap text-[13px] font-bold" style={{ color: G.sub }}>
              <span style={NUM}>{fmtPhone(call.phone)}</span>
              {call.caller && (call.caller.known ? <Chip tone="ok">{call.caller.name || "등록 기사"} {call.caller.plate}</Chip> : <Chip tone="bad">등록 안 된 번호</Chip>)}
              {call.caller?.orders?.length ? <Chip tone="dim">오더 {call.caller.orders.length}건</Chip> : null}
              {call.aiHoursNow === false && <Chip tone="bad">지금은 업무시간 — 실제 전화는 직원에게 바로 가요</Chip>}
            </div>
            {!call.ended ? <AdmBtn className="!h-8 !px-3 !text-[12.5px]" onClick={hangUp}>끊기</AdmBtn> : <Chip tone="dim">통화 끝</Chip>}
          </div>
          {call.caller?.orders?.length ? (
            <div className="mb-3 flex flex-wrap gap-1.5">{call.caller.orders.map((o) => <span key={o.id} className="text-[12px] font-bold px-2 py-1 rounded-lg" style={{ border: `1px solid ${G.line2}`, color: G.dim }}>{o.상차일?.slice(5)} {o.상차지명} → {o.하차지명} · <b style={{ color: G.iceHi }}>{o.상태}</b></span>)}</div>
          ) : null}
          <div className="space-y-2 max-h-[420px] overflow-y-auto pr-1">
            {call.turns.map((t, i) => (
              <div key={i} className={`flex ${t.role === "ai" ? "justify-start" : "justify-end"}`}>
                <div className="max-w-[85%]">
                  <div className="px-3.5 py-2.5 rounded-2xl text-[14px] font-bold leading-relaxed" style={t.role === "ai" ? { background: G.panel2, color: G.ink, border: `1px solid ${G.line}` } : { background: "rgba(215,188,130,.18)", color: G.goldHi }}>
                    <span className="block text-[11px] font-black mb-0.5" style={{ color: G.dim }}>{t.role === "ai" ? "AI 상담원" : "기사님"}</span>{t.text}
                  </div>
                  {t.meta && (t.meta.update !== "none" || t.meta.staffNote || t.meta.action === "transfer" || t.meta.urgent) && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {t.meta.update !== "none" && <Chip tone={t.meta.applied ? "ok" : "gold"}>{t.meta.update}{t.meta.applied ? " 처리함" : " (시험 — 오더는 그대로)"}</Chip>}
                      {t.meta.action === "transfer" && <Chip>직원 연결{call.transferPhone ? ` → ${call.transferPhone}` : " (연결 번호 미설정)"}</Chip>}
                      {t.meta.urgent && <Chip tone="bad">긴급</Chip>}
                      {t.meta.staffNote && <Chip tone="dim">직원 메모: {t.meta.staffNote}</Chip>}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {busy && <div className="text-[12.5px] font-bold" style={{ color: G.dim }}>AI 상담원이 대답하는 중…</div>}
            <div ref={endRef} />
          </div>
          {!call.ended && (
            <div className="mt-3 space-y-2">
              {SR && (
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => (listening ? stopMic() : startMic())} disabled={busy}
                    className="h-10 px-4 rounded-xl text-[13.5px] font-black disabled:opacity-45" style={listening ? { background: G.bad, color: "#fff" } : { border: `1px solid ${G.gold}`, color: G.goldHi }}>
                    {listening ? "● 듣는 중 (누르면 멈춤)" : <><Mic size={14} strokeWidth={2.2} className="inline-block align-[-2px] mr-1 shrink-0" />말하기</>}
                  </button>
                  <span className="text-[13px] font-bold truncate" style={{ color: heard ? G.ink : G.dim }}>{heard || (listening ? "말씀하시고 [보내기]를 눌러 주세요" : "")}</span>
                </div>
              )}
              <div className="flex gap-2">
                <input value={typed} onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) send(); }}
                  placeholder={SR ? "또는 글로 쓰기 (예: 상차지 주소 다시 불러 주세요)" : "기사님 말 쓰기 (예: 상차지 주소 다시 불러 주세요)"} className={`${inp} flex-1 min-w-0`} style={inpSt} />
                <AdmBtn gold onClick={send} disabled={busy || !(typed.trim() || heard)}>보내기</AdmBtn>
              </div>
            </div>
          )}
          {call.ended && <div className="mt-3 flex gap-2"><AdmBtn onClick={() => setCall(null)}>새 통화</AdmBtn></div>}
        </div>
      )}
      {err && <p className="mt-2 text-[13px] font-bold" style={{ color: G.bad }}>{err}</p>}
    </AdmPanel>
  );
}

// ── 통화 기록 ──
function CallLogs({ co }) {
  const [rows, setRows] = React.useState(null);
  const [open, setOpen] = React.useState("");
  React.useEffect(() => {
    setRows(null);
    return onSnapshot(query(collection(db, "phoneAgentLogs"), where("companyName", "==", co), limit(100)),
      (s) => setRows(s.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)).slice(0, 30)), () => setRows([]));
  }, [co]);
  return (
    <AdmPanel code="CALL LOG" title="통화 기록" right={<span className="text-[12.5px] font-bold" style={{ color: G.dim }}>{rows ? `최근 ${rows.length}건` : ""}</span>} bodyClass="p-0">
      {rows === null ? <AdmEmpty /> : !rows.length ? <AdmEmpty>아직 통화 기록이 없어요. 위에서 테스트 통화를 해 보세요.</AdmEmpty> : (
        <div className="divide-y" style={{ borderColor: G.line }}>
          {rows.map((r) => (
            <div key={r.id} className="px-4 sm:px-5 py-3">
              <button type="button" onClick={() => setOpen(open === r.id ? "" : r.id)} className="w-full flex items-center gap-2 flex-wrap text-left">
                <span className="text-[13px] font-bold w-[96px]" style={{ ...NUM, color: G.dim }}>{fmtTime(r.updatedAt)}</span>
                <span className="text-[14px] font-black" style={{ color: G.ink }}>{r.driverName || (r.known ? "등록 기사" : "모르는 번호")}</span>
                <span className="text-[12.5px] font-bold" style={{ ...NUM, color: G.dim }}>{fmtPhone(r.caller)}</span>
                {r.test && <Chip tone="dim">시험</Chip>}
                {r.transferred && <Chip>직원 연결</Chip>}
                {r.urgent && <Chip tone="bad">긴급</Chip>}
                {(r.updates || []).map((u) => <Chip key={u} tone="ok">{u.split(" · ")[0]}</Chip>)}
                {(r.notes || []).length ? <span className="text-[12.5px] font-bold truncate max-w-[360px]" style={{ color: G.warn }}>{r.notes[r.notes.length - 1]}</span> : null}
                <span className="ml-auto text-[12px] font-bold" style={{ color: G.dim }}>{open === r.id ? "접기 ▲" : `대화 ${(r.turns || []).length}줄 ▼`}</span>
              </button>
              {open === r.id && (
                <div className="mt-2 space-y-1 pl-0 sm:pl-[104px]">
                  {[...(r.turns || [])].sort((a, b) => a.at - b.at).map((t, i) => (
                    <div key={i} className="text-[13px] font-bold" style={{ color: t.role === "ai" ? G.sub : G.goldHi }}>
                      <span className="inline-block w-[64px]" style={{ color: G.dim }}>{t.role === "ai" ? "AI" : "기사님"}</span>{t.text}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </AdmPanel>
  );
}

export default function PhoneAgentPanel() {
  const live = usePlatformLive();
  const companies = React.useMemo(() => {
    const names = Object.values(live?.companies || {}).map((c) => c.name).filter(Boolean);
    return [...new Set([PILOT_COMPANY, ...names])].sort((a, b) => (a === PILOT_COMPANY ? -1 : b === PILOT_COMPANY ? 1 : a.localeCompare(b, "ko")));
  }, [live?.companies]);
  const [co, setCo] = React.useState(PILOT_COMPANY);
  return (
    <div className="space-y-3 sm:space-y-4">
      <AdmPanel code="CARRIER" title="운송사 고르기">
        <div className="flex flex-wrap items-center gap-2">
          <select value={co} onChange={(e) => setCo(e.target.value)} className={`${inp} w-[260px]`} style={inpSt} data-testid="phone-agent-company">
            {companies.map((n) => <option key={n} value={n}>{n}{n === PILOT_COMPANY ? " (시범)" : ""}</option>)}
          </select>
          <span className="text-[12.5px] font-bold" style={{ color: G.dim }}>운송사마다 설정 · 오더 · 통화 기록이 따로예요. 다른 운송사 오더는 AI가 읽지 않아요.</span>
        </div>
      </AdmPanel>
      <SettingsCard co={co} />
      <TestCall key={co} co={co} />
      <CallLogs co={co} />
      <LineCard />
    </div>
  );
}
