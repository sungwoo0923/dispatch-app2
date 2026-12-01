// ======================= src/DriverSheetImport.jsx =======================
// 🧾 2026-12-01 기사 엑셀로 등록(사용자 요청 — 공장 전속 운송사: 배차는 고객사 사이트에서 하고, 기사님이 차량별 엑셀로 운행 내역을 낸다)
//  배차현황 › [대용량 업로드] › [기사 엑셀로 등록]
//   ① 기사님 엑셀 여러 개(시트 여러 장도 됨)를 넣으면 맨 위 차량번호 · 기사를 읽어 기사관리에서 찾는다(끝 4자리 + 이름)
//   ② 줄마다 운행일자 · 출발지 → 상차지 · 도착지 → 하차지 · 구분 · 수량 · 원료 · 파렛트 · 혼적 · 추가판수 · 이동품 → 오더 표(고칠 수 있음)
//   ③ 거래처(매출처)는 한 번 적어 두면 모든 줄에 들어간다(회사마다 기억) — 매입은 기사 기준이라 거래처에 기사를 넣지 않는다
//   ④ [N건 등록] → 사진으로 등록과 같은 방법으로 배차완료 저장(onRegister — DispatchStatus.registerPhotoRows)
//  읽기는 src/driverSheetCore.js(scripts/driverSheet.test.mjs)
import React from "react";
import { createPortal } from "react-dom";
import { parseDriverSheet, matchDriver, fareFor } from "./driverSheetCore";

const MONO = "'Noto Sans KR','Apple SD Gothic Neo','맑은 고딕','Malgun Gothic',sans-serif";
const NUM = { fontFamily: MONO, fontVariantNumeric: "tabular-nums" };
const COLS = [
  ["상차일", "운행일", 104, true], ["송장번호", "송장번호", 80, false], ["상차지명", "상차지(출발)", 118, true], ["하차지명", "하차지(도착)", 128, true],
  ["화물내용", "화물", 190, false], ["청구운임", "청구운임", 92, false], ["기사운임", "기사운임", 92, false], ["메모", "메모", 200, false],
];
const MONEY = new Set(["청구운임", "기사운임"]);
const uid = () => (crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`);
const toInt = (v) => Number(String(v ?? "").replace(/[^\d-]/g, "")) || 0;
const fmtMoney = (n) => (n ? Number(n).toLocaleString() : "");
const norm = (s) => String(s || "").replace(/\s+/g, "").toLowerCase();
const carKey = (s) => String(s || "").replace(/\s+/g, "");
const clientKey = (co) => `kp-drvsheet-client:${co || "_"}`;

export default function DriverSheetImport({ drivers = [], existing = [], company = "", initialFiles = [], rateSheets = [], onRegister, onClose }) {
  const [files, setFiles] = React.useState([]); // { id, name, plate, name2, driverQ, n, err }
  const [rows, setRows] = React.useState([]);
  const [client, setClient] = React.useState(() => { try { return localStorage.getItem(clientKey(company)) || ""; } catch { return ""; } });
  const [saving, setSaving] = React.useState(false);
  const [drag, setDrag] = React.useState(false);
  const fileRef = React.useRef(null);

  // 거래처 기본값 — 저장한 값이 없으면 기존 오더에서 가장 많은 거래처
  React.useEffect(() => {
    if (client) return;
    const cnt = new Map(); (existing || []).forEach((o) => { const c = String(o?.거래처명 || "").trim(); if (c) cnt.set(c, (cnt.get(c) || 0) + 1); });
    const top = [...cnt.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]; if (top) setClient(top);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  React.useEffect(() => { try { if (client.trim()) localStorage.setItem(clientKey(company), client.trim()); } catch { /* 무시 */ } }, [client, company]);
  React.useEffect(() => { const k = (e) => { if (e.key === "Escape" && !saving) onClose?.(); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [onClose, saving]);

  const driverOpts = React.useMemo(() => drivers.filter((d) => d && (d.차량번호 || d.이름)).map((d) => ({ d, label: `${d.차량번호 || ""} ${d.이름 || ""}`.trim() })), [drivers]);
  const pickDriver = React.useCallback((q) => {
    const k = norm(q); if (!k) return null;
    return driverOpts.find((o) => norm(o.label) === k)?.d || driverOpts.find((o) => carKey(o.d.차량번호) && k.includes(norm(o.d.차량번호)))?.d || null;
  }, [driverOpts]);
  const driverOfFile = React.useMemo(() => Object.fromEntries(files.map((f) => [f.id, pickDriver(f.driverQ)])), [files, pickDriver]);

  // 엑셀 넣기 — 시트마다 따로(시트 한 장 = 기사 한 명)
  const addFiles = async (list) => {
    const xs = [...(list || [])].filter((f) => /\.(xlsx|xls|xlsm|csv)$/i.test(f.name || ""));
    if (!xs.length) return;
    const XLSX = await import("xlsx");
    const addF = []; const addR = [];
    for (const file of xs) {
      try {
        const wb = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true });
        let any = false;
        wb.SheetNames.forEach((sn) => {
          const aoa = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, defval: "", raw: true });
          const r = parseDriverSheet(aoa);
          if (!r.ok) return;
          any = true;
          const m = matchDriver(drivers, r.plate, r.name);
          const id = uid();
          addF.push({ id, name: wb.SheetNames.length > 1 ? `${file.name} · ${sn}` : file.name, plate: r.plate, name2: r.name, n: r.rows.length, many: m.many?.length || 0,
            driverQ: m.driver ? `${m.driver.차량번호 || ""} ${m.driver.이름 || ""}`.trim() : "", err: "" });
          r.rows.forEach((x) => addR.push({ ...x, _id: uid(), _file: id, _on: true, 청구운임: 0, 기사운임: 0, 상차일: x.상차일 || x._dateGuess || "" }));
        });
        if (!any) addF.push({ id: uid(), name: file.name, plate: "", name2: "", n: 0, driverQ: "", err: "머리줄(출발지 · 도착지)을 찾지 못했어요 — 기사 운행기록 양식이 맞는지 확인해 주세요" });
      } catch (e) {
        addF.push({ id: uid(), name: file.name, plate: "", name2: "", n: 0, driverQ: "", err: `파일을 열지 못했어요 (${String(e?.message || e).slice(0, 60)})` });
      }
    }
    setFiles((fs) => [...fs, ...addF]); setRows((rs) => [...rs, ...addR]);
  };
  // [엑셀 업로드]에 기사 양식을 넣었으면 그 파일로 바로 시작
  const started = React.useRef(false);
  React.useEffect(() => { if (!started.current && initialFiles?.length) { started.current = true; addFiles(initialFiles); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const removeFile = (id) => { setFiles((fs) => fs.filter((f) => f.id !== id)); setRows((rs) => rs.filter((r) => r._file !== id)); };
  const setFileDriver = (id, q) => setFiles((fs) => fs.map((f) => (f.id === id ? { ...f, driverQ: q } : f)));

  const edit = (id, k, v) => setRows((rs) => rs.map((r) => (r._id === id ? { ...r, [k]: MONEY.has(k) ? toInt(v) : v, ...(MONEY.has(k) ? { _man: { ...(r._man || {}), [k]: true } } : {}), _check: k === "상차일" ? (r._check || []).filter((x) => !/운행일자/.test(x)) : r._check } : r)));
  const toggle = (id) => setRows((rs) => rs.map((r) => (r._id === id ? { ...r, _on: !r._on } : r)));
  const delRow = (id) => setRows((rs) => rs.filter((r) => r._id !== id));

  // 💰 단가 — 단가표(기준지 = 상차지 · 하차지 · 구분 칸) → 없으면 지난 운임(src/driverSheetCore.js fareFor) · 직접 고친 칸은 그대로
  const fareOf = React.useMemo(() => {
    const out = {};
    rows.forEach((r) => { out[r._id] = fareFor(r, { sheets: rateSheets, history: existing, client: client.trim() }); });
    return out;
  }, [rows, rateSheets, existing, client]);
  // 완성된 줄 — 거래처 · 기사 · 운임
  const finalOf = React.useCallback((r) => {
    const d = driverOfFile[r._file]; const fr = fareOf[r._id];
    const 청구운임 = r._man?.청구운임 ? r.청구운임 : fr?.sale || 0;
    const 기사운임 = r._man?.기사운임 ? r.기사운임 : fr?.buy || 0;
    return { ...r, 거래처명: client.trim(), 하차일: r.상차일, 차량번호: d?.차량번호 || "", 이름: d?.이름 || "", 전화번호: d?.전화번호 || "", 청구운임, 기사운임 };
  }, [driverOfFile, client, fareOf]);

  // 중복 — 같은 송장번호 · 같은 운행일 + 상차지 + 하차지 + 차량(이미 있는 오더 · 표 안)
  const dupOf = React.useMemo(() => {
    const k1 = (o) => (String(o.송장번호 || "").trim() ? `inv|${String(o.송장번호).trim()}` : "");
    const k2 = (o) => [o.상차일, norm(o.상차지명), norm(o.하차지명), carKey(o.차량번호)].join("|");
    const ex = new Set();
    (existing || []).forEach((o) => { if (!o) return; const a = k1(o); if (a) ex.add(a); if (o.상차일) ex.add(k2(o)); });
    const seen = new Set(); const out = {};
    rows.forEach((r0) => {
      const r = finalOf(r0); const a = k1(r); const b = k2(r);
      if ((a && ex.has(a)) || ex.has(b)) out[r0._id] = "이미 있음";
      else if ((a && seen.has(a)) || seen.has(b)) out[r0._id] = "표 안 중복";
      if (a) seen.add(a); seen.add(b);
    });
    return out;
  }, [rows, existing, finalOf]);

  const need = (r) => {
    const f = finalOf(r); const miss = COLS.filter(([k, , , req]) => req && !String(f[k] || "").trim()).map(([, h]) => h);
    if (!f.차량번호) miss.push("기사");
    if (!f.거래처명) miss.push("거래처");
    return miss;
  };
  const picked = rows.filter((r) => r._on);
  const pickedOk = picked.filter((r) => !need(r).length && dupOf[r._id] !== "이미 있음"); // 이미 있는 오더는 두 번 들어가지 않게 뺀다
  const sum = (k) => pickedOk.reduce((a, r) => a + (Number(finalOf(r)[k]) || 0), 0);
  // 청구 · 기사 운임이 둘 다 비면 "운임 없음"(기사 지급 단가만 있는 단가표도 있음) · 이름이 비슷해서 찾은 단가는 따로 센다
  const noFare = pickedOk.filter((r) => { const f = finalOf(r); return !Number(f.청구운임) && !Number(f.기사운임); }).length;
  const nearFare = pickedOk.filter((r) => !(r._man?.청구운임 || r._man?.기사운임) && fareOf[r._id]?.near).length;

  const register = async () => {
    if (!pickedOk.length) return;
    setSaving(true);
    try {
      const list = pickedOk.map((r) => {
        const f = finalOf(r);
        return {
          상차일: f.상차일, 하차일: f.상차일, 거래처명: f.거래처명, 상차지명: f.상차지명, 하차지명: f.하차지명, 화물내용: f.화물내용,
          차량번호: f.차량번호, 이름: f.이름, 전화번호: f.전화번호, 청구운임: f.청구운임, 기사운임: f.기사운임, 메모: f.메모,
          _extra: { 송장번호: f.송장번호 || "", 화물구분: f.화물구분 || "", 수량: f.수량 || "", 수량합계: f.수량합계 || 0, 원료kg: f.원료kg || 0,
            파렛트나무: f.파렛트나무 || 0, 파렛트플라스틱: f.파렛트플라스틱 || 0, 추가판수: f.추가판수 || 0, 혼적: f.혼적 || "", 이동품: f.이동품 || "", 물드링크: f.물드링크 || "" },
        };
      });
      const done = await onRegister?.(list, { source: "기사 엑셀" });
      if (done !== false) { const ids = new Set(pickedOk.map((r) => r._id)); setRows((rs) => rs.filter((r) => !ids.has(r._id))); }
    } finally { setSaving(false); }
  };

  const fileIdx = Object.fromEntries(files.map((f, i) => [f.id, i]));
  return createPortal(
    <div className="fixed inset-0 z-[100045] bg-[#0B1428]/70 backdrop-blur-[3px] flex items-center justify-center p-3"
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)} onDrop={(e) => { e.preventDefault(); setDrag(false); addFiles(e.dataTransfer?.files); }}>
      <div className="w-full max-w-[1500px] h-[94vh] rounded-[24px] bg-[#F5F7FB] overflow-hidden flex flex-col shadow-[0_40px_100px_rgba(0,0,0,0.5)]">
        <div className="px-6 py-4 flex items-center gap-4 text-white" style={{ background: "linear-gradient(135deg,#0B1428 0%,#1B2B4B 60%,#2D4C82 100%)" }}>
          <div className="min-w-0">
            <div className="text-[10.5px] font-extrabold tracking-[0.3em] text-[#8FB0F0]" style={NUM}>DRIVER SHEET · IMPORT</div>
            <div className="text-[21px] font-black">기사 엑셀로 등록</div>
            <div className="text-[12.5px] text-white/65">기사님이 낸 운행기록 엑셀을 그대로 넣으면 맨 위 차량번호 · 기사를 찾아 모든 줄을 배차완료로 등록해요. 여러 파일을 한 번에 넣어도 돼요.</div>
          </div>
          <button type="button" onClick={onClose} disabled={saving} className="ml-auto h-9 px-3.5 rounded-xl bg-white/10 border border-white/20 text-[12.5px] font-bold hover:bg-white/20 shrink-0">닫기 ✕</button>
        </div>

        {/* 거래처 · 파일 */}
        <div className="px-6 py-3 bg-white border-b border-[#E3E8F0] flex flex-wrap items-end gap-3">
          <label className="block">
            <span className="block text-[11.5px] font-black text-[#5B6B85] mb-1">① 거래처(매출처) — 모든 줄에 들어가요</span>
            <input value={client} onChange={(e) => setClient(e.target.value)} placeholder="예) ○○식품"
              className={`h-10 w-[220px] px-3 rounded-xl border text-[13.5px] outline-none focus:border-[#2D4C82] ${client.trim() ? "border-[#DCE3EE]" : "border-[#F3D27A] bg-[#FFF8DB]"}`} />
          </label>
          <div className="text-[11.5px] text-[#7A879C] pb-2.5 max-w-[340px] leading-snug">매입은 기사 기준이라 거래처에 기사 이름을 넣지 않아요. 한 번 적으면 다음에도 기억해요.</div>
          <div className="ml-auto flex gap-2">
            <button type="button" onClick={() => fileRef.current?.click()} className="h-10 px-4 rounded-xl bg-[#0F1A30] text-white text-[13px] font-black">② 엑셀 파일 추가</button>
            <input ref={fileRef} type="file" accept=".xlsx,.xls,.xlsm,.csv" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
          </div>
        </div>

        {/* 파일(기사)별 */}
        <div className={`px-6 py-2.5 bg-white border-b border-[#E3E8F0] flex gap-2 overflow-x-auto ${drag ? "bg-[#EEF4FF]" : ""}`}>
          {files.length === 0 ? (
            <button type="button" onClick={() => fileRef.current?.click()} className="w-full h-[84px] rounded-xl border-2 border-dashed border-[#C9D2E0] text-[13px] font-bold text-[#7A879C] hover:bg-[#F5F8FD]">
              기사님 엑셀을 여기로 끌어 놓거나 눌러서 고르세요 (여러 파일 · 여러 시트 가능)
            </button>
          ) : files.map((f, i) => {
            const d = driverOfFile[f.id];
            return (
              <div key={f.id} className="relative shrink-0 w-[270px] rounded-xl border border-[#DCE3EE] bg-white p-2.5 pl-3.5 shadow-[0_1px_2px_rgba(15,26,48,0.06)] overflow-hidden">
                <span className="absolute left-0 inset-y-0 w-[3px]" style={{ background: f.err ? "#D92D20" : d ? "#2D4C82" : "#C9D2E0" }} />
                <div className="text-[11.5px] font-black text-[#1B2B4B] truncate pr-6" title={f.name}><span className="text-[#8FA3C4]" style={NUM}>{String(i + 1).padStart(2, "0")}</span> {f.name}</div>
                {f.err ? <div className="text-[11px] text-[#B42318] mt-1 leading-snug">{f.err}</div> : (
                  <>
                    <div className="text-[11px] text-[#5B6B85] mt-0.5">엑셀: 차량 <b style={NUM}>{f.plate || "-"}</b> · 기사 <b>{f.name2 || "-"}</b> · <b style={NUM}>{f.n}</b>줄</div>
                    <input list="kp-drvsheet-drivers" value={f.driverQ} onChange={(e) => setFileDriver(f.id, e.target.value)} placeholder={f.many ? `차량 끝번호가 같은 기사 ${f.many}명 — 골라 주세요` : "기사관리에서 찾기(차량번호 · 이름)"}
                      className="mt-1.5 w-full h-8 px-2 rounded-lg border border-[#DCE3EE] bg-white text-[12px] outline-none focus:border-[#2D4C82]" />
                    <div className="text-[11px] font-bold mt-1 flex items-center gap-1.5" style={{ color: d ? "#2D4C82" : "#B54708" }}><span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: d ? "#2D4C82" : "#F79009" }} />{d ? `연결됨 · ${d.이름 || ""} ${d.차량번호 || ""}` : "기사관리에 없는 기사예요 — 먼저 등록하거나 골라 주세요"}</div>
                  </>
                )}
                <button type="button" onClick={() => removeFile(f.id)} className="absolute top-1.5 right-1.5 w-5 h-5 rounded-md text-[#9AA9C3] hover:bg-[#EEF1F6] hover:text-[#1B2B4B] text-[11px]" aria-label="파일 빼기">✕</button>
              </div>
            );
          })}
          <datalist id="kp-drvsheet-drivers">{driverOpts.slice(0, 800).map((o) => <option key={o.label + (o.d.id || "")} value={o.label} />)}</datalist>
        </div>

        {/* 표 */}
        <div className="flex-1 min-h-0 overflow-auto">
          {rows.length === 0 ? (
            <div className="h-full grid place-items-center text-center text-[13.5px] text-[#7A879C] px-6">
              <div>
                <div className="mx-auto mb-3 w-12 h-12 rounded-2xl border border-[#C9D2E0] grid place-items-center text-[#2D4C82]"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" /></svg></div>
                기사님 엑셀을 넣으면 여기에 오더 표가 생겨요.<br />
                <span className="text-[12px]">출발지 → 상차지 · 도착지 → 하차지 · 구분/수량/원료/파렛트 → 화물 · 혼적/추가판수/이동품/비고 → 메모로 들어가요.</span>
              </div>
            </div>
          ) : (
            <table className="text-[12.5px] border-separate border-spacing-0 min-w-full">
              <thead className="sticky top-0 z-10">
                <tr className="bg-[#1B2B4B] text-white">
                  <th className="px-2 py-2 w-[34px]"><input type="checkbox" checked={rows.every((r) => r._on)} onChange={(e) => setRows((rs) => rs.map((r) => ({ ...r, _on: e.target.checked })))} /></th>
                  <th className="px-2 py-2 font-extrabold whitespace-nowrap min-w-[120px]">기사</th>
                  <th className="px-2 py-2 font-extrabold whitespace-nowrap min-w-[96px]">확인</th>
                  {COLS.map(([k, h, w, req]) => <th key={k} className="px-2 py-2 font-extrabold whitespace-nowrap" style={{ minWidth: w }}>{h}{req && <span className="text-[#F3D27A]"> *</span>}</th>)}
                  <th className="px-2 py-2 font-extrabold whitespace-nowrap min-w-[92px]">단가 근거</th>
                  <th className="px-2 py-2 w-[34px]" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const f = finalOf(r); const miss = need(r); const dup = dupOf[r._id]; const chk = r._check || [];
                  return (
                    <tr key={r._id} className={r._on ? "bg-white" : "bg-[#F1F3F7] opacity-60"}>
                      <td className="px-2 py-1 border-b border-[#EEF1F6] text-center"><input type="checkbox" checked={r._on} onChange={() => toggle(r._id)} /></td>
                      <td className="px-2 py-1 border-b border-[#EEF1F6] whitespace-nowrap text-[12px]"><span className="text-[#9AA9C3] font-black mr-1.5" style={NUM}>{String((fileIdx[r._file] ?? 0) + 1).padStart(2, "0")}</span>{f.이름 ? <b>{f.이름}</b> : <span className="text-[#B54708]">미지정</span>}</td>
                      <td className="px-2 py-1 border-b border-[#EEF1F6] whitespace-nowrap text-[11.5px] font-black">
                        {miss.length ? <span className="text-[#B54708]">{miss.join(" · ")} 필요</span>
                          : dup ? <span className="text-[#D92D20]" title="같은 송장번호 또는 같은 운행일 · 상차지 · 하차지 · 차량 오더가 있어요">⚠ {dup}</span>
                          : chk.length ? <span className="text-[#B54708]" title={chk.join("\n")}>확인 {chk.length}</span>
                          : <span className="text-[#2D4C82]">✓</span>}
                      </td>
                      {COLS.map(([k, , , req]) => {
                        const v = MONEY.has(k) ? f[k] : r[k];
                        const empty = !String(f[k] ?? "").trim() || (MONEY.has(k) && !Number(f[k]));
                        const warn = (req && empty) || (k === "상차일" && chk.some((x) => /운행일자/.test(x)));
                        return (
                          <td key={k} className="px-1 py-1 border-b border-[#EEF1F6]">
                            <input value={MONEY.has(k) ? fmtMoney(v) : v ?? ""} onChange={(e) => edit(r._id, k, e.target.value)} inputMode={MONEY.has(k) ? "numeric" : undefined}
                              className={`w-full h-8 px-2 rounded-lg border text-[12.5px] outline-none focus:border-[#2D4C82] ${warn ? "bg-[#FFF4C2] border-[#F3D27A]" : "bg-transparent border-transparent hover:border-[#DCE3EE]"} ${MONEY.has(k) ? "text-right" : ""}`}
                              style={MONEY.has(k) || k === "상차일" ? NUM : undefined} title={k === "상차일" && chk.length ? chk.join("\n") : undefined} />
                          </td>
                        );
                      })}
                      <td className="px-2 py-1 border-b border-[#EEF1F6] whitespace-nowrap text-[11.5px] font-bold" title={fareOf[r._id]?.how || ""}>
                        {r._man?.청구운임 || r._man?.기사운임 ? <span className="text-[#5B6B85]">직접 입력</span>
                          : fareOf[r._id]?.near ? <span className="text-[#B54708]">{fareOf[r._id].src} · 이름 비슷</span>
                          : fareOf[r._id] ? <span className="text-[#2D4C82]">{fareOf[r._id].src}</span>
                          : <span className="text-[#9AA9C3]">없음</span>}
                      </td>
                      <td className="px-1 py-1 border-b border-[#EEF1F6]"><button type="button" onClick={() => delRow(r._id)} className="w-7 h-7 rounded-lg text-[#9AA9C3] hover:bg-[#FEE4E2] hover:text-[#D92D20]" aria-label="줄 지우기">✕</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        <div className="px-6 py-3 bg-white border-t border-[#E3E8F0] flex flex-wrap items-center gap-3">
          <div className="text-[13px] text-[#3A4A66]">
            고른 줄 <b style={NUM}>{picked.length}</b>건 · 등록 가능 <b className="text-[#2D4C82]" style={NUM}>{pickedOk.length}</b>건
            {(() => { const ex = picked.filter((r) => dupOf[r._id] === "이미 있음").length; const miss = picked.filter((r) => need(r).length).length; return (<>
              {miss > 0 && <span className="text-[#B54708]"> · 칸이 빠진 {miss}건 빼고</span>}
              {ex > 0 && <span className="text-[#D92D20]"> · 이미 있는 {ex}건 빼고</span>}
              {picked.some((r) => dupOf[r._id] === "표 안 중복") && <span className="text-[#D92D20]"> · 표 안 중복 줄은 확인해 주세요</span>}
            </>); })()}
            <span className="ml-2 text-[#5B6B85]">청구 <b style={NUM}>{sum("청구운임").toLocaleString()}</b>원 · 기사 <b style={NUM}>{sum("기사운임").toLocaleString()}</b>원{noFare > 0 && <span className="text-[#B54708]"> · 운임 없는 {noFare}건(단가표에 없음 — 직접 입력하거나 단가표에 추가)</span>}{nearFare > 0 && <span className="text-[#B54708]"> · 이름이 비슷해서 찾은 단가 {nearFare}건(단가 근거에 마우스를 올려 확인)</span>}</span>
          </div>
          <button type="button" onClick={register} disabled={saving || !pickedOk.length}
            className="ml-auto h-11 px-6 rounded-xl bg-[#0F1A30] text-white text-[14px] font-black disabled:opacity-40">
            {saving ? "등록 중…" : `${pickedOk.length}건 배차완료로 등록`}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
