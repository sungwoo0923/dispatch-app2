// ======================= src/xlsxColumnPicker.jsx =======================
// 📑 2026-12-02 엑셀 내려받기 '칸 고르기' 창 — src/xlsxPicker.js(writeFile) · src/xlsxSave.js(saveWorkbook)가 부른다
//  · 받을 칸에 체크 · ↑↓ 로 순서 바꾸기 · [전체 선택] · [처음대로] · 고른 칸은 같은 엑셀(파일 이름 · 칸 이름이 같은 것)에서 기억
//  · 시트가 여러 개면 위 탭으로 시트마다 고른다 · Esc = 취소 · Enter = 내려받기
//  계산은 src/xlsxColumnsCore.js
import React from "react";
import { createRoot } from "react-dom/client";
import { pickableSheets, applyPick, skipByName, memoryKey } from "./xlsxColumnsCore";

const LS = "kp_xlsx_cols_v1";
const readMem = () => { try { return JSON.parse(localStorage.getItem(LS) || "{}") || {}; } catch { return {}; } };
const writeMem = (m) => { try { const keys = Object.keys(m); if (keys.length > 300) keys.slice(0, keys.length - 300).forEach((k) => delete m[k]); localStorage.setItem(LS, JSON.stringify(m)); } catch { /* 기억 못 해도 내려받기는 그대로 */ } };

let busy = false;
export function pickWorkbookColumns(X, wb, fileName) {
  if (skipByName(fileName) || typeof document === "undefined" || window.__kpXlsxNoPick) return Promise.resolve(wb);
  const sheets = pickableSheets(X, wb);
  if (!sheets.length || busy) return Promise.resolve(wb);
  busy = true;
  return new Promise((resolve) => {
    const host = document.createElement("div");
    host.setAttribute("data-kp", "xlsx-picker-host");
    document.body.appendChild(host);
    const root = createRoot(host);
    const done = (picks) => {
      busy = false;
      setTimeout(() => { try { root.unmount(); host.remove(); } catch { /* 무시 */ } }, 0);
      if (!picks) { resolve(null); return; }
      try { resolve(applyPick(X, wb, picks)); } catch { resolve(wb); }
    };
    root.render(<Picker sheets={sheets} fileName={fileName} onDone={done} />);
  });
}

function Picker({ sheets, fileName, onDone }) {
  const mem = React.useMemo(readMem, []);
  // 시트마다 [{ ci, label, on }] (보이는 순서 = 엑셀 칸 순서)
  const initial = React.useCallback((s, useMem = true) => {
    const saved = useMem ? mem[memoryKey(fileName, s)] : null;
    if (Array.isArray(saved) && saved.length) {
      const byLabel = new Map(s.cols.map((c) => [c.label, c]));
      const ordered = saved.map((l) => byLabel.get(l)).filter(Boolean);
      const rest = s.cols.filter((c) => !saved.includes(c.label));
      return [...ordered.map((c) => ({ ...c, on: true })), ...rest.map((c) => ({ ...c, on: false }))];
    }
    return s.cols.map((c) => ({ ...c, on: true }));
  }, [mem, fileName]);
  const [state, setState] = React.useState(() => Object.fromEntries(sheets.map((s) => [s.name, initial(s)])));
  const [tab, setTab] = React.useState(sheets[0].name);
  const [q, setQ] = React.useState("");
  const list = state[tab] || [];
  const set = (fn) => setState((st) => ({ ...st, [tab]: fn(st[tab]) }));
  const onCount = list.filter((c) => c.on).length;
  const remembered = sheets.some((s) => Array.isArray(mem[memoryKey(fileName, s)]));
  const move = (i, d) => set((l) => { const j = i + d; if (j < 0 || j >= l.length) return l; const n = [...l]; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const submit = () => {
    if (sheets.some((s) => !(state[s.name] || []).some((c) => c.on))) return;
    const m = readMem(); const picks = {};
    sheets.forEach((s) => {
      const l = state[s.name];
      picks[s.name] = l.filter((c) => c.on).map((c) => c.ci);
      const all = l.every((c) => c.on) && l.every((c, i) => c.ci === s.cols[i].ci);
      const k = memoryKey(fileName, s);
      if (all) delete m[k]; else m[k] = l.filter((c) => c.on).map((c) => c.label);
    });
    writeMem(m);
    onDone(picks);
  };
  React.useEffect(() => {
    const k = (e) => {
      if (e.key === "Escape") { e.stopPropagation(); onDone(null); }
      else if (e.key === "Enter" && !e.isComposing && e.target?.tagName !== "INPUT") { e.preventDefault(); submit(); }
    };
    window.addEventListener("keydown", k, true); return () => window.removeEventListener("keydown", k, true);
  });
  const shownIdx = list.map((c, i) => i).filter((i) => !q.trim() || list[i].label.toLowerCase().includes(q.trim().toLowerCase()));
  const noneOn = sheets.some((s) => !(state[s.name] || []).some((c) => c.on));
  const nice = String(fileName || "엑셀").replace(/\.xlsx?$/i, "");
  return (
    <div className="fixed inset-0 z-[2147483000] bg-[#0F1A30]/45 flex items-center justify-center p-4" onMouseDown={(e) => { if (e.target === e.currentTarget) onDone(null); }} data-kp="xlsx-picker">
      <div className="w-full max-w-[520px] max-h-[88vh] flex flex-col rounded-[22px] bg-white shadow-[0_24px_60px_rgba(15,26,48,.35)] overflow-hidden" role="dialog" aria-modal="true" aria-label="엑셀로 받을 칸 고르기">
        <div className="px-5 pt-5 pb-3 bg-[#0F1A30] text-white">
          <div className="text-[10.5px] font-extrabold tracking-[0.22em] text-[#8FB0F0]">EXCEL EXPORT</div>
          <div className="mt-0.5 text-[18px] font-black">엑셀로 받을 칸 고르기</div>
          <div className="mt-0.5 text-[12.5px] text-white/60 truncate" title={nice}>{nice}</div>
        </div>
        {sheets.length > 1 && (
          <div className="px-4 pt-3 flex flex-wrap gap-1.5" role="tablist">
            {sheets.map((s) => {
              const n = (state[s.name] || []).filter((c) => c.on).length;
              return <button key={s.name} type="button" role="tab" aria-selected={tab === s.name} onClick={() => { setTab(s.name); setQ(""); }}
                className={`h-8 px-3 rounded-lg text-[12.5px] font-black ${tab === s.name ? "bg-[#0F1A30] text-white" : "bg-[#F1F4F9] text-[#5B6B85]"}`}>{s.name} <span className="opacity-60">{n}/{s.cols.length}</span></button>;
            })}
          </div>
        )}
        <div className="px-4 pt-3 pb-2 flex items-center gap-1.5">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="칸 이름 찾기" data-kp="xlsx-picker-q"
            className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-[#DCE3EE] bg-[#F7F9FC] text-[13px] font-bold outline-none focus:border-[#2D4C82] focus:bg-white" />
          <button type="button" onClick={() => set((l) => l.map((c) => ({ ...c, on: true })))} className="h-9 px-2.5 rounded-lg border border-[#DCE3EE] text-[12px] font-black text-[#1B2B4B]">전체 선택</button>
          <button type="button" onClick={() => set((l) => l.map((c) => ({ ...c, on: false })))} className="h-9 px-2.5 rounded-lg border border-[#DCE3EE] text-[12px] font-black text-[#5B6B85]">전체 해제</button>
          <button type="button" onClick={() => setState((st) => ({ ...st, [tab]: initial(sheets.find((s) => s.name === tab), false) }))} title="모든 칸 · 원래 순서로" className="h-9 px-2.5 rounded-lg border border-[#DCE3EE] text-[12px] font-black text-[#5B6B85]">처음대로</button>
        </div>
        <div className="px-3 pb-2 overflow-auto flex-1" data-kp="xlsx-picker-list">
          {shownIdx.map((i) => {
            const c = list[i];
            return (
              <div key={c.ci} className={`h-10 px-2 rounded-xl flex items-center gap-2 ${c.on ? "" : "opacity-55"} hover:bg-[#F5F8FD]`}>
                <label className="flex-1 min-w-0 flex items-center gap-2.5 cursor-pointer">
                  <input type="checkbox" checked={c.on} onChange={() => set((l) => l.map((x, j) => (j === i ? { ...x, on: !x.on } : x)))} className="w-[18px] h-[18px] accent-[#0F1A30]" />
                  <span className="text-[14px] font-bold text-[#0F1A30] truncate">{c.label}</span>
                </label>
                {!q.trim() && <>
                  <button type="button" aria-label={`${c.label} 위로`} disabled={i === 0} onClick={() => move(i, -1)} className="w-7 h-7 rounded-lg grid place-items-center text-[#7A8AA6] hover:bg-[#EAEFF6] disabled:opacity-25">↑</button>
                  <button type="button" aria-label={`${c.label} 아래로`} disabled={i === list.length - 1} onClick={() => move(i, 1)} className="w-7 h-7 rounded-lg grid place-items-center text-[#7A8AA6] hover:bg-[#EAEFF6] disabled:opacity-25">↓</button>
                </>}
              </div>
            );
          })}
          {!shownIdx.length && <div className="py-8 text-center text-[12.5px] text-[#9AA9C3]">‘{q}’ 칸이 없어요</div>}
        </div>
        <div className="px-5 py-3.5 border-t border-[#EEF1F6] flex items-center gap-2">
          <div className="mr-auto text-[12.5px] font-bold text-[#5B6B85]">
            {onCount}/{list.length}칸 받기{remembered && <span className="ml-1.5 text-[#4B6CB7]">· 지난번 고른 칸</span>}
            <div className="text-[11.5px] font-semibold text-[#9AA9C3]">고른 칸은 다음에도 기억해요</div>
          </div>
          <button type="button" onClick={() => onDone(null)} className="h-10 px-4 rounded-xl border border-[#DCE3EE] text-[13.5px] font-black text-[#5B6B85]">취소</button>
          <button type="button" onClick={submit} disabled={noneOn} data-kp="xlsx-picker-ok" className="h-10 px-5 rounded-xl bg-[#0F1A30] text-white text-[13.5px] font-black disabled:opacity-40">내려받기</button>
        </div>
      </div>
    </div>
  );
}
