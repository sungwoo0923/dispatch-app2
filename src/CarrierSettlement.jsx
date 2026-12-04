// ======================= src/CarrierSettlement.jsx =======================
// 🚚 2026-12-02 정산관리 › 운송사정산 (태진 요청) — 고정노선(구글시트 배차표) 운송업체별 매입 정산
//  ① 월 · 운송업체 고르기 → 그 업체 오더만(청구월 = 마감월 → 상차일 달)
//  ② [엑셀 내보내기] → 업체에 보냄(‘○○청구운임’ 칸에 우리 지급액이 미리 들어감 · 맨 오른쪽 오더ID 로 회신을 맞춤)
//  ③ [회신 엑셀 올리기] → 업체가 적은 금액과 우리 지급액(기사운임)이 다른 줄만 빨갛게
//  ④ [확정] → 회신 금액을 기사운임(매입)으로 저장 → 용차지급관리 · 매입 장부로 그대로 넘어감
//  ⑤ 지급 규칙 — 업체별 수수료율(소수 4자리) + 정액 예외(청구 420,660 → 지급 420,000) · 저장하면 자동 계산 오더 다시 계산
//  계산은 src/carrierSettleCore.js · 규칙은 functions/carrierFareCore.mjs(서버 시트 연동과 같은 식)
import React from "react";
import { createPortal } from "react-dom";
import { kpConfirm, kpAlert } from "./kpDialog";
import { MonthPicker } from "./kpInputs";
import { runBulkTask } from "./DeleteProgress";
import { saveWorkbook } from "./xlsxSave";
import { auth, db } from "./firebase";
import { getTenant } from "./fsTenant";
import { bumpDriverPayout, payFundInfo } from "./ledgerAuto";
import { payLedgerPlan, PAY_VAT_RATE } from "./payCore";
import { kpChoose } from "./kpDialog";
import { useRouteCarrierSetting, saveRouteCarrierSetting, carrierKey } from "./routeCarriers";
import { cleanRate, cleanFixed, cleanPayMode, cleanYmBasis, recalcTargets, carrierOfOrder } from "../functions/carrierFareCore.mjs";
import { orderProfit } from "../functions/profitCore.mjs";
import { carrierRows, carriersOfMonth, lineOf, summaryOf, exportAoa, matchReply, orderIdOf, handoffOf, canRecall, replyLocked } from "./carrierSettleCore";

const loadXLSX = () => import("xlsx");
const MONO = "'Noto Sans KR','Apple SD Gothic Neo','맑은 고딕','Malgun Gothic',sans-serif";
const won = (n) => Number(n || 0).toLocaleString();
const kstNow = () => new Date(Date.now() + 9 * 3600e3);
const defaultYm = () => { const d = kstNow(); if (d.getUTCDate() <= 15) d.setUTCMonth(d.getUTCMonth() - 1, 1); return d.toISOString().slice(0, 7); }; // 15일까지는 지난달 정산
const LS_KEY = "kp_carrier_settle_pick";
const STATE_STYLE = {
  "확정": "bg-[#E8F5EE] text-[#1A7F4B]",
  "일치": "bg-[#EEF3FC] text-[#2D4C82]",
  "확인 필요": "bg-[#FFF1EE] text-[#B42318]",
  "회신 완료": "bg-[#F3F0FF] text-[#5B3FC4]",
  "미회신": "bg-[#F1F4F9] text-[#7A8AA6]",
};

// mode: "settle"(정산관리 — 확정 · 지급 · 지급 규칙) | "dispatch"(배차현황 — 내보내기 · 회신 올리기 · 경리에 넘기기)
export default function CarrierSettlement({ orders = [], patchDispatch, isViewer = false, company = "", mode = "settle" }) {
  const isDispatch = mode === "dispatch";
  const [ym, setYm] = React.useState(defaultYm);
  const [pick, setPick] = React.useState(() => { try { return localStorage.getItem(LS_KEY) || ""; } catch { return ""; } });
  const [only, setOnly] = React.useState("전체");
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState(null);
  const [ruleOpen, setRuleOpen] = React.useState(false);
  React.useEffect(() => { if (!ruleOpen) return undefined; const k = (e) => { if (e.key === "Escape") setRuleOpen(false); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [ruleOpen]);
  const [unmatched, setUnmatched] = React.useState(null); // 마지막 회신 파일에서 못 맞춘 줄
  const fileRef = React.useRef(null);
  const co = (getTenant() || company || "").trim(); // 운송업체 설정 · 장부는 지금 보고 있는 회사 기준(DispatchApp 과 같음)
  const { setting } = useRouteCarrierSetting(co);

  // 📅 업체별 달 기준(설정 carriers[].ymBasis — "입고일" | "" = 상차일)
  const basisOf = React.useCallback((name) => cleanYmBasis(((setting?.carriers || []).find((c) => carrierKey(c.name) === carrierKey(name)) || {}).ymBasis), [setting]);
  const carriers = React.useMemo(() => carriersOfMonth(orders, ym, basisOf), [orders, ym, basisOf]);
  const carrier = carriers.find((c) => carrierKey(c.name) === carrierKey(pick))?.name || carriers[0]?.name || "";
  React.useEffect(() => { setUnmatched(null); setMsg(null); }, [carrier, ym]);
  const choose = (n) => { setPick(n); try { localStorage.setItem(LS_KEY, n); } catch { /* 저장 못 해도 화면은 그대로 */ } };

  const basis = basisOf(carrier);
  const rows = React.useMemo(() => carrierRows(orders, carrier, ym, basis), [orders, carrier, ym, basis]);
  const setBasis = async (b) => {
    if (isViewer || !carrier || cleanYmBasis(b) === basis) return;
    const label = b === "입고일" ? "입고일" : "상차일";
    if (!(await kpConfirm(`${carrier} 정산월 기준을 ${label}로 변경하시겠습니까?\n\n예) 10/30 상차 · 11/2 입고 건 → ${b === "입고일" ? "11월" : "10월"} 정산\n배차 · 정산 화면에 동일하게 적용되며, 거래처 거래명세서에는 영향이 없습니다.`, { okText: "변경" }))) return;
    const list = [...(setting?.carriers || [])];
    const i = list.findIndex((c) => carrierKey(c.name) === carrierKey(carrier));
    const next = { ...(i >= 0 ? list[i] : { name: carrier, on: true }), ymBasis: cleanYmBasis(b) };
    if (i >= 0) list[i] = next; else list.push(next);
    setBusy(true);
    try { await saveRouteCarrierSetting(co, { carriers: list, removed: setting?.removed || [] }); setMsg({ t: `${carrier} 정산월 기준을 ${label}로 변경했습니다.` }); }
    catch (e) { setMsg({ t: /permission/i.test(String(e?.code || e?.message || "")) ? "정산월 기준은 회사 관리자만 변경할 수 있습니다." : `변경하지 못했습니다: ${e?.message || e}`, err: true }); }
    finally { setBusy(false); }
  };
  const lines = React.useMemo(() => rows.map((o) => lineOf(o, carrier, ym)), [rows, carrier, ym]);
  const sum = React.useMemo(() => summaryOf(lines), [lines]);
  const shown = only === "전체" ? lines : lines.filter((l) => l.state === only);
  const boardName = React.useMemo(() => { const s = new Set(rows.map((o) => o.배차표명).filter(Boolean)); return s.size === 1 ? [...s][0] : ""; }, [rows]);
  const by = () => auth?.currentUser?.email || "";

  // ── 엑셀 내보내기 ──
  const exportXlsx = async () => {
    if (!rows.length) return;
    const XLSX = await loadXLSX();
    const aoa = exportAoa(rows, { carrier, ym, title: boardName });
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 13 } }];
    ws["!cols"] = [6, 11, 11, 9, 24, 30, 26, 14, 8, 14, 9, 12, 14, 12, 4].map((w) => ({ wch: w }));
    for (let r = 2; r < aoa.length; r++) for (const c of [11, 12]) { const a = XLSX.utils.encode_cell({ r, c }); if (ws[a] && typeof ws[a].v === "number") ws[a].z = "#,##0"; }
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, `${carrier}_${ym}`.slice(0, 31));
    saveWorkbook(XLSX, wb, `${boardName ? `${boardName}_` : ""}${carrier}_${ym.replace("-", "")}_운송내역.xlsx`);
    setMsg({ t: `운송내역 ${rows.length}건을 내려받았습니다. ‘${carrier}청구운임’ 칸에 지급액(회신 · 수정 금액 반영)이 기재되어 있습니다. 운송업체 회신 파일은 [회신 등록]으로 올려 주십시오.` });
  };

  // ── 회신 엑셀 올리기 ──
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
        const r = matchReply(aoa, rows, carrier, XLSX.utils.decode_range(ws["!ref"]).s.r); // 맨 위 빈 줄이 있어도 엑셀 행 번호 그대로
        if (!r.error && (!res || r.matched.length > res.matched.length)) res = r;
        if (!res && r.error) res = r;
      }
      if (!res || res.error) { await kpAlert(res?.error || "엑셀에서 표를 찾지 못했습니다."); return; }
      if (!res.matched.length) { await kpAlert(`‘${res.cols.label}’ 칸은 확인했으나 해당 월 ${carrier} 오더와 대조되는 행이 없습니다.\n정산월 · 운송업체를 확인하십시오.`); return; }
      // 🛠 2026-12-04 정산 확정 · 지급 완료한 오더는 회신 금액을 덮지 않는다(확정 금액과 지급액이 달라지던 문제)
      const byId = new Map(rows.map((o) => [orderIdOf(o), o]));
      const todo = res.matched.filter((m) => !replyLocked(byId.get(m.id), carrier, ym)); const locked = res.matched.length - todo.length;
      if (!todo.length) { await kpAlert(`대조된 ${res.matched.length}건이 모두 정산 확정 또는 지급 완료 상태라 회신 금액을 등록하지 않습니다.`); return; }
      const ok = await kpConfirm(`회신 파일: ${f.name}\n금액 칸: ‘${res.cols.label}’\n\n대조 완료 ${res.matched.length}건${res.unmatched.length ? ` · 대조 불가 ${res.unmatched.length}건` : ""}${res.missing.length ? ` · 회신 누락 ${res.missing.length}건` : ""}${locked ? `\n· 정산 확정 · 지급 완료 ${locked}건은 제외합니다(확정 금액 유지)` : ""}\n\n회신 금액을 등록하시겠습니까? (정산 확정 전까지 지급액은 확정되지 않습니다)`, { okText: "등록" });
      if (!ok) return;
      const at = Date.now(); const who = by();
      await runBulkTask({ count: todo.length, label: "회신 등록", verb: "등록", unitWord: "건", task: async (progress) => {
        let k = 0;
        for (const m of todo) { progress(k++);
          await patchDispatch(m.id, { 운송사회신: { ym, carrier, amt: m.amt, note: m.note, file: f.name, at, by: who }, __system: true }, byId.get(m.id));
        }
      } });
      setUnmatched(res.unmatched);
      setOnly("전체");
      setMsg({ t: `회신 ${todo.length}건을 등록했습니다.${locked ? ` (정산 확정 · 지급 완료 ${locked}건 제외)` : ""} 회신 금액이 지급액에 반영되며, 당사 산정과 다른 건은 ‘확인 필요’로 표시됩니다.` });
    } catch (err) { await kpAlert(`회신 파일을 읽지 못했습니다: ${err?.message || err}`); }
    finally { setBusy(false); }
  };

  // ── 확정: 회신 금액 → 기사운임(매입) ──
  const targets = lines.filter((l) => l.amt > 0 && ["확인 필요", "일치", "회신 완료"].includes(l.state));
  // 🛠 2026-12-04 미회신이어도 지급액(기사운임)이 있는 줄 — 확정 때 "현재 지급액으로 함께 확정"을 고를 수 있다
  //  (태진: 업체 회신 파일에 없던 4건이 화면엔 420,000(자동)으로 보여 확정 합계가 화면 지급 합계보다 적었다)
  const waitLines = lines.filter((l) => l.state === "미회신" && l.pay > 0 && (l.order.지급상태 || "") !== "지급완료");
  // ✏️ 2026-12-02 바로 수정 — 지급액(회신 금액) · 비고. 태진이 회신 파일을 검토해 고친 뒤 [운송내역 발송]으로 다시 보낸다
  const [editing, setEditing] = React.useState(null); // { id, f: "amt" | "note", v }
  const canEdit = (l) => !isViewer && !!patchDispatch && l.state !== "확정" && (l.order.지급상태 || "") !== "지급완료";
  const saveEdit = async (l) => {
    const ed = editing; if (!ed || ed.id !== l.id) return;
    setEditing(null);
    const rep0 = l.order.운송사회신 && l.order.운송사회신.ym === ym && carrierKey(l.order.운송사회신.carrier) === carrierKey(carrier) ? l.order.운송사회신 : null;
    const amt = ed.f === "amt" ? Number(String(ed.v).replace(/[^\d]/g, "")) || 0 : (rep0 ? rep0.amt : l.eff);
    const note = ed.f === "note" ? String(ed.v || "").trim() : (rep0?.note || "");
    if (ed.f === "amt" && amt === l.eff) return;
    if (ed.f === "note" && note === (rep0?.note || "")) return;
    await patchDispatch(l.id, { 운송사회신: { ...(rep0 || {}), ym, carrier, amt, note, ...(ed.f === "amt" ? { edited: true, editedAt: Date.now(), editedBy: by() } : {}), at: rep0?.at || Date.now(), by: rep0?.by || by() }, __system: true }, l.order);
    setMsg({ t: ed.f === "amt" ? `${l.order.하차지명 || ""} 지급액을 ${won(amt)}원으로 수정했습니다. 수정 내역은 [운송내역 발송] 파일에 반영됩니다.` : "비고를 수정했습니다." });
  };
  // 🤝 배차팀 → 경리 넘기기(오더에 운송사넘김 표시 · 정산관리 › 운송사정산에서 확정)
  const handoff = React.useMemo(() => handoffOf(rows, carrier, ym), [rows, carrier, ym]);
  const handOff = async () => {
    if (isViewer || !patchDispatch || !rows.length) return;
    const warn = sum.replied < sum.count ? `\n· 미회신 ${sum.count - sum.replied}건` : "";
    const warn2 = sum.diff ? `\n· 금액 상이 ${sum.diff}건(운송업체 확인 금액인지 검토 필요)` : "";
    if (!(await kpConfirm(`${carrier} ${+ym.slice(5)}월 ${rows.length}건을 정산 요청하시겠습니까?${warn}${warn2}\n\n정산 담당자가 정산관리 › 운송사정산에서 정산 확정 · 지급 처리합니다.`, { okText: "정산 요청" }))) return;
    const at = Date.now(); const who = by();
    setBusy(true);
    try {
      await runBulkTask({ count: rows.length, label: `${carrier} 정산 요청`, verb: "요청", unitWord: "건", task: async (progress) => {
        let k = 0; for (const o of rows) { progress(k++); await patchDispatch(orderIdOf(o), { 운송사넘김: { ym, carrier, at, by: who, replied: sum.replied, diff: sum.diff, count: rows.length }, __system: true }, o); }
      } });
      setMsg({ t: `${carrier} ${+ym.slice(5)}월 정산을 요청했습니다. 정산관리 › 운송사정산에 ‘정산 요청’으로 표시됩니다.` });
    } finally { setBusy(false); }
  };
  // ↩️ 2026-12-04 정산 요청 회수(태진 — "기안 회수하고 다시 올리듯") — 확정 전에만 · 회수하면 경리 할 일에서 빠지고 '수정 중'
  const recallHandoff = async () => {
    if (isViewer || !patchDispatch || !handoff || handoff.recalled) return;
    // 🛠 2026-12-04 지금 표(rows)에 없는 오더(요청 뒤 마감월 · 운송업체가 바뀐 오더)도 같은 요청이면 같이 회수 — 경리 할 일에 남지 않게
    const mine = (orders || []).filter((o) => { const h = o?.운송사넘김; return h && !h.recalled && h.ym === ym && carrierKey(h.carrier) === carrierKey(carrier); });
    const chk = canRecall([...new Set([...rows, ...mine])], carrier, ym);
    if (!chk.ok) { await kpAlert(chk.why); return; }
    if (!(await kpConfirm(`${carrier} ${+ym.slice(5)}월 정산 요청을 회수하시겠습니까?\n\n· 정산관리 › 운송사정산의 처리 대상에서 제외됩니다\n· 수정 완료 후 [정산 요청]을 다시 누르십시오`, { okText: "요청 회수" }))) return;
    const at = Date.now(); const who = by();
    setBusy(true);
    try {
      await runBulkTask({ count: mine.length, label: `${carrier} 요청 회수`, verb: "회수", unitWord: "건", task: async (progress) => {
        let k = 0; for (const o of mine) { progress(k++); await patchDispatch(orderIdOf(o), { 운송사넘김: { ...o.운송사넘김, recalled: true, recalledAt: at, recalledBy: who }, __system: true }, o); }
      } });
      setMsg({ t: `${carrier} ${+ym.slice(5)}월 정산 요청을 회수했습니다. 수정 후 [정산 요청]을 다시 누르십시오.` });
    } finally { setBusy(false); }
  };
  const confirmAll = async () => {
    if (isViewer || !patchDispatch || (!targets.length && !waitLines.length)) return;
    let incWait = false;
    if (waitLines.length) {
      const wTot = waitLines.reduce((a, l) => a + l.pay, 0);
      const pick = await kpChoose(`회신 금액이 없는 미회신 ${waitLines.length}건 · ${won(wTot)}원이 있습니다.\n화면의 지급액(기사운임)으로 함께 정산 확정하시겠습니까?`, [
        { value: "with", label: `현재 지급액으로 함께 확정 (${waitLines.length}건 · ${won(wTot)}원)`, sub: "운송업체가 금액 그대로 청구하는 경우" },
        { value: "skip", label: "미회신 건은 제외하고 확정", sub: "운송업체 회신을 받은 뒤 따로 확정" },
      ], { title: "미회신 건 처리", okText: "다음" });
      if (pick == null) return;
      incWait = pick === "with";
      if (!incWait && !targets.length) return;
    }
    const list = incWait ? [...targets, ...waitLines.map((l) => ({ ...l, amt: l.pay }))] : targets;
    const chg = list.filter((l) => l.pay !== l.amt);
    const total = list.reduce((a, l) => a + l.amt, 0);
    const restWait = incWait ? 0 : waitLines.length;
    const ok = await kpConfirm(`${handoff?.recalled ? "⚠ 배차팀이 정산 요청을 회수해 수정 중입니다.\n\n" : ""}${carrier} ${+ym.slice(5)}월 ${list.length}건 · ${won(total)}원을 정산 확정하시겠습니까?\n\n· ${chg.length}건은 지급액(기사운임)이 회신 금액으로 변경되며 수수료가 재계산됩니다\n· 확정 금액은 지급 처리 · 매입에 반영됩니다\n${sum.zero ? `· 미청구 ${sum.zero}건은 확정 대상에서 제외됩니다\n` : ""}${incWait ? `· 미회신 ${waitLines.length}건은 현재 지급액(기사운임)으로 확정됩니다\n` : ""}${restWait ? `· 미회신 ${restWait}건 · ${won(waitLines.reduce((a, l) => a + l.pay, 0))}원은 확정되지 않습니다\n` : ""}`, { okText: "정산 확정" });
    if (!ok) return;
    setBusy(true);
    let fail = 0; const at = Date.now(); const who = by();
    try {
      await runBulkTask({ count: list.length, label: `${carrier} 정산 확정`, verb: "확정", unitWord: "건", task: async (progress) => {
        let k = 0;
        for (const l of list) { progress(k++);
          const conf = { 운송사확정: { ym, carrier, amt: l.amt, at, by: who } };
          const patch = l.pay !== l.amt
            ? { 기사운임: String(l.amt), 기사운임자동: false, 수수료: String(orderProfit({ ...l.order, 기사운임: l.amt })), ...conf }
            : { ...conf, 기사운임자동: false, __system: true }; // 금액이 같아도 확정한 금액은 자동 계산에서 빼서 지킨다
          const r = await patchDispatch(l.id, patch, l.order);
          if (r === false) fail += 1;
        }
      } });
      setMsg(fail ? { t: `${list.length - fail}건 정산 확정 · ${fail}건은 잠금(최종마감 · 지급 완료)으로 변경되지 않았습니다.`, err: true } : { t: `${list.length}건 정산 확정을 완료했습니다. ${bulk ? "[지급 처리]로 운송업체 일괄 지급을 진행하십시오." : "용차지급관리에서 기사별 지급을 진행하십시오."}` });
    } finally { setBusy(false); }
  };

  // ── 지급 규칙(수수료율 · 정액 예외) ──
  const cur = (setting?.carriers || []).find((c) => carrierKey(c.name) === carrierKey(carrier)) || null;
  const [rate, setRate] = React.useState("");
  const [fixed, setFixed] = React.useState([]);
  const [payMode, setPayMode] = React.useState("");
  const bulk = cleanPayMode(cur?.payMode) === "업체";
  React.useEffect(() => { setRate(cur?.rate ?? ""); setFixed(cleanFixed(cur?.fixed).map((x) => ({ sale: won(x.sale), pay: won(x.pay) }))); setPayMode(cleanPayMode(cur?.payMode)); }, [carrier, cur?.rate, cur?.payMode, JSON.stringify(cur?.fixed || [])]); // eslint-disable-line react-hooks/exhaustive-deps
  const saveRule = async () => {
    if (isViewer || !carrier) return;
    const r = cleanRate(rate); const fx = cleanFixed(fixed);
    const list = [...(setting?.carriers || [])];
    const i = list.findIndex((c) => carrierKey(c.name) === carrierKey(carrier));
    const next = { ...(i >= 0 ? list[i] : { name: carrier, on: true }), rate: r, fixed: fx, payMode: cleanPayMode(payMode) };
    if (i >= 0) list[i] = next; else list.push(next);
    const nextSetting = { ...(setting || {}), carriers: list };
    // 다시 계산할 오더: 이 업체 고정노선 오더 중 기사운임이 비었거나 자동 계산된 것(확정한 오더 · 사람이 넣은 금액은 그대로)
    const pool = orders.filter((o) => o?.배차표Id && carrierKey(carrierOfOrder(o)) === carrierKey(carrier) && !o.운송사확정);
    const tg = recalcTargets(pool, nextSetting);
    const ok = await kpConfirm(`${carrier} 정산 기준을 저장하시겠습니까?\n\n수수료율 ${r == null ? "미설정(자동 산정 안 함)" : `${r}%`}\n고정 단가 예외 ${fx.length ? fx.map((x) => `${won(x.sale)} → ${won(x.pay)}`).join(", ") : "없음"}\n지급 방식 ${cleanPayMode(payMode) ? "업체 일괄 지급(용차지급관리 제외)" : "기사별 지급(용차지급관리)"}\n\n자동 산정 지급액 ${tg.length}건이 재계산됩니다(직접 입력 · 정산 확정 건 제외).`, { okText: "저장" });
    if (!ok) return;
    setBusy(true);
    try {
      await saveRouteCarrierSetting(co, { carriers: list, removed: setting?.removed || [] });
      await runBulkTask({ count: tg.length, label: "지급액 재계산", verb: "저장", unitWord: "건", task: async (progress) => {
        let k = 0; for (const { order, patch } of tg) { progress(k++); await patchDispatch(orderIdOf(order), { ...patch }, order); }
      } });
      setMsg({ t: `정산 기준을 저장했습니다 · 지급액 ${tg.length}건 재계산` });
      return true;
    } catch (e) { setMsg({ t: /permission/i.test(String(e?.code || e?.message || "")) ? "정산 기준은 회사 관리자만 저장할 수 있습니다." : `저장하지 못했습니다: ${e?.message || e}`, err: true }); }
    finally { setBusy(false); }
  };

  // ── 업체 지급(지급 방식 '업체 일괄') — 확정한 오더를 한 번에 지급완료 · 장부(기사운임 지급)에 기록 ──
  const isPaid = (o) => (o.지급상태 || "") === "지급완료";
  const payable = lines.filter((l) => l.state === "확정" && !isPaid(l.order));
  const paidByUs = lines.filter((l) => isPaid(l.order) && l.order.운송사지급 && l.order.운송사지급.ym === ym && carrierKey(l.order.운송사지급.carrier) === carrierKey(carrier));
  const payCarrier = async () => {
    if (isViewer || !patchDispatch || !payable.length) return;
    const total = payable.reduce((a, l) => a + l.pay, 0);
    const vatPick = await kpChoose(`${carrier} ${payable.length}건 · ${won(total)}원을 지급 처리하시겠습니까?\n부가세 이체 방식을 선택하십시오.`, [
      { value: "vat", label: `부가세 포함 이체 (${won(total + Math.round(total * PAY_VAT_RATE))}원)`, sub: "운송업체로부터 세금계산서를 수취하는 경우" },
      { value: "none", label: `부가세 없이 이체 (${won(total)}원)`, sub: "" },
    ], { title: "지급 처리", okText: "다음" });
    if (vatPick == null) return;
    const date = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
    const fi = await payFundInfo(db, co, "drvpay").catch(() => null);
    const fundTxt = fi?.def ? `출금 통장 ${fi.def.name || "기본 통장"}` : "출금 통장 미지정(장부에만 기록)";
    if (!(await kpConfirm(`${carrier} ${+ym.slice(5)}월 ${payable.length}건을 지급 완료 처리합니다.\n지급일 ${date} · ${fundTxt}\n수입·지출 장부에 ‘기사운임 지급’ 지출로 기록됩니다.`, { okText: "지급 완료" }))) return;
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
      setMsg({ t: `${carrier} ${payable.length}건 · ${won(total)}원 지급 처리를 완료했습니다(장부 기록).` });
    } finally { setBusy(false); }
  };
  const unpayCarrier = async () => {
    if (isViewer || !patchDispatch || !paidByUs.length) return;
    if (!(await kpConfirm(`${carrier} ${+ym.slice(5)}월 지급 완료 ${paidByUs.length}건을 지급 취소하시겠습니까?\n장부의 지급 기록도 함께 삭제됩니다.`, { okText: "지급 취소" }))) return;
    const today = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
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
      setMsg({ t: `${paidByUs.length}건 지급을 취소했습니다.` });
    } finally { setBusy(false); }
  };

  if (!carriers.length) {
    return (
      <div className="p-4">
        <Head ym={ym} setYm={setYm} dispatch={isDispatch} />
        <div className="mt-3 rounded-[18px] bg-white border border-[#E3E8F0] px-6 py-14 text-center" data-kp="carrier-empty">
          <div className="text-[16px] font-black text-[#0F1A30]">{+ym.slice(5)}월 고정노선 협력 운송사 오더가 없습니다</div>
          <div className="mt-1.5 text-[13px] text-[#7A89A3]">구글시트 배차표의 ‘운송업체’ 칸이 입력된 고정노선 오더가 운송업체별로 집계됩니다. 다른 정산월을 선택하십시오.</div>
        </div>
      </div>
    );
  }
  const th = "px-2.5 py-2 text-[12px] font-black text-[#5B6B85] whitespace-nowrap border-b border-[#E3E8F0] bg-[#F7F9FC] sticky top-0 z-[1]";
  const td = "px-2.5 py-2 text-[13px] border-b border-[#EEF1F6] whitespace-nowrap";
  const num = { fontFamily: MONO, fontVariantNumeric: "tabular-nums" };
  return (
    <div className="p-4 space-y-3" data-kp="carrier-settle">
      <Head ym={ym} setYm={setYm} dispatch={isDispatch} />

      {/* 운송업체 고르기 — 🔎 2026-12-02 검색되는 목록(사용자 요청: 버튼 → 드롭다운) */}
      <div className="flex flex-wrap items-center gap-3">
        <CarrierPicker carriers={carriers} value={carrier} onChange={choose} />
        {/* 📅 달 기준 — 태진 · 나연처럼 인수증(입고일)으로 달을 나누는 업체는 입고일 */}
        <div className="flex items-center gap-2" data-kp="carrier-basis">
          <span className="text-[12.5px] font-black text-[#5B6B85]">정산월 기준</span>
          <div className="inline-flex rounded-xl border border-[#DCE3EE] bg-white p-0.5">
            {[["", "상차일", "상차일(마감월) 기준 월"], ["입고일", "입고일", "입고일(인수증) 기준 월"]].map(([v, l, d]) => (
              <button key={l} type="button" disabled={isViewer || busy} onClick={() => setBasis(v)} aria-pressed={basis === v} title={d}
                className={`h-9 px-3 rounded-lg text-[13px] font-black ${basis === v ? "bg-[#0F1A30] text-white" : "text-[#5B6B85] hover:bg-[#F1F4F9]"}`}>{l}</button>
            ))}
          </div>
          <span className="text-[11.5px] font-semibold text-[#9AA9C3]">{basis === "입고일" ? "입고일(인수증) 기준 월로 집계" : "상차일(마감월) 기준 월로 집계"}</span>
        </div>
      </div>

      {/* 합계 */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2" data-kp="carrier-sum">
        {[["운송 건수", `${sum.count}건`, sum.replied ? `회신 ${sum.replied}/${sum.count}건` : "회신 없음"], ["청구 합계", won(sum.sale), "매출"], ["지급 합계", won(sum.pay), sum.replied ? "매입 · 회신 반영" : "매입 · 당사 산정"], ["수수료 합계", won(sum.margin), `청구 − 지급${sum.sale ? ` · ${((sum.margin / sum.sale) * 100).toFixed(1)}%` : ""}`], ["확인 필요", `${sum.check}건`, `금액 상이 ${sum.diff} · 미청구 ${sum.zero} · 확정 ${sum.done}`]].map(([k, v, s], i) => (
          <div key={k} className={`rounded-[16px] px-3.5 py-3 border min-w-0 ${i === 4 && sum.check ? "bg-[#0F1A30] border-[#0F1A30] text-white" : "bg-white border-[#E3E8F0]"}`}>
            <div className={`text-[12px] font-bold ${i === 4 && sum.check ? "text-white/60" : "text-[#7A879C]"}`}>{k}</div>
            <div className={`text-[18px] font-black tabular-nums truncate ${i === 3 ? (sum.margin > 0 ? "text-[#D92D20]" : sum.margin < 0 ? "text-[#1D4ED8]" : "") : ""}`} style={num}>{v}</div>
            {s && <div className={`text-[11.5px] font-semibold truncate ${i === 4 && sum.check ? "text-white/55" : "text-[#9AA9C3]"}`}>{s}</div>}
          </div>
        ))}
      </div>

      {/* 할 일 — 내보내기 → 회신 올리기 → 확정 */}
      <div className="rounded-[18px] bg-white border border-[#E3E8F0] px-3 py-2.5 flex flex-wrap items-center gap-2" data-kp="carrier-actions">
        {[["1", "운송내역 발송", exportXlsx, !rows.length, "carrier-export"], ["2", "회신 등록", () => fileRef.current?.click(), isViewer || busy, "carrier-upload"], ...(isDispatch ? [["3", handoff && !handoff.recalled ? "정산 재요청" : "정산 요청", handOff, isViewer || busy || !rows.length, "carrier-handoff"]] : [["3", `정산 확정${targets.length + waitLines.length ? ` (${targets.length + waitLines.length})` : ""}`, confirmAll, isViewer || busy || !(targets.length + waitLines.length), "carrier-confirm"], ...(bulk ? [["4", `지급 처리${payable.length ? ` (${payable.length})` : ""}`, payCarrier, isViewer || busy || !payable.length, "carrier-pay"]] : [])])].map(([n, l, fn, dis, id], i) => (
          <React.Fragment key={id}>
            {i > 0 && <span className="text-[#C3CCDA] font-black">›</span>}
            <button type="button" onClick={fn} disabled={dis} data-kp={id}
              className={`h-10 pl-1.5 pr-3.5 rounded-xl inline-flex items-center gap-2 text-[13.5px] font-black disabled:opacity-40 ${i >= 2 ? "bg-[#0F1A30] text-white" : "bg-[#F4F6FA] text-[#1B2B4B] hover:bg-[#EAEFF6]"}`}>
              <span className={`w-7 h-7 rounded-lg grid place-items-center text-[12.5px] ${i >= 2 ? "bg-white/15" : "bg-white text-[#2D4C82] border border-[#DCE3EE]"}`}>{n}</span>{l}
            </button>
          </React.Fragment>
        ))}
        <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={onFile} data-kp="carrier-file" />
        <div className="ml-auto flex items-center gap-1.5">
          {isDispatch && handoff && !handoff.recalled && !isViewer && <button type="button" onClick={recallHandoff} disabled={busy} data-kp="carrier-recall" className="h-9 px-3 rounded-lg border border-[#F3C7C0] text-[12.5px] font-black text-[#B42318] disabled:opacity-40">요청 회수</button>}
          {!isDispatch && bulk && paidByUs.length > 0 && !isViewer && <button type="button" onClick={unpayCarrier} disabled={busy} data-kp="carrier-unpay" className="h-9 px-3 rounded-lg border border-[#F3C7C0] text-[12.5px] font-black text-[#B42318] disabled:opacity-40">지급 취소 ({paidByUs.length})</button>}
          <button type="button" onClick={() => setRuleOpen((v) => !v)} aria-expanded={ruleOpen} data-kp="carrier-rule-toggle"
            className={`h-9 px-3 rounded-lg border text-[12.5px] font-black ${ruleOpen ? "bg-[#EEF3FC] border-[#8FB0F0] text-[#2D4C82]" : "border-[#DCE3EE] text-[#3A4A66]"}`}>
            정산 기준 {bulk ? "· 업체 일괄 " : ""}{cur?.rate != null ? `· ${cur.rate}%` : "· 미설정"}{cleanFixed(cur?.fixed).length ? ` · 예외 ${cleanFixed(cur?.fixed).length}` : ""}
          </button>
        </div>
      </div>

      {/* 지급 규칙 */}
      {/* 🤝 배차팀 → 경리 넘김 상태 */}
      {handoff && (
        <div className={`rounded-[14px] px-3.5 py-2.5 flex flex-wrap items-center gap-2 text-[13px] font-bold ${isDispatch ? "bg-[#EEF3FC] text-[#2D4C82]" : "bg-[#0F1A30] text-white"}`} data-kp="carrier-handoff-bar">
          <span className={`inline-flex items-center h-6 px-2 rounded-md text-[11.5px] font-black ${handoff.recalled ? "bg-[#FDECEA] text-[#B42318]" : isDispatch ? "bg-white text-[#2D4C82]" : "bg-[#8FB0F0]/25 text-[#CFE0FF]"}`}>{handoff.recalled ? "요청 회수 · 수정 중" : "정산 요청"}</span>
          <span className="tabular-nums">{new Date(handoff.recalled ? handoff.recalledAt : handoff.at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })}</span>
          <span className={isDispatch ? "text-[#5B6B85]" : "text-white/60"}>{handoff.recalled ? handoff.recalledBy : handoff.by}</span>
          <span>· 회신 {handoff.replied ?? "-"}/{handoff.count ?? rows.length}건 · 금액 상이 {handoff.diff ?? 0}건</span>
          {handoff.changedAfter > 0 && <span className="text-[#FFB4A8]">· 요청 후 회신 변경 {handoff.changedAfter}건</span>}
          {!isDispatch && <span className="ml-auto text-white/70">{handoff.recalled ? "배차팀이 수정 중입니다. 재요청 후 [정산 확정]을 진행하십시오" : "검토 후 [정산 확정]을 진행하십시오"}</span>}
          {isDispatch && handoff.recalled && <span className="ml-auto text-[#B42318]">수정 후 [정산 요청]을 다시 누르십시오</span>}
        </div>
      )}

      {/* 🛠 2026-12-02 지급 규칙 = 팝업 창(사용자 요청) · 배차현황 화면에서도 열림(저장은 회사 관리자만 — 서버 규칙) */}
      {ruleOpen && createPortal(
        <div className="fixed inset-0 z-[9999] bg-[#0F1A30]/45 flex items-center justify-center p-4" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) setRuleOpen(false); }} data-kp="carrier-rule-modal">
        <div className="w-full max-w-[620px] max-h-[92vh] flex flex-col rounded-[22px] bg-white shadow-[0_24px_60px_rgba(15,26,48,.35)] overflow-hidden" role="dialog" aria-modal="true" aria-label="정산 기준">
          <div className="px-6 pt-5 pb-4 bg-[#0F1A30] text-white flex items-start gap-3">
            <div className="flex-1">
              <div className="text-[10.5px] font-extrabold tracking-[0.22em] text-[#8FB0F0]">SETTLEMENT RULE</div>
              <div className="mt-0.5 text-[19px] font-black">정산 기준 · {carrier}</div>
              <div className="text-[13px] text-white/70 mt-1 leading-relaxed">{carrier}에 지급할 금액을 미리 계산하는 기준입니다.<br />회신 금액과 비교해 다른 건만 ‘확인 필요’로 표시합니다.</div>
            </div>
            <button type="button" onClick={() => setRuleOpen(false)} disabled={busy} className="h-9 px-3 rounded-lg bg-white/10 text-[13px] font-black shrink-0">닫기 ✕</button>
          </div>
          <div className="px-6 py-5 space-y-4 overflow-auto" data-kp="carrier-rule">
            {/* ① 지급 방법 */}
            <section className="rounded-2xl border border-[#E3E8F0] p-4" data-kp="carrier-paymode">
              <div className="text-[14.5px] font-black text-[#0F1A30]"><span className="text-[#2D4C82] mr-1.5">1</span>지급 방법</div>
              <div className="text-[12.5px] text-[#7A89A3] mt-0.5">운임을 누구에게 지급합니까?</div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {[["", "기사별 지급", "기사님께 각각 지급", "용차지급관리에서 처리"], ["업체", "업체 일괄 지급", `${carrier}에 한 번에 지급`, "운송사정산에서 처리"]].map(([v, l, d1, d2]) => (
                  <button key={l} type="button" disabled={isViewer} onClick={() => setPayMode(v)} aria-pressed={payMode === v}
                    className={`rounded-xl border px-3.5 py-3 text-left ${payMode === v ? "bg-[#0F1A30] border-[#0F1A30] text-white" : "bg-white border-[#DCE3EE] text-[#3A4A66] hover:border-[#9AA9C3]"}`}>
                    <div className="text-[14px] font-black">{l}</div>
                    <div className={`text-[12px] font-semibold mt-0.5 ${payMode === v ? "text-white/70" : "text-[#7A89A3]"}`}>{d1}</div>
                    <div className={`text-[11.5px] ${payMode === v ? "text-white/50" : "text-[#9AA9C3]"}`}>{d2}</div>
                  </button>
                ))}
              </div>
            </section>
            {/* ② 수수료율 */}
            <section className="rounded-2xl border border-[#E3E8F0] p-4">
              <div className="text-[14.5px] font-black text-[#0F1A30]"><span className="text-[#2D4C82] mr-1.5">2</span>수수료율</div>
              <div className="text-[12.5px] text-[#7A89A3] mt-0.5">청구운임에서 몇 %를 공제하고 지급합니까?</div>
              <div className="mt-3 flex items-center gap-2">
                <input value={rate} onChange={(e) => setRate(e.target.value)} disabled={isViewer} inputMode="decimal" placeholder="예) 2.1053" data-kp="carrier-rule-rate"
                  className="w-[160px] h-12 px-3.5 rounded-xl border border-[#DCE3EE] bg-white text-right text-[18px] font-black tabular-nums outline-none focus:border-[#2D4C82]" style={num} />
                <b className="text-[16px] text-[#5B6B85]">%</b>
                <span className="text-[12px] text-[#9AA9C3]">비우면 자동 계산하지 않습니다</span>
              </div>
              {(() => { const r = cleanRate(rate); const ex = lines.find((l) => l.sale > 0)?.sale || 412110; if (r == null) return null; const pay = Math.round(ex * (1 - r / 100)); return (
                <div className="mt-3 rounded-xl bg-[#F4F7FC] px-3.5 py-2.5 text-[13px] text-[#3A4A66]" data-kp="carrier-rule-example">
                  예) 청구 <b style={num}>{won(ex)}</b>원 → 지급 <b className="text-[#0F1A30]" style={num}>{won(pay)}</b>원 <span className="text-[#7A89A3]">(수수료 {won(ex - pay)}원)</span>
                </div>); })()}
            </section>
            {/* ③ 고정 단가 */}
            <section className="rounded-2xl border border-[#E3E8F0] p-4">
              <div className="text-[14.5px] font-black text-[#0F1A30]"><span className="text-[#2D4C82] mr-1.5">3</span>고정 단가 <span className="text-[12px] font-bold text-[#9AA9C3]">(선택)</span></div>
              <div className="text-[12.5px] text-[#7A89A3] mt-0.5">특정 청구 금액은 수수료율 대신 정해진 금액으로 지급합니다.</div>
              <div className="mt-3 space-y-2">
                {fixed.map((x, i) => (
                  <div key={i} className="flex items-center gap-2 flex-wrap">
                    <span className="text-[12.5px] font-bold text-[#5B6B85] w-[52px]">청구</span>
                    <input value={x.sale} onChange={(e) => setFixed((f) => f.map((y, j) => (j === i ? { ...y, sale: e.target.value } : y)))} disabled={isViewer} inputMode="numeric" placeholder="420,660" aria-label="청구운임"
                      className="w-[140px] h-11 px-3 rounded-xl border border-[#DCE3EE] bg-white text-right text-[15px] font-black" style={num} />
                    <span className="text-[13px] font-bold text-[#5B6B85]">원이면 → 지급</span>
                    <input value={x.pay} onChange={(e) => setFixed((f) => f.map((y, j) => (j === i ? { ...y, pay: e.target.value } : y)))} disabled={isViewer} inputMode="numeric" placeholder="420,000" aria-label="지급액"
                      className="w-[140px] h-11 px-3 rounded-xl border border-[#DCE3EE] bg-white text-right text-[15px] font-black" style={num} />
                    <span className="text-[13px] font-bold text-[#5B6B85]">원</span>
                    {!isViewer && <button type="button" onClick={() => setFixed((f) => f.filter((_, j) => j !== i))} className="ml-auto h-9 px-2.5 rounded-lg text-[12.5px] font-black text-[#B42318] hover:bg-[#FFF1EE]">삭제</button>}
                  </div>
                ))}
                {!isViewer && <button type="button" onClick={() => setFixed((f) => [...f, { sale: "", pay: "" }])} data-kp="carrier-rule-add" className="h-10 px-3.5 rounded-xl border border-dashed border-[#9AA9C3] text-[13px] font-black text-[#2D4C82]">+ 고정 단가 추가</button>}
              </div>
            </section>
            <div className="text-[12px] text-[#9AA9C3]">· 직접 입력한 금액과 정산 확정한 건은 바뀌지 않습니다. · 회사 관리자만 저장할 수 있습니다.</div>
          </div>
          <div className="px-6 py-4 border-t border-[#EEF1F6] flex gap-2">
            <button type="button" onClick={() => setRuleOpen(false)} disabled={busy} className="flex-1 h-12 rounded-xl border border-[#DCE3EE] text-[14px] font-black text-[#5B6B85]">취소</button>
            {!isViewer && <button type="button" onClick={async () => { if (await saveRule()) setRuleOpen(false); }} disabled={busy} data-kp="carrier-rule-save" className="flex-[2] h-12 rounded-xl bg-[#0F1A30] text-white text-[14px] font-black disabled:opacity-40">저장</button>}
          </div>
        </div>
        </div>,
        document.body
      )}

      {msg && <div className={`rounded-[14px] px-3.5 py-2.5 text-[13px] font-bold ${msg.err ? "bg-[#FFF1EE] text-[#B42318]" : "bg-[#EEF7F1] text-[#1A7F4B]"}`} data-kp="carrier-msg">{msg.t}</div>}
      {unmatched?.length > 0 && (
        <div className="rounded-[14px] px-3.5 py-2.5 bg-[#FFF7E6] text-[12.5px] text-[#7A5200]" data-kp="carrier-unmatched">
          <b>회신 파일 중 대조되지 않은 행 {unmatched.length}건</b> — 일자 · 하차지 · 차량번호를 확인하십시오
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 font-semibold">{unmatched.slice(0, 12).map((u) => <span key={u.row}>{u.row}행 · {u.load || "날짜 없음"} · {u.place || "-"} · {u.plate || "-"} · {won(u.amt)}원</span>)}</div>
        </div>
      )}

      {/* 목록 */}
      <div className="rounded-[18px] bg-white border border-[#E3E8F0] overflow-hidden">
        <div className="px-3 py-2 flex flex-wrap items-center gap-1.5 border-b border-[#EEF1F6]">
          {["전체", "확인 필요", "미회신", "일치", "회신 완료", "확정"].filter((k) => k !== "회신 완료" || lines.some((l) => l.state === k)).map((k) => {
            const n = k === "전체" ? lines.length : lines.filter((l) => l.state === k).length;
            return <button key={k} type="button" onClick={() => setOnly(k)} className={`h-8 px-3 rounded-lg text-[12.5px] font-black ${only === k ? "bg-[#0F1A30] text-white" : "text-[#5B6B85] hover:bg-[#F1F4F9]"}`}>{k} <span className="opacity-60">{n}</span></button>;
          })}
        </div>
        <div className="overflow-auto max-h-[62vh]">
          <table className="w-full border-collapse" data-kp="carrier-table">
            <thead><tr>{["순번", "상차일", "입고일", "상차지", "하차지", "화물", "차량번호", "기사명", "청구운임", "지급액", "수수료", "비고", "상태", "지급"].map((h) => <th key={h} className={`${th} text-center`}>{h}</th>) /* 🛠 2026-12-02 제목 가운데 정렬(사용자 요청) */}</tr></thead>
            <tbody>
              {shown.map((l, i) => {
                const o = l.order;
                return (
                  <tr key={l.id} data-state={l.state} className={l.state === "확인 필요" ? "bg-[#FFF8F6]" : i % 2 ? "bg-[#FBFCFE]" : ""}>
                    <td className={`${td} text-[#7A8AA6] font-bold`} style={num}>{lines.indexOf(l) + 1}</td>
                    <td className={td} style={num}>{String(o.상차일 || "").slice(5).replace("-", ".")}{o.마감월 && String(o.마감월).slice(0, 7) !== String(o.상차일 || "").slice(0, 7) && <span className="ml-1 text-[10.5px] font-black text-[#2D4C82] bg-[#EEF3FC] rounded px-1">이월</span>}</td>
                    <td className={td} style={num}>{String(o.입고일 || o.하차일 || "").slice(5).replace("-", ".")}</td>
                    <td className={`${td} text-[#5B6B85]`}>{o.상차지명 || ""}</td>
                    <td className={`${td} font-bold text-[#0F1A30] max-w-[220px] truncate`} title={o.하차지주소 || ""}>{o.하차지명 || ""}</td>
                    <td className={`${td} text-[#5B6B85] max-w-[200px] truncate`} title={o.화물내용 || ""}>{o.화물내용 || ""}</td>
                    <td className={`${td} font-bold`} style={num}>{o.차량번호 || "-"}</td>
                    <td className={`${td} text-[#3A4A66]`}>{o.이름 || ""}</td>
                    <td className={`${td} text-right`} style={num}>{won(l.sale)}</td>
                    {/* 🛠 2026-12-02 지급액 = 회신 금액(있으면) · 칸을 누르면 바로 수정(정산 확정 · 지급 완료 전까지) */}
                    <td className={`${td} text-right font-black text-[#0F1A30] ${canEdit(l) ? "cursor-text hover:bg-[#EEF3FC]" : ""}`} style={num} title={canEdit(l) ? "눌러서 지급액 수정" : (l.note || undefined)} onClick={() => canEdit(l) && editing?.id !== l.id && setEditing({ id: l.id, f: "amt", v: String(l.eff || "") })} data-kp="carrier-edit-amt">
                      {editing?.id === l.id && editing.f === "amt"
                        ? <input autoFocus value={editing.v} onChange={(e) => setEditing({ ...editing, v: e.target.value })} onBlur={() => saveEdit(l)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur(); if (e.key === "Escape") setEditing(null); }} inputMode="numeric"
                            className="w-[120px] h-8 px-2 rounded-lg border border-[#2D4C82] text-right text-[13.5px] font-black outline-none" style={num} />
                        : <>{won(l.eff)}{l.edited ? <span className="ml-1 text-[10px] font-black text-[#B26A00]">수정</span> : l.amt > 0 ? <span className="ml-1 text-[10px] font-black text-[#5B3FC4]">회신</span> : o.기사운임자동 ? <span className="ml-1 text-[10px] font-black text-[#4B6CB7]">자동</span> : null}
                          {l.gap !== 0 && <div className="text-[11px] font-bold text-[#B42318]">당사 산정 {won(l.pay)} ({l.gap > 0 ? "+" : ""}{won(l.gap)})</div>}</>}
                    </td>
                    {/* 🛠 2026-12-02 수수료 색 — 이익(+) 빨강 · 손실(−) 파랑(사용자 요청) */}
                    <td className={`${td} text-right font-black`} style={num}><span data-kp="carrier-margin" style={{ color: l.margin > 0 ? "#D92D20" : l.margin < 0 ? "#1D4ED8" : "#9AA9C3" }}>{l.sale || l.eff ? won(l.margin) : "–"}</span></td>
                    <td className={`${td} max-w-[160px] ${canEdit(l) ? "cursor-text hover:bg-[#EEF3FC]" : ""}`} title={canEdit(l) ? "눌러서 비고 수정" : (l.note || undefined)} onClick={() => canEdit(l) && editing?.id !== l.id && setEditing({ id: l.id, f: "note", v: l.note || "" })} data-kp="carrier-edit-note">
                      {editing?.id === l.id && editing.f === "note"
                        ? <input autoFocus value={editing.v} onChange={(e) => setEditing({ ...editing, v: e.target.value })} onBlur={() => saveEdit(l)} onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) e.currentTarget.blur(); if (e.key === "Escape") setEditing(null); }}
                            className="w-[150px] h-8 px-2 rounded-lg border border-[#2D4C82] text-[13px] font-bold outline-none" />
                        : <span className="block truncate text-[12.5px] font-bold text-[#9A6200]">{l.note || <span className="text-[#C3CCDA]">–</span>}</span>}
                    </td>
                    <td className={td}><span className={`inline-flex items-center h-6 px-2 rounded-md text-[11.5px] font-black ${STATE_STYLE[l.state]}`}>{l.state}</span>{l.reason && <span className="ml-1 text-[11px] font-bold text-[#B42318]">{l.reason}</span>}</td>
                    <td className={`${td} text-[12px] font-bold`} style={num}>{isPaid(o) ? <span className="text-[#1A7F4B]">{String(o.지급일 || "").slice(5).replace("-", ".")} 지급 완료</span> : <span className="text-[#C3CCDA]">–</span>}</td>
                  </tr>
                );
              })}
              {!shown.length && <tr><td colSpan={14} className="py-12 text-center text-[13px] text-[#9AA9C3]">해당 내역이 없습니다</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function Head({ ym, setYm, dispatch = false }) {
  return (
    <div className="rounded-[18px] bg-white border border-[#E3E8F0] px-4 py-3 flex flex-wrap items-center gap-3">
      <div className="mr-auto min-w-[240px]">
        <div className="text-[10.5px] font-extrabold tracking-[0.22em] text-[#4B6CB7]" style={{ fontFamily: MONO }}>CARRIER PAY</div>
        <div className="text-[16px] font-black text-[#0F1A30]">운송사 정산</div>
        <div className="text-[12px] text-[#7A89A3]">{dispatch ? "고정노선 협력 운송사 운송내역 발송 · 회신 등록 · 정산 요청 (정산 확정 · 지급 처리는 정산관리)" : "고정노선 협력 운송사 매입 정산 · 운송내역 발송 → 회신 등록 → 정산 확정 → 지급 처리"}</div>
      </div>
      <MonthPicker value={ym} onChange={setYm} />
    </div>
  );
}

// 🔎 운송업체 고르기 — 이름으로 검색 · ↑↓ Enter 로 고르기 · Esc 닫기
function CarrierPicker({ carriers, value, onChange }) {
  const [open, setOpen] = React.useState(false);
  const [q, setQ] = React.useState("");
  const [hi, setHi] = React.useState(0);
  const wrap = React.useRef(null);
  const list = React.useMemo(() => { const k = carrierKey(q); return k ? carriers.filter((c) => carrierKey(c.name).includes(k)) : carriers; }, [carriers, q]);
  const cur = carriers.find((c) => carrierKey(c.name) === carrierKey(value));
  React.useEffect(() => { if (!open) return undefined; const h = (e) => { if (wrap.current && !wrap.current.contains(e.target)) setOpen(false); }; document.addEventListener("mousedown", h); return () => document.removeEventListener("mousedown", h); }, [open]);
  React.useEffect(() => { setHi(0); }, [q, open]);
  const pick = (c) => { if (!c) return; onChange(c.name); setOpen(false); setQ(""); };
  const total = carriers.reduce((a, c) => a + c.count, 0);
  return (
    <div className="flex flex-wrap items-center gap-2" data-kp="carrier-picker">
      <span className="text-[12.5px] font-black text-[#5B6B85]">운송업체</span>
      <div ref={wrap} className="relative">
        <button type="button" onClick={() => setOpen((v) => !v)} aria-haspopup="listbox" aria-expanded={open} data-kp="carrier-picker-btn"
          className="h-10 min-w-[220px] pl-3.5 pr-3 rounded-xl border border-[#DCE3EE] bg-white inline-flex items-center gap-2 text-left hover:border-[#9AA9C3] focus:outline-none focus:border-[#2D4C82]">
          <span className="text-[14.5px] font-black text-[#0F1A30] truncate flex-1">{cur?.name || "운송업체 선택"}</span>
          {cur && <span className="text-[12px] font-black text-[#4B6CB7] bg-[#EEF3FC] rounded-md px-1.5 h-5 inline-flex items-center">{cur.count}건</span>}
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#7A8AA6" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={open ? "M6 15l6-6 6 6" : "M6 9l6 6 6-6"} /></svg>
        </button>
        {open && (
          <div className="absolute left-0 top-[calc(100%+6px)] z-30 w-[300px] rounded-2xl bg-white border border-[#DCE3EE] shadow-[0_16px_40px_rgba(16,24,40,.16)] p-2" role="listbox">
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="운송업체 검색" data-kp="carrier-picker-q"
              onKeyDown={(e) => { if (e.nativeEvent.isComposing) return; if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => Math.min(list.length - 1, h + 1)); } else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => Math.max(0, h - 1)); } else if (e.key === "Enter") { e.preventDefault(); pick(list[hi]); } else if (e.key === "Escape") setOpen(false); }}
              className="w-full h-9 px-3 rounded-lg border border-[#DCE3EE] bg-[#F7F9FC] text-[13.5px] font-bold outline-none focus:border-[#2D4C82] focus:bg-white" />
            <div className="mt-1.5 max-h-[300px] overflow-auto">
              {list.map((c, i) => {
                const on = carrierKey(c.name) === carrierKey(value);
                return (
                  <button key={c.name} type="button" role="option" aria-selected={on} onMouseEnter={() => setHi(i)} onClick={() => pick(c)}
                    className={`w-full h-9 px-3 rounded-lg flex items-center gap-2 text-left text-[13.5px] ${i === hi ? "bg-[#EEF3FC]" : ""} ${on ? "font-black text-[#0F1A30]" : "font-bold text-[#3A4A66]"}`}>
                    <span className="flex-1 truncate">{c.name}</span>
                    <span className="text-[12px] font-black text-[#9AA9C3] tabular-nums">{c.count}건</span>
                    {on && <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#2D4C82" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>}
                  </button>
                );
              })}
              {!list.length && <div className="py-6 text-center text-[12.5px] text-[#9AA9C3]">‘{q}’ 검색 결과가 없습니다</div>}
            </div>
          </div>
        )}
      </div>
      <span className="text-[12px] font-semibold text-[#9AA9C3]">해당 월 {carriers.length}개 업체 · {total}건</span>
    </div>
  );
}
