// ======================= src/CarrierPayDesk.jsx =======================
// 🤝 2026-12-04 정산관리 › 운송사정산(일반형) — 다른 운송사에 맡긴 오더(재위탁)의 매입 정산
//  예) A 화주 → 우리(B) → C 운송사가 차를 구해 배차 → C가 우리에게 청구 → 우리가 A에게 청구
//  · 대상: 일반 배차 오더(오더.운송업체 — 이 화면 [운송사 지정]에서 정함) + 고정노선 오더(구글시트 '운송업체' 칸)
//  · 순서: ① 운송내역 엑셀(업체에 보냄 · 화주 청구 금액은 넣지 않음) ② 청구서 올리기(업체 금액 대조) ③ 정산 확정(매입 저장)
//          ④ 지급 처리(장부 기록) · 매입 세금계산서 수취 표시
//  · 운송사를 지정한 일반 오더는 운송사에 한 번에 지급하므로 용차지급관리(기사별 지급)에서 빠진다(functions/carrierFareCore.mjs isBulkPaidOrder)
//  · 오더 칸은 태진형(src/CarrierSettlement.jsx)과 같다: 운송사회신 · 운송사확정 · 운송사지급 (+ 운송사계산서)
//  · 계산은 src/carrierDeskCore.js(node 테스트 scripts/carrierDesk.test.mjs)
import React from "react";
import { createPortal } from "react-dom";
import { kpConfirm, kpAlert, kpChoose, kpPrompt } from "./kpDialog";
import { MonthPicker } from "./kpInputs";
import { runBulkTask } from "./DeleteProgress";
import { saveWorkbook } from "./xlsxSave";
import { auth, db } from "./firebase";
import { getTenant } from "./fsTenant";
import { bumpDriverPayout, payFundInfo } from "./ledgerAuto";
import { payLedgerPlan, PAY_VAT_RATE } from "./payCore";
import { carrierKey, carrierOfOrder } from "../functions/carrierFareCore.mjs";
import { orderProfit } from "../functions/profitCore.mjs";
import { matchReply } from "./carrierSettleCore";
import { deskRows, deskCarriers, deskTotals, lineOf, summaryOf, orderIdOf, plateKey, plateHistory, assignCandidates, assignPatch, cleanCarrierName, deskExportAoa, sourceOf, isRouteOrder, STAGES, carrierNotice, handoffOf, canRecall, replyLocked } from "./carrierDeskCore";

const loadXLSX = () => import("xlsx");
const NUM = { fontFamily: "'Noto Sans KR','Apple SD Gothic Neo','맑은 고딕',sans-serif", fontVariantNumeric: "tabular-nums" };
const won = (n) => Number(n || 0).toLocaleString();
const kstToday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const defaultYm = () => { const d = new Date(Date.now() + 9 * 3600e3); if (d.getUTCDate() <= 15) d.setUTCMonth(d.getUTCMonth() - 1, 1); return d.toISOString().slice(0, 7); };
const md = (s) => String(s || "").slice(5, 10).replace("-", ".");
const pct = (a, b) => (b ? `${((a / b) * 100).toFixed(1)}%` : "—");
const LS_PICK = "kp_carrier_desk_pick";
const LS_BASIS = "kp_carrier_desk_basis";

// 🎨 2026-12-04 배지는 프로그램 색(네이비 계열)만 — 옅은 회색(대기) → 옅은 네이비(진행) → 테두리(확인) → 진한 네이비(완료). 빨강 · 파랑은 금액(+/−)에만
const BADGE = {
  wait: "bg-[#F3F6FA] text-[#7A8AA6]",
  mid: "bg-[#EEF3FC] text-[#2D4C82]",
  check: "bg-white text-[#0F1A30] ring-1 ring-inset ring-[#0F1A30]",
  done: "bg-[#DCE5F5] text-[#1B2B4B]",
  paid: "bg-[#1B2B4B] text-white",
};
const STAGE_TONE = { "정산 대기": BADGE.wait, "청구 대조": BADGE.mid, "확인 필요": BADGE.check, "정산 확정": BADGE.done, "지급 완료": BADGE.paid };
const LINE_TONE = { "미회신": BADGE.wait, "일치": BADGE.mid, "회신 완료": BADGE.mid, "확인 필요": BADGE.check, "확정": BADGE.done };
const HERO_BG = "linear-gradient(rgba(143,176,240,.07) 1px, transparent 1px) 0 0/22px 22px, linear-gradient(90deg, rgba(143,176,240,.07) 1px, transparent 1px) 0 0/22px 22px, linear-gradient(120deg,#0B1428 0%,#1B2B4B 60%,#2D4C82 100%)"; // 용차지급관리 머리와 같음
// 표 거르기 — 상태 + 주의(마진 손실 · 우리 금액 미입력)
const ONLY = {
  "마진 손실": (l) => l.margin < 0,
  "금액 미입력": (l) => !l.pay && l.amt == null,
};

function Icon({ d, size = 16, stroke = "currentColor", w = 2.2 }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={stroke} strokeWidth={w} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>;
}
const IC = {
  down: "M12 4v11m0 0l-4-4m4 4l4-4M5 20h14",
  up: "M12 20V9m0 0l-4 4m4-4l4 4M5 4h14",
  check: "M5 12l5 5 9-10",
  won: "M4 7l3 10 3-8 2 0 3 8 3-10M3 11h18M3 14h18",
  doc: "M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6",
  link: "M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1",
  search: "M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-3.5-3.5",
  x: "M6 6l12 12M18 6L6 18",
  spark: "M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6",
  undo: "M9 14L4 9l5-5M4 9h10a6 6 0 010 12h-3",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
};

// mode — 정산관리에서만 씀(배차현황 탭 없음) · drivers = 기사관리 목록(외부 차량 추정)
// mode: "settle"(정산관리 — 확정 · 지급 · 계산서) | "dispatch"(배차현황 — 운송사 지정 · 내역 · 청구 대조 · ↩️ 정산 요청 · 요청 회수)
export default function CarrierPayDesk({ orders = [], allOrders = null, drivers = [], patchDispatch, isViewer = false, company = "", mode = "settle" }) {
  const isDispatch = mode === "dispatch";
  const co = (getTenant() || company || "").trim();
  const [ym, setYm] = React.useState(defaultYm);
  const [basis, setBasisRaw] = React.useState(() => { try { return localStorage.getItem(LS_BASIS) === "하차일" ? "하차일" : ""; } catch { return ""; } });
  const setBasis = (b) => { setBasisRaw(b); try { localStorage.setItem(LS_BASIS, b); } catch { /* 무시 */ } };
  const [pick, setPick] = React.useState(() => { try { return localStorage.getItem(LS_PICK) || ""; } catch { return ""; } });
  const choose = (n) => { setPick(n); try { localStorage.setItem(LS_PICK, n); } catch { /* 무시 */ } };
  const [q, setQ] = React.useState("");
  const [src, setSrc] = React.useState("전체");
  const [only, setOnly] = React.useState("전체");
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState(null);
  const [assignOpen, setAssignOpen] = React.useState(false);
  const [sel, setSel] = React.useState(() => new Set());
  const [editing, setEditing] = React.useState(null); // { id, v }
  const [unmatched, setUnmatched] = React.useState(null);
  const fileRef = React.useRef(null);
  const by = () => auth?.currentUser?.email || "";

  const basisOf = React.useCallback(() => basis, [basis]);
  const list = React.useMemo(() => deskCarriers(orders, ym, basisOf), [orders, ym, basisOf]);
  const totals = React.useMemo(() => deskTotals(list), [list]);
  const carrier = list.find((c) => carrierKey(c.name) === carrierKey(pick))?.name || list[0]?.name || "";
  const card = list.find((c) => c.name === carrier) || null;
  React.useEffect(() => { setSel(new Set()); setMsg(null); setUnmatched(null); setEditing(null); }, [carrier, ym, basis]);

  const rowsAll = React.useMemo(() => deskRows(orders, carrier, ym, basis), [orders, carrier, ym, basis]);
  const linesAll = React.useMemo(() => rowsAll.map((o) => lineOf(o, carrier, ym)), [rowsAll, carrier, ym]);
  const sum = React.useMemo(() => summaryOf(linesAll), [linesAll]);
  const lines = linesAll.filter((l) => (src === "전체" || sourceOf(l.order) === src) && (only === "전체" || (ONLY[only] ? ONLY[only](l) : l.state === only)));

  // 🔎 운송사 지정 후보 — 이력은 전체 오더(기간 밖 포함)로 본다
  const ownPlates = React.useMemo(() => new Set((drivers || []).map((d) => plateKey(d?.차량번호)).filter(Boolean)), [drivers]);
  const history = React.useMemo(() => plateHistory(allOrders || orders), [allOrders, orders]);
  const cands = React.useMemo(() => assignCandidates(orders, ym, { ownPlates, history, basis }), [orders, ym, ownPlates, history, basis]);
  const known = React.useMemo(() => { const m = new Map(); (allOrders || orders).forEach((o) => { const n = carrierOfOrder(o); if (n && !m.has(carrierKey(n))) m.set(carrierKey(n), n); }); return [...m.values()].sort((a, b) => a.localeCompare(b, "ko")); }, [allOrders, orders]);

  const filteredList = React.useMemo(() => { const k = carrierKey(q); return k ? list.filter((c) => carrierKey(c.name).includes(k)) : list; }, [list, q]);

  // ── ① 운송내역 엑셀 ──
  const exportXlsx = async () => {
    if (!rowsAll.length) return;
    const XLSX = await loadXLSX();
    const aoa = deskExportAoa(rowsAll, { carrier, ym });
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 11 } }];
    ws["!cols"] = [6, 11, 11, 9, 22, 26, 20, 14, 9, 13, 15, 16, 4].map((w) => ({ wch: w }));
    for (let r = 2; r < aoa.length; r++) for (const c of [9, 10]) { const a = XLSX.utils.encode_cell({ r, c }); if (ws[a] && typeof ws[a].v === "number") ws[a].z = "#,##0"; }
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `${carrier}_${ym}`.slice(0, 31));
    saveWorkbook(XLSX, wb, `${carrier}_${ym.replace("-", "")}_운송내역.xlsx`);
    setMsg({ t: `운송내역 ${rowsAll.length}건을 내려받았습니다. 화주 청구 금액은 들어가지 않고, ‘${carrier}청구운임’ 칸에 지급 예정 금액이 들어 있어요. 업체가 금액을 고쳐 보내면 [청구서 올리기]로 대조해요.` });
  };

  // 📨 운송사에 보낼 안내 문구 복사(카톡 · 메일에 붙여 넣기) — 업체용 문체
  const copyNotice = async () => {
    if (!linesAll.length) return;
    const text = carrierNotice({ carrier, ym, lines: linesAll, company: co, basis });
    try { await navigator.clipboard.writeText(text); setMsg({ t: "안내 문구를 복사했어요. 카톡이나 메일에 붙여 넣고 [운송내역 엑셀] 파일을 같이 보내면 돼요." }); }
    catch { await kpAlert(text, { title: "안내 문구(복사해서 쓰세요)" }); }
  };

  // ── ② 청구서 올리기 ──
  const onFile = async (e) => {
    const f = e.target.files?.[0]; e.target.value = "";
    if (!f || isViewer || !patchDispatch) return;
    setBusy(true); setMsg(null);
    try {
      const XLSX = await loadXLSX();
      const wb = XLSX.read(await f.arrayBuffer(), { type: "array" });
      let res = null;
      for (const name of wb.SheetNames) {
        const ws = wb.Sheets[name]; if (!ws || !ws["!ref"]) continue;
        const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null });
        const r = matchReply(aoa, rowsAll, carrier, XLSX.utils.decode_range(ws["!ref"]).s.r);
        if (!r.error && (!res || r.matched.length > res.matched.length)) res = r;
        if (!res && r.error) res = r;
      }
      if (!res || res.error) { await kpAlert(res?.error || "엑셀에서 표를 찾지 못했어요. [운송내역 엑셀]로 받은 파일에 금액만 고쳐서 받으면 가장 정확해요."); return; }
      if (!res.matched.length) { await kpAlert(`‘${res.cols.label}’ 칸은 찾았지만 ${+ym.slice(5)}월 ${carrier} 오더와 맞는 줄이 없어요.\n정산월 · 운송사를 확인해 주세요.`); return; }
      // 🛠 2026-12-04 정산 확정 · 지급 완료한 오더는 청구 금액을 덮지 않는다(확정 금액과 지급액이 달라지던 문제)
      const byId = new Map(rowsAll.map((o) => [orderIdOf(o), o]));
      const todo = res.matched.filter((m) => !replyLocked(byId.get(m.id), carrier, ym)); const locked = res.matched.length - todo.length;
      if (!todo.length) { await kpAlert(`맞춘 ${res.matched.length}건이 모두 정산 확정이나 지급 완료라 청구 금액을 등록하지 않아요.`); return; }
      const ok = await kpConfirm(`청구서: ${f.name}\n금액 칸: ‘${res.cols.label}’\n\n맞춘 줄 ${res.matched.length}건${res.unmatched.length ? ` · 못 맞춘 줄 ${res.unmatched.length}건` : ""}${res.missing.length ? ` · 청구 없음 ${res.missing.length}건` : ""}${locked ? `\n· 정산 확정 · 지급 완료 ${locked}건은 빼요(확정 금액 그대로)` : ""}\n\n업체 청구 금액을 등록할까요? (정산 확정 전까지 매입은 바뀌지 않아요)`, { okText: "등록" });
      if (!ok) return;
      const at = Date.now(); const who = by();
      await runBulkTask({ count: todo.length, label: "청구서 등록", verb: "등록", unitWord: "건", task: async (progress) => {
        let k = 0;
        for (const m of todo) { progress(k++); await patchDispatch(m.id, { 운송사회신: { ym, carrier, amt: m.amt, note: m.note, file: f.name, at, by: who }, __system: true }, byId.get(m.id)); }
      } });
      setUnmatched(res.unmatched); setOnly("전체");
      setMsg({ t: `청구 ${todo.length}건을 등록했어요.${locked ? ` (확정 · 지급 완료 ${locked}건 빼고)` : ""} 우리 금액과 다른 줄은 ‘확인 필요’로 보여요.` });
    } catch (err) { await kpAlert(`청구서를 읽지 못했어요: ${err?.message || err}`); }
    finally { setBusy(false); }
  };

  // 업체 청구 금액 바로 입력(엑셀 없이 받은 경우)
  const canEdit = (l) => !isViewer && !!patchDispatch && l.state !== "확정" && (l.order.지급상태 || "") !== "지급완료";
  const saveEdit = async (l) => {
    const ed = editing; if (!ed || ed.id !== l.id) return;
    setEditing(null);
    const amt = Number(String(ed.v).replace(/[^\d]/g, "")) || 0;
    if (l.amt != null && amt === l.amt) return;
    const r0 = l.order.운송사회신 && l.order.운송사회신.ym === ym && carrierKey(l.order.운송사회신.carrier) === carrierKey(carrier) ? l.order.운송사회신 : {};
    await patchDispatch(l.id, { 운송사회신: { ...r0, ym, carrier, amt, note: r0.note || "", edited: true, editedAt: Date.now(), editedBy: by(), at: r0.at || Date.now(), by: r0.by || by() }, __system: true }, l.order);
  };
  // 같은 금액으로 청구 받음(엑셀 없이 '우리 금액 그대로 맞다'고 회신 온 경우)
  const replyAsIs = async () => {
    const t = linesAll.filter((l) => l.amt == null && l.pay > 0 && canEdit(l));
    if (!t.length) return;
    if (!(await kpConfirm(`청구가 아직 없는 ${t.length}건을 우리 금액 그대로 청구받은 것으로 등록할까요?\n(업체가 “내역 맞습니다”라고 회신했을 때 써요)`, { okText: "등록" }))) return;
    const at = Date.now(); const who = by();
    setBusy(true);
    try {
      await runBulkTask({ count: t.length, label: "청구 등록", verb: "등록", unitWord: "건", task: async (progress) => {
        let k = 0; for (const l of t) { progress(k++); await patchDispatch(l.id, { 운송사회신: { ym, carrier, amt: l.pay, note: "", file: "금액 일치 확인", at, by: who }, __system: true }, l.order); }
      } });
      setMsg({ t: `${t.length}건을 우리 금액 그대로 청구받은 것으로 등록했어요.` });
    } finally { setBusy(false); }
  };

  // 🤝 정산 요청(배차팀 → 정산팀) · ↩️ 요청 회수 — 태진형과 같은 칸(운송사넘김 · recalled)
  const handoff = React.useMemo(() => handoffOf(rowsAll, carrier, ym), [rowsAll, carrier, ym]);
  const requestSettle = async () => {
    if (isViewer || !patchDispatch || !rowsAll.length) return;
    const warn = [sum.count - sum.replied ? `· 청구 없음 ${sum.count - sum.replied}건` : "", sum.diff ? `· 금액 상이 ${sum.diff}건` : "", sum.zero ? `· 0원 청구 ${sum.zero}건` : ""].filter(Boolean).join("\n");
    if (!(await kpConfirm(`${carrier} ${+ym.slice(5)}월 ${rowsAll.length}건을 정산 요청할까요?${warn ? `\n\n${warn}` : ""}\n\n정산팀이 정산관리 › 운송사정산에서 확정 · 지급해요. 고칠 게 생기면 [요청 회수]로 거둬들이면 돼요.`, { okText: handoff && !handoff.recalled ? "재요청" : "정산 요청" }))) return;
    const at = Date.now(); const who = by();
    setBusy(true);
    try {
      await runBulkTask({ count: rowsAll.length, label: `${carrier} 정산 요청`, verb: "요청", unitWord: "건", task: async (progress) => {
        let k = 0; for (const o of rowsAll) { progress(k++); await patchDispatch(orderIdOf(o), { 운송사넘김: { ym, carrier, at, by: who, replied: sum.replied, diff: sum.diff, count: rowsAll.length }, __system: true }, o); }
      } });
      setMsg({ t: `${carrier} ${+ym.slice(5)}월 정산을 요청했어요. 정산관리 › 운송사정산에 ‘정산 요청’으로 보여요.` });
    } finally { setBusy(false); }
  };
  const recallRequest = async () => {
    if (isViewer || !patchDispatch || !handoff || handoff.recalled) return;
    const chk = canRecall(rowsAll, carrier, ym);
    if (!chk.ok) { await kpAlert(chk.why); return; }
    if (!(await kpConfirm(`${carrier} ${+ym.slice(5)}월 정산 요청을 회수할까요?\n\n· 정산팀 할 일에서 빠져요\n· 고친 뒤 [정산 요청]을 다시 누르면 돼요`, { okText: "요청 회수" }))) return;
    const at = Date.now(); const who = by();
    const mine = rowsAll.filter((o) => { const h = o.운송사넘김; return h && h.ym === ym && carrierKey(h.carrier) === carrierKey(carrier); });
    setBusy(true);
    try {
      await runBulkTask({ count: mine.length, label: `${carrier} 요청 회수`, verb: "회수", unitWord: "건", task: async (progress) => {
        let k = 0; for (const o of mine) { progress(k++); await patchDispatch(orderIdOf(o), { 운송사넘김: { ...o.운송사넘김, recalled: true, recalledAt: at, recalledBy: who }, __system: true }, o); }
      } });
      setMsg({ t: `${carrier} ${+ym.slice(5)}월 정산 요청을 회수했어요. 고친 뒤 [정산 요청]을 다시 누르면 돼요.` });
    } finally { setBusy(false); }
  };

  // ── ③ 정산 확정 ──
  const targets = linesAll.filter((l) => l.amt > 0 && ["확인 필요", "일치", "회신 완료"].includes(l.state));
  const confirmAll = async () => {
    if (isViewer || !patchDispatch || !targets.length) return;
    const chg = targets.filter((l) => l.pay !== l.amt);
    const total = targets.reduce((a, l) => a + l.amt, 0);
    const ok = await kpConfirm(`${handoff?.recalled ? "⚠ 배차팀이 정산 요청을 회수해 수정 중이에요.\n\n" : ""}${carrier} ${+ym.slice(5)}월 ${targets.length}건 · ${won(total)}원을 정산 확정할까요?\n\n· ${chg.length}건은 매입(기사운임)이 업체 청구 금액으로 바뀌고 수수료가 다시 계산돼요\n· 확정한 금액으로 [지급 처리]를 해요${sum.count - sum.replied ? `\n· 청구가 없는 ${sum.count - sum.replied}건은 그대로 둬요` : ""}`, { okText: "정산 확정" });
    if (!ok) return;
    setBusy(true);
    let fail = 0; const at = Date.now(); const who = by();
    try {
      await runBulkTask({ count: targets.length, label: `${carrier} 정산 확정`, verb: "확정", unitWord: "건", task: async (progress) => {
        let k = 0;
        for (const l of targets) { progress(k++);
          const conf = { 운송사확정: { ym, carrier, amt: l.amt, at, by: who } };
          const patch = l.pay !== l.amt ? { 기사운임: String(l.amt), 기사운임자동: false, 수수료: String(orderProfit({ ...l.order, 기사운임: l.amt })), ...conf } : { ...conf, 기사운임자동: false, __system: true };
          const r = await patchDispatch(l.id, patch, l.order);
          if (r === false) fail += 1;
        }
      } });
      setMsg(fail ? { t: `${targets.length - fail}건 확정 · ${fail}건은 잠금(최종마감 · 지급 완료)이라 바뀌지 않았어요.`, err: true } : { t: `${targets.length}건 정산 확정했어요. 이제 [지급 처리]를 누르면 돼요.` });
    } finally { setBusy(false); }
  };

  // ── ④ 지급 처리 · 취소 ──
  const isPaid = (o) => (o.지급상태 || "") === "지급완료";
  const payable = linesAll.filter((l) => l.state === "확정" && !isPaid(l.order));
  const paidByUs = linesAll.filter((l) => isPaid(l.order) && l.order.운송사지급 && l.order.운송사지급.ym === ym && carrierKey(l.order.운송사지급.carrier) === carrierKey(carrier));
  const payCarrier = async () => {
    if (isViewer || !patchDispatch || !payable.length) return;
    const total = payable.reduce((a, l) => a + l.pay, 0);
    const vatPick = await kpChoose(`${carrier} ${payable.length}건 · ${won(total)}원을 지급 처리할까요?\n부가세를 같이 보내는지 골라 주세요.`, [
      { value: "vat", label: `부가세 포함 이체 (${won(total + Math.round(total * PAY_VAT_RATE))}원)`, sub: "운송사에게 세금계산서를 받는 경우" },
      { value: "none", label: `부가세 없이 이체 (${won(total)}원)`, sub: "" },
    ], { title: "지급 처리", okText: "다음" });
    if (vatPick == null) return;
    const date = kstToday();
    const fi = await payFundInfo(db, co, "drvpay").catch(() => null);
    if (!(await kpConfirm(`${carrier} ${+ym.slice(5)}월 ${payable.length}건을 지급 완료로 바꿔요.\n지급일 ${date} · ${fi?.def ? `출금 통장 ${fi.def.name || "기본 통장"}` : "출금 통장 미지정(장부에만 기록)"}\n수입·지출 장부에 ‘기사운임 지급’으로 기록돼요.`, { okText: "지급 완료" }))) return;
    const rate = vatPick === "vat" ? PAY_VAT_RATE : 0; const at = Date.now(); const who = by();
    setBusy(true);
    try {
      await runBulkTask({ count: payable.length, label: `${carrier} 지급`, verb: "지급 처리", unitWord: "건", task: async (progress) => {
        let k = 0;
        for (const l of payable) { progress(k++);
          const plan = payLedgerPlan(l.order, { status: "지급완료", date, vatRate: rate }, date);
          const r = await patchDispatch(l.id, { ...plan.patch, 운송사지급: { ym, carrier, date, at, by: who }, __system: true }, l.order);
          if (r === false) continue;
          plan.bumps.forEach((b) => bumpDriverPayout(db, { ...b, company: co, fundId: fi?.def?.id || "" }).catch(() => {}));
        }
      } });
      setMsg({ t: `${carrier} ${payable.length}건 · ${won(total)}원 지급 처리했어요(장부 기록).` });
    } finally { setBusy(false); }
  };
  // 확정 취소 — 확정했지만 아직 지급 안 한 건을 다시 고칠 수 있게(매입 금액은 확정한 금액 그대로 둔다)
  const confirmedOpen = linesAll.filter((l) => l.state === "확정" && !isPaid(l.order));
  const unconfirm = async () => {
    if (isViewer || !patchDispatch || !confirmedOpen.length) return;
    if (!(await kpConfirm(`${carrier} ${+ym.slice(5)}월 정산 확정 ${confirmedOpen.length}건을 취소할까요?\n청구 금액을 다시 고친 뒤 [정산 확정]을 다시 누르면 돼요. (지급 완료 건은 [지급 취소]를 먼저 해요)`, { okText: "확정 취소" }))) return;
    setBusy(true);
    try {
      await runBulkTask({ count: confirmedOpen.length, label: `${carrier} 확정 취소`, verb: "취소", unitWord: "건", task: async (progress) => {
        let k = 0; for (const l of confirmedOpen) { progress(k++); await patchDispatch(l.id, { 운송사확정: null, __system: true }, l.order); }
      } });
      setMsg({ t: `${confirmedOpen.length}건 확정을 취소했어요. 금액을 고친 뒤 다시 확정해요.` });
    } finally { setBusy(false); }
  };
  const unpayCarrier = async () => {
    if (isViewer || !patchDispatch || !paidByUs.length) return;
    if (!(await kpConfirm(`${carrier} ${+ym.slice(5)}월 지급 완료 ${paidByUs.length}건을 지급 취소할까요?\n장부의 지급 기록도 같이 지워져요.`, { okText: "지급 취소", danger: true }))) return;
    const today = kstToday();
    setBusy(true);
    try {
      await runBulkTask({ count: paidByUs.length, label: `${carrier} 지급 취소`, verb: "취소", unitWord: "건", task: async (progress) => {
        let k = 0;
        for (const l of paidByUs) { progress(k++);
          const plan = payLedgerPlan(l.order, { status: "지급중" }, today);
          const r = await patchDispatch(l.id, { ...plan.patch, 운송사지급: null, __system: true }, l.order);
          if (r === false) continue;
          plan.bumps.forEach((b) => bumpDriverPayout(db, { ...b, company: co }).catch(() => {}));
        }
      } });
      setMsg({ t: `${paidByUs.length}건 지급을 취소했어요.` });
    } finally { setBusy(false); }
  };

  // 🧾 매입 세금계산서 수취 — 그 달 그 업체 오더 전부에 같은 표시
  const bill = card?.bill || null;
  const markBill = async () => {
    if (isViewer || !patchDispatch || !rowsAll.length) return;
    if (bill) {
      if (!(await kpConfirm(`${carrier} ${+ym.slice(5)}월 세금계산서 수취 표시(${bill.date})를 지울까요?`, { okText: "지우기" }))) return;
    }
    const date = bill ? "" : await kpPrompt(`${carrier} ${+ym.slice(5)}월 매입 세금계산서를 받은 날짜를 넣어 주세요.\n(매입 합계 ${won(sum.pay)}원 · 부가세 ${won(Math.round(sum.pay * PAY_VAT_RATE))}원)`, kstToday(), { title: "세금계산서 수취", okText: "저장", placeholder: "YYYY-MM-DD" });
    if (!bill && !date) return;
    const v = bill ? null : { ym, carrier, date: String(date).slice(0, 10), amt: sum.pay, at: Date.now(), by: by() };
    setBusy(true);
    try {
      await runBulkTask({ count: rowsAll.length, label: "세금계산서 수취", verb: "저장", unitWord: "건", task: async (progress) => {
        let k = 0; for (const o of rowsAll) { progress(k++); await patchDispatch(orderIdOf(o), { 운송사계산서: v, __system: true }, o); }
      } });
      setMsg({ t: v ? `세금계산서 수취(${v.date})를 표시했어요.` : "세금계산서 수취 표시를 지웠어요." });
    } finally { setBusy(false); }
  };

  // 선택한 오더 — 운송사 해제 · 다른 운송사로 옮기기(일반 배차만)
  const selLines = linesAll.filter((l) => sel.has(l.id));
  const movable = selLines.filter((l) => !isRouteOrder(l.order) && l.state !== "확정" && !isPaid(l.order));
  const moveSel = async () => {
    if (!movable.length) return;
    const to = await kpPrompt(`선택한 일반 배차 ${movable.length}건의 운송사를 바꿔요.\n새 운송사 이름을 넣고, 비우면 운송사 지정을 해제해요.${selLines.length > movable.length ? `\n(고정노선 · 확정 · 지급 완료 ${selLines.length - movable.length}건은 빼요)` : ""}`, "", { title: "운송사 바꾸기", okText: "저장", placeholder: "운송사 이름(비우면 해제)" });
    if (to == null) return;
    setBusy(true);
    try {
      await runBulkTask({ count: movable.length, label: "운송사 변경", verb: "저장", unitWord: "건", task: async (progress) => {
        let k = 0; for (const l of movable) { progress(k++); const p = assignPatch(l.order, to); if (p) await patchDispatch(l.id, p, l.order); }
      } });
      setSel(new Set());
      setMsg({ t: cleanCarrierName(to) ? `${movable.length}건을 ${cleanCarrierName(to)}(으)로 옮겼어요.` : `${movable.length}건의 운송사 지정을 해제했어요. 다시 용차지급관리(기사별 지급)로 돌아가요.` });
    } finally { setBusy(false); }
  };

  const stageIdx = card ? STAGES.indexOf(card.stage) : -1;
  const th = "px-2.5 py-2.5 text-[11.5px] font-black text-[#5B6B85] whitespace-nowrap border-b border-[#E3E8F0] bg-[#F7F9FC] sticky top-0 z-[1] text-center";
  const td = "px-2.5 py-2.5 text-[13px] border-b border-[#EEF1F6] whitespace-nowrap";

  return (
    <div className="p-4 space-y-3" data-kp="carrier-desk">
      {/* ── 머리(네이비 히어로 · 용차지급관리와 같은 모양) ── */}
      <div className="relative overflow-hidden rounded-[22px] px-6 py-5 text-white flex items-center justify-between gap-4 flex-wrap" style={{ background: HERO_BG }} data-kp="carrier-desk-hero">
        <div className="min-w-[240px]">
          <div className="text-[10.5px] font-extrabold tracking-[0.26em] text-[#8FB0F0]" style={NUM}>SETTLEMENT · CARRIER</div>
          <h2 className="text-[22px] font-black">운송사정산</h2>
          <p className="text-[12.5px] text-white/60">{isDispatch ? "다른 운송사에 맡긴 오더의 운송사 지정 · 내역 발송 · 청구 대조 · 정산 요청 (확정 · 지급은 정산관리)" : "다른 운송사에 맡긴 오더의 청구 대조 · 정산 확정 · 지급"}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-white/10 border border-white/20 p-0.5 h-10 items-center" role="group" aria-label="정산월 기준" data-kp="carrier-desk-basis">
            {[["", "상차일"], ["하차일", "하차일"]].map(([v, l]) => (
              <button key={l} type="button" onClick={() => setBasis(v)} aria-pressed={basis === v} title={v ? "도착한 날(하차일) 달로 묶어요" : "청구월(마감월 → 상차일) 달로 묶어요"}
                className={`h-8 px-3 rounded-lg text-[12.5px] font-black ${basis === v ? "bg-white text-[#0F1A30]" : "text-white/70 hover:text-white"}`}>{l} 기준</button>
            ))}
          </div>
          <MonthPicker value={ym} onChange={setYm} />
        </div>
      </div>

      {/* ── 이 달 전체(KPI) — 마지막 칸(마진)만 네이비 ── */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3" data-kp="carrier-desk-kpi">
        {[
          { en: "CARRIERS", label: "맡긴 운송사", val: `${totals.carriers}곳`, sub: totals.open ? `진행 중 ${totals.open}곳` : totals.carriers ? "모두 지급 완료" : "이 달 없음" },
          { en: "ORDERS", label: "맡긴 오더", val: `${totals.count}건`, sub: totals.check ? `확인 필요 ${totals.check}건` : "확인 필요 없음" },
          { en: "BILLED", label: "화주 청구(매출)", val: `${won(totals.sale)}원` },
          { en: "CARRIER PAY", label: "운송사 지급(매입)", val: `${won(totals.pay)}원` },
          { en: "UNPAID", label: "미지급", val: `${won(totals.unpaid)}원`, sub: totals.unpaidN ? `${totals.unpaidN}건` : "없음" },
          { en: "MARGIN", label: `마진 · ${pct(totals.margin, totals.sale)}`, val: `${won(totals.margin)}원`, hot: true, sign: true },
        ].map(({ en, label, val, sub, hot, sign }) => (
          <div key={en} className={`rounded-2xl p-4 border min-w-0 ${hot ? "bg-[#0F1A30] border-[#0F1A30]" : "bg-white border-[#E3E8F0]"}`}>
            <div className={`text-[9.5px] font-extrabold tracking-[0.22em] ${hot ? "text-[#8FB0F0]" : "text-[#9AA9C3]"}`} style={NUM}>{en}</div>
            <div className={`text-[11.5px] font-bold ${hot ? "text-white/70" : "text-[#5B6B85]"}`}>{label}</div>
            <div className={`text-[16px] font-black truncate ${sign ? (totals.margin < 0 ? "text-[#8FB0F0]" : "text-[#FF8A80]") : hot ? "text-white" : "text-[#0F1A30]"}`} style={NUM}>{val}</div>
            {sub && <div className={`text-[11px] font-semibold truncate ${hot ? "text-white/50" : "text-[#9AA9C3]"}`}>{sub}</div>}
          </div>
        ))}
      </div>

      {msg && (
        <div className={`rounded-2xl px-4 py-2.5 text-[13px] font-bold flex items-start gap-2 ${msg.err ? "bg-white text-[#D92D20] border border-[#E3E8F0]" : "bg-[#EEF3FC] text-[#1B2B4B]"}`} data-kp="carrier-desk-msg">
          <span className="flex-1">{msg.t}</span>
          <button type="button" onClick={() => setMsg(null)} className="opacity-60 hover:opacity-100" aria-label="닫기"><Icon d={IC.x} size={14} /></button>
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-[300px_minmax(0,1fr)] items-start">
        {/* ── 왼쪽: 운송사 목록 ── */}
        <aside className="rounded-[20px] bg-white border border-[#E3E8F0] p-2.5 lg:sticky lg:top-2" data-kp="carrier-desk-list">
          <div className="relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9AA9C3]"><Icon d={IC.search} size={15} /></span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="운송사 찾기" className="w-full h-10 pl-9 pr-3 rounded-xl bg-[#F4F6FA] border border-transparent text-[13.5px] font-bold outline-none focus:bg-white focus:border-[#2D4C82]" />
          </div>
          <div className="mt-2 space-y-1.5 max-h-[62vh] overflow-auto pr-0.5">
            {filteredList.map((c) => {
              const on = c.name === carrier;
              return (
                <button key={c.name} type="button" onClick={() => choose(c.name)} aria-pressed={on} data-kp="carrier-desk-card"
                  className={`w-full text-left rounded-2xl px-3.5 py-3 border transition ${on ? "bg-[#0F1A30] border-[#0F1A30] text-white shadow-[0_10px_24px_rgba(15,26,48,.22)]" : "bg-white border-[#EEF1F6] hover:border-[#C9D3E3]"}`}>
                  <div className="flex items-center gap-2">
                    <span className="text-[14.5px] font-black truncate flex-1">{c.name}</span>
                    <span className={`text-[10.5px] font-black rounded-md px-1.5 h-5 inline-flex items-center ${on ? "bg-white/15 text-white" : STAGE_TONE[c.stage] || ""}`}>{c.stage}</span>
                  </div>
                  <div className="mt-1.5 flex items-end gap-2">
                    <div className="flex-1 min-w-0">
                      <div className={`text-[11px] font-bold ${on ? "text-white/55" : "text-[#9AA9C3]"}`}>오더 {c.count}건{c.route && c.general ? ` · 일반 ${c.general} · 고정 ${c.route}` : c.route ? " · 고정노선" : " · 일반 배차"}</div>
                      <div className="text-[16px] font-black truncate" style={NUM}>{won(c.pay)}<span className={`ml-0.5 text-[11px] ${on ? "text-white/50" : "text-[#9AA9C3]"}`}>원</span></div>
                    </div>
                    <div className={`text-[11px] font-black text-right ${on ? "text-white/70" : c.margin < 0 ? "text-[#1D4ED8]" : "text-[#D92D20]"}`} style={NUM}>마진<br />{won(c.margin)}</div>
                  </div>
                  {c.handoff && c.stage !== "지급 완료" && <div className={`mt-1 text-[11px] font-black ${on ? "text-[#8FB0F0]" : "text-[#4B6CB7]"}`}>{c.handoff.recalled ? "요청 회수 · 수정 중" : "정산 요청됨"}</div>}
                  {c.noPay > 0 && <div className={`mt-1 text-[11px] font-black ${on ? "text-white/80" : "text-[#1B2B4B]"}`}>우리 금액 미입력 {c.noPay}건</div>}
                  {/* 진행 막대 — 청구 · 확정 · 지급 */}
                  <div className={`mt-2 h-1.5 rounded-full overflow-hidden flex ${on ? "bg-white/10" : "bg-[#EEF1F6]"}`} title={`청구 ${c.replied} · 확정 ${c.done} · 지급 ${c.paid} / ${c.count}건`}>
                    <span style={{ width: `${(c.paid / c.count) * 100}%` }} className={on ? "bg-white" : "bg-[#1B2B4B]"} />
                    <span style={{ width: `${(Math.max(0, c.done - c.paid) / c.count) * 100}%` }} className={on ? "bg-white/60" : "bg-[#4B6CB7]"} />
                    <span style={{ width: `${(Math.max(0, c.replied - c.done) / c.count) * 100}%` }} className={on ? "bg-white/30" : "bg-[#A9BCE0]"} />
                  </div>
                </button>
              );
            })}
            {!list.length && (
              <div className="rounded-2xl bg-[#F7F9FC] px-4 py-6 text-center">
                <div className="text-[13.5px] font-black text-[#0F1A30]">{+ym.slice(5)}월에 맡긴 오더가 없어요</div>
                <div className="mt-1 text-[12px] text-[#7A89A3] leading-relaxed">다른 운송사가 차를 넣은 오더를 아래 [운송사 지정]에서 고르면 여기에 모여요.</div>
              </div>
            )}
          </div>
          {/* 운송사 지정 — 일반 배차 오더 */}
          <button type="button" onClick={() => setAssignOpen(true)} disabled={isViewer} data-kp="carrier-desk-assign-open"
            className="mt-2.5 w-full rounded-2xl px-3.5 py-3 text-left border border-dashed border-[#9BB1DA] bg-[#F5F8FD] hover:bg-[#EEF3FC] disabled:opacity-50">
            <div className="flex items-center gap-2 text-[#2D4C82]">
              <Icon d={IC.link} size={16} />
              <span className="text-[13.5px] font-black flex-1">운송사 지정</span>
              {cands.length > 0 && <span className="text-[11px] font-black text-white bg-[#1B2B4B] rounded-full px-2 h-5 inline-flex items-center">{cands.length}</span>}
            </div>
            <div className="mt-1 text-[11.5px] font-semibold text-[#5B6B85] leading-snug">
              {cands.filter((c) => c.suggest).length ? `이전 기록으로 운송사를 찾은 오더 ${cands.filter((c) => c.suggest).length}건이 있어요` : "다른 운송사가 차를 넣은 일반 배차 오더를 골라 운송사를 붙여요"}
            </div>
          </button>
        </aside>

        {/* ── 오른쪽: 운송사 상세 ── */}
        <section className="min-w-0 space-y-3">
          {card ? (
            <>
              <div className="rounded-[20px] bg-white border border-[#E3E8F0] px-4 py-3.5" data-kp="carrier-desk-head">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="mr-auto min-w-0">
                    <div className="text-[11px] font-extrabold tracking-[0.2em] text-[#4B6CB7]">{+ym.slice(5)}월 · {basis === "하차일" ? "하차일" : "상차일"} 기준</div>
                    <div className="text-[19px] font-black text-[#0F1A30] truncate">{carrier}</div>
                  </div>
                  {isDispatch ? null : bill
                    ? <span className="h-8 px-3 rounded-full bg-[#1B2B4B] text-white text-[12px] font-black inline-flex items-center gap-1"><Icon d={IC.check} size={13} />계산서 수취 {md(bill.date)}</span>
                    : <span className="h-8 px-3 rounded-full bg-[#F3F6FA] text-[#7A8AA6] text-[12px] font-black inline-flex items-center">계산서 미수취</span>}
                </div>
                {/* 진행 단계 */}
                <ol className="mt-3 grid grid-cols-5 gap-1.5" data-kp="carrier-desk-steps">
                  {STAGES.map((s, i) => (
                    <li key={s} className={`rounded-xl px-2 py-2 text-center ${i < stageIdx ? "bg-[#EEF3FC] text-[#2D4C82]" : i === stageIdx ? "bg-[#0F1A30] text-white" : "bg-[#F7F9FC] text-[#9AA9C3]"}`}>
                      <div className="text-[10px] font-extrabold opacity-70">STEP {i + 1}</div>
                      <div className="text-[12.5px] font-black truncate">{s}</div>
                    </li>
                  ))}
                </ol>
              </div>

              {/* 할 일 */}
              <div className="rounded-[20px] bg-white border border-[#E3E8F0] p-2.5 flex flex-wrap items-center gap-2" data-kp="carrier-desk-actions">
                <Act n="1" icon={IC.down} label="운송내역 엑셀" sub="업체에 보내기" onClick={exportXlsx} disabled={!rowsAll.length} />
                <Act icon={IC.copy} label="안내 문구 복사" sub="카톡 · 메일용" onClick={copyNotice} disabled={!rowsAll.length} />
                <Act n="2" icon={IC.up} label="청구서 올리기" sub="금액 대조" onClick={() => fileRef.current?.click()} disabled={isViewer || busy || !rowsAll.length} />
                <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={onFile} />
                {isDispatch ? (
                  <Act n="3" icon={IC.check} label={handoff && !handoff.recalled ? "정산 재요청" : "정산 요청"} sub={handoff && !handoff.recalled ? "고친 내용으로 다시" : "정산팀에 넘기기"} onClick={requestSettle} disabled={isViewer || busy || !rowsAll.length} primary={!handoff || !!handoff.recalled} />
                ) : (<>
                <Act n="3" icon={IC.check} label="정산 확정" sub={targets.length ? `${targets.length}건 · ${won(targets.reduce((a, l) => a + l.amt, 0))}` : "청구 등록 후"} onClick={confirmAll} disabled={isViewer || busy || !targets.length} primary={targets.length > 0} />
                <Act n="4" icon={IC.won} label="지급 처리" sub={payable.length ? `${payable.length}건 · ${won(payable.reduce((a, l) => a + l.pay, 0))}` : "확정 후"} onClick={payCarrier} disabled={isViewer || busy || !payable.length} primary={!targets.length && payable.length > 0} />
                <Act icon={IC.doc} label={bill ? "계산서 표시 지우기" : "계산서 수취"} sub={bill ? md(bill.date) : "매입 세금계산서"} onClick={markBill} disabled={isViewer || busy || !rowsAll.length} />
                </>)}
                <div className="ml-auto flex flex-wrap gap-1.5">
                  {linesAll.some((l) => l.amt == null && l.pay > 0) && <button type="button" onClick={replyAsIs} disabled={isViewer || busy} className="h-9 px-3 rounded-xl text-[12.5px] font-black text-[#2D4C82] bg-[#EEF3FC] hover:bg-[#E1EAF8] disabled:opacity-40" title="업체가 내역이 맞다고 회신했을 때">금액 그대로 청구받음</button>}
                  {isDispatch && handoff && !handoff.recalled && <button type="button" onClick={recallRequest} disabled={isViewer || busy} data-kp="carrier-desk-recall" className="h-9 px-3 rounded-xl text-[12.5px] font-black text-[#1B2B4B] bg-white ring-1 ring-inset ring-[#1B2B4B] hover:bg-[#F3F6FA] disabled:opacity-40 inline-flex items-center gap-1"><Icon d={IC.undo} size={13} />요청 회수</button>}
                  {!isDispatch && confirmedOpen.length > 0 && <button type="button" onClick={unconfirm} disabled={isViewer || busy} className="h-9 px-3 rounded-xl text-[12.5px] font-black text-[#5B6B85] bg-[#F4F6FA] hover:bg-[#EAEEF5] disabled:opacity-40 inline-flex items-center gap-1"><Icon d={IC.undo} size={13} />확정 취소</button>}
                  {!isDispatch && paidByUs.length > 0 && <button type="button" onClick={unpayCarrier} disabled={isViewer || busy} className="h-9 px-3 rounded-xl text-[12.5px] font-black text-[#5B6B85] bg-[#F4F6FA] hover:bg-[#EAEEF5] disabled:opacity-40 inline-flex items-center gap-1"><Icon d={IC.undo} size={13} />지급 취소</button>}
                </div>
              </div>

              {handoff && (
                <div className={`rounded-2xl px-4 py-2.5 flex flex-wrap items-center gap-2 text-[13px] font-bold ${isDispatch ? "bg-[#EEF3FC] text-[#1B2B4B]" : "bg-[#0F1A30] text-white"}`} data-kp="carrier-desk-handoff">
                  <span className={`inline-flex items-center h-6 px-2 rounded-md text-[11.5px] font-black ${handoff.recalled ? (isDispatch ? BADGE.check : "bg-white text-[#0F1A30]") : isDispatch ? "bg-white text-[#2D4C82]" : "bg-white/15 text-white"}`}>{handoff.recalled ? "요청 회수 · 수정 중" : "정산 요청"}</span>
                  <span style={NUM}>{new Date(handoff.recalled ? handoff.recalledAt : handoff.at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })}</span>
                  <span className={isDispatch ? "text-[#5B6B85]" : "text-white/60"}>{handoff.recalled ? handoff.recalledBy : handoff.by}</span>
                  {!handoff.recalled && <span>· 청구 {handoff.replied ?? "-"}/{handoff.count ?? rowsAll.length}건 · 금액 상이 {handoff.diff ?? 0}건</span>}
                  {!handoff.recalled && handoff.changedAfter > 0 && <span className={isDispatch ? "text-[#2D4C82]" : "text-[#8FB0F0]"}>· 요청 후 금액 변경 {handoff.changedAfter}건</span>}
                  <span className={`ml-auto ${isDispatch ? "text-[#5B6B85]" : "text-white/70"}`}>{isDispatch ? (handoff.recalled ? "고친 뒤 [정산 요청]을 다시 누르면 돼요" : "고칠 게 생기면 [요청 회수]를 눌러요") : (handoff.recalled ? "배차팀이 수정 중이에요. 재요청 후 [정산 확정]을 진행해요" : "검토 후 [정산 확정]을 진행해요")}</span>
                </div>
              )}

              {/* 이 업체 숫자 */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2" data-kp="carrier-desk-sum">
                {[["오더", `${sum.count}건`, `청구 ${sum.replied}/${sum.count}건`], ["화주 청구", won(sum.sale), "매출"], ["운송사 지급", won(sum.pay), sum.replied ? "업체 청구 반영" : "우리 금액"], ["마진", won(sum.margin), `매출 대비 ${pct(sum.margin, sum.sale)}`], ["확인 필요", `${sum.check}건`, `금액 다름 ${sum.diff} · 0원 청구 ${sum.zero}`]].map(([k, v, s], i) => (
                  <div key={k} className={`rounded-2xl px-3.5 py-3 border min-w-0 ${i === 4 && sum.check ? "bg-[#0F1A30] border-[#0F1A30]" : "bg-white border-[#E3E8F0]"}`}>
                    <div className={`text-[11.5px] font-bold ${i === 4 && sum.check ? "text-white/70" : "text-[#7A879C]"}`}>{k}</div>
                    <div className={`text-[17px] font-black truncate ${i === 3 ? (sum.margin < 0 ? "text-[#1D4ED8]" : "text-[#D92D20]") : i === 4 && sum.check ? "text-white" : "text-[#0F1A30]"}`} style={NUM}>{v}</div>
                    <div className={`text-[11px] font-semibold truncate ${i === 4 && sum.check ? "text-white/50" : "text-[#9AA9C3]"}`}>{s}</div>
                  </div>
                ))}
              </div>

              {unmatched && unmatched.length > 0 && (
                <div className="rounded-2xl bg-[#F8FAFD] border border-[#DCE3EE] px-4 py-3 text-[12.5px] text-[#1B2B4B]" data-kp="carrier-desk-unmatched">
                  <div className="font-black">청구서에서 맞추지 못한 줄 {unmatched.length}건 — 우리 오더에 없거나 날짜 · 하차지가 달라요</div>
                  <div className="mt-1 space-y-0.5 max-h-28 overflow-auto font-semibold">{unmatched.slice(0, 30).map((u) => <div key={u.row}>{u.row}행 · {u.load || "날짜 없음"} · {u.place || "-"} · {u.plate || "-"} · {won(u.amt)}원</div>)}</div>
                </div>
              )}

              {/* 표 */}
              <div className="rounded-[20px] bg-white border border-[#E3E8F0] overflow-hidden" data-kp="carrier-desk-table">
                <div className="px-3 py-2.5 flex flex-wrap items-center gap-2 border-b border-[#EEF1F6]">
                  <Seg value={src} onChange={setSrc} items={[["전체", linesAll.length], ["일반배차", linesAll.filter((l) => !isRouteOrder(l.order)).length], ["고정노선", linesAll.filter((l) => isRouteOrder(l.order)).length]]} />
                  <Seg value={only} onChange={setOnly} items={[["전체", linesAll.length], ["미회신", linesAll.filter((l) => l.state === "미회신").length], ["확인 필요", sum.check], ["일치", linesAll.filter((l) => l.state === "일치").length], ["확정", sum.done], ["마진 손실", linesAll.filter(ONLY["마진 손실"]).length], ["금액 미입력", linesAll.filter(ONLY["금액 미입력"]).length]].filter(([k, n]) => n > 0 || !ONLY[k] || only === k)} />
                  {sel.size > 0 && (
                    <div className="ml-auto flex items-center gap-1.5">
                      <span className="text-[12px] font-black text-[#2D4C82]">{sel.size}건 선택</span>
                      <button type="button" onClick={moveSel} disabled={isViewer || busy || !movable.length} className="h-8 px-3 rounded-lg bg-[#0F1A30] text-white text-[12px] font-black disabled:opacity-40">운송사 바꾸기 · 해제</button>
                      <button type="button" onClick={() => setSel(new Set())} className="h-8 px-2.5 rounded-lg text-[12px] font-black text-[#5B6B85] hover:bg-[#F1F4F9]">선택 해제</button>
                    </div>
                  )}
                </div>
                <div className="overflow-auto max-h-[62vh]">
                  <table className="w-full border-separate border-spacing-0">
                    <thead><tr>
                      <th className={th}><input type="checkbox" aria-label="전체 선택" checked={lines.length > 0 && lines.every((l) => sel.has(l.id))} onChange={(e) => setSel(e.target.checked ? new Set(lines.map((l) => l.id)) : new Set())} /></th>
                      {["상차일", "하차일", "구분", "거래처(화주)", "구간", "차량 · 기사", "화주 청구", "우리 금액", "운송사 청구", "마진", "상태"].map((h) => <th key={h} className={th}>{h}</th>)}
                    </tr></thead>
                    <tbody>
                      {lines.map((l) => {
                        const o = l.order; const gap = l.gap;
                        return (
                          <tr key={l.id} className={sel.has(l.id) ? "bg-[#F5F8FD]" : "hover:bg-[#FAFBFD]"}>
                            <td className={`${td} text-center`}><input type="checkbox" aria-label="선택" checked={sel.has(l.id)} onChange={(e) => setSel((s) => { const n = new Set(s); if (e.target.checked) n.add(l.id); else n.delete(l.id); return n; })} /></td>
                            <td className={`${td} text-center`} style={NUM}>{md(o.상차일)}</td>
                            <td className={`${td} text-center`} style={NUM}>{md(o.하차일 || o.입고일)}</td>
                            <td className={`${td} text-center`}><span className={`text-[10.5px] font-black rounded px-1.5 py-0.5 ${isRouteOrder(o) ? BADGE.mid : BADGE.wait}`}>{isRouteOrder(o) ? "고정" : "일반"}</span></td>
                            <td className={`${td} max-w-[150px] truncate font-bold text-[#3A4A66]`} title={o.거래처명 || ""}>{o.거래처명 || "-"}</td>
                            <td className={`${td} max-w-[240px] truncate`} title={`${o.상차지명 || ""} → ${o.하차지명 || ""}`}><span className="text-[#5B6B85]">{o.상차지명 || "-"}</span><span className="mx-1 text-[#9AA9C3]">→</span><b className="text-[#0F1A30]">{o.하차지명 || "-"}</b></td>
                            <td className={`${td} text-[12.5px]`}>{o.차량번호 || "-"}{o.이름 ? <span className="ml-1 text-[#7A89A3]">{o.이름}</span> : null}</td>
                            <td className={`${td} text-right text-[#5B6B85]`} style={NUM}>{won(l.sale)}</td>
                            <td className={`${td} text-right ${l.pay ? "text-[#3A4A66]" : "text-[#D92D20] font-black"}`} style={NUM} title={l.pay ? "" : "우리 금액(기사운임)이 비어 있어요"}>{l.pay ? won(l.pay) : "미입력"}</td>
                            <td className={`${td} text-right`} style={NUM}>
                              {editing?.id === l.id ? (
                                <input autoFocus value={editing.v} onChange={(e) => setEditing({ id: l.id, v: e.target.value.replace(/[^\d]/g, "") })} onBlur={() => saveEdit(l)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); else if (e.key === "Escape") setEditing(null); }}
                                  className="w-[110px] h-8 px-2 rounded-lg border border-[#2D4C82] text-right text-[13px] font-black outline-none" inputMode="numeric" />
                              ) : (
                                <button type="button" disabled={!canEdit(l)} onClick={() => setEditing({ id: l.id, v: String(l.amt ?? l.pay ?? "") })} title={canEdit(l) ? "눌러서 업체 청구 금액 입력" : ""}
                                  className={`min-w-[96px] h-8 px-2 rounded-lg text-right font-black ${l.amt == null ? "text-[#C3CCDB]" : gap ? "text-[#0F1A30] ring-1 ring-inset ring-[#0F1A30]" : "text-[#0F1A30]"} ${canEdit(l) ? "hover:ring-1 hover:ring-[#9BB1DA]" : ""}`}>
                                  {l.amt == null ? "입력" : won(l.amt)}{gap ? <span className={`block text-[10.5px] font-black ${gap > 0 ? "text-[#D92D20]" : "text-[#1D4ED8]"}`}>{gap > 0 ? "+" : ""}{won(gap)}</span> : null}
                                </button>
                              )}
                            </td>
                            <td className={`${td} text-right font-black ${!l.eff ? "text-[#C3CCDB]" : l.margin < 0 ? "text-[#1D4ED8]" : "text-[#D92D20]"}`} style={NUM} title={l.eff ? "" : "우리 금액이 없어 마진을 계산하지 않아요"}>{l.eff ? won(l.margin) : "—"}</td>
                            <td className={`${td} text-center`}>
                              <span className={`text-[11px] font-black rounded-md px-2 py-1 ${(o.지급상태 || "") === "지급완료" ? BADGE.paid : LINE_TONE[l.state] || ""}`}>{(o.지급상태 || "") === "지급완료" ? "지급 완료" : l.reason || l.state}</span>
                            </td>
                          </tr>
                        );
                      })}
                      {!lines.length && <tr><td colSpan={12} className="py-12 text-center text-[13px] text-[#9AA9C3]">고른 조건에 맞는 오더가 없어요</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
            <div className="rounded-[20px] bg-white border border-[#E3E8F0] px-6 py-16 text-center" data-kp="carrier-desk-empty">
              <div className="mx-auto w-12 h-12 rounded-2xl bg-[#EEF3FC] text-[#2D4C82] grid place-items-center"><Icon d={IC.link} size={22} /></div>
              <div className="mt-3 text-[16px] font-black text-[#0F1A30]">{+ym.slice(5)}월에 다른 운송사에 맡긴 오더가 없어요</div>
              <div className="mt-1.5 text-[13px] text-[#7A89A3] leading-relaxed">화주에게 받은 오더를 다른 운송사가 배차했다면 [운송사 지정]에서 그 오더를 골라 운송사를 붙여요.<br />고정노선은 구글시트 ‘운송업체’ 칸이 있으면 자동으로 들어와요.</div>
              <button type="button" onClick={() => setAssignOpen(true)} disabled={isViewer} className="mt-4 h-10 px-4 rounded-xl bg-[#0F1A30] text-white text-[13.5px] font-black disabled:opacity-40">운송사 지정{cands.length ? ` (${cands.length}건)` : ""}</button>
            </div>
          )}
        </section>
      </div>

      {assignOpen && <AssignPanel cands={cands} known={known} ym={ym} isViewer={isViewer} patchDispatch={patchDispatch} onClose={() => setAssignOpen(false)} onDone={(n, name) => { setAssignOpen(false); if (name) choose(name); setMsg({ t: `${n}건에 운송사를 지정했어요. 이 오더들은 운송사정산에서 한 번에 지급하고, 용차지급관리(기사별 지급)에서는 빠져요.` }); }} />}
    </div>
  );
}

function Act({ n, icon, label, sub, onClick, disabled, primary = false }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={`h-[52px] pl-2.5 pr-3.5 rounded-2xl inline-flex items-center gap-2.5 text-left disabled:opacity-40 disabled:cursor-not-allowed ${primary ? "bg-[#0F1A30] text-white shadow-[0_8px_20px_rgba(15,26,48,.2)]" : "bg-[#F4F6FA] text-[#0F1A30] hover:bg-[#EAEEF5]"}`}>
      <span className={`w-8 h-8 rounded-xl grid place-items-center ${primary ? "bg-white/15" : "bg-white"}`}><Icon d={icon} size={15} /></span>
      <span className="leading-tight">
        <span className="block text-[13px] font-black">{n ? <span className={`mr-1 ${primary ? "text-white/50" : "text-[#9AA9C3]"}`}>{n}</span> : null}{label}</span>
        <span className={`block text-[11px] font-bold ${primary ? "text-white/60" : "text-[#7A89A3]"}`} style={NUM}>{sub}</span>
      </span>
    </button>
  );
}

function Seg({ value, onChange, items }) {
  return (
    <div className="inline-flex rounded-xl bg-[#F4F6FA] p-0.5">
      {items.map(([k, n]) => (
        <button key={k} type="button" onClick={() => onChange(k)} aria-pressed={value === k}
          className={`h-8 px-2.5 rounded-lg text-[12px] font-black ${value === k ? "bg-white text-[#0F1A30] shadow-sm" : "text-[#7A89A3] hover:text-[#0F1A30]"}`}>
          {k}<span className={`ml-1 ${value === k ? "text-[#4B6CB7]" : "text-[#AAB6CA]"}`} style={NUM}>{n}</span>
        </button>
      ))}
    </div>
  );
}

// ── 운송사 지정 패널 — 운송사 없는 일반 배차 오더 · 이전 기록 추천 · 외부 차량 표시 ──
function AssignPanel({ cands, known, ym, isViewer, patchDispatch, onClose, onDone }) {
  const [view, setView] = React.useState(cands.some((c) => c.suggest) ? "추천" : "전체");
  const [q, setQ] = React.useState("");
  const [name, setName] = React.useState("");
  const [sel, setSel] = React.useState(() => new Set());
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => { const k = (e) => { if (e.key === "Escape") onClose(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose]);
  const shown = cands.filter((c) => (view === "전체" || (view === "추천" ? !!c.suggest : c.external)) && (!q || [c.order.거래처명, c.order.상차지명, c.order.하차지명, c.plate, c.order.이름].join(" ").toLowerCase().includes(q.toLowerCase())));
  const nSug = cands.filter((c) => c.suggest).length; const nExt = cands.filter((c) => c.external).length;
  // 같은 차량 — 고른 오더와 차량번호가 같은데 아직 안 고른 오더(같은 운송사 차일 가능성이 높다)
  const selPlates = new Set(cands.filter((c) => sel.has(c.id)).map((c) => plateKey(c.plate)));
  const samePlate = cands.filter((c) => !sel.has(c.id) && selPlates.has(plateKey(c.plate)));
  const toggle = (id, on) => setSel((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });
  const run = async (pairs, label) => {
    if (!pairs.length || isViewer || !patchDispatch) return;
    setBusy(true);
    try {
      await runBulkTask({ count: pairs.length, label, verb: "저장", unitWord: "건", task: async (progress) => {
        let k = 0; for (const [c, to] of pairs) { progress(k++); const p = assignPatch(c.order, to); if (p) await patchDispatch(c.id, p, c.order); }
      } });
      onDone(pairs.length, pairs.length && pairs.every(([, to]) => to === pairs[0][1]) ? cleanCarrierName(pairs[0][1]) : "");
    } finally { setBusy(false); }
  };
  const applySel = async () => {
    const nm = cleanCarrierName(name);
    if (!nm) { await kpAlert("운송사 이름을 넣어 주세요."); return; }
    const pick = cands.filter((c) => sel.has(c.id));
    if (!(await kpConfirm(`${pick.length}건을 ${nm}에 맡긴 오더로 지정할까요?\n지정한 오더는 운송사정산에서 한 번에 지급하고, 용차지급관리(기사별 지급)에서는 빠져요.`, { okText: "지정" }))) return;
    run(pick.map((c) => [c, nm]), `${nm} 지정`);
  };
  const applySuggest = async () => {
    const pick = shown.filter((c) => c.suggest);
    if (!pick.length) return;
    const by = pick.reduce((m, c) => m.set(c.suggest, (m.get(c.suggest) || 0) + 1), new Map());
    if (!(await kpConfirm(`이전 기록대로 ${pick.length}건에 운송사를 붙일까요?\n\n${[...by].map(([n, k]) => `· ${n} ${k}건`).join("\n")}`, { okText: "추천대로 지정" }))) return;
    run(pick.map((c) => [c, c.suggest]), "추천대로 지정");
  };
  return createPortal(
    <div className="fixed inset-0 z-[9000] flex justify-end bg-[#0B1426]/45" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} data-kp="carrier-assign">
      <div className="h-full w-full max-w-[760px] bg-[#F4F6FA] shadow-[-20px_0_60px_rgba(11,20,38,.25)] flex flex-col" role="dialog" aria-label="운송사 지정">
        <div className="px-5 py-4 text-white" style={{ background: HERO_BG }}>
          <div className="flex items-start gap-3">
            <div className="flex-1">
              <div className="text-[10.5px] font-extrabold tracking-[0.26em] text-[#8FB0F0]" style={NUM}>ASSIGN · CARRIER</div>
              <div className="text-[18px] font-black">운송사 지정 · {+ym.slice(5)}월</div>
              <div className="text-[12px] text-white/60 mt-0.5">다른 운송사가 차를 넣은 일반 배차 오더를 골라 그 운송사를 붙여요. 고정노선은 구글시트 ‘운송업체’ 칸을 따라요.</div>
            </div>
            <button type="button" onClick={onClose} className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 grid place-items-center" aria-label="닫기"><Icon d={IC.x} size={16} /></button>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {[["추천", nSug, "이전에 같은 차를 맡긴 운송사가 있어요"], ["외부 차량", nExt, "기사관리에 없는 차량이에요"], ["전체", cands.length, "운송사가 없는 배차 완료 오더"]].map(([k, n, t]) => (
              <button key={k} type="button" onClick={() => setView(k)} aria-pressed={view === k} title={t}
                className={`h-8 px-3 rounded-full text-[12px] font-black ${view === k ? "bg-white text-[#0F1A30]" : "bg-white/10 text-white/75 hover:text-white"}`}>{k} <span style={NUM}>{n}</span></button>
            ))}
          </div>
        </div>

        <div className="px-4 py-3 flex flex-wrap items-center gap-2 bg-white border-b border-[#E3E8F0]">
          <div className="relative flex-1 min-w-[180px]">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[#9AA9C3]"><Icon d={IC.search} size={14} /></span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="거래처 · 하차지 · 차량번호 찾기" className="w-full h-9 pl-8 pr-3 rounded-xl bg-[#F4F6FA] text-[13px] font-bold outline-none focus:bg-white focus:ring-1 focus:ring-[#2D4C82]" />
          </div>
          {nSug > 0 && view !== "외부 차량" && (
            <button type="button" onClick={applySuggest} disabled={busy || isViewer || !shown.some((c) => c.suggest)} className="h-9 px-3.5 rounded-xl bg-[#0F1A30] text-white text-[12.5px] font-black inline-flex items-center gap-1.5 disabled:opacity-40"><Icon d={IC.spark} size={14} />추천대로 지정 {shown.filter((c) => c.suggest).length}건</button>
          )}
        </div>

        <div className="flex-1 overflow-auto p-3 space-y-1.5">
          {shown.map((c) => {
            const o = c.order; const on = sel.has(c.id);
            return (
              <label key={c.id} className={`flex items-center gap-3 rounded-2xl px-3.5 py-2.5 border cursor-pointer ${on ? "bg-[#F5F8FD] border-[#9BB1DA]" : "bg-white border-[#EEF1F6] hover:border-[#C9D3E3]"}`}>
                <input type="checkbox" checked={on} onChange={(e) => { toggle(c.id, e.target.checked); if (e.target.checked && c.suggest && !name) setName(c.suggest); }} />
                <div className="w-[52px] text-center text-[12.5px] font-black text-[#3A4A66]" style={NUM}>{md(o.상차일)}</div>
                <div className="flex-1 min-w-0">
                  <div className="text-[13px] font-black text-[#0F1A30] truncate">{o.거래처명 || "-"} <span className="font-bold text-[#7A89A3]">· {o.상차지명 || "-"} → {o.하차지명 || "-"}</span></div>
                  <div className="text-[12px] font-semibold text-[#7A89A3] truncate">{c.plate} {o.이름 || ""} · 청구 <span style={NUM}>{won(o.청구운임)}</span> · 기사운임 <span style={NUM}>{won(o.기사운임)}</span></div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  {c.suggest && <button type="button" onClick={(e) => { e.preventDefault(); setName(c.suggest); toggle(c.id, true); }} className="text-[11px] font-black text-[#1B2B4B] bg-[#EEF3FC] hover:bg-[#DCE5F5] rounded-full px-2 h-6 inline-flex items-center gap-1" title={`이 차를 ${c.suggest}(으)로 ${c.suggestN}번 맡겼어요`}><Icon d={IC.spark} size={11} />{c.suggest}</button>}
                  {c.external && <span className="text-[10.5px] font-black text-[#7A8AA6] bg-[#F3F6FA] rounded-full px-2 h-5 inline-flex items-center">외부 차량</span>}
                </div>
              </label>
            );
          })}
          {!shown.length && <div className="py-16 text-center text-[13px] text-[#9AA9C3]">{cands.length ? "고른 조건에 맞는 오더가 없어요" : `${+ym.slice(5)}월에 운송사를 붙일 일반 배차 오더가 없어요`}</div>}
        </div>

        <div className="px-4 py-3 bg-white border-t border-[#E3E8F0] flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setSel(sel.size === shown.length ? new Set() : new Set(shown.map((c) => c.id)))} className="h-10 px-3 rounded-xl text-[12.5px] font-black text-[#5B6B85] bg-[#F4F6FA] hover:bg-[#EAEEF5]">{sel.size && sel.size === shown.length ? "선택 해제" : "보이는 것 모두 선택"}</button>
          <span className="text-[12.5px] font-black text-[#1B2B4B]">{sel.size}건 선택</span>
          {samePlate.length > 0 && <button type="button" onClick={() => setSel((s0) => new Set([...s0, ...samePlate.map((c) => c.id)]))} className="h-8 px-2.5 rounded-lg text-[12px] font-black text-[#1B2B4B] bg-[#EEF3FC] hover:bg-[#DCE5F5]" data-kp="carrier-assign-same">같은 차량 {samePlate.length}건도 선택</button>}
          <input list="kp-carrier-known" value={name} onChange={(e) => setName(e.target.value)} placeholder="운송사 이름" className="ml-auto h-10 w-[200px] px-3 rounded-xl border border-[#DCE3EE] text-[13.5px] font-bold outline-none focus:border-[#2D4C82]" />
          <datalist id="kp-carrier-known">{known.map((n) => <option key={n} value={n} />)}</datalist>
          <button type="button" onClick={applySel} disabled={busy || isViewer || !sel.size} className="h-10 px-4 rounded-xl bg-[#0F1A30] text-white text-[13.5px] font-black disabled:opacity-40">선택한 {sel.size}건 지정</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
