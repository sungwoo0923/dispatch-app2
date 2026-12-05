// ======================= src/CarrierMigratePanel.jsx =======================
// 🚚 2026-11-12 운송사 일괄 이전(최고관리자 › 구글시트 가져오기 › 운송사 일괄 이전)
//  새 운송사가 쓰던 구글시트(또는 엑셀) 전체를 한 번에 이 프로그램으로 옮긴다.
//   1) 운송사 이름(없으면 새로 입력) + 시트 주소 → [시트 읽기] (서버 sheetImport readRaw: 맨 윗줄부터 · 병합 칸 포함)
//   2) 탭마다 무엇으로 읽었는지 보여 준다 — 거래처(기본 = 탭 이름 · 고칠 수 있음) · 칸 연결 · 상단 메모 주소 · 주소 못 찾은 곳
//   3) 회사 설정 — 배차방식 별칭(전국특송 → 24시콜 …) · 이 회사 배차방식 목록 · 고정노선 후보 · 기사 등급(분양 등)
//   4) [한 번에 가져오기] — 오더 · 거래처 · 상하차지 · 기사 · 고정노선(운행 OFF) · 회사 배차방식 목록 · 이전 설정 저장
//  변환 규칙은 functions/carrierMigrateCore.mjs(테스트 scripts/carrierMigrate.test.mjs). 가져온 것은 importBatchId로 [가져오기 취소] 가능.
import React from "react";
import * as XLSX from "xlsx";
import { auth, db, FUNCTIONS_BASE } from "./firebase";
import { collection, doc, getDoc, getDocs, query, where, writeBatch, setDoc, serverTimestamp } from "firebase/firestore";
import { applyMerges } from "../functions/sheetProfileCore.mjs";
import { buildMigration, DEFAULT_PRESET, PRESET_SUGGESTIONS, presetSuggestionFor, forOrderDoc, forRouteDoc, forRateSheetDoc, nm, reconcileOrders } from "../functions/carrierMigrateCore.mjs";
import { autoOwnerPatch } from "../functions/routeOwnerCore.mjs"; // ⭐ 2026-11-17 담당노선 주인
import { arrayUnion } from "firebase/firestore";
import { VT_DEFAULTS, hasTon } from "./vehicleTypes";
import { coDocKey } from "./coKey";
import { pushTenantBypass } from "./fsTenant"; // 🔒 가져오는 동안만 "지금 회사" 거르기를 끈다(조회는 대상 회사 조건으로 직접)
import { kpConfirm } from "./kpDialog";
import { AlertTriangle, Factory, MapPin } from "lucide-react";
import CustomDatePicker from "./CustomDatePicker"; // 📅 날짜는 프로그램 달력으로

const SERVICE_EMAIL = "dispatch-app-9b92f@appspot.gserviceaccount.com";
const CARD = "bg-white rounded-[20px] border border-[#E3E8F0] shadow-[0_1px_2px_rgba(16,24,40,0.04),0_10px_28px_rgba(16,24,40,0.06)]";
const input = "w-full border border-[#DCE3EE] rounded-xl px-3.5 py-2.5 text-[14.5px] outline-none focus:border-[#1B2B4B] bg-white";
const btn = "h-11 px-5 rounded-xl text-[14.5px] font-black whitespace-nowrap disabled:opacity-50";
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}${Math.random().toString(36).slice(2)}`);
const won = (n) => Number(n || 0).toLocaleString("ko-KR");
const placeKey = (name) => nm(name);
const KIND = { orders: "오더", places: "상하차지", drivers: "기사", skip: "건너뜀" };

// 🔗 2026-11-16 관리센터 › 구글시트 연동이 이 회사의 실시간 반영 연결(JY 등)을 같이 보여 주려고 읽는다
// 🔍 2026-11-16 프로그램 비교(읽기만 · 서버 functions/sheetLiveOrders.js compareOne)
export async function sheetLiveCompare(co) { const d = await callApi("sheetImport", { action: "liveCompare", company: co }); return d.compare; }
export async function sheetLiveRunNow(co) { return callApi("sheetImport", { action: "liveRun", company: co }); }
export async function fetchSheetLive(co) { if (!co) return null; const d = await callApi("sheetImport", { action: "liveGet", company: co }); return d.live || null; }
async function callApi(fn, body) {
  const token = await auth.currentUser?.getIdToken();
  let res;
  try {
    res = await fetch(`${FUNCTIONS_BASE}/${fn}`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${token || ""}` }, body: JSON.stringify(body) });
  } catch { throw new Error("서버 응답을 받지 못했습니다. 잠시 후 다시 시도해 주세요."); }
  let data = {}; try { data = await res.json(); } catch { /* 무시 */ }
  if (!res.ok) throw new Error(data.error || `요청 실패 (${res.status})`);
  return data;
}
// 별칭 글자("전국특송=24시콜" 한 줄씩) ↔ 객체
const aliasText = (o) => Object.entries(o || {}).map(([k, v]) => `${k}=${v}`).join("\n");
const parseAlias = (t) => Object.fromEntries(String(t || "").split("\n").map((l) => l.split("=").map((x) => x.trim())).filter(([k, v]) => k && v));

const Head = ({ eyebrow, title, desc, right }) => (
  <div className="flex items-start gap-3 pb-4 mb-5 border-b border-[#EEF1F6] flex-wrap">
    <div className="flex-1 min-w-[220px]">
      <div className="text-[11px] font-extrabold tracking-[0.22em] text-[#4B6CB7]">{eyebrow}</div>
      <div className="mt-0.5 text-[18px] font-black text-[#0F1A30] tracking-tight">{title}</div>
      {desc && <div className="text-[13.5px] text-gray-500 mt-1">{desc}</div>}
    </div>
    {right}
  </div>
);
const Stat = ({ label, value, sub }) => (
  <div className="rounded-2xl border border-[#E3E8F0] bg-[#F8FAFD] px-4 py-3 min-w-[120px]">
    <div className="text-[12.5px] font-bold text-[#5B6B85]">{label}</div>
    <div className="text-[22px] font-black text-[#0F1A30] tabular-nums">{value}</div>
    {sub && <div className="text-[12px] text-[#7A8AA6]">{sub}</div>}
  </div>
);

// 🔁 2026-11-13 실시간 반영 — 시트에서만 입력 · 수정하는 운송사. 바뀔 때만 바로 반영한다(시트 알림 · 프로그램 변경 — functions/sheetLiveOrders.js)
const LIVE_DAYS = [[7, "최근 7일"], [14, "최근 14일"], [31, "최근 1개월"], [62, "최근 2개월"], [93, "최근 3개월"], [400, "가져오기 시작일"]]; // 🛠 2026-11-14 가져오기 시작일(JY 10/1)이 있으면 서버는 그날부터 늘 비교한다
const agoText = (ms) => { if (!ms) return "아직 없음"; const s = Math.max(0, Math.round((Date.now() - ms) / 1000)); return s < 60 ? "방금" : s < 3600 ? `${Math.floor(s / 60)}분 전` : s < 86400 ? `${Math.floor(s / 3600)}시간 전` : `${Math.floor(s / 86400)}일 전`; };
// 서버 기능이 아직 배포되지 않았으면 예전 서버가 "알 수 없는 요청"이라고 답한다 → 무엇을 해야 하는지 알려 준다
const liveErr = (m) => (/알 수 없는 요청/.test(String(m || "")) ? "서버 기능이 아직 배포되지 않았습니다. GitHub › Actions › Firebase 배포에서 \"전부(규칙+색인+저장소+functions)\"를 실행한 뒤 다시 열어 주세요." : m);
// 이 회사의 시트 줄과 이어진 오더 — 시트에서 가져온 오더 + 프로그램에서 등록해 시트에 줄을 만든 오더(시트연동)
async function sheetOrdersOf(co) {
  const base = collection(db, "orders");
  const [a, b] = await Promise.all([getDocs(query(base, where("companyName", "==", co), where("등록기기", "==", "구글시트 이전"))), getDocs(query(base, where("companyName", "==", co), where("시트연동", "==", true))).catch(() => ({ docs: [] }))]);
  const out = new Map(); [...a.docs, ...b.docs].forEach((d) => { if (!out.has(d.id)) out.set(d.id, { id: d.id, data: d.data() }); });
  return [...out.values()];
}
export function SheetLiveCard({ co, url, setUrl, tabNames = [] }) {
  const [live, setLive] = React.useState(undefined); // undefined 읽는 중 · null 없음
  const [busy, setBusy] = React.useState("");
  const [msg, setMsg] = React.useState("");
  const load = React.useCallback(() => { if (!co) return; callApi("sheetImport", { action: "liveGet", company: co }).then((d) => { setLive(d.live || null); if (d.live?.url) setUrl((u) => u || d.live.url); }).catch((e) => { setLive(null); setMsg(liveErr(e.message)); }); }, [co, setUrl]);
  React.useEffect(() => { setLive(undefined); setMsg(""); load(); }, [load]);
  React.useEffect(() => { if (!live?.enabled) return undefined; const t = setInterval(load, 30000); return () => clearInterval(t); }, [live?.enabled, load]);
  if (!co) return null;
  const set = async (patch, label) => {
    setBusy(label); setMsg("");
    try { const d = await callApi("sheetImport", { action: "liveSet", company: co, ...patch }); setLive(d.live); } catch (e) { setMsg(liveErr(e.message)); } finally { setBusy(""); }
  };
  const turnOn = async () => {
    const u = (url || live?.url || "").trim();
    if (!u) return setMsg("위 칸에 구글시트 주소를 먼저 붙여넣어 주세요.");
    if (!(await kpConfirm(`${co} · 구글시트 실시간 반영을 켤까요?\n\n· 시트가 바뀌면 바로 새 줄은 오더로 만들고, 고친 줄은 그 오더를 고칩니다(아래 [시트 알림 설치]를 해 두면 몇 초 안에)\n· 시트에서 지운 줄은 프로그램 오더도 지웁니다(아래에서 끌 수 있음)\n· 프로그램에서 직접 고친 값은 다음 반영 때 시트 값으로 돌아갑니다(아래 [프로그램 → 시트 반영]을 켜면 시트에도 씁니다): 입력 · 수정은 시트에서만 하세요`))) return;
    await set({ url: u, enabled: true, days: live?.days || 14, tabs: pickedTabs }, "on");
    runNow();
  };
  const runNow = async () => {
    setBusy("run"); setMsg("");
    try { const d = await callApi("sheetImport", { action: "liveRun", company: co }); setLive(d.live); const r = d.result || {}; setMsg(`반영 완료: 새로 ${won(r.created || 0)}건 · 고침 ${won(r.updated || 0)}건 · 삭제 ${won(r.removed || 0)}건 · 그대로 ${won(r.same || 0)}건${r.heldBack ? ` · 시트에 없는 오더 ${won(r.heldBack)}건은 너무 많아 지우지 않았습니다(시트 확인)` : ""}`); } catch (e) { setMsg(liveErr(e.message)); } finally { setBusy(""); }
  };
  const on = !!live?.enabled;
  const r = live?.lastResult;
  const pingOk = !!live?.pingAt && Date.now() - live.pingAt < 3 * 86400000; // 최근 3일 안에 시트 알림이 왔다(서버 PING_FRESH_MS 와 같게)
  // 🧩 반영할 탭 — 저장된 것이 없으면 지금 읽은 시트의 오더 탭 전부(제외한 탭은 빠져 있다)
  const savedTabs = Array.isArray(live?.tabs) ? live.tabs : [];
  const allTabs = [...new Set([...tabNames, ...savedTabs])];
  const pickedTabs = savedTabs.length ? savedTabs : tabNames;
  const toggleTab = (t) => { const next = pickedTabs.includes(t) ? pickedTabs.filter((x) => x !== t) : [...pickedTabs, t]; if (!next.length) return setMsg("탭을 하나 이상 골라 주세요."); set({ tabs: next }, "tabs"); };
  return (
    <section className="mt-5 rounded-2xl border border-[#DCE3EE] bg-white overflow-hidden" data-kp="sheet-live">
      <div className="px-5 py-4 flex items-center gap-3 flex-wrap border-b border-[#E8EDF4] bg-[#F7F9FC]">
        <span className="text-[11px] font-extrabold tracking-[0.2em] text-[#94A3B8]">LIVE</span>
        <span className="text-[16px] font-black text-[#0F1A30]">구글시트 실시간 반영</span>
        <span className={`text-[13px] font-black ${on ? "text-[#0F7A43]" : "text-[#7A879C]"}`}>{live === undefined ? "확인 중" : !on ? "꺼짐" : pingOk ? "켜짐 · 바뀌면 바로 반영" : "켜짐 · 시트 알림 미설치(1분마다 확인)"}</span>
        <div className="ml-auto flex items-center gap-2">
          {on && <button type="button" onClick={runNow} disabled={!!busy} className={`${btn} h-10 px-4 border border-[#C9D5EA] bg-white text-[#1B2B4B] text-[13.5px]`}>{busy === "run" ? "반영 중…" : "지금 반영"}</button>}
          {on
            ? <button type="button" onClick={() => set({ enabled: false }, "off")} disabled={!!busy} className={`${btn} h-10 px-4 border border-[#C9D5EA] bg-white text-[#5B6B85] text-[13.5px]`}>끄기</button>
            : <button type="button" onClick={turnOn} disabled={!!busy || live === undefined} className={`${btn} h-10 px-5 bg-[#1B2B4B] text-white text-[13.5px]`}>{busy === "on" ? "켜는 중…" : "실시간 반영 켜기"}</button>}
        </div>
      </div>
      <div className="px-5 py-4 text-[13.5px] text-[#3A4A66] leading-relaxed">
        <div>시트에서 입력 · 수정하면 배차현황 · 실시간 배차현황 · 정산 등 오더를 보는 모든 화면에 그대로 반영됩니다. 먼저 아래에서 한 번 [가져오기]를 해서 탭 · 거래처 설정을 저장해 두세요.</div>
        <div className="mt-3 flex items-center gap-4 flex-wrap">
          <label className="flex items-center gap-2"><span className="font-bold text-[#5B6B85]">반영 범위(상차일)</span>
            <select value={live?.days || 14} disabled={!live || !!busy} onChange={(e) => set({ days: Number(e.target.value) }, "days")} className="h-10 px-3 rounded-lg border border-[#DCE3EE] bg-white font-bold text-[#1B2B4B]">{LIVE_DAYS.map(([v, l]) => <option key={v} value={v}>{l}부터</option>)}</select>
            {/* 🛠 2026-12-04 정밀점검 — 가져오기 시작일(fromDate)이 더 이르면 서버는 그날부터 맞추고 지운다. 실제 범위를 같이 보여 준다 */}
            {live?.lastResult?.from && <span className="text-[12.5px] font-bold text-[#B26A00]">실제 반영 범위: {live.lastResult.from}부터</span>}</label>
          <label className="flex items-center gap-2 font-bold text-[#3A4A66]"><input type="checkbox" checked={live ? live.removeMissing !== false : true} disabled={!live || !!busy} onChange={(e) => set({ removeMissing: e.target.checked }, "rm")} className="w-4 h-4 accent-[#1B2B4B]" />시트에서 지운 줄은 오더도 지우기</label>
        </div>
        <div className="mt-4">
          <div className="text-[12.5px] font-black text-[#5B6B85] mb-1.5">실시간으로 가져올 탭 {allTabs.length ? `(${pickedTabs.length} / ${allTabs.length})` : ""}</div>
          {allTabs.length === 0 ? <div className="text-[13px] text-[#7A879C]">위에서 시트를 열면 탭 목록이 나옵니다.</div> : (
            <div className="flex flex-wrap gap-1.5" data-kp="sheet-live-tabs">
              {allTabs.map((t) => { const sel = pickedTabs.includes(t); return (
                <button key={t} type="button" disabled={!!busy || live === undefined} onClick={() => toggleTab(t)} aria-pressed={sel}
                  className={`h-9 px-3 rounded-lg border text-[13px] font-black ${sel ? "border-[#1B2B4B] bg-[#1B2B4B] text-white" : "border-[#DCE3EE] bg-white text-[#7A879C]"}`}>{t}</button>); })}
            </div>)}
        </div>
        {live && <div className="mt-3 text-[13px] text-[#5B6B85]">마지막 확인 <b className="text-[#1B2B4B]">{agoText(live.lastRunAt)}</b> · 마지막으로 바뀐 때 <b className="text-[#1B2B4B]">{agoText(live.lastChangeAt)}</b>{r ? ` · 최근 반영: 새로 ${won(r.created || 0)} · 고침 ${won(r.updated || 0)} · 삭제 ${won(r.removed || 0)} (대상 ${won(r.total || 0)}건)` : ""}</div>}
        {live?.lastError && <div className="mt-2 text-[13px] font-bold text-[#B4342A]">오류: {live.lastError}</div>}
        {msg && <div className="mt-2 text-[13px] font-bold text-[#1B2B4B]">{msg}</div>}
        {on && <SheetPingBox co={co} live={live} pingOk={pingOk} onDone={load} />}
      </div>
    </section>
  );
}

// 🔔 2026-11-14 시트 알림 설치 — 시트에 작은 스크립트를 붙이면 시트가 바뀔 때만 서버에 "바뀜"을 알린다 → 몇 초 안에 반영
//  (계속 들여다보지 않아서 시트 읽기 한도도 덜 쓴다 — functions/sheetLiveOrders.js scriptFor · onPing)
function SheetPingBox({ co, live, pingOk, onDone }) {
  const [script, setScript] = React.useState("");
  const [busy, setBusy] = React.useState("");
  const [note, setNote] = React.useState("");
  const get = async (renew = false) => {
    if (renew && !(await kpConfirm("새 열쇠로 바꿀까요?\n예전에 붙인 스크립트는 더 이상 동작하지 않아요. 새 스크립트로 바꿔 붙이고 'logiswebInstall'을 다시 실행해 주세요."))) return;
    setBusy(renew ? "renew" : "get"); setNote("");
    try { const d = await callApi("sheetImport", { action: "pingScript", company: co, renew }); setScript(d.script || ""); onDone?.(); } catch (e) { setNote(liveErr(e.message)); } finally { setBusy(""); }
  };
  const copy = async () => { try { await navigator.clipboard.writeText(script); setNote("복사했어요. 시트에 붙여 넣어 주세요."); } catch { setNote("복사하지 못했어요. 아래 글을 직접 골라 복사해 주세요."); } };
  return (
    <div className="mt-4 rounded-xl border border-[#DCE3EE] bg-[#F7F9FC] p-4" data-kp="sheet-ping">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-[14px] font-black text-[#0F1A30]">시트 알림</span>
        <span className={`text-[13px] font-black ${pingOk ? "text-[#0F7A43]" : "text-[#B26A00]"}`}>{pingOk ? `설치됨 · 마지막 알림 ${agoText(live.pingAt)}` : live?.pingAt ? `최근 알림 없음(마지막 ${agoText(live.pingAt)})` : "아직 설치 안 됨"}</span>
        <div className="ml-auto flex gap-2">
          <button type="button" onClick={() => get(false)} disabled={!!busy} className={`${btn} h-9 px-3 bg-[#1B2B4B] text-white text-[13px]`}>{busy === "get" ? "만드는 중…" : script ? "다시 불러오기" : "시트 알림 설치"}</button>
          {live?.pingReady && <button type="button" onClick={() => get(true)} disabled={!!busy} className={`${btn} h-9 px-3 border border-[#C9D5EA] bg-white text-[#5B6B85] text-[13px]`}>열쇠 바꾸기</button>}
        </div>
      </div>
      <div className="mt-2 text-[13px] text-[#3A4A66] leading-relaxed">시트를 고치면 그때만 서버에 알려서 몇 초 안에 프로그램에 들어와요. 설치 안 하면 1분마다 확인해요. 프로그램에서 고친 건 설치와 상관없이 바로 시트에 써요.</div>
      {script && (
        <div className="mt-3">
          <ol className="list-decimal pl-5 text-[13px] text-[#3A4A66] leading-relaxed space-y-0.5">
            <li>구글시트 위 메뉴 <b>확장 프로그램 › Apps Script</b>를 눌러요.</li>
            <li>왼쪽 <b>파일 +</b> › <b>스크립트</b>로 새 파일(이름: LogisWeb)을 만들고, 아래 글을 붙여 넣은 뒤 <b>저장</b>해요. 이미 있던 다른 파일 · 코드는 지우지 마세요.</li>
            <li>위쪽 함수 고르기에서 <b>logiswebInstall</b>을 고르고 <b>실행</b> → 구글 계정 권한을 허용하면 돼요. 태블릿 · 휴대폰에서는 권한 창이 안 열려 "알 수 없는 오류"가 날 수 있어요. PC에서 해 주세요.</li>
            <li>이 화면에 "설치됨"이 뜨면 끝이에요. 시트 주인 계정으로 한 번만 하면 돼요.</li>
          </ol>
          <div className="mt-2 flex gap-2"><button type="button" onClick={copy} className={`${btn} h-9 px-3 bg-[#1B2B4B] text-white text-[13px]`}>스크립트 복사</button></div>
          <textarea readOnly value={script} onFocus={(e) => e.target.select()} className="mt-2 w-full h-40 p-2 rounded-lg border border-[#DCE3EE] bg-white font-mono text-[12px] text-[#1B2B4B]" />
        </div>)}
      {note && <div className="mt-2 text-[13px] font-bold text-[#1B2B4B]">{note}</div>}
    </div>
  );
}

// 🔁 2026-11-14 프로그램 → 시트 반영 — 프로그램에서 오더를 등록 · 수정 · 삭제하면 시트의 그 탭 줄에도 쓴다(functions/sheetPushOrders.js)
//  끔 · 점검(무엇을 쓸지만 기록 — 시트는 그대로) · 켬. 실시간 반영이 켜져 있을 때만 동작한다
const PUSH_MODES = [["off", "끔"], ["dry", "점검만(시트는 그대로)"], ["on", "켬(시트에 쓰기)"]];
const PUSH_KIND = { create: "등록", update: "수정", delete: "삭제" };
const PUSH_STATE = { pending: ["대기", "#5B6B85"], done: ["시트에 씀", "#0F7A43"], dry: ["점검(안 씀)", "#2D4C82"], held: ["보류", "#B26A00"], failed: ["못 씀", "#B4342A"], needTab: ["탭 미정", "#B26A00"], skipped: ["건너뜀", "#7A879C"] };
export function SheetPushCard({ co }) {
  const [push, setPush] = React.useState(undefined); // undefined 읽는 중 · null 서버 기능 없음
  const [busy, setBusy] = React.useState("");
  const [msg, setMsg] = React.useState("");
  const [open, setOpen] = React.useState(false);
  const load = React.useCallback(() => { if (!co) return; callApi("sheetImport", { action: "pushGet", company: co }).then((d) => setPush(d.push || null)).catch((e) => { setPush(null); setMsg(liveErr(e.message)); }); }, [co]);
  React.useEffect(() => { setPush(undefined); setMsg(""); load(); }, [load]);
  React.useEffect(() => { if (!push || push.mode === "off") return undefined; const t = setInterval(load, 30000); return () => clearInterval(t); }, [push?.mode, load]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!co) return null;
  const setMode = async (mode) => {
    if (mode === push?.mode) return;
    if (mode === "on" && !(await kpConfirm(`${co} · 프로그램에서 바꾼 오더를 구글시트에 쓰기 시작할까요?\n\n· 수정: 그 오더의 줄에서 바뀐 칸만 고칩니다(수식 칸은 건드리지 않음)\n· 등록: 담당노선구분(= 시트 탭)의 날짜 순서 자리에 줄을 끼워 넣습니다\n· 삭제: 시트의 그 줄을 줄째로 지웁니다(병합된 줄은 값만 비움). 한꺼번에 20건 넘게 지우면 보류하고 여기서 확인받습니다\n· 시트 양식으로 옮길 수 없는 값은 프로그램에만 남고, 아래 기록에 표시됩니다\n\n먼저 [점검만]으로 며칠 지켜본 뒤 켜는 것을 권합니다.`))) return;
    setBusy(mode); setMsg("");
    try { const d = await callApi("sheetImport", { action: "pushSet", company: co, mode }); setPush(d.push); } catch (e) { setMsg(liveErr(e.message)); } finally { setBusy(""); }
  };
  const resolve = async (ids, go, label) => {
    if (!ids.length) return;
    if (!(await kpConfirm(label))) return;
    setBusy("res"); setMsg("");
    try { const d = await callApi("sheetImport", { action: "pushResolve", company: co, ids, go }); setPush(d.push); } catch (e) { setMsg(liveErr(e.message)); } finally { setBusy(""); }
  };
  const items = push?.items || [];
  const idsOf = (st) => items.filter((x) => x.state === st).map((x) => x.id);
  const mode = push?.mode || "off";
  return (
    <section className="mt-5 rounded-2xl border border-[#DCE3EE] bg-white overflow-hidden" data-kp="sheet-push">
      <div className="px-5 py-4 flex items-center gap-3 flex-wrap border-b border-[#E8EDF4] bg-[#F7F9FC]">
        <span className="text-[11px] font-extrabold tracking-[0.2em] text-[#94A3B8]">WRITE</span>
        <span className="text-[16px] font-black text-[#0F1A30]">프로그램 → 시트 반영</span>
        <span className={`text-[13px] font-black ${mode === "on" ? "text-[#0F7A43]" : mode === "dry" ? "text-[#2D4C82]" : "text-[#7A879C]"}`}>{push === undefined ? "확인 중" : push === null ? "서버 기능 없음" : mode === "on" ? "켜짐 · 바꾸면 곧바로(약 10~20초) 시트에 씀" : mode === "dry" ? "점검 중 · 시트는 그대로" : "꺼짐"}</span>
        <div className="ml-auto flex items-center gap-1.5">
          {PUSH_MODES.map(([v, l]) => <button key={v} type="button" disabled={!!busy || !push} aria-pressed={mode === v} onClick={() => setMode(v)}
            className={`h-10 px-3.5 rounded-xl border text-[13.5px] font-black disabled:opacity-50 ${mode === v ? "border-[#1B2B4B] bg-[#1B2B4B] text-white" : "border-[#C9D5EA] bg-white text-[#5B6B85]"}`}>{busy === v ? "바꾸는 중…" : l}</button>)}
        </div>
      </div>
      <div className="px-5 py-4 text-[13.5px] text-[#3A4A66] leading-relaxed">
        <div>프로그램에서 오더를 등록 · 수정 · 삭제하면 시트의 그 탭 줄에도 반영합니다. 위 [구글시트 실시간 반영]이 켜져 있어야 동작하고, 새 오더는 <b className="text-[#1B2B4B]">담당노선구분</b>(= 시트 탭 이름)을 고른 탭의 <b className="text-[#1B2B4B]">날짜 순서 자리</b>에 들어가요(더 늦은 날짜 줄이 있으면 그 날짜 마지막 줄 아래에 줄을 끼워 넣어요). 오더를 지우면 시트의 그 줄도 줄째로 지워요(여러 줄에 걸쳐 병합된 줄은 값만 비워요). 수식이 든 칸(합계 · 이익 · 자동 운임 등)은 쓰지 않습니다.</div>
        {push && !push.liveOn && mode !== "off" && <div className="mt-2 font-bold text-[#B26A00]">실시간 반영이 꺼져 있어 지금은 동작하지 않습니다.</div>}
        {push?.error && <div className="mt-2 font-bold text-[#B4342A]">오류: {push.error}</div>}
        {push && <div className="mt-3 flex items-center gap-2 flex-wrap text-[13px] text-[#5B6B85]">
          <span>대기 <b className="text-[#1B2B4B]">{won(push.pending)}</b> · 보류 <b className="text-[#1B2B4B]">{won(push.held)}</b> · 못 씀 <b className="text-[#1B2B4B]">{won(push.failed)}</b> · 탭 미정 <b className="text-[#1B2B4B]">{won(push.needTab)}</b> · 마지막으로 시트에 쓴 때 <b className="text-[#1B2B4B]">{agoText(push.lastPushAt)}</b></span>
          <button type="button" onClick={() => { setOpen((v) => !v); load(); }} className="ml-auto h-9 px-3 rounded-lg border border-[#C9D5EA] bg-white text-[13px] font-black text-[#1B2B4B]">{open ? "기록 접기" : `기록 보기 (${won(items.length)})`}</button>
        </div>}
        {push && push.held > 0 && <div className="mt-3 rounded-xl border border-[#F0D9A8] bg-[#FFF8E8] px-4 py-3 flex items-center gap-2 flex-wrap">
          <span className="font-bold text-[#7A4B00]">삭제 {won(push.held)}건을 보류했습니다. 한꺼번에 많이 지워져 시트는 건드리지 않았습니다.</span>
          <span className="ml-auto flex gap-1.5">
            <button type="button" disabled={!!busy} onClick={() => resolve(idsOf("held"), true, `보류한 삭제 ${won(push.held)}건의 시트 줄을 지울까요?\n(줄째로 지웁니다 · 병합된 줄은 값만 비움. 시트 버전 기록으로 되살릴 수 있습니다)`)} className="h-9 px-3 rounded-lg bg-[#1B2B4B] text-white text-[13px] font-black disabled:opacity-50">시트에서도 지우기</button>
            <button type="button" disabled={!!busy} onClick={() => resolve(idsOf("held"), false, `보류한 삭제 ${won(push.held)}건을 버릴까요?\n시트 줄은 그대로 두고, 다음 실시간 반영 때 그 줄이 다시 오더로 들어옵니다.`)} className="h-9 px-3 rounded-lg border border-[#C9D5EA] bg-white text-[13px] font-black text-[#5B6B85] disabled:opacity-50">버리기(시트 그대로)</button>
          </span>
        </div>}
        {open && <div className="mt-3 overflow-x-auto rounded-xl border border-[#E8EDF4]">
          {items.length === 0 ? <div className="px-4 py-6 text-center text-[13px] text-[#7A879C]">아직 기록이 없습니다.</div> : (
            <table className="w-full text-[13px]">
              <thead><tr className="bg-[#F7F9FC] text-[#5B6B85]">{["때", "구분", "오더", "결과", "시트에 쓴(쓸) 칸", ""].map((h, i) => <th key={i} className="px-3 py-2.5 text-left font-black whitespace-nowrap">{h}</th>)}</tr></thead>
              <tbody>{items.map((x) => { const st = PUSH_STATE[x.state] || [x.state, "#5B6B85"]; const r = x.result || {}; return (
                <tr key={x.id} className="border-t border-[#EEF2F7] align-top">
                  <td className="px-3 py-2.5 whitespace-nowrap text-[#5B6B85]">{agoText(x.doneAt || x.at)}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap font-bold text-[#1B2B4B]">{PUSH_KIND[x.kind] || x.kind}</td>
                  <td className="px-3 py-2.5 text-[#1B2B4B]">{x.label}</td>
                  <td className="px-3 py-2.5 whitespace-nowrap font-black" style={{ color: st[1] }}>{st[0]}</td>
                  <td className="px-3 py-2.5 text-[#3A4A66]">
                    {r.tab ? <div className="font-bold text-[#1B2B4B]">{r.tab} {r.row ? `${r.row}행` : ""}</div> : null}
                    {(r.cells || []).length > 0 && <div className="break-all">{r.cells.map((c) => `${c.a1}: ${c.was || "(빈칸)"} → ${c.value || "(비움)"}`).join(" · ")}</div>}
                    {(r.unpushed || []).length > 0 && <div className="text-[#B26A00]">시트에 못 옮긴 값(프로그램에만): {r.unpushed.join(" · ")}</div>}
                    {(r.reason || x.lastError) && <div className="text-[#B4342A]">{r.reason || x.lastError}</div>}
                    {(r.candidates || []).length > 0 && <div className="text-[#5B6B85]">후보 탭: {r.candidates.join(" · ")}</div>}
                  </td>
                  <td className="px-3 py-2.5 whitespace-nowrap text-right">
                    {x.state === "failed" && x.kind !== "create" && <button type="button" disabled={!!busy} onClick={() => resolve([x.id], true, "이 건을 다시 시도할까요?")} className="h-8 px-2.5 rounded-lg border border-[#C9D5EA] bg-white text-[12.5px] font-black text-[#1B2B4B] mr-1">다시</button>}
                    {["failed", "held", "needTab"].includes(x.state) && <button type="button" disabled={!!busy} onClick={() => resolve([x.id], false, "이 기록을 버릴까요?\n시트는 건드리지 않습니다.")} className="h-8 px-2.5 rounded-lg border border-[#DCE3EE] bg-white text-[12.5px] font-bold text-[#7A879C]">버리기</button>}
                  </td>
                </tr>); })}</tbody>
            </table>)}
        </div>}
        {msg && <div className="mt-2 text-[13px] font-bold text-[#1B2B4B]">{msg}</div>}
      </div>
    </section>
  );
}

// 💾 2026-11-13 이 화면에서 정해 둔 것(운송사 · 시트 주소 · 옵션 · 탭 설정)을 이 PC에 기억한다 — 새로고침하거나 가져오기가 실패해도 다시 맞출 필요 없게
const DRAFT_KEY = "kpMigDraft";
const readDraft = () => { try { return JSON.parse(localStorage.getItem(DRAFT_KEY) || "null") || {}; } catch { return {}; } };
const writeDraft = (patch) => { try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...readDraft(), ...patch })); } catch { /* 무시 */ } };
const presetKey = (co) => `kpMigPreset:${co}`;
const readPresetDraft = (co) => { try { return JSON.parse(localStorage.getItem(presetKey(co)) || "null"); } catch { return null; } };
const leanPreset = (p) => { const x = { ...p }; ["year", "extraPlaces", "tabRules", "commonOptions", "includeTabs"].forEach((k) => delete x[k]); return x; };

export default function CarrierMigratePanel({ companies = [] }) {
  const draft0 = React.useMemo(readDraft, []);
  const [company, setCompany] = React.useState(draft0.company || "");
  const [url, setUrl] = React.useState(draft0.url || "");
  const [book, setBook] = React.useState(null); // { title, tabs:[{title, rows}] }
  const bookRef = React.useRef(null); bookRef.current = book; // 설정이 늦게 와도 이미 읽은 시트를 그 설정으로 다시 계산
  const [preset, setPreset] = React.useState(DEFAULT_PRESET);
  const [aliasDraft, setAliasDraft] = React.useState(aliasText(DEFAULT_PRESET.dispatchAliases));
  const [result, setResult] = React.useState(null);
  const [routeOn, setRouteOn] = React.useState({}); // 고정노선 후보 index → 만들지
  const [optOn, setOptOn] = React.useState({}); // 배차방식 값 → 회사 목록에 넣을지
  const [rateOn, setRateOn] = React.useState({}); // 단가표 index → 가져올지
  const [ovDraft, setOvDraft] = React.useState({}); // "탭|이름" → 직접 입력한 주소(적용 전)
  const [opts, setOpts] = React.useState({ from: "", to: "", skipDup: true, removeMissing: true, saveOptions: true, makeRoutes: true, registerDrivers: true, rates: true, ...(draft0.opts || {}) });
  const [openTab, setOpenTab] = React.useState("");
  const [busy, setBusy] = React.useState("");
  const [err, setErr] = React.useState("");
  const [progress, setProgress] = React.useState(null);
  const excelRef = React.useRef(null);
  const co = company.trim();

  // 회사를 고르면 저장된 이전 설정(companySettings/{회사}.migrationPreset) → 없으면 회사별 시작 설정 → 기본
  React.useEffect(() => {
    if (!co) return;
    let alive = true;
    // 🚚 2026-11-12 회사별 시작 규칙(PRESET_SUGGESTIONS — 지금은 JY로지스틱스만)을 먼저 바로 적용한다
    //  예전엔 저장된 설정을 읽은 뒤에만 넣어서, 그 읽기가 늦거나 실패하면 규칙 없이(이름 통일 · 회전 묶기 · 하차일 기준 없이) 계산됐다
    //  저장된 설정이 있으면: 배차방식 별칭 · 차량 구분은 낱개로 합치고(시작 규칙이 이김), 나머지 규칙은 시작 규칙 그대로
    const sug = presetSuggestionFor(co) || {};
    const apply = (saved) => {
      const base = saved ? { ...saved, ...sug, extraNames: { ...(saved.extraNames || {}), ...(sug.extraNames || {}) } /* 🛠 2026-12-03 코드에 적어 둔 회사별 칸 이름이 먼저(예전에 저장된 칸 이름이 지금 시트와 어긋나 있었다) */, placeOverrides: { ...(sug.placeOverrides || {}), ...(saved.placeOverrides || {}) }, tabClients: saved.tabClients || {}, skipTabs: [...new Set([...(saved.skipTabs || []), ...(sug.skipTabs || [])])].filter((t) => !(sug.includeTabs || []).includes(t)),
        dispatchAliases: { ...(saved.dispatchAliases || {}), ...(sug.dispatchAliases || {}) }, vehicleGrades: { ...(saved.vehicleGrades || {}), ...(sug.vehicleGrades || {}) } } : sug;
      const p = { ...DEFAULT_PRESET, ...base, dispatchAliases: { ...DEFAULT_PRESET.dispatchAliases, ...(base.dispatchAliases || {}) }, vehicleGrades: { ...DEFAULT_PRESET.vehicleGrades, ...(base.vehicleGrades || {}) } };
      setPreset(p); setAliasDraft(aliasText(p.dispatchAliases)); setOvDraft(p.placeOverrides || {});
      if (bookRef.current) runRef.current?.(bookRef.current.tabs, p); else setResult(null); // 이미 읽은 시트가 있으면 새 설정으로 바로 다시 계산
    };
    // 이 PC에 기억해 둔 설정(아직 저장 전 · 가져오기 실패 포함)이 있으면 그것이 먼저, 없으면 서버에 저장된 설정
    const local = readPresetDraft(co);
    apply(local);
    presetLoadedRef.current = co;
    if (!local) getDoc(doc(db, "companySettings", co)).then((s) => { if (alive && s.exists() && s.data().migrationPreset) apply(s.data().migrationPreset); }).catch(() => {});
    return () => { alive = false; };
  }, [co]);

  // 💾 정해 둔 것 기억 — 운송사 · 주소 · 옵션 / 탭 설정(회사별)
  const presetLoadedRef = React.useRef("");
  React.useEffect(() => { writeDraft({ company, url, opts }); }, [company, url, opts]);
  React.useEffect(() => {
    if (!co || presetLoadedRef.current !== co) return;
    try { localStorage.setItem(presetKey(co), JSON.stringify({ ...leanPreset(preset), dispatchAliases: parseAlias(aliasDraft), placeOverrides: Object.fromEntries(Object.entries(ovDraft).filter(([, v]) => String(v || "").trim())) })); } catch { /* 무시 */ }
  }, [co, preset, aliasDraft, ovDraft]);
  // 새로고침 뒤: 기억해 둔 운송사 · 주소가 있으면 시트를 바로 다시 연다(한 번만)
  const autoOpenRef = React.useRef(false);
  React.useEffect(() => {
    if (autoOpenRef.current || !draft0.company || !draft0.url) return;
    autoOpenRef.current = true;
    const t = setTimeout(() => openSheetRef.current?.(), 600);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const openSheetRef = React.useRef(null);

  const run = React.useCallback((tabs, p) => {
    try {
      // 🏢 이 회사에 이미 등록된 상하차지도 주소 찾기에 쓴다(시트에 주소가 없어도 등록된 곳이면 "주소 못 찾음"에 뜨지 않는다)
      const r = buildMigration(tabs, { ...p, extraPlaces: coPlacesRef.current });
      setResult(r);
      setRouteOn(Object.fromEntries(r.routes.map((_, i) => [i, true])));
      setRateOn(Object.fromEntries((r.rateSheets || []).map((_, i) => [i, true])));
      setOptOn(Object.fromEntries(r.dispatchOptions.map((d) => [d.value, d.use])));
    } catch (e) { setErr(`변환 중 오류: ${e?.message || e}`); }
  }, []);

  const runRef = React.useRef(null); runRef.current = run;
  // 🏢 2026-11-12 회사를 고르면 그 회사에 등록된 상하차지를 읽어 둔다 → 읽은 뒤 이미 열어 둔 시트가 있으면 다시 계산
  const coPlacesRef = React.useRef([]);
  const [coPlaceCount, setCoPlaceCount] = React.useState(0);
  const presetRef = React.useRef(preset); presetRef.current = preset;
  React.useEffect(() => {
    coPlacesRef.current = []; setCoPlaceCount(0);
    if (!co) return undefined;
    let alive = true;
    const release = pushTenantBypass();
    getDocs(query(collection(db, "places"), where("companyName", "==", co))).then((snap) => {
      if (!alive) return;
      coPlacesRef.current = snap.docs.map((d) => { const x = d.data() || {}; const c = (Array.isArray(x.contacts) && (x.contacts.find((k) => k.isPrimary) || x.contacts[0])) || {}; return { name: x.업체명 || "", address: x.주소 || "", phone: c.phone || x.담당자번호 || "", person: c.name || x.담당자 || "" }; }).filter((x) => x.name && x.address);
      setCoPlaceCount(coPlacesRef.current.length);
      if (bookRef.current) runRef.current?.(bookRef.current.tabs, presetRef.current);
    }).catch(() => {}).finally(() => release());
    return () => { alive = false; };
  }, [co]);

  const openSheet = async () => {
    if (!url.trim()) return setErr("구글시트 주소를 붙여넣어 주세요.");
    setErr(""); setBusy("open"); setResult(null); setProgress(null);
    try {
      const d = await callApi("sheetImport", { action: "readRaw", url: url.trim() });
      const tabs = d.tabs.map((t) => ({ title: t.title, rows: applyMerges(t.rows, t.merges) }));
      setBook({ title: d.title, tabs, source: "sheet" });
      run(tabs, preset);
    } catch (e) { setErr(e.message); } finally { setBusy(""); }
  };
  openSheetRef.current = openSheet;
  const openExcel = async (file) => {
    if (!file) return;
    setErr(""); setBusy("open"); setResult(null); setProgress(null);
    try {
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const tabs = wb.SheetNames.map((name) => {
        const ws = wb.Sheets[name];
        // 🛠 2026-12-04 날짜 서식 칸(m/d/yy 등)은 "2026-12-04"로 — 예전엔 화면 글자 "12/4/26"을 그대로 읽어 2012-04-26이 됐다(월말 줄은 빠짐)
        Object.keys(ws).forEach((a) => { const c = ws[a]; if (a[0] !== "!" && c && c.t === "n" && c.v > 20000 && c.v < 80000 && ((c.z && XLSX.SSF.is_date(c.z)) || /^\d{1,4}[/.-]\d{1,2}[/.-]\d{1,4}$/.test(String(c.w || "").trim()))) c.w = XLSX.SSF.format("yyyy-mm-dd", c.v); });
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: "" }).map((r) => r.map((c) => String(c ?? "")));
        const merges = (ws["!merges"] || []).map((m) => ({ startRowIndex: m.s.r, endRowIndex: m.e.r + 1, startColumnIndex: m.s.c, endColumnIndex: m.e.c + 1 }));
        return { title: name, rows: applyMerges(rows, merges) };
      });
      setBook({ title: file.name, tabs, source: "excel" });
      run(tabs, preset);
    } catch (e) { setErr(`엑셀 파일을 읽지 못했습니다: ${e?.message || e}`); } finally { setBusy(""); }
  };
  const recalc = (patch = {}) => {
    const p = { ...preset, ...patch, dispatchAliases: parseAlias(aliasDraft), placeOverrides: Object.fromEntries(Object.entries(ovDraft).filter(([, v]) => String(v || "").trim())) };
    setPreset(p);
    if (book) run(book.tabs, p);
  };
  const setTabClient = (title, v) => setPreset((p) => ({ ...p, tabClients: { ...(p.tabClients || {}), [title]: v } }));
  const toggleSkip = (title) => recalc({ skipTabs: preset.skipTabs?.includes(title) ? preset.skipTabs.filter((x) => x !== title) : [...(preset.skipTabs || []), title] });

  const inRange = (o) => (!opts.from || o.상차일 >= opts.from) && (!opts.to || o.상차일 <= opts.to);
  const orders = result ? result.orders.filter(inRange) : [];
  const routes = result ? result.routes.filter((_, i) => routeOn[i]) : [];
  const optValues = result ? result.dispatchOptions.filter((d) => optOn[d.value]).map((d) => d.value) : [];
  const rates = result ? (result.rateSheets || []).filter((_, i) => rateOn[i]) : [];

  // 🔍 2026-11-13 시트 ↔ 프로그램 비교 — 가져오기 전에 탭별 건수 · 금액이 얼마나 다른지, 프로그램에만 있는 오더(중복 의심)가 몇 건인지 본다
  //  읽기만 한다(아무것도 바꾸지 않음). 프로그램 쪽은 이 회사의 "구글시트에서 가져온 오더"만 센다(직접 등록한 오더 제외)
  const [cmp, setCmp] = React.useState(null);
  const runCompare = async () => {
    if (!co) return setErr("운송사를 정해 주세요.");
    setErr(""); setBusy("cmp"); setCmp(null);
    const release = pushTenantBypass();
    try {
      const ex = await sheetOrdersOf(co);
      const tabOf = (v) => String(v || "").split("!")[0];
      const dates = orders.map((o) => o.상차일).filter(Boolean).sort();
      const lo = dates[0] || "", hi = dates[dates.length - 1] || "";
      const inDates = (d) => !lo || (String(d.상차일 || "") >= lo && String(d.상차일 || "") <= hi);
      const sheetTabs = new Set(orders.map((o) => tabOf(o.이전출처)));
      const scoped = ex.filter((e) => inDates(e.data));
      const r = reconcileOrders(scoped.filter((e) => sheetTabs.has(tabOf(e.data.이전출처))), orders);
      const rows = new Map();
      const row = (t) => rows.get(t) || rows.set(t, { tab: t, sN: 0, sSale: 0, sBuy: 0, pN: 0, pSale: 0, pBuy: 0, create: 0, update: 0, missing: 0, inSheet: sheetTabs.has(t) }).get(t);
      // 회전 묶음(녹수셔틀)은 시트 여러 줄이 오더 한 건 — 금액은 합계라 그대로 비교된다
      orders.forEach((o) => { const x = row(tabOf(o.이전출처)); x.sN += 1; x.sSale += Number(o.청구운임) || 0; x.sBuy += Number(o.기사운임) || 0; });
      scoped.forEach((e) => { const x = row(tabOf(e.data.이전출처) || "(탭 정보 없음)"); x.pN += 1; x.pSale += Number(e.data.청구운임) || 0; x.pBuy += Number(e.data.기사운임) || 0; });
      r.create.forEach((o) => { row(tabOf(o.이전출처)).create += 1; });
      r.update.forEach((u) => { row(tabOf(u.rec.이전출처)).update += 1; });
      r.missing.forEach((e) => { row(tabOf(e.data.이전출처)).missing += 1; });
      const list = [...rows.values()].sort((a, b) => (b.inSheet - a.inSheet) || b.pN - a.pN);
      const sum = (k) => list.reduce((a, x) => a + x[k], 0);
      setCmp({ list, lo, hi, total: { sN: sum("sN"), sSale: sum("sSale"), pN: sum("pN"), pSale: sum("pSale"), missing: sum("missing"), create: sum("create"), update: sum("update") },
        missingEg: r.missing.slice(0, 30).map((e) => ({ id: e.id, tab: tabOf(e.data.이전출처), d: e.data.상차일 || "", from: e.data.상차지명 || "", to: e.data.하차지명 || "", car: e.data.차량번호 || "", name: e.data.이름 || "", sale: Number(e.data.청구운임) || 0 })) });
    } catch (e) { setErr(`비교하지 못했습니다: ${e?.message || e}`); } finally { release(); setBusy(""); }
  };

  // 🧹 2026-11-14 구글시트에서 가져온 오더만 전부 지우기 — 처음부터 다시 가져오려는 경우
  //  오더(등록기기 "구글시트 이전")만 지운다. 거래처 · 상하차지 · 기사 · 단가표 · 프로그램에서 직접 등록한 오더는 그대로
  //  지우는 동안 실시간 반영이 다시 만들지 않게 먼저 끈다(끄기는 서버 기능이 있을 때만 — 없으면 건너뜀)
  const [wipe, setWipe] = React.useState(null); // { done, total } | { finished: n }
  const wipeImported = async () => {
    if (!co) return setErr("운송사를 정해 주세요.");
    setErr("");
    const release = pushTenantBypass();
    try {
      const snap = await getDocs(query(collection(db, "orders"), where("companyName", "==", co), where("등록기기", "==", "구글시트 이전")));
      const ids = snap.docs.map((d) => d.id);
      if (!ids.length) { setWipe({ finished: 0 }); return; }
      if (!(await kpConfirm(`${co} · 구글시트에서 가져온 오더 ${won(ids.length)}건을 전부 지울까요?\n\n· 오더만 지웁니다(거래처 · 상하차지 · 기사 · 단가표는 그대로)\n· 프로그램에서 직접 등록한 오더는 지우지 않습니다\n· 되돌릴 수 없습니다. 지운 뒤 아래에서 다시 [가져오기]를 하세요\n· 실시간 반영은 꺼집니다(다시 가져온 뒤 켜 주세요)`))) return;
      if (!(await kpConfirm(`한 번 더 확인합니다.\n${co} 오더 ${won(ids.length)}건 삭제를 시작할까요?`))) return;
      await callApi("sheetImport", { action: "pushSet", company: co, mode: "off" }).catch(() => {}); // 🔁 지우는 오더가 시트 줄까지 비우지 않게 시트 쓰기를 먼저 끈다
      await callApi("sheetImport", { action: "liveSet", company: co, enabled: false }).catch(() => {});
      const me = auth.currentUser?.email || "";
      setWipe({ done: 0, total: ids.length });
      for (let i = 0; i < ids.length; i += 200) {
        const b = writeBatch(db);
        ids.slice(i, i + 200).forEach((id) => { b.delete(doc(db, "orders", id)); b.set(doc(db, "deletedOrders", `orders_${id}`), { col: "orders", id, at: serverTimestamp(), by: me, companyName: co }); });
        await b.commit();
        setWipe({ done: Math.min(ids.length, i + 200), total: ids.length });
      }
      setWipe({ finished: ids.length }); setCmp(null);
    } catch (e) { setErr(`지우지 못했습니다: ${e?.message || e}`); setWipe(null); } finally { release(); }
  };

  // ── 저장 ──
  const runImport = async () => {
    if (!co) return setErr("가져올 운송사 이름을 정해 주세요.");
    if (!orders.length) return setErr("가져올 오더가 없습니다.");
    const known = companies.some((c) => c.name === co);
    if (!(await kpConfirm(`${co}${known ? "" : "(새 운송사)"}에 한 번에 가져올까요?\n\n오더 ${won(orders.length)}건 · 거래처 ${won(result.clients.length)} · 상하차지 ${won(result.places.length)} · 기사 ${opts.registerDrivers ? won(result.drivers.length) : 0} · 고정노선 후보 ${opts.makeRoutes ? routes.length : 0}(운행 OFF) · 단가표 ${opts.rates ? rates.length : 0}\n\n알림은 보내지 않고, 아래 [가져오기 기록]에서 한 번에 되돌릴 수 있어요.`))) return;
    const batchId = `imp_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const me = auth.currentUser?.email || "";
    const base = { companyName: co, importBatchId: batchId };
    setErr(""); setProgress({ pct: 1, step: "준비 중" });
    // 🔒 2026-11-12 다른 운송사와 섞이지 않게 —
    //  · 저장하는 문서마다 companyName = 대상 회사를 직접 적는다(앱의 회사 자동 기입은 회사명이 없을 때만 동작)
    //  · 최고관리자가 들어가 있는 회사(예: 예전 운송사) 기준 거르기가 조회 결과를 비우면 "이미 옮긴 줄 건너뛰기"가 안 되므로,
    //    가져오는 동안만 거르기를 끄고 모든 조회에 where("companyName", "==", 대상 회사)를 직접 붙인다(사용량도 내 회사로 안 셈)
    const releaseTenant = pushTenantBypass();
    // ⏸ 2026-11-14 가져오는 동안 실시간 반영을 잠깐 멈춘다 — 켜 둔 채 가져오면 서버와 이 화면이 같은 줄을 동시에 만들어 중복이 생겼다(495건)
    //  끝나면(성공 · 실패 모두) 원래 켜져 있던 경우에만 다시 켠다
    let liveWasOn = false;
    try { const lv = await callApi("sheetImport", { action: "liveGet", company: co }); liveWasOn = !!lv?.live?.enabled; if (liveWasOn) { await callApi("sheetImport", { action: "liveSet", company: co, enabled: false }); await new Promise((r) => setTimeout(r, 4000)); } } catch { /* 서버 기능이 없으면 건너뜀 */ }
    try {
      await setDoc(doc(db, "importBatches", batchId), { companyName: co, by: me, at: serverTimestamp(), source: book.source === "excel" ? "excel" : "carrierMigrate", sheetTitle: book.title || "", spreadsheetId: (url.match(/\/d\/([a-zA-Z0-9_-]+)/) || [])[1] || "", tabs: result.tabs.filter((t) => t.kind === "orders").map((t) => t.title), status: "importing", count: 0 });
      // 1) 회사 설정 — 배차방식 목록 · 기사 등급(분양 등) · 이전 설정(다음에 같은 시트를 다시 옮길 때)
      setProgress({ pct: 2, step: "회사 설정 저장 중" });
      const cs = { companyName: co, migrationPreset: { ...preset, dispatchAliases: parseAlias(aliasDraft) }, migrationAt: serverTimestamp() };
      delete cs.migrationPreset.year; delete cs.migrationPreset.extraPlaces;
      // 🛠 2026-11-13 탭별 규칙 · 공통 배차방식 · 다시 포함할 탭은 코드(회사별 시작 규칙)에서 오므로 저장하지 않는다
      //  (tabRules.cargo 가 배열 안의 배열이라 Firestore 가 "Nested arrays are not supported"로 저장을 거부했다)
      delete cs.migrationPreset.tabRules; delete cs.migrationPreset.commonOptions; delete cs.migrationPreset.includeTabs;
      // 🧩 탭 전용 배차방식 묶음(그 탭의 상차지 · 거래처 오더에서만 보임) — src/companyOptionPicker.jsx 가 읽는다
      if (opts.saveOptions && result.dispatchScopes && Object.keys(result.dispatchScopes).length) cs.optionScopes = { 배차방식: result.dispatchScopes };
      // 🗂 담당노선구분 목록 = 가져온 탭 이름(먼저 있던 것과 합침)
      { const prevRg = (await getDoc(doc(db, "companySettings", co)).catch(() => null))?.data()?.dropdownOptions?.담당노선구분;
        const rgList = [...new Set([...(Array.isArray(prevRg) ? prevRg : []), ...orders.map((o) => o.담당노선구분).filter(Boolean)])];
        if (rgList.length) cs.dropdownOptions = { ...(cs.dropdownOptions || {}), 담당노선구분: rgList }; }
      if (opts.saveOptions && optValues.length) {
        // 🚚 2026-11-12 먼저 가져온 탭에서 만든 배차방식 목록을 지우지 않게 합친다 · preset.dropOptions(예: JY "직접배차")는 뺀다
        const prevOpts = (await getDoc(doc(db, "companySettings", co)).catch(() => null))?.data()?.dropdownOptions?.배차방식;
        const drop = new Set(preset.dropOptions || []);
        cs.dropdownOptions = { ...(cs.dropdownOptions || {}), 배차방식: [...new Set([...(Array.isArray(prevOpts) ? prevOpts : []), ...optValues])].filter((v) => v && !drop.has(v)) };
      }
      const extraGrades = result.grades.filter((g) => !["지입", "직영", "임대"].includes(g));
      if (extraGrades.length) cs.fleetGrades = extraGrades;
      await setDoc(doc(db, "companySettings", co), cs, { merge: true });
      // 2) 없는 것만 만들기(거래처 · 상하차지 · 기사) — 문서 이름 = 회사별 키
      const createMissing = async (coll, list, idOf, make, label, p0, p1) => {
        let n = 0;
        for (let i = 0; i < list.length; i += 300) {
          const chunk = list.slice(i, i + 300);
          const snaps = await Promise.all(chunk.map((x) => getDoc(doc(db, coll, idOf(x))).catch(() => null)));
          const b = writeBatch(db);
          chunk.forEach((x, j) => { if (snaps[j] && !snaps[j].exists()) { b.set(doc(db, coll, idOf(x)), make(x)); n += 1; } });
          await b.commit();
          setProgress({ pct: Math.round(p0 + ((p1 - p0) * Math.min(list.length, i + 300)) / Math.max(1, list.length)), step: `${label} 등록 중 ${won(Math.min(list.length, i + 300))} / ${won(list.length)}` });
        }
        return n;
      };
      const registered = {};
      registered.clients = await createMissing("clients", result.clients, (c) => coDocKey(co, c.거래처명), (c) => ({ id: coDocKey(co, c.거래처명), 거래처명: c.거래처명, 등급: "일반", 메모: c.메모 || "", 등록경로: "구글시트 이전", ...base }), "거래처", 3, 6);
      // 🚚 2026-11-12 이미 등록된 상하차지(대용량 업로드 · 직접 등록 포함)는 다시 만들지 않는다 — 이름 또는 주소가 같으면 건너뜀
      const nk = (v) => String(v || "").normalize("NFC").toLowerCase().replace(/\s+/g, "").replace(/[^\w가-힣-]/g, "");
      const havePlaces = (await getDocs(query(collection(db, "places"), where("companyName", "==", co)))).docs.map((d) => d.data());
      const haveName = new Set(havePlaces.map((x) => nk(x.업체명)).filter(Boolean)), haveAddr = new Set(havePlaces.map((x) => nk(x.주소)).filter(Boolean));
      const newPlaces = result.places.filter((p) => !haveName.has(nk(p.업체명)) && !(nk(p.주소) && haveAddr.has(nk(p.주소))));
      registered.places = await createMissing("places", newPlaces, (p) => coDocKey(co, placeKey(p.업체명)), (p) => ({
        업체명: p.업체명, 주소: p.주소, 담당자: p.담당자 || "", 담당자번호: p.담당자번호 || "",
        contacts: p.담당자 || p.담당자번호 ? [{ name: p.담당자 || "", phone: p.담당자번호 || "", isPrimary: true }] : [],
        메모: p.메모 || "", 등급: "일반", 팝업표시: true, isActive: true, 등록경로: "구글시트 이전", ...base, createdAt: serverTimestamp(),
      }), "상하차지", 6, 10);
      if (opts.registerDrivers) {
        // 이미 이 회사에 있는 차량번호는 건너뜀(기사앱 가입 기사 문서 포함)
        const have = new Set((await getDocs(query(collection(db, "drivers"), where("companyName", "==", co)))).docs.map((d) => String(d.data().차량번호 || "").replace(/\s+/g, "")));
        const list = result.drivers.filter((d) => !have.has(d.차량번호));
        registered.drivers = await createMissing("drivers", list, (d) => coDocKey(co, d.차량번호), (d) => ({
          id: coDocKey(co, d.차량번호), 차량번호: d.차량번호, 이름: d.이름 || "", 전화번호: d.전화번호 || "", 소속: d.소속 || "", 등급: d.등급 || "일반",
          차량구분: d.차량구분 || "", 메모: d.메모 || "", 등록경로: "구글시트 이전", ...base, createdAt: serverTimestamp(),
        }), "기사", 10, 18);
      }
      // 3) 고정노선 후보(운행 OFF)
      if (opts.makeRoutes && routes.length) {
        const b = writeBatch(db);
        routes.forEach((rt) => b.set(doc(db, "fixedRoutes", newId()), { ...forRouteDoc(rt, { company: co, batchId, me, payMethod: preset.defaultPayMethod || "계산서" }), createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
        await b.commit();
        registered.routes = routes.length;
      }
      // 3-2) 단가표 → 단가표 메뉴 › 다목적지 단가표
      if (opts.rates && rates.length) {
        // 같은 기준지 이름의 단가표가 이미 있으면 다시 만들지 않는다
        const haveBase = new Set((await getDocs(query(collection(db, "multiRateSheets"), where("companyName", "==", co)))).docs.map((d) => nk(d.data().baseName)));
        const b = writeBatch(db);
        rates.filter((rt) => !haveBase.has(nk(rt.baseName))).forEach((rt) => b.set(doc(db, "multiRateSheets", newId()), { ...forRateSheetDoc(rt, { company: co, batchId }), createdAt: serverTimestamp(), updatedAt: serverTimestamp() }));
        await b.commit();
        registered.rateSheets = rates.length;
      }
      // 3-3) 🚚 2026-11-13 시트에서 온 차량종류 중 기본 목록에 없는 것(예: 장축)은 회사 차량종류 목록에 넣는다 — 다른 화면 드롭다운에도 나온다
      const newKinds = [...new Set(orders.map((o) => String(o.차량종류 || "").trim()).filter((k) => k && !VT_DEFAULTS.includes(k) && !hasTon(k)))];
      if (newKinds.length) await setDoc(doc(db, "vehicleTypes", co), { companyName: co, custom: arrayUnion(...newKinds), updatedAt: serverTimestamp(), updatedBy: me }, { merge: true }).catch(() => {});
      // 4) 오더 — 🔁 2026-11-13 이미 가져온 줄은 새로 만들지 않고 시트 내용으로 고친다(reconcileOrders: 같은 줄 찾기 → 바뀐 칸만 수정)
      //    [이미 옮긴 줄 건너뛰기]를 끄면 예전처럼 모두 새로 만든다
      let list = orders;
      let skippedDup = 0; let updated = 0; let missing = 0; let removed = 0;
      if (opts.skipDup) {
        setProgress({ pct: 19, step: "이미 가져온 오더와 비교 중" });
        const ex = await sheetOrdersOf(co); // 프로그램에서 등록해 시트에 줄을 만든 오더(시트연동)도 같이 — 빼면 그 줄이 새 오더로 또 들어온다
        // 이번에 읽은 탭의 오더만 비교한다(다른 탭 · 기간 밖 오더는 그대로 둔다)
        const tabs = new Set(orders.map((o) => String(o.이전출처 || "").split("!")[0]));
        const dates = orders.map((o) => o.상차일).filter(Boolean).sort();
        const inRange = (d) => tabs.has(String(d.이전출처 || "").split("!")[0]) && (!dates.length || (d.상차일 >= dates[0] && d.상차일 <= dates[dates.length - 1]));
        const r = reconcileOrders(ex.filter((e) => inRange(e.data)), orders, { lockSettled: true }); // 🛠 2026-12-04 정산 · 지급 끝난 오더는 금액 · 마감월을 바꾸지 않고 지우지 않는다(실시간 반영과 같게)
        list = r.create; skippedDup = r.same; missing = r.missing.length;
        // 🧹 2026-11-13 시트에 없는 오더(예전에 두 번 들어간 중복 · 시트에서 지운 줄) 정리 — 몇 건인지 보여 주고 물어본 뒤 지운다
        if (opts.removeMissing && r.missing.length) {
          const eg = r.missing.slice(0, 8).map((e) => `· ${e.data.상차일 || ""} ${e.data.상차지명 || ""} → ${e.data.하차지명 || ""} ${e.data.차량번호 || ""} ${e.data.이름 || ""}`).join("\n");
          if (await kpConfirm(`시트에는 없는데 프로그램에만 있는 오더가 ${won(r.missing.length)}건 있습니다(같은 탭 · 같은 기간).\n예전에 두 번 들어간 중복이거나 시트에서 지운 줄입니다. 지울까요?\n\n${eg}${r.missing.length > 8 ? `\n… 외 ${won(r.missing.length - 8)}건` : ""}\n\n[취소]를 누르면 지우지 않고 계속 가져옵니다.`)) {
            for (let i = 0; i < r.missing.length; i += 200) {
              const b = writeBatch(db);
              r.missing.slice(i, i + 200).forEach((e) => { b.delete(doc(db, "orders", e.id)); b.set(doc(db, "deletedOrders", `orders_${e.id}`), { col: "orders", id: e.id, at: serverTimestamp(), by: me, companyName: co }); }); // 삭제 기록 — 열려 있는 다른 화면 · PC 보관본에서도 빠지게
              await b.commit();
              setProgress({ pct: 19, step: `시트에 없는 오더 지우는 중 ${won(Math.min(r.missing.length, i + 200))} / ${won(r.missing.length)}` });
            }
            removed = r.missing.length; missing = 0;
          }
        }
        // 🕒 2026-11-14 예전에 등록 · 수정 시각 없이 들어온 오더(이번에 고칠 것이 없는 줄) — 수정 시각만 한 번 찍어 준다
        //  열려 있는 PC · 모바일과 PC 보관본은 "그 뒤에 바뀐 오더"만 받아 오는데, 시각이 없으면 영영 받지 못한다(매출 · 정산에 안 나오던 원인)
        const fixing = new Set(r.update.map((u) => u.id));
        const noStamp = ex.filter((e) => inRange(e.data) && !fixing.has(e.id) && !e.data._lastModified && !e.data.createdAt && !e.data.updatedAt);
        for (let i = 0; i < noStamp.length; i += 400) {
          const b = writeBatch(db);
          noStamp.slice(i, i + 400).forEach((e) => b.set(doc(db, "orders", e.id), { _lastModified: Date.now() }, { merge: true }));
          await b.commit();
          setProgress({ pct: 19, step: `예전에 가져온 오더 다른 화면에 알리는 중 ${won(Math.min(noStamp.length, i + 400))} / ${won(noStamp.length)}` });
        }
        for (let i = 0; i < r.update.length; i += 400) {
          const b = writeBatch(db);
          r.update.slice(i, i + 400).forEach((u) => b.set(doc(db, "orders", u.id), { ...u.patch, _lastModified: Date.now(), 최종수정자: me, 시트반영일시: serverTimestamp() }, { merge: true }));
          await b.commit();
          updated = Math.min(r.update.length, i + 400);
          setProgress({ pct: 19, step: `바뀐 오더 고치는 중 ${won(updated)} / ${won(r.update.length)}` });
        }
      }
      let done = 0;
      // ⭐ 2026-11-17 담당노선 주인 — 직원이 [내 담당 설정]으로 맡은 노선의 새 오더는 배차담당자를 그 직원으로(functions/routeOwnerCore.mjs · 서버 실시간 반영과 같음)
      let owners = null;
      try { owners = (await getDoc(doc(db, "companySettings", co))).data()?.routeGroupOwners || null; } catch { owners = null; }
      for (let i = 0; i < list.length; i += 400) {
        const b = writeBatch(db);
        list.slice(i, i + 400).forEach((o) => { const _id = newId(); b.set(doc(db, "orders", _id), { ...forOrderDoc(o, { company: co, batchId, me }), ...(autoOwnerPatch(o, owners) || {}), _id, _lastModified: Date.now(), createdAt: serverTimestamp() }); }); // 🕒 2026-11-14 등록 · 수정 시각 — 없으면 열려 있는 PC · 모바일과 이 PC 보관본이 "새로 생긴 오더"로 받지 못해 매출 · 정산 등 지난 기간 화면에 안 나왔다
        await b.commit();
        done = Math.min(list.length, i + 400);
        setProgress({ pct: 20 + Math.round((done / Math.max(1, list.length)) * 78), step: `오더 저장 중 ${won(done)} / ${won(list.length)}` });
      }
      const res = { count: done, updated, skippedDup, missing, removed, registered };
      await setDoc(doc(db, "importBatches", batchId), { status: "done", ...res }, { merge: true });
      await setDoc(doc(db, "systemConfig", "dataVersion"), { [co]: serverTimestamp() }, { merge: true }).catch(() => {});
      setProgress({ pct: 100, step: "완료", done: true, result: res });
    } catch (e) {
      await setDoc(doc(db, "importBatches", batchId), { status: "error", error: String(e?.message || e) }, { merge: true }).catch(() => {});
      setProgress({ pct: 0, step: "", error: `가져오기 실패: ${e?.message || e} · 일부만 저장됐다면 아래 [가져오기 기록]에서 [가져오기 취소]로 지울 수 있습니다.` });
    } finally {
      releaseTenant();
      if (liveWasOn) await callApi("sheetImport", { action: "liveSet", company: co, enabled: true }).catch(() => {});
    }
  };

  const orderTabs = result ? result.tabs.filter((t) => t.kind === "orders") : [];
  const gradeCount = result ? result.drivers.reduce((m, d) => ({ ...m, [d.등급]: (m[d.등급] || 0) + 1 }), {}) : {};
  const sample = (title) => result.orders.filter((o) => o.__tab === title).slice(0, 8);

  return (
    <div className="space-y-6">
      {/* STEP 1 */}
      <section className={`${CARD} p-6`}>
        <Head eyebrow="STEP 1" title="운송사 일괄 이전" desc="새 운송사가 쓰던 구글시트 전체(배차일지 탭 · 상하차지 · 기사 정보)를 한 번에 옮깁니다. 탭마다 모양이 달라도 매출 · 매입 묶음과 위쪽 메모(주소 · 담당자)를 자동으로 읽어요." />
        <div className="grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] gap-5">
          <label className="block">
            <span className="text-[13px] font-semibold text-gray-600">운송사 이름(목록에 없으면 새로 입력)</span>
            <input list="cm-companies" value={company} onChange={(e) => setCompany(e.target.value)} placeholder="예: JY로지스틱스" className={`mt-1.5 ${input} h-[46px] font-semibold`} />
            <datalist id="cm-companies">{companies.map((c) => <option key={c.name} value={c.name} />)}</datalist>
            {co && !companies.some((c) => c.name === co) && <div className="mt-1.5 text-[12.5px] font-bold text-[#B45309]">새 운송사로 만들어요. 직원 가입 때 회사명을 똑같이 "{co}"로 적어야 이 데이터가 보입니다.</div>}
          </label>
          <div>
            <span className="text-[13px] font-semibold text-gray-600">구글시트 주소</span>
            <div className="mt-1.5 flex gap-2 flex-wrap sm:flex-nowrap">
              <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/…" className={input} />
              <button onClick={openSheet} disabled={busy === "open"} className={`${btn} bg-[#1B2B4B] text-white`}>{busy === "open" ? "읽는 중…" : "시트 읽기"}</button>
              <button onClick={() => excelRef.current?.click()} disabled={busy === "open"} className={`${btn} border border-[#DCE3EE] text-[#1B2B4B] bg-white`}>엑셀 파일</button>
              <input ref={excelRef} type="file" accept=".xlsx,.xls" className="hidden" onChange={(e) => { openExcel(e.target.files?.[0]); e.target.value = ""; }} />
            </div>
            <div className="mt-2.5 rounded-xl bg-[#F5F8FD] border border-[#E3E8F0] px-4 py-3 text-[13px] text-gray-700 leading-relaxed">
              시트가 "링크가 있는 모든 사용자 보기"가 아니면 공유에 아래 주소를 <b>뷰어</b>로 추가해 주세요.
              <div className="mt-1.5 flex items-center gap-2 flex-wrap"><code className="px-2 py-1 rounded-md bg-white border border-[#E3E8F0] text-[12.5px] text-[#1B2B4B] break-all">{SERVICE_EMAIL}</code>
                <button onClick={() => navigator.clipboard?.writeText(SERVICE_EMAIL)} className="px-2.5 py-1 rounded-md border border-[#DCE3EE] text-[12px] font-bold text-gray-600 bg-white">복사</button></div>
            </div>
          </div>
        </div>
        {err && <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13.5px] font-semibold text-red-700 whitespace-pre-line">{err}</div>}
      </section>

      <SheetLiveCard co={co} url={url} setUrl={setUrl} tabNames={result ? result.tabs.filter((t) => t.kind === "orders" && t.orders > 0).map((t) => t.title) : []} />
      <SheetPushCard co={co} />

      {result && (
        <>
          {/* 🔍 시트 ↔ 프로그램 비교(읽기만) */}
          <section className={`${CARD} p-6`} data-kp="mig-compare">
            <Head eyebrow="CHECK" title="시트와 프로그램 비교" desc="가져오기 전에 탭별 건수 · 금액 차이와 프로그램에만 있는 오더(중복 의심)를 확인합니다. 아무것도 바꾸지 않습니다."
              right={<button onClick={runCompare} disabled={busy === "cmp"} className={`${btn} bg-[#1B2B4B] text-white`}>{busy === "cmp" ? "비교 중…" : "프로그램과 비교"}</button>} />
            {cmp && (
              <>
                <div className="text-[13.5px] font-bold text-[#3A4A66] mb-3">기간 {cmp.lo} ~ {cmp.hi} · 시트 {won(cmp.total.sN)}건 {won(cmp.total.sSale)}원 · 프로그램 {won(cmp.total.pN)}건 {won(cmp.total.pSale)}원 · 차이 <span className={cmp.total.pSale !== cmp.total.sSale ? "text-[#B4342A]" : "text-[#0F7A43]"}>{won(cmp.total.pSale - cmp.total.sSale)}원</span></div>
                <div className="overflow-x-auto rounded-xl border border-[#E3E8F0]">
                  <table className="w-full text-[13.5px] whitespace-nowrap">
                    <thead><tr className="bg-[#F7F9FC] text-[#5B6B85]">{["탭", "시트 건수", "프로그램 건수", "시트 청구합", "프로그램 청구합", "청구 차이", "프로그램에만 있음", "새로 들어올 줄", "고쳐질 줄"].map((h) => <th key={h} className="px-3 py-2.5 text-right first:text-left font-black">{h}</th>)}</tr></thead>
                    <tbody>
                      {cmp.list.map((x) => { const diff = x.pSale - x.sSale; return (
                        <tr key={x.tab} className="border-t border-[#EEF1F6]">
                          <td className="px-3 py-2.5 font-black text-[#0F1A30]">{x.tab}{!x.inSheet && <span className="ml-2 text-[12px] font-bold text-[#7A879C]">이번에 가져오지 않는 탭</span>}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{won(x.sN)}</td>
                          <td className={`px-3 py-2.5 text-right tabular-nums font-bold ${x.inSheet && x.pN !== x.sN ? "text-[#B4342A]" : ""}`}>{won(x.pN)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{won(x.sSale)}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{won(x.pSale)}</td>
                          <td className={`px-3 py-2.5 text-right tabular-nums font-bold ${x.inSheet && diff ? "text-[#B4342A]" : "text-[#7A879C]"}`}>{x.inSheet ? won(diff) : "-"}</td>
                          <td className={`px-3 py-2.5 text-right tabular-nums font-black ${x.missing ? "text-[#B4342A]" : "text-[#7A879C]"}`}>{x.inSheet ? won(x.missing) : "-"}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{x.inSheet ? won(x.create) : "-"}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums">{x.inSheet ? won(x.update) : "-"}</td>
                        </tr>); })}
                    </tbody>
                  </table>
                </div>
                <div className="mt-3 text-[13px] text-[#5B6B85] leading-relaxed">
                  <b className="text-[#1B2B4B]">프로그램에만 있음</b> = 시트에 짝이 없는 오더(예전에 두 번 들어간 중복 · 시트에서 지운 줄): 가져오기 때 [시트에 없는 오더 지우기]로 정리됩니다. <b className="text-[#1B2B4B]">이번에 가져오지 않는 탭</b>(대원전선 · 카고LCL 등)의 오더는 그대로 남습니다.
                </div>
                <span />
                {cmp.missingEg.length > 0 && (
                  <details className="mt-3"><summary className="cursor-pointer text-[13.5px] font-black text-[#1B2B4B]">프로그램에만 있는 오더 보기 (처음 {cmp.missingEg.length}건)</summary>
                    <ul className="mt-2 text-[13px] text-[#3A4A66] space-y-1">{cmp.missingEg.map((m) => <li key={m.id} className="tabular-nums">{m.tab} · {m.d} · {m.from} → {m.to} · {m.car} {m.name} · {won(m.sale)}원</li>)}</ul>
                  </details>)}
              </>
            )}
          </section>

          {/* 🧹 처음부터 다시 — 가져온 오더만 전부 지우기 */}
          <section className={`${CARD} p-6`} data-kp="mig-wipe">
            <Head eyebrow="RESET" title="가져온 오더만 전부 지우기" desc="구글시트에서 가져온 오더만 지웁니다(거래처 · 상하차지 · 기사 · 단가표 · 직접 등록한 오더는 그대로). 지운 뒤 아래에서 다시 가져오세요."
              right={<button onClick={wipeImported} disabled={!!wipe && wipe.total > 0 && wipe.done < wipe.total} className={`${btn} border border-[#E7B7B0] bg-white text-[#B4342A]`}>{wipe?.total && wipe.done < wipe.total ? `지우는 중 ${won(wipe.done)} / ${won(wipe.total)}` : "가져온 오더 전부 지우기"}</button>} />
            {wipe?.finished != null && <div className="text-[14px] font-bold text-[#1B2B4B]">{wipe.finished ? `${won(wipe.finished)}건을 지웠습니다. 이제 아래에서 [가져오기]를 누르세요. 실시간 반영은 꺼 두었으니 가져온 뒤 다시 켜 주세요.` : "지울 오더가 없습니다."}</div>}
          </section>

          {/* STEP 2 탭별 결과 */}
          <section className={`${CARD} p-6`}>
            <Head eyebrow="STEP 2" title="탭별로 읽은 결과" desc={`${book.title} · 거래처는 우선 탭 이름으로 넣어요(줄에 "화주" 칸이 있으면 그 값). 고친 뒤 [다시 계산]을 눌러 주세요.`}
              right={<button onClick={() => recalc()} className={`${btn} bg-[#EEF3FF] text-[#2D4C82]`}>다시 계산</button>} />
            <div className="flex flex-wrap gap-3 mb-5">
              <Stat label="오더" value={won(orders.length)} sub={opts.from || opts.to ? `전체 ${won(result.orders.length)} 중 기간 안` : `${orderTabs.length}개 탭`} />
              <Stat label="거래처" value={won(result.clients.length)} />
              <Stat label="상하차지" value={won(result.places.length)} sub={coPlaceCount ? `주소 없는 곳 포함 · 이미 등록 ${won(coPlaceCount)}곳 참고` : "주소 없는 곳 포함"} />
              <Stat label="기사" value={won(result.drivers.length)} sub={Object.entries(gradeCount).filter(([g]) => g !== "일반").map(([g, n]) => `${g} ${n}`).join(" · ") || "일반"} />
              <Stat label="고정노선 후보" value={result.routes.length} sub="운행 OFF로 만듦" />
              <Stat label="단가표" value={(result.rateSheets || []).length} sub={`${won((result.rateSheets || []).reduce((a, r) => a + r.rows.length, 0))}곳`} />
            </div>
            {/* ⚡ 2026-11-12 가져올 탭 빨리 고르기 — 탭 이름을 눌러 켜고 끄기 · 전체 선택 · 전체 해제 · [이 탭만] */}
            {(() => {
              const ot = result.tabs.filter((t) => t.kind === "orders" || preset.skipTabs?.includes(t.title));
              const names = result.tabs.filter((t) => t.kind !== "places" && t.kind !== "drivers" && t.kind !== "skip" || preset.skipTabs?.includes(t.title)).map((t) => t.title);
              const on = (n) => !preset.skipTabs?.includes(n);
              const setOnly = (list) => recalc({ skipTabs: names.filter((n) => !list.includes(n)) });
              return (
                <div data-kp="cm-tabpick" className="mb-4 rounded-2xl border border-[#DCE3EE] bg-[#F7F9FC] px-4 py-3">
                  <div className="flex items-center gap-2 flex-wrap mb-2">
                    <span className="text-[13.5px] font-black text-[#0F1A30]">가져올 탭 고르기</span>
                    <span className="text-[12.5px] text-gray-500">{names.filter(on).length} / {names.length}개 선택 · 탭 이름을 누르면 켜고 꺼집니다</span>
                    <button onClick={() => setOnly(names)} className="ml-auto h-8 px-3 rounded-lg bg-white border border-[#DCE3EE] text-[12.5px] font-black text-[#1B2B4B] hover:bg-[#EEF3FB]">전체 선택</button>
                    <button onClick={() => setOnly([])} className="h-8 px-3 rounded-lg bg-white border border-[#DCE3EE] text-[12.5px] font-black text-[#1B2B4B] hover:bg-[#EEF3FB]">전체 해제</button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {names.map((n) => { const t = ot.find((x) => x.title === n); return (
                      <button key={n} onClick={() => toggleSkip(n)} onDoubleClick={() => setOnly([n])} title="한 번 누르면 켜고 끄기 · 두 번 누르면 이 탭만"
                        className={`h-8 px-3 rounded-full text-[12.5px] font-bold border transition ${on(n) ? "bg-[#1B2B4B] border-[#1B2B4B] text-white" : "bg-white border-[#DCE3EE] text-[#8FA0BD] line-through"}`}>
                        {n}{on(n) && t?.orders != null ? <span className="ml-1 opacity-70 tabular-nums">{won(t.orders)}</span> : null}
                      </button>); })}
                  </div>
                </div>);
            })()}
            <div className="space-y-2.5">
              {result.tabs.map((t) => {
                const skip = preset.skipTabs?.includes(t.title);
                const open = openTab === t.title;
                return (
                  <div key={t.title} className={`rounded-2xl border ${skip ? "border-gray-200 bg-gray-50" : "border-[#DCE3EE]"} px-4 py-3`}>
                    <div className="flex items-center gap-3 flex-wrap">
                      <span className={`px-2 py-0.5 rounded-md text-[12px] font-black ${t.kind === "orders" ? "bg-[#1B2B4B] text-white" : "bg-[#EEF1F6] text-[#5B6B85]"}`}>{skip ? "건너뜀" : KIND[t.kind]}</span>
                      <span className="text-[15.5px] font-black text-[#0F1A30]">{t.title}</span>
                      {t.kind === "orders" && !skip && (
                        <>
                          <span className="text-[13px] font-bold text-[#2D4C82]">{won(t.orders)}건</span>
                          <span className="text-[12.5px] text-gray-500">빈 줄 {won(t.skipped["빈 줄"] || 0)} 뺌 · 머리줄 {t.headerRow}행</span>
                          <label className="flex items-center gap-1.5 text-[13px] font-semibold text-gray-600 ml-auto">거래처
                            <input value={preset.tabClients?.[t.title] ?? ""} placeholder={t.title} onChange={(e) => setTabClient(t.title, e.target.value)} onBlur={() => recalc()} className="w-[180px] border border-[#DCE3EE] rounded-lg px-2 py-1 text-[13.5px]" />
                          </label>
                        </>
                      )}
                      {(t.kind === "orders" || skip) && <button onClick={() => recalc({ skipTabs: result.tabs.filter((x) => (x.kind === "orders" || preset.skipTabs?.includes(x.title)) && x.title !== t.title).map((x) => x.title) })} className="text-[12.5px] font-bold text-[#2D4C82] underline">이 탭만</button>}
                      <button onClick={() => toggleSkip(t.title)} className="text-[12.5px] font-bold text-gray-500 underline">{skip ? "가져오기" : "빼기"}</button>
                      {t.kind === "orders" && !skip && <button onClick={() => setOpenTab(open ? "" : t.title)} className="text-[12.5px] font-bold text-[#2D4C82] underline">{open ? "접기" : "자세히"}</button>}
                    </div>
                    {t.kind === "orders" && !skip && (
                      <div className="mt-2 text-[12.5px] text-gray-600 leading-relaxed">
                        {t.memo.places.length > 0 && <div><MapPin size={14} strokeWidth={2.2} className="inline-block align-[-2px] mr-1 shrink-0" />위쪽 메모 주소: {t.memo.places.map((p) => `${p.role ? `${p.role} ` : ""}${p.name}(${p.address})`).join(" · ")}</div>}
                        {t.memo.defaultFrom && <div><Factory size={14} strokeWidth={2.2} className="inline-block align-[-2px] mr-1 shrink-0" />기본 상차지: {t.memo.defaultFrom.address}</div>}
                        {t.memo.blocked.length > 0 && <div className="text-[#B42318]"><AlertTriangle size={14} strokeWidth={2.2} className="inline-block align-[-2px] mr-1 shrink-0" />{t.memo.blocked.join(" · ")} (거래처 메모에 남김)</div>}
                        {t.unresolved.length > 0 && (
                          <div className="mt-1.5 rounded-xl border border-[#F5D9B0] bg-[#FFF8EE] px-3 py-2">
                            <div className="text-[#B45309] font-bold">주소 못 찾음 {t.unresolved.length}곳: 시트 어디에도 주소가 없는 이름이에요. 아는 곳은 주소를 넣고 [주소 적용]을 눌러 주세요.</div>
                            <div className="mt-1.5 grid grid-cols-1 md:grid-cols-2 gap-1.5">
                              {t.unresolved.slice(0, 12).map((u) => {
                                const k = `${t.title}|${u.name}`;
                                return (
                                  <label key={k} className="flex items-center gap-2 min-w-0">
                                    <span className="shrink-0 w-[150px] truncate font-semibold text-[#3A4A66]" title={u.name}>{u.role} {u.name} <span className="text-gray-400">{u.n}건</span></span>
                                    <input value={ovDraft[k] || ""} onChange={(e) => setOvDraft((m) => ({ ...m, [k]: e.target.value }))} placeholder="주소 입력" className="flex-1 min-w-0 border border-[#DCE3EE] rounded-lg px-2 py-1 text-[12.5px] bg-white" />
                                  </label>
                                );
                              })}
                            </div>
                            <div className="mt-1.5 flex items-center gap-2 flex-wrap">
                              <button onClick={() => recalc()} className="h-8 px-3 rounded-lg bg-[#B45309] text-white text-[12.5px] font-black">주소 적용</button>
                              {t.unresolved.length > 12 && <span className="text-gray-500">외 {t.unresolved.length - 12}곳은 지역 이름 그대로 넣어요</span>}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                    {open && (
                      <div className="mt-3 space-y-3">
                        <div className="flex flex-wrap gap-1.5">{t.columns.map((c) => <span key={c.col + c.to} className="px-2 py-0.5 rounded-md bg-[#F5F8FD] border border-[#E3E8F0] text-[12px] text-[#3A4A66]"><b>{c.col}</b> {c.header} → {c.to}</span>)}</div>
                        <div className="overflow-x-auto rounded-xl border border-[#E3E8F0]">
                          <table className="min-w-full text-[12.5px]">
                            <thead className="bg-[#F4F6FA] text-[#5B6B85]"><tr>{["줄", "상차일", "거래처", "상차지", "하차지", "차량", "기사(소속)", "청구", "기사운임", "특수운임", "배차방식", "마감월", "메모"].map((h) => <th key={h} className="px-2 py-1.5 text-left font-bold whitespace-nowrap">{h}</th>)}</tr></thead>
                            <tbody>
                              {sample(t.title).map((o) => (
                                <tr key={o.__row} className="border-t border-[#EEF1F6] align-top">
                                  <td className="px-2 py-1.5 text-gray-400">{o.__row}</td>
                                  <td className="px-2 py-1.5 whitespace-nowrap">{o.상차일}</td>
                                  <td className="px-2 py-1.5 whitespace-nowrap">{o.거래처명}</td>
                                  <td className="px-2 py-1.5"><div className="font-semibold">{o.상차지명}</div><div className="text-gray-400">{o.상차지주소}</div></td>
                                  <td className="px-2 py-1.5"><div className="font-semibold">{o.하차지명}</div><div className="text-gray-400">{o.하차지주소}</div></td>
                                  <td className="px-2 py-1.5 whitespace-nowrap">{o.차량번호}<div className="text-gray-400">{o.차량톤수} {o.차량종류}</div></td>
                                  <td className="px-2 py-1.5 whitespace-nowrap">{o.이름}{o.기사소속 ? ` (${o.기사소속})` : ""}</td>
                                  <td className="px-2 py-1.5 text-right tabular-nums">{won(o.청구운임)}</td>
                                  <td className="px-2 py-1.5 text-right tabular-nums">{won(o.기사운임)}</td>
                                  <td className="px-2 py-1.5 whitespace-nowrap">{(o.특수운임 || []).map((x) => `${x.이름} ${won(x.금액)}(${x.부담 === "청구" ? "청구" : "회사"})`).join(", ")}</td>
                                  <td className="px-2 py-1.5 whitespace-nowrap">{o.배차방식}</td>
                                  <td className="px-2 py-1.5 whitespace-nowrap">{o.마감월}{o.마감이월 ? " ↪" : ""}</td>
                                  <td className="px-2 py-1.5 min-w-[200px] text-gray-600">{o.메모}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>

          {/* STEP 3 회사 설정 */}
          <section className={`${CARD} p-6`}>
            <Head eyebrow="STEP 3" title={`${co || "이 운송사"} 맞춤 설정`} desc="배차방식 · 지급방식은 회사마다 다릅니다. 이 시트의 운송사 칸에 나온 값으로 이 회사 배차방식 목록을 만들어요(다른 회사 목록은 그대로)." />
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
              <div>
                <div className="text-[14px] font-black text-[#0F1A30] mb-1.5">배차방식 별칭 <span className="text-[12.5px] font-semibold text-gray-500">한 줄에 하나 · 시트 값=프로그램 값</span></div>
                <textarea value={aliasDraft} onChange={(e) => setAliasDraft(e.target.value)} rows={7} className={`${input} font-mono text-[13px]`} />
                <div className="mt-2 flex gap-2 flex-wrap items-center">
                  <button onClick={() => recalc()} className={`${btn} h-10 bg-[#EEF3FF] text-[#2D4C82]`}>별칭 적용</button>
                  <label className="text-[13px] font-semibold text-gray-600 flex items-center gap-1.5">기본 지급방식
                    <input value={preset.defaultPayMethod || ""} onChange={(e) => setPreset((p) => ({ ...p, defaultPayMethod: e.target.value }))} onBlur={() => recalc()} className="w-[110px] border border-[#DCE3EE] rounded-lg px-2 py-1" />
                  </label>
                  <span className="text-[12.5px] text-gray-500">착불 표시가 있는 줄은 착불</span>
                </div>
              </div>
              <div>
                <div className="text-[14px] font-black text-[#0F1A30] mb-1.5">이 회사 배차방식 목록 <span className="text-[12.5px] font-semibold text-gray-500">체크한 값만 선택 목록에 · 오더에는 시트 값 그대로</span></div>
                <div className="flex flex-wrap gap-1.5 max-h-[220px] overflow-y-auto">
                  {result.dispatchOptions.map((d) => (
                    <label key={d.value} className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[13px] font-semibold cursor-pointer ${optOn[d.value] ? "border-[#1B2B4B] bg-[#F5F8FD] text-[#0F1A30]" : "border-gray-200 text-gray-400"}`}>
                      <input type="checkbox" checked={!!optOn[d.value]} onChange={(e) => setOptOn((m) => ({ ...m, [d.value]: e.target.checked }))} />{d.value} <span className="text-[11.5px] text-gray-400">{won(d.n)}</span>
                    </label>
                  ))}
                </div>
                <div className="mt-3 text-[13px] text-gray-600 leading-relaxed">
                  기사 등급: {Object.entries(gradeCount).map(([g, n]) => `${g} ${won(n)}`).join(" · ")}
                  {result.grades.includes("분양") && <div className="text-[#2D4C82] font-bold">분양 차량은 이 회사 전용 지입차 구분 "분양"으로 등록해요(고정차 → 지입 · 직영차 → 직영 · 임대 → 임대).</div>}
                  {result.carriers.length > 0 && <div>기사 소속으로 쓰는 업체: {[...new Set(result.drivers.map((d) => d.소속).filter(Boolean))].join(" · ") || "-"}</div>}
                </div>
              </div>
            </div>
            {(result.rateSheets || []).length > 0 && (
              <div className="mt-6">
                <div className="text-[14px] font-black text-[#0F1A30] mb-1.5">단가표 <span className="text-[12.5px] font-semibold text-gray-500">탭 오른쪽에 붙어 있는 톤수별 운임표 → 단가표 메뉴 › 다목적지 단가표(기준지 = 그 탭 상차지)</span></div>
                <div className="space-y-2">
                  {result.rateSheets.map((rt, i) => (
                    <label key={rt.baseName + i} className={`block rounded-xl border px-3.5 py-2.5 cursor-pointer ${rateOn[i] ? "border-[#1B2B4B] bg-[#F5F8FD]" : "border-gray-200"}`}>
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <input type="checkbox" checked={!!rateOn[i]} onChange={(e) => setRateOn((m) => ({ ...m, [i]: e.target.checked }))} />
                        <span className="text-[14px] font-black text-[#0F1A30]">{rt.baseName}</span>
                        <span className="text-[12.5px] font-bold text-[#2D4C82]">{won(rt.rows.length)}곳 · {rt.labels.join(" · ")}</span>
                        {rt.groups.length > 0 && <span className="text-[12px] text-gray-500">{rt.groups.join(" · ")}</span>}
                      </div>
                      <div className="mt-1 text-[12px] text-gray-500 line-clamp-2">{rt.note}</div>
                      <div className="mt-1.5 flex flex-wrap gap-1">{rt.rows.slice(0, 4).map((r) => <span key={r.name + r.group} className="px-2 py-0.5 rounded-md bg-white border border-[#E3E8F0] text-[11.5px] text-[#3A4A66]">{r.name} {Object.entries(r.prices).slice(0, 3).map(([l, n]) => `${l} ${won(n)}`).join(" · ")}</span>)}</div>
                    </label>
                  ))}
                </div>
              </div>
            )}
            <div className="mt-6">
              <div className="flex items-center gap-2 flex-wrap mb-1.5"><div className="text-[14px] font-black text-[#0F1A30]">고정노선 후보 <span className="text-[12.5px] font-semibold text-gray-500">같은 구간 · 같은 운임이 {preset.routeMinCount}건 이상: 운행 OFF로 만들고, 요일 · 기사를 확인한 뒤 고정노선 화면에서 켜요</span></div>{/* ☑ 2026-11-14 전체 선택 · 해제 */}<span className="ml-auto text-[12.5px] font-bold text-[#5B6B85]">{result.routes.filter((_, i) => routeOn[i]).length} / {result.routes.length} 선택</span><button type="button" onClick={() => setRouteOn(Object.fromEntries(result.routes.map((_, i) => [i, true])))} className="h-8 px-3 rounded-lg border border-[#C9D5EA] bg-white text-[12.5px] font-black text-[#1B2B4B]">전체 선택</button><button type="button" onClick={() => setRouteOn({})} className="h-8 px-3 rounded-lg border border-[#DCE3EE] bg-white text-[12.5px] font-black text-[#5B6B85]">전체 해제</button></div>
              <div className="overflow-x-auto rounded-xl border border-[#E3E8F0]">
                <table className="min-w-full text-[13px]">
                  <thead className="bg-[#F4F6FA] text-[#5B6B85]"><tr>{["", "노선", "건수", "하루 평균", "청구", "기사", "같은 운임", "요일", "기사"].map((h, i) => <th key={i} className="px-2.5 py-2 text-left font-bold whitespace-nowrap">{h}</th>)}</tr></thead>
                  <tbody>
                    {result.routes.map((rt, i) => (
                      <tr key={rt.name} className="border-t border-[#EEF1F6]">
                        <td className="px-2.5 py-1.5"><input type="checkbox" checked={!!routeOn[i]} onChange={(e) => setRouteOn((m) => ({ ...m, [i]: e.target.checked }))} /></td>
                        <td className="px-2.5 py-1.5 font-semibold whitespace-nowrap">{rt.name}</td>
                        <td className="px-2.5 py-1.5 tabular-nums">{won(rt.count)}</td>
                        <td className="px-2.5 py-1.5 tabular-nums">{rt.avgPerDay}대</td>
                        <td className="px-2.5 py-1.5 tabular-nums">{won(rt.fareClient)}</td>
                        <td className="px-2.5 py-1.5 tabular-nums">{rt.fareDriver ? won(rt.fareDriver) : "-"}</td>
                        <td className="px-2.5 py-1.5 tabular-nums">{rt.fareShare}%</td>
                        <td className="px-2.5 py-1.5 whitespace-nowrap">{rt.days.join("")}</td>
                        <td className="px-2.5 py-1.5 whitespace-nowrap">{rt.driver ? `${rt.driver.name} ${rt.driver.carNo}` : "여러 기사"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>

          {/* STEP 4 가져오기 */}
          <section className={`${CARD} p-6`}>
            <Head eyebrow="STEP 4" title="한 번에 가져오기" desc="오더 · 거래처 · 상하차지 · 기사 · 고정노선 후보 · 단가표 · 회사 배차방식 목록을 한꺼번에 저장합니다." />
            <div className="flex flex-wrap gap-x-6 gap-y-3 items-center text-[14px] font-semibold text-gray-700">
              <span className="flex items-center gap-2">상차일 <CustomDatePicker showIcon value={opts.from} onChange={(e) => setOpts((o) => ({ ...o, from: e.target.value }))} className="h-10 px-3 rounded-xl border border-[#DCE3EE] text-[14px] font-semibold text-[#0F1A30]" /> ~ <CustomDatePicker showIcon value={opts.to} onChange={(e) => setOpts((o) => ({ ...o, to: e.target.value }))} className="h-10 px-3 rounded-xl border border-[#DCE3EE] text-[14px] font-semibold text-[#0F1A30]" /> <span className="text-[12.5px] text-gray-400">비우면 전체</span></span>
              {[["skipDup", "이미 가져온 줄은 고치기(새로 만들지 않음)"], ["removeMissing", "시트에 없는 오더 지우기(중복 정리 · 물어봄)"], ["registerDrivers", "기사 등록"], ["makeRoutes", "고정노선 후보 만들기"], ["rates", "단가표 옮기기"], ["saveOptions", "배차방식 목록 저장"]].map(([k, l]) => (
                <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={opts[k]} onChange={(e) => setOpts((o) => ({ ...o, [k]: e.target.checked }))} className="w-[18px] h-[18px]" />{l}</label>
              ))}
            </div>
            <div className="mt-5 flex items-center gap-3 flex-wrap">
              <button onClick={runImport} disabled={!!progress && !progress.done && !progress.error} className={`${btn} h-12 px-8 bg-[#1B2B4B] text-white text-[15.5px]`}>{co || "운송사"}에 오더 {won(orders.length)}건 가져오기</button>
              <span className="text-[13px] text-gray-500">특수운임: 매출 · 매입 추가 칸(야상 · 대행료 · 계근비 · 경유) → 오더의 [특수운임 적용]과 같은 칸</span>
            </div>
            {progress && (
              <div className="mt-5">
                {progress.error ? <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13.5px] font-semibold text-red-700 flex items-center gap-3 flex-wrap"><span className="flex-1 min-w-[240px]">{progress.error}</span><button type="button" onClick={runImport} className="h-9 px-4 rounded-lg bg-[#1B2B4B] text-white text-[13px] font-black whitespace-nowrap">다시 시도</button></div> : (
                  <>
                    <div className="h-3 rounded-full bg-[#EEF1F6] overflow-hidden"><div className="h-full bg-[#1B2B4B] transition-all" style={{ width: `${progress.pct}%` }} /></div>
                    <div className="mt-2 text-[13.5px] font-bold text-[#3A4A66]">{progress.step}</div>
                    {progress.done && <div className="mt-2 rounded-xl bg-[#E8F7EF] border border-[#BFE6CF] px-4 py-3 text-[14px] font-bold text-[#0F7A43]">오더 새로 {won(progress.result.count)}건{progress.result.updated ? ` · 고침 ${won(progress.result.updated)}건` : ""}{progress.result.skippedDup ? ` · 그대로 ${won(progress.result.skippedDup)}건` : ""}{progress.result.removed ? ` · 시트에 없어 지움 ${won(progress.result.removed)}건` : ""}{progress.result.missing ? ` · 시트에 없는 오더 ${won(progress.result.missing)}건(그대로 둠)` : ""} · 거래처 {won(progress.result.registered.clients)} · 상하차지 {won(progress.result.registered.places)} · 기사 {won(progress.result.registered.drivers || 0)} · 고정노선 {progress.result.registered.routes || 0}(운행 OFF) · 단가표 {progress.result.registered.rateSheets || 0}</div>}
                  </>
                )}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
