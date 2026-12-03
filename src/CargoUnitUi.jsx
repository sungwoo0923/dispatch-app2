// ======================= src/CargoUnitUi.jsx =======================
// 📦 2026-12-02 화물 단위 규칙 화면 — 오더등록(PC) · 배차등록(모바일) 화물내용 칸의 [단위 설정] 창(CargoUnitModal) · 오더 폼 안내 줄(CargoUnitHint)
//  (사용자 요청 2026-12-02: 회사관리가 아니라 오더등록 쪽에 · "깔끔하고 정돈되게" — 설명 한 줄 · 표 목록 · 꼭 필요한 3칸 먼저, 나머지는 [더 설정])
//  계산은 src/cargoUnitCore.js · 저장은 src/cargoUnits.js
import React from "react";
import { createPortal } from "react-dom";
import { useCargoUnits, saveCargoUnit, deleteCargoUnit, cleanRule, ruleError, cargoCalc, TON_MODES, UNIT_PRESETS } from "./cargoUnits";
import { isJyCompany } from "./jyOnly";

const won = (n) => Math.round(Number(n) || 0).toLocaleString("ko-KR");
const EMPTY = { 거래처명: "", 상차지명: "", 하차지명: "", 단위: "포", 무게: "", 다른무게: "", 화물이름: "", 톤수: "raw", 사용: true };
const levelOf = (r) => (r.상차지명 && r.하차지명 ? 0 : r.하차지명 ? 1 : r.상차지명 ? 2 : 3);
const TON_SHORT = { raw: "무게 그대로", grade: "톤급 올림", none: "톤수 비움" };
const sampleN = (r) => (/파렛|파레/.test(r.단위) ? 14 : r.무게 >= 100 ? 10 : 600);
// 회사별 시작 추천(시트 기록으로 확인한 값) — 그 거래처 규칙이 없을 때만 보인다
const SEEDS = (co) => (isJyCompany(co) ? [{ 거래처명: "만세보령", 단위: "포", 무게: 20, 다른무게: [10], 화물이름: "쌀", 톤수: "raw", note: "시트 948건 모두 20kg" }] : []);
const routeText = (r) => [r.상차지명, r.하차지명].filter(Boolean).join(" → ");

// ── 오더 폼 안내 줄 ── auto = useCargoAuto 결과 · 한 줄: "12,000kg · 12톤"  [20kg | 10kg]
export function CargoUnitHint({ auto, mobile = false, disabled = false }) {
  const c = auto?.calc;
  if (!c) return null;
  return (
    <div className={`flex items-center justify-between gap-2 ${mobile ? "px-3 pb-2 pt-1" : "mt-1.5"}`} data-cargo-hint="1">
      <span className="text-[12px] font-semibold text-[#5B6B85] truncate" title={c.why}>
        <span className="text-[#0F7B5F] font-bold">{won(c.kg)}kg{c.ton ? ` · ${c.ton}` : ""}</span>
        <span className="ml-1.5 text-[#8A97AD]">{won(c.kgPer)}kg × {won(c.count)}</span>
      </span>
      {c.alts.length > 1 && (
        <span className="shrink-0 inline-flex rounded-md border border-[#DCE3EE] bg-white p-0.5" role="group" aria-label="1개 무게">
          {c.alts.map((w) => (
            <button key={w} type="button" disabled={disabled} onClick={() => auto.pickKg(w)} aria-pressed={w === c.kgPer}
              className={`h-6 px-2 rounded text-[11px] font-bold ${w === c.kgPer ? "bg-[#0F1A30] text-white" : "text-[#5B6B85] hover:text-[#0F1A30]"}`}>{won(w)}kg</button>
          ))}
        </span>
      )}
    </div>
  );
}

// ── 설정 화면 ──
export default function CargoUnitSettings({ company = "", canEdit = true, mobile = false, draft = null }) {
  const rules = useCargoUnits();
  // draft: 오더 폼에서 열면 지금 거래처 — 그 거래처 규칙이 없으면 바로 새 규칙 칸을 연다
  const [edit, setEdit] = React.useState(() => (draft && canEdit && draft.거래처명 && !rules.some((r) => r.거래처명 === draft.거래처명) && !SEEDS(company).some((s) => s.거래처명 === draft.거래처명) ? { ...EMPTY, 거래처명: draft.거래처명 } : null));
  React.useEffect(() => { if (edit && !edit.id && draft?.거래처명 && edit.거래처명 === draft.거래처명 && !edit.무게 && rules.some((r) => r.거래처명 === draft.거래처명)) setEdit(null); }, [rules]); // eslint-disable-line react-hooks/exhaustive-deps
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState("");
  const done = (t) => { setMsg(t); setTimeout(() => setMsg(""), 3000); };
  const first = String(draft?.거래처명 || "");
  const sorted = React.useMemo(() => [...rules].sort((a, b) => (b.거래처명 === first) - (a.거래처명 === first) || String(a.거래처명).localeCompare(String(b.거래처명), "ko") || levelOf(a) - levelOf(b)), [rules, first]);
  const sugg = React.useMemo(() => SEEDS(company).filter((s) => !rules.some((r) => r.거래처명 === s.거래처명 && r.단위 === s.단위)), [rules, company]);

  const save = async (r) => {
    const err = ruleError(r);
    if (err) { window.alert(err); return; }
    setBusy(true);
    try { await saveCargoUnit(r, { oldId: r.id || "" }); setEdit(null); done("저장했어요"); }
    catch (e) { window.alert(`저장하지 못했어요: ${e?.message || e}`); } finally { setBusy(false); }
  };
  const remove = async (r) => {
    if (!window.confirm(`${r.거래처명} 규칙을 지울까요?`)) return;
    setBusy(true);
    try { await deleteCargoUnit(r.id); setEdit(null); done("지웠어요"); } catch (e) { window.alert(`지우지 못했어요: ${e?.message || e}`); } finally { setBusy(false); }
  };

  return (
    <div className="text-[#0F1A30]" data-cargo-units="1">
      <p className="text-[13.5px] text-[#5B6B85]">거래처마다 화물 1개 무게를 정해 두면, 화물내용에 <b className="text-[#0F1A30]">개수만</b> 적어도 무게 · 톤수가 자동으로 들어가요.</p>

      {canEdit && sugg.map((s) => (
        <div key={s.거래처명} className="mt-3 flex items-center gap-3 rounded-xl border border-[#D6E4FF] bg-[#F3F7FF] px-4 py-3">
          <div className="min-w-0 flex-1">
            <div className="text-[13.5px] font-bold">추천 · {s.거래처명} 1{s.단위} {won(s.무게)}kg</div>
            <div className="text-[12px] text-[#5B6B85]">{s.note}</div>
          </div>
          <button type="button" disabled={busy} onClick={() => save(cleanRule(s))} className="h-9 px-4 rounded-lg bg-[#0F1A30] text-white text-[13px] font-bold">쓰기</button>
        </div>
      ))}

      <div className="mt-3 rounded-xl border border-[#E3E8F0] bg-white overflow-hidden">
        {!mobile && sorted.length > 0 && (
          <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)_64px] gap-3 px-4 h-9 items-center bg-[#F7F9FC] text-[12px] font-semibold text-[#7A89A3]">
            <span>거래처</span><span>1개 무게</span><span>톤수</span><span>예시</span><span />
          </div>
        )}
        {sorted.length === 0 && <div className="px-4 py-6 text-center text-[13.5px] text-[#7A89A3]">아직 규칙이 없어요</div>}
        {sorted.map((r) => {
          const ex = cargoCalc([r], { ...r, 화물내용: String(sampleN(r)) });
          const on = edit?.id === r.id;
          const row = mobile ? (
            <div className="px-4 py-3 flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-bold truncate">{r.거래처명}{routeText(r) && <span className="ml-1 text-[12px] font-medium text-[#7A89A3]">{routeText(r)}</span>}</div>
                <div className="text-[12.5px] text-[#5B6B85]">1{r.단위} {won(r.무게)}kg{r.다른무게.length ? ` (${r.다른무게.map(won).join("·")}kg)` : ""} · {TON_SHORT[r.톤수]}</div>
              </div>
              {canEdit && <button type="button" disabled={busy} onClick={() => setEdit(on ? null : { ...r, 다른무게: r.다른무게.join(", ") })} className="h-9 px-3 rounded-lg border border-[#DCE3EE] text-[13px] font-bold">{on ? "닫기" : "수정"}</button>}
            </div>
          ) : (
            <div className="grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.3fr)_64px] gap-3 px-4 py-3 items-center text-[13.5px]">
              <span className="min-w-0 truncate font-bold">{r.거래처명}{routeText(r) && <span className="ml-1.5 text-[12px] font-medium text-[#7A89A3]">{routeText(r)}</span>}</span>
              <span>1{r.단위} {won(r.무게)}kg{r.다른무게.length ? <span className="text-[12px] text-[#7A89A3]"> · {r.다른무게.map(won).join("·")}kg</span> : null}</span>
              <span className="text-[#5B6B85]">{TON_SHORT[r.톤수]}</span>
              <span className="text-[#5B6B85] truncate">{ex ? `${won(ex.count)}${r.단위} → ${ex.ton || `${won(ex.kg)}kg`}` : "-"}</span>
              <span className="text-right">{canEdit && <button type="button" disabled={busy} onClick={() => setEdit(on ? null : { ...r, 다른무게: r.다른무게.join(", ") })} className="h-8 px-3 rounded-lg border border-[#DCE3EE] text-[12.5px] font-bold hover:bg-[#F7F9FC]">{on ? "닫기" : "수정"}</button>}</span>
            </div>
          );
          return (
            <div key={r.id} className={`border-t border-[#EEF1F6] first:border-t-0 ${on ? "bg-[#FAFBFD]" : ""}`}>
              {row}
              {on && <RuleEditor value={edit} onChange={setEdit} onCancel={() => setEdit(null)} onSave={() => save(edit)} onDelete={() => remove(r)} busy={busy} mobile={mobile} />}
            </div>
          );
        })}
      </div>

      {canEdit && edit && !edit.id && (
        <div className="mt-3 rounded-xl border border-[#E3E8F0] bg-white">
          <div className="px-4 pt-3 text-[14px] font-bold">새 규칙</div>
          <RuleEditor value={edit} onChange={setEdit} onCancel={() => setEdit(null)} onSave={() => save(edit)} busy={busy} mobile={mobile} />
        </div>
      )}
      <div className="mt-3 flex items-center gap-3">
        {canEdit && !(edit && !edit.id) && (
          <button type="button" onClick={() => setEdit({ ...EMPTY, 거래처명: first && !rules.some((r) => r.거래처명 === first) ? first : "" })} className="h-10 px-4 rounded-lg border border-[#0F1A30] text-[13.5px] font-bold">+ 규칙 추가</button>
        )}
        {msg && <span className="text-[13px] font-bold text-[#0F7B5F]">✓ {msg}</span>}
      </div>
    </div>
  );
}

function RuleEditor({ value: v, onChange, onCancel, onSave, onDelete, busy, mobile }) {
  const [more, setMore] = React.useState(!!(v.상차지명 || v.하차지명 || String(v.다른무게 || "").trim() || v.화물이름));
  const set = (k, x) => onChange({ ...v, [k]: x });
  const inp = "h-10 w-full px-3 rounded-lg border border-[#DCE3EE] text-[14px] text-[#0F1A30] bg-white focus:outline-none focus:border-[#0F1A30]";
  const lab = "text-[12px] font-semibold text-[#7A89A3]";
  const ex = cargoCalc([cleanRule(v)], { ...v, 화물내용: String(sampleN(cleanRule(v))) });
  const grid = mobile ? "grid grid-cols-1 gap-3" : "grid grid-cols-3 gap-3";
  return (
    <div className="px-4 pb-4 pt-3">
      <div className={grid}>
        <label className="flex flex-col gap-1"><span className={lab}>거래처</span><input className={inp} value={v.거래처명} onChange={(e) => set("거래처명", e.target.value)} placeholder="예: 만세보령" /></label>
        <label className="flex flex-col gap-1"><span className={lab}>단위</span>
          <input className={inp} list="cu-units" value={v.단위} onChange={(e) => set("단위", e.target.value)} placeholder="포" />
          <datalist id="cu-units">{UNIT_PRESETS.map((u) => <option key={u} value={u} />)}</datalist>
        </label>
        <label className="flex flex-col gap-1"><span className={lab}>1개 무게 (kg)</span><input className={inp} inputMode="decimal" value={v.무게} onChange={(e) => set("무게", e.target.value.replace(/[^\d.]/g, ""))} placeholder="예: 20" /></label>
      </div>

      <div className="mt-3 flex flex-col gap-1">
        <span className={lab}>톤수</span>
        <div className="inline-flex self-start rounded-lg border border-[#DCE3EE] bg-[#F7F9FC] p-0.5" role="group" aria-label="톤수 정하는 법">
          {TON_MODES.map((m) => (
            <button key={m.key} type="button" onClick={() => set("톤수", m.key)} aria-pressed={v.톤수 === m.key}
              className={`h-9 px-3 rounded-md text-[13px] font-bold ${v.톤수 === m.key ? "bg-white text-[#0F1A30] shadow-sm" : "text-[#7A89A3]"}`}>{TON_SHORT[m.key]}</button>
          ))}
        </div>
        <span className="text-[12px] text-[#7A89A3]">{TON_MODES.find((m) => m.key === v.톤수)?.desc}</span>
      </div>

      <button type="button" onClick={() => setMore((x) => !x)} className="mt-3 text-[12.5px] font-bold text-[#5B6B85]" aria-expanded={more}>{more ? "− 더 설정 닫기" : "+ 더 설정 (하차지 · 다른 무게 · 화물 이름)"}</button>
      {more && (
        <div className={`mt-2 ${mobile ? "grid grid-cols-1 gap-3" : "grid grid-cols-4 gap-3"}`}>
          <label className="flex flex-col gap-1"><span className={lab}>상차지 (비우면 전체)</span><input className={inp} value={v.상차지명} onChange={(e) => set("상차지명", e.target.value)} /></label>
          <label className="flex flex-col gap-1"><span className={lab}>하차지 (비우면 전체)</span><input className={inp} value={v.하차지명} onChange={(e) => set("하차지명", e.target.value)} /></label>
          <label className="flex flex-col gap-1"><span className={lab}>다른 무게 (kg)</span><input className={inp} value={v.다른무게} onChange={(e) => set("다른무게", e.target.value)} placeholder="예: 10" /></label>
          <label className="flex flex-col gap-1"><span className={lab}>화물 이름</span><input className={inp} value={v.화물이름} onChange={(e) => set("화물이름", e.target.value)} placeholder="예: 쌀" /></label>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {ex && <span className="mr-auto text-[13px] text-[#5B6B85]">미리보기 <b className="text-[#0F1A30]">{won(ex.count)} → {ex.cargo} · {won(ex.kg)}kg{ex.ton ? ` · ${ex.ton}` : ""}</b></span>}
        {!ex && <span className="mr-auto" />}
        {onDelete && <button type="button" disabled={busy} onClick={onDelete} className="h-10 px-4 rounded-lg text-[13.5px] font-bold text-[#B91C1C]">지우기</button>}
        <button type="button" disabled={busy} onClick={onCancel} className="h-10 px-4 rounded-lg border border-[#DCE3EE] text-[13.5px] font-bold">취소</button>
        <button type="button" disabled={busy} onClick={onSave} className="h-10 px-5 rounded-lg bg-[#0F1A30] text-white text-[13.5px] font-bold">저장</button>
      </div>
    </div>
  );
}

// ── 오더 폼에서 여는 창 ── 바깥을 눌러도 닫히지 않는다(× · Esc)
//  🛠 2026-12-03 화면 맨 위 층(document.body)에 그린다 — 오더 폼 안에 그리면 폼을 감싼 틀(transform) 때문에 창이 그 틀에 갇혀
//   가운데에 뜨지 않고 뒤쪽 입력칸(상차방법 · 지급방식 …)이 창 위로 비쳤다(사용자 화면 캡처)
export function CargoUnitModal({ open, onClose, mobile = false, canEdit = true, company = "", draft = null }) {
  React.useEffect(() => {
    if (!open) return undefined;
    const k = (e) => { if (e.key === "Escape") { e.stopPropagation(); onClose?.(); } };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [open, onClose]);
  if (!open) return null;
  return createPortal(
    <div className={`fixed inset-0 z-[100060] bg-[#0B1428]/50 flex ${mobile ? "items-end" : "items-center justify-center p-4"}`} data-cargo-modal="1">
      <div role="dialog" aria-modal="true" aria-label="화물 단위" className={`bg-white w-full ${mobile ? "max-h-[92vh] rounded-t-2xl" : "max-w-[760px] max-h-[86vh] rounded-2xl"} overflow-y-auto shadow-2xl`}>
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 h-14 bg-white border-b border-[#EEF1F6]">
          <span className="text-[17px] font-black text-[#0F1A30]">화물 단위</span>
          <button type="button" onClick={onClose} aria-label="닫기" className="w-11 h-11 -mr-2 flex items-center justify-center text-[24px] leading-none text-[#5B6B85] hover:text-[#0F1A30]">×</button>
        </div>
        <div className="px-5 py-4">
          <CargoUnitSettings company={company} canEdit={canEdit} mobile={mobile} draft={draft} />
        </div>
      </div>
    </div>,
    document.body,
  );
}
