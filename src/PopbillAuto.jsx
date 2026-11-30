// ======================= src/PopbillAuto.jsx =======================
// 💬🏦 2026-11-08 팝빌 자동화 화면 조각 — 규칙은 functions/alimtalkCore.mjs · arMatchCore.mjs, 연결은 src/popbillAuto.js
//  · AlimtalkSettingsCard: 회사정보 › 카카오 알림톡 배차 알림(전체 기본값 · 받는 사람 · 문의 번호 · 문자로 대신 보내기)
//    📨 2026-11-30 템플릿 코드 · 발신번호는 로지스웹 발송 계정 하나(관리센터 › API 연동)로 옮겼다 · 문자 · 알림톡 무료(로지스웹 부담)
//  · SmsSettingsCard: 회사정보 › 문자 보내기(보내는 방식 · 이번 달 보낸 건수)
//  · 🏦 2026-11-30 입금 자동 조회(BankAccountsCard · BankReviewQueue)는 뺐다 — 팝빌 계좌조회가 계좌 1개당 월 10만 원
//  · AlimtalkOrderToggle: 배차등록(PC · 모바일) "알림톡 보내기" — 처음 값은 회사 기본값, 이 오더만 바꿀 수 있다
//  · AlimtalkOrderPanel · AlimtalkStatusChip: 오더 상세 — 보낸 결과 · [알림톡 보내기]
import React from "react";
import { doc, updateDoc } from "firebase/firestore";
import { db } from "./firebase";
import { kpConfirm } from "./kpDialog";
import {
  useAutoSettings, saveAutoSettings, settingsOfDoc, useAlimtalkDefault, usePopbillLink, popbillLinkLabel,
  alimtalkSendNow, alimtalkChipOf, isAssignedDone,
} from "./popbillAuto";
import { SMS_MODES, smsInfo } from "./smsSend";

const TONE = { ok: ["#E9F5EE", "#1F7A4D"], warn: ["#FFF4E0", "#9A5B00"], error: ["#FDECEC", "#B4342A"], muted: ["#F3F5F9", "#6B7A93"], info: ["#EEF3FA", "#2D4C82"] };
export function Chip({ tone = "muted", children, title, testId }) {
  const [bg, fg] = TONE[tone] || TONE.muted;
  return <span title={title} data-testid={testId} className="inline-flex items-center gap-1.5 h-6 px-2 rounded-md text-[12.5px] font-extrabold whitespace-nowrap" style={{ background: bg, color: fg }}><span className="w-1.5 h-1.5 rounded-full" style={{ background: fg }} />{children}</span>;
}
function Switch({ on, onChange, disabled, label, testId }) {
  return (
    <button type="button" role="switch" aria-checked={!!on} aria-label={label} disabled={disabled} data-testid={testId} onClick={() => onChange(!on)}
      className={`relative inline-flex shrink-0 w-11 h-6 rounded-full transition disabled:opacity-50 ${on ? "bg-[#1B2B4B]" : "bg-[#D5DCE7]"}`}>
      <span className={`absolute top-0.5 w-5 h-5 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
    </button>
  );
}
const inp = "h-10 w-full px-3 rounded-xl border border-[#DCE3EE] bg-white text-[13.5px] font-semibold text-[#0F1A30] outline-none focus:border-[#2D4C82] disabled:bg-[#F7F9FC] disabled:text-[#7A879C]";
const btn = "h-9 px-3 rounded-lg border border-[#DCE3EE] bg-white text-[13px] font-black text-[#1B2B4B] disabled:opacity-50 whitespace-nowrap";
const btnPri = "h-9 px-3.5 rounded-lg bg-[#0F1A30] text-white text-[13px] font-black disabled:opacity-50 whitespace-nowrap";
const won = (n) => (Number(n) || 0).toLocaleString("ko-KR");
const fmtPhone = (v) => { const d = String(v || "").replace(/[^\d]/g, "").slice(0, 11); if (d.length < 4) return d; if (d.startsWith("02")) return d.length <= 5 ? `${d.slice(0, 2)}-${d.slice(2)}` : d.length <= 9 ? `${d.slice(0, 2)}-${d.slice(2, 5)}-${d.slice(5)}` : `${d.slice(0, 2)}-${d.slice(2, 6)}-${d.slice(6)}`; return d.length <= 7 ? `${d.slice(0, 3)}-${d.slice(3)}` : d.length <= 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}`; };

function CardHead({ en, title, sub, right }) {
  return (
    <div className="px-5 py-3 flex items-center gap-3 flex-wrap border-b border-[#EEF1F6]">
      <div className="min-w-0">
        <div className="text-[10px] font-extrabold tracking-[0.22em] text-[#4B6CB7]">{en}</div>
        <div className="text-[15px] font-black text-[#0F1A30]">{title} {sub && <span className="text-[12px] font-bold text-[#8A96AB] ml-1">{sub}</span>}</div>
      </div>
      <span className="ml-auto">{right}</span>
    </div>
  );
}
function LinkChip({ link }) {
  const l = popbillLinkLabel(link);
  return <Chip tone={l.tone} title={l.detail} testId="popbill-link">{l.label}</Chip>;
}
function OffNotice({ link }) {
  const l = popbillLinkLabel(link);
  if (l.tone === "ok" || !link) return null;
  return (
    <div className="rounded-lg bg-[#F7F9FC] px-3 py-2 text-[12.5px] text-[#5B6B85]" data-testid="popbill-off">
      <b className="font-black text-[#0F1A30]">{l.label}</b> · {l.detail || "팝빌이 연결되면 바로 동작해요"}
    </div>
  );
}

// ─────────────── 회사정보 › 알림톡 설정 ───────────────
export function AlimtalkSettingsCard({ company, canEdit, defaultPhone = "" }) {
  const raw = useAutoSettings(company);
  const link = usePopbillLink(company);
  const cur = settingsOfDoc(raw);
  const [draft, setDraft] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState("");
  const v = draft || cur;
  const set = (patch) => { setDraft({ ...v, ...patch }); setMsg(""); };
  const save = async (next = v) => {
    setBusy(true); setMsg("");
    const { enabled, toClient, toDriver, smsFallback, contactPhone } = next;
    try { await saveAutoSettings(company, { alimtalk: { enabled, toClient, toDriver, smsFallback, contactPhone: String(contactPhone || "").trim() } }); setDraft(null); setMsg("저장했어요"); }
    catch (e) { setMsg(e?.code === "permission-denied" ? "회사 관리자만 바꿀 수 있어요" : e?.message || "저장하지 못했어요"); }
    finally { setBusy(false); }
  };
  const dis = !canEdit || busy || raw === null;
  const targets = [
    ["client", "toClient", "거래처 담당자에게", "배차 확정 안내 · 상차일시, 상하차지, 차량번호, 기사명, 기사 연락처"],
    ["driver", "toDriver", "기사에게", "배차 안내 · 상하차지 주소, 담당자 연락처, 일시"],
  ];
  return (
    <div className="rounded-[20px] border border-[#E3E8F0] bg-white overflow-hidden shadow-[0_1px_2px_rgba(16,24,40,0.04)]" data-testid="alimtalk-settings">
      <CardHead en="KAKAO · ALIMTALK" title="카카오 알림톡 배차 알림" sub="배차완료되면 자동으로" right={<LinkChip link={link} />} />
      <div className="p-4 space-y-4">
        <OffNotice link={link} />
        <div className="flex items-start gap-3 rounded-xl border border-[#E3E8F0] px-4 py-3">
          <div className="min-w-0">
            <div className="text-[15px] font-black text-[#0F1A30]">알림톡 자동 전송</div>
            <div className="mt-0.5 text-[13px] text-[#5B6B85] leading-relaxed">켜 두면 새 오더의 "알림톡 보내기"가 처음부터 켜져 있어요. 오더마다 끄고 켤 수 있어요.</div>
          </div>
          <span className="ml-auto pt-0.5"><Switch on={v.enabled} disabled={dis} label="알림톡 자동 전송" testId="alimtalk-global" onChange={(on) => { const n = { ...v, enabled: on }; setDraft(n); save(n); }} /></span>
        </div>
        <div className="grid gap-2">
          {targets.map(([k, field, title, desc]) => (
            <div key={k} className="rounded-xl border border-[#E8EDF4] bg-[#F9FBFD] px-4 py-3">
              <div className="flex items-start gap-3">
                <div className="min-w-0">
                  <div className="text-[14px] font-black text-[#0F1A30]">{title}</div>
                  <div className="text-[12.5px] text-[#5B6B85]">{desc}</div>
                </div>
                <span className="ml-auto"><Switch on={v[field]} disabled={dis} label={title} testId={`alimtalk-${k}`} onChange={(on) => set({ [field]: on })} /></span>
              </div>
            </div>
          ))}
        </div>
        <label className="block"><div className="text-[12.5px] font-black text-[#3A4A66] mb-1">안내에 넣을 문의 번호</div>
          <input className={inp} inputMode="tel" value={v.contactPhone || ""} placeholder={defaultPhone || "02-0000-0000"} disabled={dis} onChange={(e) => set({ contactPhone: fmtPhone(e.target.value) })} />
          <div className="mt-1 text-[12px] text-[#7A879C]">알림톡은 로지스웹 카카오 채널로 나가요. 받은 사람이 우리 회사로 전화할 수 있게 이 번호를 넣어요</div>
        </label>
        <div className="flex items-center gap-3 rounded-xl border border-[#E8EDF4] px-4 py-3">
          <div className="min-w-0"><div className="text-[14px] font-black text-[#0F1A30]">못 받으면 문자로 보내기</div><div className="text-[12.5px] text-[#5B6B85]">카카오톡을 안 쓰는 번호이거나 알림톡이 실패하면 같은 내용을 로지스웹 번호로 문자 보내요</div></div>
          <span className="ml-auto"><Switch on={v.smsFallback} disabled={dis} label="문자로 보내기" onChange={(on) => set({ smsFallback: on })} /></span>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[12.5px] font-semibold text-[#7A879C]">요금은 로지스웹이 내요(무료)</span>
          {canEdit && <span className="ml-auto flex gap-1.5">
            {draft && <button type="button" className={btn} onClick={() => { setDraft(null); setMsg(""); }} disabled={busy}>되돌리기</button>}
            <button type="button" className={btnPri} onClick={() => save()} disabled={busy || !draft} data-testid="alimtalk-save">{busy ? "저장 중" : "저장"}</button>
          </span>}
        </div>
        {!canEdit && <div className="text-[12.5px] text-[#7A879C]">회사 관리자만 바꿀 수 있어요</div>}
        {msg && <div className="text-[13px] font-semibold text-[#5B6B85]">{msg}</div>}
      </div>
    </div>
  );
}

// ─────────────── 회사정보 › 문자 보내기(2026-11-10) ───────────────
//  보내는 방식(휴대폰과 연결 · 로지스웹 문자 · QR · 자동) · 이번 달 보낸 건수 — 📨 2026-11-30 로지스웹 대표번호 · 무료(로지스웹 부담)
export function SmsSettingsCard({ company, canEdit }) {
  const raw = useAutoSettings(company);
  const link = usePopbillLink(company);
  const cur = { mode: raw?.sms?.mode || "phone" };
  const [draft, setDraft] = React.useState(null);
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState("");
  const [info, setInfo] = React.useState(null);
  const v = draft || cur;
  const dis = !canEdit || busy || raw === null;
  React.useEffect(() => { let alive = true; smsInfo().then((r) => { if (alive) setInfo(r); }).catch(() => { if (alive) setInfo({ error: true }); }); return () => { alive = false; }; }, [company]);
  const save = async () => {
    setBusy(true); setMsg("");
    try { await saveAutoSettings(company, { sms: { mode: v.mode } }); setDraft(null); setMsg("저장했어요"); }
    catch (e) { setMsg(e?.code === "permission-denied" ? "회사 관리자만 바꿀 수 있어요" : e?.message || "저장하지 못했어요"); }
    finally { setBusy(false); }
  };
  const u = info?.usage || { sms: 0, lms: 0, alimtalk: 0 };
  const fmtSender = (d) => String(d || "").replace(/^(\d{2,3})(\d{3,4})(\d{4})$/, "$1-$2-$3");
  const ym = info?.month || new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 7);
  return (
    <div className="rounded-[20px] border border-[#E3E8F0] bg-white overflow-hidden shadow-[0_1px_2px_rgba(16,24,40,0.04)]" data-testid="sms-settings">
      <CardHead en="MESSAGE · SMS" title="문자 보내기" sub="PC에서 기사 · 거래처에게 보내는 문자" right={<LinkChip link={link} />} />
      <div className="p-4 space-y-4">
        <div>
          <div className="text-[12.5px] font-black text-[#3A4A66] mb-1.5">보내는 방식</div>
          <div className="grid gap-2">
            {SMS_MODES.map(([k, l, d]) => (
              <button key={k} type="button" disabled={dis} onClick={() => { setDraft({ ...v, mode: k }); setMsg(""); }} data-testid={`sms-mode-${k}`}
                className={`text-left rounded-xl border px-4 py-3 flex items-center gap-3 transition disabled:opacity-60 ${v.mode === k ? "border-[#0F1A30] bg-[#F5F8FD]" : "border-[#E3E8F0] bg-white hover:border-[#C9D3E3]"}`}>
                <span className={`w-[18px] h-[18px] rounded-full border-2 shrink-0 flex items-center justify-center ${v.mode === k ? "border-[#0F1A30]" : "border-[#C9D3E3]"}`}>{v.mode === k && <span className="w-2 h-2 rounded-full bg-[#0F1A30]" />}</span>
                <span className="min-w-0"><span className="block text-[14px] font-black text-[#0F1A30]">{l}</span><span className="block text-[12.5px] text-[#5B6B85]">{d}</span></span>
              </button>
            ))}
          </div>
        </div>
        {v.mode !== "phone" && v.mode !== "qr" && (
          <div className="rounded-xl bg-[#F7F9FC] border border-[#E8EDF4] px-4 py-3" data-testid="sms-sender">
            <div className="text-[12.5px] font-black text-[#3A4A66]">보내는 번호</div>
            <div className="mt-0.5 text-[15px] font-black text-[#0F1A30] tabular-nums">로지스웹 대표번호{info?.sender ? ` ${fmtSender(info.sender)}` : ""}</div>
            <div className="mt-1 text-[12px] text-[#7A879C]">받는 사람이 누가 보냈는지 알 수 있게 문자 맨 앞에 [{company}]이 붙어요</div>
          </div>
        )}
        <div className="rounded-xl bg-[#0F1A30] text-white px-4 py-3" data-testid="sms-usage">
          <div className="flex items-center"><span className="text-[10.5px] font-extrabold tracking-[0.22em] text-[#8FB0F0]">USAGE · {ym.replace("-", ".")}</span><span className="ml-auto text-[12px] text-white/55">무료 · 로지스웹 부담</span></div>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {[["단문", u.sms], ["장문", u.lms], ["알림톡", u.alimtalk]].map(([l, n]) => (
              <div key={l} className="rounded-lg bg-white/[0.07] border border-white/10 px-2.5 py-2">
                <div className="text-[11.5px] text-white/55 font-bold">{l}</div>
                <div className="text-[18px] font-black tabular-nums">{Number(n || 0).toLocaleString()}<span className="text-[11px] text-white/50 ml-0.5">건</span></div>
              </div>
            ))}
          </div>
          <div className="mt-2 flex items-baseline"><span className="text-[12.5px] text-white/60">이번 달 청구액</span><span className="ml-auto text-[20px] font-black tabular-nums">0원</span></div>
          {info?.error && <div className="mt-1 text-[11.5px] text-white/50">서버에서 사용량을 아직 못 읽었어요</div>}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[12.5px] font-semibold text-[#7A879C]">{v.mode === "phone" || v.mode === "qr" ? "휴대폰과 연결 · QR로 내 폰에서는 내 휴대폰 번호로 나가요" : "90자(한글 45자) 넘으면 장문으로 보내요 · 요금은 로지스웹이 내요"}</span>
          {canEdit && <span className="ml-auto flex gap-1.5">
            {draft && <button type="button" className={btn} onClick={() => { setDraft(null); setMsg(""); }} disabled={busy}>되돌리기</button>}
            <button type="button" className={btnPri} onClick={save} disabled={busy || !draft} data-testid="sms-save">{busy ? "저장 중" : "저장"}</button>
          </span>}
        </div>
        {!canEdit && <div className="text-[12.5px] text-[#7A879C]">회사 관리자만 바꿀 수 있어요</div>}
        {msg && <div className="text-[13px] font-semibold text-[#5B6B85]">{msg}</div>}
      </div>
    </div>
  );
}

// ─────────────── 배차등록 "알림톡 보내기" ───────────────
//  value: 오더에 넣을 값(true/false) · 아직 안 바꿨으면 undefined → 회사 기본값을 보여 준다
export function AlimtalkOrderToggle({ company, value, onChange, compact = false, className = "" }) {
  const def = useAlimtalkDefault(company);
  const on = typeof value === "boolean" ? value : def;
  const changed = typeof value === "boolean" && value !== def;
  return (
    <div className={`flex items-center gap-3 rounded-2xl border border-[#E3E8F0] bg-white ${compact ? "px-3 py-2.5" : "px-4 py-3"} ${className}`} data-testid="alimtalk-order-toggle" data-on={on ? "1" : "0"}>
      <span className="inline-flex items-center justify-center min-w-8 h-8 px-1.5 rounded-lg shrink-0 text-[10.5px] font-black tracking-tight" style={{ background: on ? "#FEE500" : "#F1F4F8", color: on ? "#3C1E1E" : "#9AA9C3" }}>TALK</span>
      <div className="min-w-0">
        <div className="text-[13.5px] font-black text-[#0F1A30]">알림톡 보내기 {changed ? <span className="ml-1 text-[11.5px] font-bold text-[#2D4C82]">이 오더만 {on ? "켬" : "끔"}</span> : <span className="ml-1 text-[11.5px] font-bold text-[#9AA9C3]">회사 기본값</span>}</div>
        {!compact && <div className="text-[12px] text-[#7A879C] truncate">배차완료되면 거래처 담당자 · 기사에게 카카오 알림톡 · 무료</div>}
      </div>
      <span className="ml-auto"><Switch on={on} label="알림톡 보내기" testId="alimtalk-order-switch" onChange={(v) => onChange(v)} /></span>
    </div>
  );
}

// ─────────────── 오더 상세 — 보낸 결과 · 다시 보내기 ───────────────
export function AlimtalkStatusChip({ result }) {
  const c = alimtalkChipOf(result);
  if (!c) return null;
  return <Chip tone={c.tone} title={c.detail} testId="alimtalk-chip">{c.label}{c.detail && c.tone === "error" ? ` · ${c.detail}` : ""}</Chip>;
}
export function AlimtalkOrderPanel({ row, canEdit = true }) {
  const [res, setRes] = React.useState(null);
  const [busy, setBusy] = React.useState("");
  const [msg, setMsg] = React.useState("");
  const [flag, setFlag] = React.useState(row?.알림톡 === true);
  React.useEffect(() => { setFlag(row?.알림톡 === true); setRes(null); setMsg(""); }, [row?._id, row?.알림톡]);
  if (!row) return null;
  const result = res || row.알림톡결과;
  const done = isAssignedDone(row);
  const send = async () => {
    if (!(await kpConfirm("이 오더 알림톡을 지금 보낼까요? 이미 보냈어도 다시 보내요.", { title: "알림톡 보내기", okText: "보내기" }))) return;
    setBusy("send"); setMsg("");
    try { const r = await alimtalkSendNow(row); setRes(r); setMsg(r?.status === "off" ? "팝빌 연결 전이라 아직 보내지 않았어요" : ""); }
    catch (e) { setMsg(e?.message || "보내지 못했어요"); } finally { setBusy(""); }
  };
  const flip = async (v) => {
    setFlag(v); setBusy("flag"); setMsg("");
    try { await updateDoc(doc(db, row.__col || "orders", row._id || row.id), { 알림톡: v }); setMsg(v && done ? "켰어요. 배차완료 오더라 바로 보내요" : v ? "켰어요. 배차완료되면 보내요" : "이 오더는 알림톡을 보내지 않아요"); }
    catch (e) { setFlag(!v); setMsg(e?.message || "바꾸지 못했어요"); } finally { setBusy(""); }
  };
  return (
    <div className="rounded-xl border border-[#E3E8F0] bg-white px-3.5 py-3 flex items-center gap-2.5 flex-wrap" data-testid="alimtalk-order-panel">
      <span className="inline-flex items-center justify-center min-w-7 h-7 px-1 rounded-md shrink-0 text-[10px] font-black tracking-tight" style={{ background: flag ? "#FEE500" : "#F1F4F8", color: flag ? "#3C1E1E" : "#9AA9C3" }}>TALK</span>
      <span className="text-[13.5px] font-black text-[#0F1A30]">알림톡</span>
      {canEdit && <Switch on={flag} disabled={!!busy} label="이 오더 알림톡" onChange={flip} />}
      <AlimtalkStatusChip result={result} />
      {!result && <span className="text-[12.5px] text-[#7A879C]">{flag ? (done ? "보낸 기록이 없어요" : "배차완료되면 보내요") : "보내지 않는 오더예요"}</span>}
      {canEdit && <button type="button" className={`${btn} ml-auto`} disabled={!!busy || !done} title={done ? "" : "배차완료된 오더만 보낼 수 있어요"} onClick={send} data-testid="alimtalk-send">{busy === "send" ? "보내는 중" : "알림톡 보내기"}</button>}
      {msg && <div className="basis-full text-[12.5px] font-semibold text-[#5B6B85]">{msg}</div>}
    </div>
  );
}
