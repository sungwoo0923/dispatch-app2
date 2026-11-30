// ======================= src/IntegrationSettings.jsx =======================
// 🔌 2026-11-07 관리자 관리센터 › 운영 › 연동 설정 — 외부 연동 상태 한곳(최고관리자 전용)
//  · 국세청 사업자 상태조회 · 기상청 단기예보/특보: 서버 integrationStatus (키 DATA_GO_KR_KEY)
//  · 팝빌 전자세금계산서 · 문자 · 알림톡: 서버 popbillAdmin (키 POPBILL_LINK_ID · POPBILL_SECRET_KEY + 켜기 스위치)
//    📨 2026-11-30 문자 · 알림톡은 "로지스웹 발송 계정" 하나(사업자번호 · 팝빌 아이디 · 발신번호 · 템플릿 코드)로 보낸다 · 포인트 잔액 · 충전
//    🏦 계좌조회 · 홈택스 수집은 뺐다(팝빌 견적이 계좌 1개당 월 10만 원 · 월 15만 원)
//  상태: 키 없음 / 준비됨(키는 있고 시험 전) / 연결됨 / 오류 / 꺼짐
import React from "react";
import { pdCall, PopbillStatusChip } from "./publicDataMain";
import { ALIMTALK_TEMPLATES } from "../functions/alimtalkCore.mjs";

const TONE = {
  nokey: ["#F3F5F9", "#7A879C", "키 없음"], ready: ["#EEF3FA", "#2D4C82", "준비됨"], ok: ["#E9F5EE", "#1F7A4D", "연결됨"],
  error: ["#FDECEC", "#B4342A", "오류"], off: ["#FFF4E0", "#9A5B00", "꺼짐"], loading: ["#F3F5F9", "#9AA9C3", "확인 중"], unavailable: ["#F3F5F9", "#7A879C", "함수 배포 전"],
};
function StatusChip({ s }) {
  const [bg, fg, label] = TONE[s] || TONE.nokey;
  return <span className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-lg text-[13px] font-extrabold whitespace-nowrap" style={{ background: bg, color: fg }} data-testid="int-status" data-status={s}><span className="w-1.5 h-1.5 rounded-full" style={{ background: fg }} />{label}</span>;
}
const ago = (ms) => { if (!ms) return ""; const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? "방금" : m < 60 ? `${m}분 전` : m < 1440 ? `${Math.round(m / 60)}시간 전` : `${Math.round(m / 1440)}일 전`; };

function Row({ title, en, status, desc, needs, last, onTest, testing, detail, hint, children }) {
  return (
    <div className="rounded-[18px] border border-[#E3E8F0] bg-white p-5" data-testid="int-row">
      <div className="flex items-start gap-3 flex-wrap">
        <div className="min-w-0">
          <div className="text-[10.5px] font-extrabold tracking-[0.22em] text-[#94A3B8]">{en}</div>
          <div className="text-[16.5px] font-black text-[#0F1A30]">{title}</div>
          <div className="mt-1 text-[14px] text-[#3A4A66] leading-relaxed">{desc}</div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <StatusChip s={status} />
          {onTest && <button type="button" onClick={onTest} disabled={testing} className="h-9 px-3.5 rounded-xl border border-[#DCE3EE] bg-white text-[13.5px] font-black text-[#1B2B4B] disabled:opacity-60 whitespace-nowrap">{testing ? "시험 중" : "연결 시험"}</button>}
        </div>
      </div>
      <div className="mt-3 grid gap-1.5">
        {needs.map((n) => <div key={n} className="flex gap-2 text-[13.5px] text-[#5B6B85]"><span className="mt-[7px] w-1 h-1 rounded-full bg-[#9AA9C3] shrink-0" />{n}</div>)}
      </div>
      {(detail || last) && <div className="mt-3 text-[13px] font-semibold text-[#7A879C]">{[detail, last && `마지막 받은 자료 ${last}`].filter(Boolean).join(" · ")}</div>}
      {status === "error" && hint && <div className="mt-2 rounded-xl bg-[#FFF7E8] border border-[#F6DFB0] px-3.5 py-2.5 text-[13px] text-[#7A4B00] leading-relaxed" data-testid="int-hint"><b className="font-black">이렇게 확인해 보세요</b> · {hint}</div>}
      {children}
    </div>
  );
}

// ─────────────── 📨 2026-11-30 로지스웹 발송 계정(문자 · 알림톡) ───────────────
const digitsOnly = (v) => String(v || "").replace(/[^\d]/g, "");
const fmtBiz = (d) => (d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 5)}-${d.slice(5)}` : d);
const fmtTel = (d) => d.replace(/^(02)(\d{3,4})(\d{4})$/, "$1-$2-$3").replace(/^(0\d{2})(\d{3,4})(\d{4})$/, "$1-$2-$3").replace(/^(1\d{3})(\d{4})$/, "$1-$2");
const inpCls = "h-10 w-full px-3 rounded-xl border border-[#DCE3EE] bg-white text-[14px] font-semibold text-[#0F1A30] outline-none focus:border-[#2D4C82]";
function L({ t, children, hint }) { return <label className="block"><div className="text-[12.5px] font-black text-[#3A4A66] mb-1">{t}</div>{children}{hint && <div className="mt-1 text-[12px] text-[#7A879C]">{hint}</div>}</label>; }
function PlatformSenderCard({ pb, onSave, onCharge, busy }) {
  const cur = pb?.platform || {};
  const [d, setD] = React.useState(null);
  const [open, setOpen] = React.useState("");
  const [msg, setMsg] = React.useState("");
  const v = d || { corpNum: cur.corpNum || "", corpName: cur.corpName || "", userId: cur.userId || "", senderNumber: cur.senderNumber || "", templates: { client: cur.templates?.client || "", driver: cur.templates?.driver || "" } };
  const set = (patch) => { setD({ ...v, ...patch }); setMsg(""); };
  const save = async () => {
    try { await onSave(v); setD(null); setMsg("저장했어요"); } catch (e) { setMsg(e?.message || "저장하지 못했어요"); }
  };
  const copy = async (t) => { try { await navigator.clipboard.writeText(t); setMsg("템플릿 내용을 복사했어요"); } catch { setMsg("복사하지 못했어요. 직접 선택해 복사해 주세요"); } };
  return (
    <div className="mt-4 rounded-xl border border-[#E3E8F0] p-4" data-testid="platform-sender">
      <div className="flex items-start gap-3 flex-wrap">
        <div className="min-w-0">
          <div className="text-[14.5px] font-black text-[#0F1A30]">로지스웹 발송 계정 <span className="ml-1 text-[12px] font-bold text-[#8A96AB]">문자 · 알림톡</span></div>
          <div className="mt-0.5 text-[13px] text-[#5B6B85] leading-relaxed">모든 운송사의 문자 · 알림톡을 이 계정 하나로 보내요. 요금은 로지스웹이 내요(운송사 무료). 문자 맨 앞에는 [운송사 이름]이 붙어요.</div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <span className="text-[13px] font-bold text-[#5B6B85]">포인트 잔액 <b className="text-[#0F1A30] tabular-nums" data-testid="platform-balance">{pb?.balance != null ? `${Math.round(pb.balance).toLocaleString()}원` : "-"}</b></span>
          <button type="button" disabled={!pb?.enabled || !cur.corpNum || busy} onClick={onCharge} className="h-9 px-3.5 rounded-xl border border-[#DCE3EE] bg-white text-[13px] font-black text-[#1B2B4B] disabled:opacity-50 whitespace-nowrap">포인트 충전</button>
        </div>
      </div>
      <div className="mt-3 grid sm:grid-cols-2 gap-3">
        <L t="로지스웹 사업자번호" hint="팝빌 연동회원으로 가입된 사업자번호예요"><input className={inpCls} inputMode="numeric" value={fmtBiz(v.corpNum)} placeholder="000-00-00000" onChange={(e) => set({ corpNum: digitsOnly(e.target.value).slice(0, 10) })} /></L>
        <L t="상호"><input className={inpCls} value={v.corpName} placeholder="로지스웹" onChange={(e) => set({ corpName: e.target.value })} /></L>
        <L t="팝빌 아이디" hint="팝빌 사이트에 로그인하는 아이디예요(비밀번호는 넣지 않아요)"><input className={inpCls} value={v.userId} autoComplete="off" onChange={(e) => set({ userId: e.target.value.trim() })} /></L>
        <L t="발신번호" hint="팝빌 › 문자 › 발신번호 관리에 등록한 로지스웹 대표번호"><input className={inpCls} inputMode="tel" value={fmtTel(v.senderNumber)} placeholder="1600-0000" onChange={(e) => set({ senderNumber: digitsOnly(e.target.value).slice(0, 11) })} /></L>
      </div>
      <div className="mt-3 grid gap-2">
        {[["client", "거래처 담당자 배차 확정 안내"], ["driver", "기사 배차 안내"]].map(([k, t]) => (
          <div key={k} className="rounded-xl border border-[#E8EDF4] bg-[#F9FBFD] px-3.5 py-3">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-[13.5px] font-black text-[#0F1A30]">알림톡 템플릿 · {t}</span>
              <input className={`${inpCls} !h-9 !w-auto flex-1 min-w-[160px]`} value={v.templates[k]} placeholder="카카오 검수 뒤 받은 템플릿 코드" onChange={(e) => set({ templates: { ...v.templates, [k]: e.target.value.trim() } })} data-testid={`platform-tpl-${k}`} />
              <button type="button" className="h-9 px-3 rounded-lg border border-[#DCE3EE] bg-white text-[13px] font-black text-[#1B2B4B] whitespace-nowrap" onClick={() => setOpen(open === k ? "" : k)}>{open === k ? "템플릿 닫기" : "등록할 템플릿 보기"}</button>
            </div>
            {open === k && (
              <div className="mt-2.5 rounded-xl border border-[#DCE3EE] bg-white">
                <div className="px-3 py-2 flex items-center gap-2 border-b border-[#EEF1F6]">
                  <span className="text-[12.5px] font-black text-[#3A4A66]">템플릿 이름: {ALIMTALK_TEMPLATES[k].name}</span>
                  <button type="button" className="ml-auto h-8 px-3 rounded-lg border border-[#DCE3EE] bg-white text-[12.5px] font-black text-[#1B2B4B]" onClick={() => copy(ALIMTALK_TEMPLATES[k].text)}>내용 복사</button>
                </div>
                <pre className="px-3 py-2.5 text-[13px] leading-[1.7] text-[#0F1A30] whitespace-pre-wrap font-sans">{ALIMTALK_TEMPLATES[k].text}</pre>
                <div className="px-3 pb-2.5 text-[12px] text-[#7A879C]">팝빌 › 카카오톡 › 알림톡 템플릿 관리에서 글자 하나까지 똑같이 등록해 주세요. #{"{"}변수{"}"}는 보낼 때 오더 내용으로 채워요.</div>
              </div>
            )}
          </div>
        ))}
      </div>
      <div className="mt-3 flex items-center gap-2 flex-wrap">
        <span className="text-[12.5px] text-[#7A879C]">{pb?.platformReady ? "발송 준비됨 — 사업자번호 · 발신번호가 있어요" : "사업자번호와 발신번호를 넣어야 문자 · 알림톡이 나가요"}</span>
        <span className="ml-auto flex gap-1.5">
          {d && <button type="button" onClick={() => { setD(null); setMsg(""); }} disabled={busy} className="h-9 px-3 rounded-lg border border-[#DCE3EE] bg-white text-[13px] font-black text-[#1B2B4B]">되돌리기</button>}
          <button type="button" onClick={save} disabled={busy || !d} className="h-9 px-3.5 rounded-lg bg-[#0F1A30] text-white text-[13px] font-black disabled:opacity-50" data-testid="platform-save">저장</button>
        </span>
      </div>
      {msg && <div className="mt-2 text-[13px] font-semibold text-[#5B6B85]">{msg}</div>}
    </div>
  );
}

export default function IntegrationSettings() {
  const [pd, setPd] = React.useState(null);
  const [pdErr, setPdErr] = React.useState("");
  const [pb, setPb] = React.useState(null);
  const [pbErr, setPbErr] = React.useState("");
  const [testing, setTesting] = React.useState("");
  const loadPd = React.useCallback(async (test = "") => {
    try { setPd(await pdCall("integrationStatus", test ? { test } : {}, 30000)); setPdErr(""); }
    catch (e) { setPdErr(e?.code === "404" || e?.code === "not-found" ? "unavailable" : e?.message || "error"); }
  }, []);
  const loadPb = React.useCallback(async (extra = {}) => {
    try { setPb(await pdCall("popbillAdmin", { action: "status", ...extra }, 30000)); setPbErr(""); }
    catch (e) { setPbErr(e?.code === "404" || e?.code === "not-found" ? "unavailable" : e?.message || "error"); }
  }, []);
  React.useEffect(() => { loadPd(); loadPb(); }, [loadPd, loadPb]);
  const test = async (k) => { setTesting(k); try { if (k === "popbill") await loadPb({ test: true }); else await loadPd(k); } finally { setTesting(""); } };
  const setCfg = async (patch) => { setTesting("cfg"); try { await loadPb({ action: "setConfig", enabled: pb?.config?.enabled, isTest: pb?.config?.isTest, ...patch }); } finally { setTesting(""); } };
  // 📨 2026-11-30 로지스웹 발송 계정 저장(오류는 화면에 그대로) · 포인트 충전 페이지(팝빌 · 30초 유효 — 창을 먼저 열어 팝업 차단을 피한다)
  const savePlatform = async (platform) => { setTesting("cfg"); try { setPb(await pdCall("popbillAdmin", { action: "setPlatform", platform }, 30000)); setPbErr(""); } finally { setTesting(""); } };
  const charge = async () => {
    const w = window.open("about:blank", "_blank");
    try { const r = await pdCall("popbillAdmin", { action: "chargeUrl" }, 30000); if (r?.url && w) w.location.href = r.url; else { w?.close(); window.alert(r?.error || "충전 페이지를 열지 못했어요"); } }
    catch (e) { w?.close(); window.alert(e?.message || "충전 페이지를 열지 못했어요"); }
  };

  const pdStatus = (k) => (pdErr === "unavailable" ? "unavailable" : pdErr ? "error" : !pd ? "loading" : pd[k]?.status || "nokey");
  const pbStatus = pbErr === "unavailable" ? "unavailable" : pbErr ? "error" : !pb ? "loading"
    : !pb.hasKeys ? "nokey" : !pb.enabled ? "off" : pb.test ? (pb.test.ok ? "ok" : "error") : "ready";
  const pbServices = [["전자세금계산서", "운송사 이름으로 발행 · 취소 · 상태 (건당 청구)"], ["알림톡", "로지스웹 채널로 배차 안내 · 못 받으면 문자 (무료)"], ["문자", "로지스웹 대표번호로 · 맨 앞에 [운송사] (무료)"]];
  return (
    <div className="space-y-4" data-testid="integrations">
      <Row title="국세청 사업자 상태조회" en="NTS · BUSINESS STATUS" status={pdStatus("nts")} testing={testing === "nts"} onTest={() => test("nts")}
        desc="거래처 · 회사정보 · 허브 가입에서 사업자번호의 계속 · 휴업 · 폐업을 확인해요. 같은 번호는 하루 동안 저장해 둔 결과를 써요."
        needs={["공공데이터포털 \"국세청_사업자등록정보 진위확인 및 상태조회 서비스\" 활용신청", "Firebase 비밀값 DATA_GO_KR_KEY (일반 인증키 Decoding)", "함수 bizStatusCheck 배포"]}
        detail={pd?.nts?.detail || (pdErr && pdErr !== "unavailable" ? `연동 함수 호출 실패: ${pdErr}` : "")} hint={pd?.nts?.hint || (pdErr && pdErr !== "unavailable" ? "함수 integrationStatus 가 배포됐는지, 로그인이 풀리지 않았는지 확인한 뒤 새로 고쳐 주세요" : "")} last={ago(pd?.nts?.lastAt)} />
      <Row title="기상청 단기예보 · 기상특보" en="KMA · FORECAST" status={pdStatus("kma")} testing={testing === "kma"} onTest={() => test("kma")}
        desc="오늘 · 내일 오더의 상하차 지역 날씨를 3시간마다 받아 두고, 배차현황 · 홈 · 경영 보고에 비 · 눈 · 강풍 · 특보를 보여줘요. 키가 없으면 날씨는 숨겨요."
        needs={["공공데이터포털 \"기상청_단기예보 조회서비스\" · \"기상청_기상특보 조회서비스\" 활용신청", "같은 비밀값 DATA_GO_KR_KEY", "함수 weatherFor · weatherRefresh(3시간마다) 배포"]}
        detail={pd?.kma?.detail || (pdErr && pdErr !== "unavailable" ? `연동 함수 호출 실패: ${pdErr}` : "")} hint={pd?.kma?.hint} last={ago(pd?.kma?.lastAt)} />
      <Row title="팝빌 전자세금계산서 · 문자 · 알림톡" en="POPBILL" status={pbStatus} testing={testing === "popbill"} onTest={pb?.enabled ? () => test("popbill") : null}
        desc="문자 · 알림톡은 아래 로지스웹 발송 계정 하나로 보내요(로지스웹 부담). 전자세금계산서는 운송사마다 팝빌 연동회원(사업자번호)을 회사정보에서 등록해요."
        needs={["팝빌 연동 신청 후 LinkID · SecretKey 받기", "Google Cloud Secret Manager 에 POPBILL_LINK_ID · POPBILL_SECRET_KEY", "popbillAdmin · smsSend · smsInfo 배포(비밀값은 늘 묶여요)", "아래 스위치로 켜기(처음엔 테스트 환경) → 로지스웹 발송 계정 저장 → 연결 시험"]}
        detail={pb?.test && !pb.test.ok ? pb.test.error : pb?.test?.ok ? "연동회원 확인 완료" : ""}>
        <div className="mt-4 grid sm:grid-cols-3 gap-2">
          {pbServices.map(([t, d]) => (
            <div key={t} className="rounded-xl bg-[#F7F9FC] border border-[#E8EDF4] px-3 py-2.5">
              <div className="flex items-center gap-2"><span className="text-[14px] font-black text-[#0F1A30]">{t}</span><span className="ml-auto"><StatusChip s={pbStatus === "ok" ? "ready" : pbStatus} /></span></div>
              <div className="mt-1 text-[12.5px] text-[#5B6B85]">{d}</div>
            </div>
          ))}
        </div>
        {pb && (
          <div className="mt-4 flex items-center gap-2 flex-wrap">
            <button type="button" disabled={!pb.hasKeys || testing === "cfg"} onClick={() => setCfg({ enabled: !pb.config.enabled })}
              className={`h-10 px-4 rounded-xl text-[13.5px] font-black disabled:opacity-50 ${pb.config.enabled ? "bg-[#0F1A30] text-white" : "border border-[#DCE3EE] text-[#1B2B4B] bg-white"}`}>
              {pb.config.enabled ? "켜짐 · 끄기" : "꺼짐 · 켜기"}
            </button>
            <button type="button" disabled={!pb.hasKeys || testing === "cfg"} onClick={() => setCfg({ isTest: !pb.config.isTest })}
              className="h-10 px-4 rounded-xl border border-[#DCE3EE] bg-white text-[13.5px] font-black text-[#1B2B4B] disabled:opacity-50">
              {pb.config.isTest ? "테스트 환경" : "실제 환경"}
            </button>
            {!pb.hasKeys && <span className="text-[13px] text-[#7A879C]">키를 넣기 전에는 켤 수 없어요</span>}
          </div>
        )}
        {pb && <PlatformSenderCard pb={pb} busy={testing === "cfg"} onSave={savePlatform} onCharge={charge} />}
        {!!pb?.members?.length && (
          <div className="mt-4">
            <div className="text-[13px] font-black text-[#3A4A66] mb-1.5">운송사 연동회원 <span className="font-bold text-[#8A96AB]">전자세금계산서 발행용</span></div>
            <div className="rounded-xl border border-[#E8EDF4] overflow-hidden">
              {pb.members.map((m) => (
                <div key={m.company} className="flex items-center gap-3 px-3 py-2 border-b last:border-b-0 border-[#F0F3F8] text-[13.5px]">
                  <span className="font-black text-[#0F1A30]">{m.company}</span>
                  <span className="tabular-nums text-[#5B6B85]">{m.corpNum ? `${m.corpNum.slice(0, 3)}-${m.corpNum.slice(3, 5)}-${m.corpNum.slice(5)}` : "-"}</span>
                  <span className="text-[#7A879C] truncate">{m.corpName || ""}</span>
                  <span className="ml-auto"><PopbillStatusChip status={m.status} /></span>
                </div>
              ))}
            </div>
          </div>
        )}
      </Row>
      <div className="px-1 text-[12.5px] text-[#9AA9C3] leading-relaxed">비밀값 등록: firebase functions:secrets:set DATA_GO_KR_KEY · 키를 아직 못 받았으면 값에 none을 넣어 두면 배포는 되고 화면은 조용히 숨겨요.</div>
    </div>
  );
}
