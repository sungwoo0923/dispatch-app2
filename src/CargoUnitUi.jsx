// ======================= src/CargoUnitUi.jsx =======================
// 📦 2026-12-02 화물 단위 규칙 화면 — 오더등록(PC) · 배차등록(모바일) 화물내용 칸의 [단위 설정] 창(CargoUnitModal) · 오더 폼 안내 줄(CargoUnitHint)
//  (사용자 요청 2026-12-02: 회사관리가 아니라 오더등록 쪽에 — 노선 특수운임처럼 입력하는 자리에서 바로 정한다)
//  계산은 src/cargoUnitCore.js · 저장은 src/cargoUnits.js
import React from "react";
import { useCargoUnits, saveCargoUnit, deleteCargoUnit, cleanRule, ruleError, cargoCalc, suggestRules, TON_MODES, UNIT_PRESETS, LEVEL_LABEL } from "./cargoUnits";
import { isJyCompany } from "./jyOnly";

const won = (n) => Math.round(Number(n) || 0).toLocaleString("ko-KR");
const EMPTY = { 거래처명: "", 상차지명: "", 하차지명: "", 단위: "포", 무게: "", 다른무게: "", 화물이름: "", 톤수: "raw", 사용: true };
const levelOf = (r) => (r.상차지명 && r.하차지명 ? 0 : r.하차지명 ? 1 : r.상차지명 ? 2 : 3);
// 회사별 시작 추천(시트 기록으로 확인한 값) — 규칙이 없을 때만 보인다
const SEEDS = (co) => (isJyCompany(co) ? [{ 거래처명: "만세보령", 단위: "포", 무게: 20, 다른무게: [10], 화물이름: "쌀", 톤수: "raw", note: "구글시트 만세보령 탭 948건 모두 1포 20kg" }] : []);

// ── 오더 폼 안내 줄 ── auto = useCargoAuto 결과
export function CargoUnitHint({ auto, mobile = false, disabled = false }) {
  const c = auto?.calc;
  if (!c) return null;
  const chips = c.alts.length > 1 ? c.alts : [];
  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${mobile ? "px-3 pb-2" : "mt-1"}`} data-cargo-hint="1">
      <span className="text-[12px] font-bold text-emerald-700" title={c.why}>→ {c.cargo} · {won(c.kg)}kg{c.ton ? ` · ${c.ton}` : ""}</span>
      {chips.map((w) => (
        <button key={w} type="button" disabled={disabled} onClick={() => auto.pickKg(w)}
          className={`h-7 px-2 rounded-md border text-[11.5px] font-bold ${w === c.kgPer ? "bg-[#0F1A30] text-white border-[#0F1A30]" : "bg-white text-[#0F1A30] border-[#DCE3EE]"}`}
          aria-label={`1개 ${won(w)}kg로 계산`}>{won(w)}kg</button>
      ))}
    </div>
  );
}

// ── 설정 화면 ──
export default function CargoUnitSettings({ company = "", canEdit = true, mobile = false, orders = [], draft = null }) {
  const rules = useCargoUnits();
  // draft: 오더 폼에서 열면 지금 거래처(· 상차지 · 하차지) — 그 거래처 규칙이 없으면 바로 새 규칙 칸을 연다
  const [edit, setEdit] = React.useState(() => (draft && canEdit && draft.거래처명 && !rules.some((r) => r.거래처명 === draft.거래처명) ? { ...EMPTY, 거래처명: draft.거래처명 } : null)); // { ...규칙, id? }
  // 규칙이 늦게 들어와 보니 그 거래처 규칙이 이미 있으면 새 규칙 칸은 닫는다(목록에서 고치게)
  React.useEffect(() => { if (edit && !edit.id && draft?.거래처명 && edit.거래처명 === draft.거래처명 && !edit.무게 && rules.some((r) => r.거래처명 === draft.거래처명)) setEdit(null); }, [rules]); // eslint-disable-line react-hooks/exhaustive-deps
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState("");
  const done = (t) => { setMsg(t); setTimeout(() => setMsg(""), 3500); };
  const first = String(draft?.거래처명 || "");
  const sorted = React.useMemo(() => [...rules].sort((a, b) => (b.거래처명 === first) - (a.거래처명 === first) || String(a.거래처명).localeCompare(String(b.거래처명), "ko") || levelOf(a) - levelOf(b)), [rules, first]);
  const sugg = React.useMemo(() => {
    const have = new Set(rules.map((r) => `${r.거래처명}|${r.단위}`));
    const seeds = SEEDS(company).filter((s) => !have.has(`${s.거래처명}|${s.단위}`));
    const fromOrders = suggestRules(orders, { have: rules }).map((s) => ({ ...s, 화물이름: "", 톤수: "raw", 다른무게: [], note: `지난 오더 ${s.n}건 중 ${s.hit}건이 1${s.단위} ${won(s.무게)}kg` }));
    return [...seeds, ...fromOrders.filter((s) => !seeds.some((x) => x.거래처명 === s.거래처명 && x.단위 === s.단위))];
  }, [rules, orders, company]);

  const save = async (r) => {
    const err = ruleError(r);
    if (err) { window.alert(err); return; }
    setBusy(true);
    try { await saveCargoUnit(r, { oldId: r.id || "" }); setEdit(null); done(`${r.거래처명} 규칙을 저장했어요`); }
    catch (e) { window.alert(`저장하지 못했어요: ${e?.message || e}`); } finally { setBusy(false); }
  };
  const remove = async (r) => {
    if (!window.confirm(`${r.거래처명} · ${r.단위} 규칙을 지울까요?`)) return;
    setBusy(true);
    try { await deleteCargoUnit(r.id); done("지웠어요"); } catch (e) { window.alert(`지우지 못했어요: ${e?.message || e}`); } finally { setBusy(false); }
  };

  return (
    <div className={`${mobile ? "p-3" : ""} text-[#0F1A30]`} data-cargo-units="1">
      <div className="rounded-2xl border border-[#E3E8F0] bg-white p-4">
        <div className="text-[16px] font-black">화물 단위 규칙</div>
        <p className="mt-1 text-[13.5px] leading-relaxed text-[#3D4C66]">
          화물 1개의 무게를 정해 두면, 오더등록에서 <b>개수만 적어도</b> 화물내용 · 중량 · 차량톤수가 자동으로 들어가요.
          예) 만세보령 1포 20kg → 화물내용에 600 → <b>쌀 600포 · 12,000kg · 12톤</b>
        </p>
        <ul className="mt-2 text-[12.5px] leading-relaxed text-[#4A5A75] list-disc pl-5">
          <li>거래처마다 정하고, 필요하면 상차지 · 하차지까지 좁혀요. 더 좁은 규칙이 먼저예요.</li>
          <li>차량톤수 정하는 법: 무게 그대로(12,000kg → 12톤) · 차량 톤급으로 올림(10,640kg → 11톤) · 비워 두기</li>
          <li>직접 고친 톤수는 다시 덮어쓰지 않아요. 규칙이 없는 거래처는 지금처럼 직접 적으면 돼요.</li>
        </ul>
      </div>

      {sugg.length > 0 && canEdit && (
        <div className="mt-3 rounded-2xl border border-[#BFDBFE] bg-[#EFF6FF] p-4">
          <div className="text-[14px] font-black">추천 규칙</div>
          <div className="mt-2 flex flex-col gap-2">
            {sugg.map((s) => (
              <div key={`${s.거래처명}|${s.단위}`} className="flex flex-wrap items-center gap-2 text-[13.5px]">
                <b>{s.거래처명}</b><span>1{s.단위} = {won(s.무게)}kg{s.화물이름 ? ` · ${s.화물이름}` : ""}</span>
                <span className="text-[12px] text-[#4A5A75]">{s.note}</span>
                <button type="button" disabled={busy} onClick={() => save(cleanRule(s))} className="h-9 px-3 rounded-lg bg-[#0F1A30] text-white text-[13px] font-extrabold">쓰기</button>
                <button type="button" disabled={busy} onClick={() => setEdit({ ...EMPTY, ...cleanRule(s), 다른무게: (s.다른무게 || []).join(", ") })} className="h-9 px-3 rounded-lg border border-[#DCE3EE] bg-white text-[13px] font-extrabold">고쳐서 쓰기</button>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="mt-3 rounded-2xl border border-[#E3E8F0] bg-white overflow-hidden">
        {sorted.length === 0 && <div className="p-4 text-[13.5px] text-[#4A5A75]">아직 규칙이 없어요. [+ 규칙 추가]를 눌러 주세요.</div>}
        {sorted.map((r) => {
          const ex = cargoCalc([r], { ...r, 화물내용: String(r.단위 === "파렛트" ? 14 : 600) });
          return (
            <div key={r.id} className={`flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 border-b border-[#EEF1F6] last:border-0 ${r.사용 ? "" : "opacity-50"}`}>
              <div className="min-w-[140px]"><div className="text-[14.5px] font-black">{r.거래처명}</div><div className="text-[11.5px] text-[#4A5A75]">{LEVEL_LABEL[levelOf(r)]}{r.상차지명 ? ` · ${r.상차지명}` : ""}{r.하차지명 ? ` → ${r.하차지명}` : ""}</div></div>
              <div className="text-[14px] font-bold">1{r.단위} = {won(r.무게)}kg{r.다른무게.length ? <span className="text-[12px] font-medium text-[#4A5A75]"> (다른 무게 {r.다른무게.map(won).join(" · ")}kg)</span> : null}</div>
              <div className="text-[13px] text-[#3D4C66]">{r.화물이름 ? `${r.화물이름} · ` : ""}{TON_MODES.find((m) => m.key === r.톤수)?.label}</div>
              {ex && <div className="text-[12.5px] font-bold text-emerald-700">{ex.count} 입력 → {ex.cargo} · {won(ex.kg)}kg{ex.ton ? ` · ${ex.ton}` : ""}</div>}
              {canEdit && (
                <div className="ml-auto flex gap-2">
                  <button type="button" disabled={busy} onClick={() => setEdit({ ...r, 다른무게: r.다른무게.join(", ") })} className="h-9 px-3 rounded-lg border border-[#DCE3EE] text-[13px] font-extrabold">고치기</button>
                  <button type="button" disabled={busy} onClick={() => remove(r)} className="h-9 px-3 rounded-lg border border-[#DCE3EE] text-[13px] font-extrabold text-[#B91C1C]">지우기</button>
                </div>
              )}
            </div>
          );
        })}
      </div>

      {canEdit && !edit && (
        <button type="button" onClick={() => setEdit({ ...EMPTY })} className="mt-3 h-11 px-5 rounded-xl bg-[#0F1A30] text-white text-[14px] font-extrabold">+ 규칙 추가</button>
      )}
      {msg && <div className="mt-2 text-[13px] font-extrabold text-[#059669]">✓ {msg}</div>}

      {edit && <RuleEditor value={edit} onChange={setEdit} onCancel={() => setEdit(null)} onSave={() => save(edit)} busy={busy} mobile={mobile} />}
    </div>
  );
}

function Field({ label, children, hint }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[12.5px] font-bold text-[#4A5A75]">{label}</span>
      {children}
      {hint && <span className="text-[11.5px] text-[#7A89A3]">{hint}</span>}
    </label>
  );
}
function RuleEditor({ value: v, onChange, onCancel, onSave, busy, mobile }) {
  const set = (k, x) => onChange({ ...v, [k]: x });
  const inp = "h-11 px-3 rounded-xl border border-[#DCE3EE] text-[14px] font-bold text-[#0F1A30] bg-white";
  const ex = cargoCalc([cleanRule(v)], { ...v, 화물내용: String(v.단위 === "파렛트" ? 14 : 600) });
  return (
    <div className="mt-3 rounded-2xl border-2 border-[#0F1A30] bg-white p-4">
      <div className="text-[15px] font-black">{v.id ? "규칙 고치기" : "규칙 추가"}</div>
      <div className={`mt-3 grid gap-3 ${mobile ? "grid-cols-1" : "grid-cols-3"}`}>
        <Field label="거래처 (필수)"><input className={inp} value={v.거래처명} onChange={(e) => set("거래처명", e.target.value)} placeholder="예: 만세보령" /></Field>
        <Field label="상차지 (비우면 전체)"><input className={inp} value={v.상차지명} onChange={(e) => set("상차지명", e.target.value)} placeholder="전체" /></Field>
        <Field label="하차지 (비우면 전체)"><input className={inp} value={v.하차지명} onChange={(e) => set("하차지명", e.target.value)} placeholder="전체" /></Field>
        <Field label="단위">
          <input className={inp} list="cu-units" value={v.단위} onChange={(e) => set("단위", e.target.value)} placeholder="포" />
          <datalist id="cu-units">{UNIT_PRESETS.map((u) => <option key={u} value={u} />)}</datalist>
        </Field>
        <Field label="1개 무게 (kg)"><input className={inp} inputMode="decimal" value={v.무게} onChange={(e) => set("무게", e.target.value.replace(/[^\d.]/g, ""))} placeholder="예: 20" /></Field>
        <Field label="다른 무게 (kg · 쉼표로)" hint="오더에서 버튼으로 바꿔요"><input className={inp} value={v.다른무게} onChange={(e) => set("다른무게", e.target.value)} placeholder="예: 10" /></Field>
        <Field label="화물 이름 (선택)" hint="화물내용 앞에 붙어요"><input className={inp} value={v.화물이름} onChange={(e) => set("화물이름", e.target.value)} placeholder="예: 쌀" /></Field>
        <div className={`flex flex-col gap-1 ${mobile ? "" : "col-span-2"}`}>
          <span className="text-[12.5px] font-bold text-[#4A5A75]">차량톤수 정하는 법</span>
          <div className="flex flex-wrap gap-2">
            {TON_MODES.map((m) => (
              <button key={m.key} type="button" onClick={() => set("톤수", m.key)} aria-pressed={v.톤수 === m.key}
                className={`h-11 px-3 rounded-xl border text-[13px] font-extrabold ${v.톤수 === m.key ? "bg-[#0F1A30] text-white border-[#0F1A30]" : "bg-white text-[#0F1A30] border-[#DCE3EE]"}`}>
                {m.label} <span className="font-medium opacity-80">· {m.desc}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
      <label className="mt-3 flex items-center gap-2 text-[13.5px] font-bold"><input type="checkbox" checked={v.사용 !== false} onChange={(e) => set("사용", e.target.checked)} /> 사용</label>
      {ex && <div className="mt-2 text-[13px] font-bold text-emerald-700">미리보기: {ex.count} 입력 → {ex.cargo} · {won(ex.kg)}kg{ex.ton ? ` · ${ex.ton}` : ""}</div>}
      <div className="mt-3 flex gap-2">
        <button type="button" disabled={busy} onClick={onSave} className="h-11 px-5 rounded-xl bg-[#0F1A30] text-white text-[14px] font-extrabold">저장</button>
        <button type="button" disabled={busy} onClick={onCancel} className="h-11 px-5 rounded-xl border border-[#DCE3EE] text-[14px] font-extrabold">취소</button>
      </div>
    </div>
  );
}

// ── 오더 폼에서 여는 창 ── 바깥을 눌러도 닫히지 않는다(× · Esc)
export function CargoUnitModal({ open, onClose, mobile = false, canEdit = true, orders = [], company = "", draft = null }) {
  React.useEffect(() => {
    if (!open) return undefined;
    const k = (e) => { if (e.key === "Escape") { e.stopPropagation(); onClose?.(); } };
    window.addEventListener("keydown", k, true);
    return () => window.removeEventListener("keydown", k, true);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className={`fixed inset-0 z-[100060] bg-[#0B1428]/55 flex ${mobile ? "items-end" : "items-center justify-center p-4"}`} data-cargo-modal="1">
      <div role="dialog" aria-modal="true" aria-label="화물 단위 설정" className={`bg-[#F4F6FA] w-full ${mobile ? "max-h-[92vh] rounded-t-2xl" : "max-w-[900px] max-h-[88vh] rounded-2xl"} overflow-y-auto shadow-2xl`}>
        <div className="sticky top-0 z-10 flex items-center justify-between px-4 h-14 bg-[#0F1A30] text-white">
          <span className="text-[16px] font-black">화물 단위 설정</span>
          <button type="button" onClick={onClose} aria-label="닫기" className="w-11 h-11 -mr-2 flex items-center justify-center text-[22px] font-bold">×</button>
        </div>
        <div className={mobile ? "" : "p-4"}>
          <CargoUnitSettings company={company} canEdit={canEdit} mobile={mobile} orders={orders} draft={draft} />
        </div>
      </div>
    </div>
  );
}
