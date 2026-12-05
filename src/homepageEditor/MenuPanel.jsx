// ======================= src/homepageEditor/MenuPanel.jsx =======================
// 🧱 2026-12-05 왼쪽 "메뉴" — 상단 메뉴 · 속메뉴 만들기 / 이름 바꾸기 / 순서(끌어서) / 다른 메뉴로 옮기기 / 삭제,
//   메뉴 화면의 섹션 순서(끌어서 · 가운데에 놓으면 자리 바꾸기) · 숨기기 · 복제
import React from "react";
import { ChevronDown, ChevronRight, Eye, EyeOff, Copy, Trash2, Plus, GripVertical, ArrowLeftRight, Pencil, Layers, Sparkles, X, Check, FolderInput } from "lucide-react";
import { kpConfirm } from "../kpDialog";
import { Sec, Hint, LazyInput, TplThumb, useListDnd, SECTION_TPLS, cls, inp, btn, btnDark, btnBlue } from "./ui";

// 속메뉴 만들기 — ① 이름 ② 화면 구성 고르기 ③ (선택) AI로 글 채우기
export function SubmenuWizard({ menu, menus, onClose, send, ai, toast }) {
  const [step, setStep] = React.useState(1);
  const [label, setLabel] = React.useState("");
  const [kind, setKind] = React.useState("section-pagehero");
  const [useAi, setUseAi] = React.useState(false);
  const [prompt, setPrompt] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const m = menus.find((x) => x.id === menu);
  const make = async () => {
    if (!label.trim()) { setStep(1); return; }
    let slots = null;
    if (useAi && ai) {
      setBusy(true);
      try { const out = await ai("section", { kind, label: label.trim(), menu: m?.label || "", prompt: prompt.trim() || label.trim() }); slots = out?.slots || null; }
      catch (e) { toast?.("AI 글 채우기 실패 · 빈 틀로 만들어요: " + (e?.message || e)); }
      finally { setBusy(false); }
    }
    send({ cmd: "addSubmenu", menu, label: label.trim(), kind, ...(slots ? { slots } : {}) });
    onClose(true);
  };
  return (
    <div className="fixed inset-0 z-[120] bg-[#0B1428]/55 grid place-items-center p-4" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="w-full max-w-[620px] max-h-[90vh] overflow-hidden rounded-2xl bg-white shadow-2xl flex flex-col" data-testid="submenu-wizard">
        <div className="px-5 py-4 border-b border-[#E8EDF4] flex items-center gap-3">
          <div className="flex-1">
            <div className="text-[11px] font-black text-[#2D5BD8]">{m?.label || "메뉴"} › 새 속메뉴</div>
            <div className="text-[16px] font-black text-[#0F1A30]">{step === 1 ? "속메뉴 이름을 정해요" : step === 2 ? "어떤 화면으로 만들까요?" : "글을 어떻게 채울까요?"}</div>
          </div>
          <div className="flex gap-1">{[1, 2, 3].map((n) => <span key={n} className={cls("w-6 h-1.5 rounded-full", n <= step ? "bg-[#2D5BD8]" : "bg-[#E3E8F0]")} />)}</div>
          <button type="button" onClick={() => !busy && onClose()} className="text-[#9AA9C3] hover:text-[#0F1A30]"><X size={18} /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-5">
          {step === 1 && (
            <div className="space-y-3">
              <input autoFocus className={cls(inp, "h-11 text-[15px]")} value={label} onChange={(e) => setLabel(e.target.value.slice(0, 30))} onKeyDown={(e) => { if (e.key === "Enter" && label.trim()) setStep(2); }} placeholder="예: 요금 안내, 고객 후기, 회사 연혁" data-testid="wiz-name" />
              <Hint>상단 메뉴 '{m?.label}'에 마우스를 올리면 이 이름이 나와요. 누르면 새로 만들 화면으로 이동해요.</Hint>
              {m?.subs?.length > 0 && <div className="text-[11.5px] text-[#7A879C]">지금 속메뉴: {m.subs.map((s) => s.text).join(" · ")}</div>}
            </div>
          )}
          {step === 2 && (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {SECTION_TPLS.map(([k, name, desc, w, dark]) => (
                <button key={k} type="button" onClick={() => setKind(k)} data-tpl={k} className={cls("text-left rounded-xl border p-2 transition", kind === k ? "border-[#2D5BD8] ring-2 ring-[#2D5BD8]/25 bg-[#F5F8FF]" : "border-[#E3E8F0] hover:border-[#4B6CB7]")}>
                  <TplThumb w={w} dark={dark} />
                  <div className="mt-1.5 text-[12.5px] font-black text-[#0F1A30] flex items-center gap-1">{kind === k && <Check size={13} className="text-[#2D5BD8]" />}{name}</div>
                  <div className="text-[11px] text-[#7A879C] leading-snug">{desc}</div>
                </button>
              ))}
            </div>
          )}
          {step === 3 && (
            <div className="space-y-2.5">
              <button type="button" onClick={() => setUseAi(false)} className={cls("w-full text-left rounded-xl border p-3", !useAi ? "border-[#2D5BD8] bg-[#F5F8FF]" : "border-[#E3E8F0]")}>
                <div className="text-[13px] font-black text-[#0F1A30]">예시 글로 만들기</div>
                <div className="text-[11.5px] text-[#7A879C]">틀만 만들고, 글은 화면에서 두 번 눌러 직접 고쳐요.</div>
              </button>
              <button type="button" disabled={!ai} onClick={() => setUseAi(true)} className={cls("w-full text-left rounded-xl border p-3 disabled:opacity-40", useAi ? "border-[#2D5BD8] bg-[#F5F8FF]" : "border-[#E3E8F0]")} data-testid="wiz-ai">
                <div className="text-[13px] font-black text-[#0F1A30] flex items-center gap-1"><Sparkles size={14} className="text-[#2D5BD8]" />AI가 글까지 써 주기</div>
                <div className="text-[11.5px] text-[#7A879C]">'{label}'에 맞는 제목 · 설명 · 버튼 글을 AI가 채워요. 만든 뒤 고칠 수 있어요.</div>
              </button>
              {useAi && <textarea className={cls(inp, "h-24 py-2")} value={prompt} onChange={(e) => setPrompt(e.target.value.slice(0, 500))} placeholder={"무엇을 소개하는 화면인지 한두 줄로 적어 주세요\n예: 화물 운송사용 월 요금제 3가지(기본 · 표준 · 기업)와 무료 체험 안내"} />}
            </div>
          )}
        </div>
        <div className="px-5 py-3 border-t border-[#E8EDF4] flex items-center gap-2 bg-[#F7F9FC]">
          {step > 1 && <button type="button" className={btn} disabled={busy} onClick={() => setStep(step - 1)}>이전</button>}
          <div className="flex-1" />
          {step < 3 && <button type="button" className={btnDark} disabled={step === 1 && !label.trim()} onClick={() => setStep(step + 1)} data-testid="wiz-next">다음</button>}
          {step >= 2 && <button type="button" className={cls(btnBlue, "h-9 px-4")} disabled={busy || !label.trim()} onClick={make} data-testid="wiz-make">{busy ? "AI가 쓰는 중…" : "속메뉴 만들기"}</button>}
        </div>
      </div>
    </div>
  );
}

function SubRow({ s, menu, menus, send, dnd, onScope }) {
  const [open, setOpen] = React.useState(false);
  return (
    <div {...dnd.rowProps(s.key, { canSwap: false })} className={cls("rounded-lg border bg-white", s.hidden ? "border-dashed opacity-60" : "border-[#E3E8F0]", dnd.dropCls(s.key))} data-sub={s.key}>
      <div className="flex items-center gap-1 px-1.5 h-9">
        <GripVertical size={14} className="text-[#C3CEE0] cursor-grab shrink-0" />
        <LazyInput value={s.text} onCommit={(v) => v && send({ cmd: "setText", key: s.key, text: v })} className="flex-1 min-w-0 h-7 px-1.5 rounded-md border border-transparent hover:border-[#DCE3EE] focus:border-[#4B6CB7] text-[12.5px] font-bold text-[#0F1A30] outline-none bg-transparent" />
        <button type="button" title="화면 보기" className="p-1 text-[#5B6B85] hover:text-[#2D5BD8]" onClick={() => { send({ cmd: "viewMenu", menu: menu.id }); if (s.section) setTimeout(() => send({ cmd: "select", key: s.section, scroll: true }), 60); }}><Eye size={14} /></button>
        <button type="button" title="더 보기" className="p-1 text-[#5B6B85] hover:text-[#0F1A30]" onClick={() => setOpen(!open)}>{open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}</button>
      </div>
      {open && (
        <div className="px-2 pb-2 space-y-1.5 border-t border-[#F0F3F8] pt-1.5">
          <div className="text-[11px] text-[#7A879C] truncate">누르면 가는 화면: <b className="text-[#3A4A66]">{s.sectionLabel || s.href || "없음"}</b></div>
          <div className="grid grid-cols-2 gap-1">
            {s.section && <button type="button" className={cls(btn, "px-1")} onClick={() => onScope(s.section, menu.id)}><Layers size={13} />구성 편집</button>}
            <button type="button" className={cls(btn, "px-1")} onClick={() => send({ cmd: "hide", key: s.key, hidden: !s.hidden })}>{s.hidden ? <Eye size={13} /> : <EyeOff size={13} />}{s.hidden ? "다시 보이기" : "메뉴에서 숨기기"}</button>
          </div>
          {menus.length > 1 && (
            <div className="flex items-center gap-1">
              <FolderInput size={13} className="text-[#9AA9C3] shrink-0" />
              <select className={cls(inp, "h-7 text-[11.5px]")} value="" onChange={(e) => e.target.value && send({ cmd: "moveSubmenu", key: s.key, menu: e.target.value })}>
                <option value="">다른 메뉴로 옮기기…</option>
                {menus.filter((x) => x.id !== menu.id).map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
              </select>
            </div>
          )}
          <button type="button" className={cls(btn, "w-full text-[#B42318]")} onClick={async () => {
            const withContent = s.section ? await kpConfirm(`'${s.text}' 속메뉴를 지울까요?\n\n[확인] 속메뉴와 그 화면(${s.sectionLabel || "섹션"})까지 지우기\n[취소] 그만두기`, { danger: true }) : await kpConfirm(`'${s.text}' 속메뉴를 지울까요?`, { danger: true });
            if (withContent) send({ cmd: "delSubmenu", key: s.key, content: !!s.section });
          }} data-testid="sub-del"><Trash2 size={13} />속메뉴 삭제</button>
        </div>
      )}
    </div>
  );
}

function MenuCard({ m, i, menus, send, viewMenu, openWizard, onScope, info }) {
  const [open, setOpen] = React.useState(viewMenu === m.id);
  React.useEffect(() => { if (viewMenu === m.id) setOpen(true); }, [viewMenu, m.id]);
  const subDnd = useListDnd((from, to, zone) => send({ cmd: "moveTo", key: from, ref: to, pos: zone === "before" ? "before" : "after" }));
  const secDnd = useListDnd((from, to, zone) => (zone === "swap" ? send({ cmd: "swap", a: from, b: to }) : send({ cmd: "moveTo", key: from, ref: to, pos: zone })));
  const active = viewMenu === m.id;
  return (
    <div className={cls("rounded-xl border", active ? "border-[#2D5BD8] bg-[#F5F8FF]" : "border-[#E3E8F0] bg-white", m.hidden && "opacity-60")} data-menu-card={m.id}>
      <div className="flex items-center gap-1 px-2 h-11">
        <button type="button" onClick={() => setOpen(!open)} className="p-0.5 text-[#5B6B85]">{open ? <ChevronDown size={16} /> : <ChevronRight size={16} />}</button>
        <LazyInput value={m.label} onCommit={(v) => v && m.topKey && send({ cmd: "setText", key: m.topKey, text: v })} className="flex-1 min-w-0 h-8 px-1.5 rounded-md border border-transparent hover:border-[#DCE3EE] focus:border-[#4B6CB7] text-[13.5px] font-black text-[#0F1A30] outline-none bg-transparent" />
        <button type="button" className={cls("h-7 px-2 rounded-md text-[11px] font-black", active ? "bg-[#2D5BD8] text-white" : "border border-[#DCE3EE] text-[#3A4A66] hover:bg-[#F3F6FB]")} onClick={() => send({ cmd: "viewMenu", menu: m.id })}>{active ? "보는 중" : "화면 보기"}</button>
      </div>
      {open && (
        <div className="px-2.5 pb-2.5 space-y-2.5">
          <div className="flex gap-1">
            <button type="button" className={cls(btn, "px-1.5")} disabled={i === 0} title="앞으로" onClick={() => send({ cmd: "move", key: m.key, dir: "up" })}>◀ 앞으로</button>
            <button type="button" className={cls(btn, "px-1.5")} disabled={i === menus.length - 1} title="뒤로" onClick={() => send({ cmd: "move", key: m.key, dir: "down" })}>뒤로 ▶</button>
            <button type="button" className={cls(btn, "px-1.5")} onClick={() => send({ cmd: "hide", key: m.key, hidden: !m.hidden })}>{m.hidden ? <Eye size={13} /> : <EyeOff size={13} />}{m.hidden ? "보이기" : "숨기기"}</button>
            <button type="button" className={cls(btn, "px-1.5 text-[#B42318] ml-auto")} title="메뉴 삭제" onClick={async () => {
              if (!(await kpConfirm(`'${m.label}' 메뉴를 지울까요? 속메뉴 ${m.subs.length}개도 함께 지워져요.`, { danger: true }))) return;
              const content = m.sections.length ? await kpConfirm(`이 메뉴 화면에 있던 섹션 ${m.sections.length}개도 같이 지울까요?\n[취소]를 누르면 섹션은 남겨 두고(첫 메뉴 화면에서 보여요) 메뉴만 지워요.`) : false;
              send({ cmd: "delMenu", menu: m.id, content });
            }} data-testid="menu-del"><Trash2 size={13} /></button>
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11.5px] font-black text-[#5B6B85]">속메뉴 <span className="text-[#9AA9C3]">{m.subs.length}</span></span>
              <span className="text-[10.5px] text-[#9AA9C3]">끌어서 순서 바꾸기</span>
            </div>
            <div className="space-y-1">
              {m.subs.map((s) => <SubRow key={s.key} s={s} menu={m} menus={menus} send={send} dnd={subDnd} onScope={onScope} />)}
            </div>
            <button type="button" className="mt-1.5 w-full h-9 rounded-lg border-2 border-dashed border-[#B9C9EC] text-[12.5px] font-black text-[#2D5BD8] hover:bg-[#EEF3FF] inline-flex items-center justify-center gap-1" onClick={() => openWizard(m.id)} data-testid="add-sub"><Plus size={14} />속메뉴 만들기</button>
          </div>
          <div>
            <div className="flex items-center justify-between mb-1">
              <span className="text-[11.5px] font-black text-[#5B6B85]">이 메뉴 화면의 칸(섹션) <span className="text-[#9AA9C3]">{m.sections.length}</span></span>
              <span className="text-[10.5px] text-[#9AA9C3]">가운데에 놓으면 자리 바꾸기</span>
            </div>
            <div className="space-y-1">
              {m.sections.map((s, j) => (
                <div key={s.key} {...secDnd.rowProps(s.key)} data-sec={s.key} className={cls("group flex items-center gap-1 rounded-lg border px-1.5 h-9 bg-white", s.hidden ? "border-dashed opacity-60" : "border-[#E3E8F0]", info?.key === s.key && "border-[#2D5BD8]", secDnd.dropCls(s.key))}>
                  <GripVertical size={14} className="text-[#C3CEE0] cursor-grab shrink-0" />
                  <span className="text-[10.5px] font-black text-[#9AA9C3] w-4 text-center">{j + 1}</span>
                  <button type="button" className="flex-1 min-w-0 text-left text-[12px] font-bold text-[#1B2B4B] truncate" onClick={() => { send({ cmd: "viewMenu", menu: m.id }); setTimeout(() => send({ cmd: "select", key: s.key, scroll: true }), 60); }} title={s.label}>{s.label}</button>
                  <button type="button" title="구성 편집" className="p-1 text-[#9AA9C3] hover:text-[#2D5BD8]" onClick={() => onScope(s.key, m.id)}><Layers size={13} /></button>
                  <button type="button" title="복제" className="p-1 text-[#9AA9C3] hover:text-[#2D5BD8]" onClick={() => send({ cmd: "duplicate", key: s.key })}><Copy size={13} /></button>
                  <button type="button" title={s.hidden ? "다시 보이기" : "숨기기"} className={cls("p-1", s.hidden ? "text-[#B42318]" : "text-[#9AA9C3] hover:text-[#2D5BD8]")} onClick={() => send({ cmd: "hide", key: s.key, hidden: !s.hidden })}>{s.hidden ? <EyeOff size={13} /> : <Eye size={13} />}</button>
                </div>
              ))}
              {m.sections.length === 0 && <div className="text-[11.5px] text-[#9AA9C3] px-1">아직 칸이 없어요 · [속메뉴 만들기]나 [추가] 탭에서 넣어요</div>}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function MenuPanel({ meta, send, info, openWizard, onScope, toast }) {
  const menus = meta?.menus || [];
  const [newOpen, setNewOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [slug, setSlug] = React.useState("");
  const viewMenu = meta?.viewMenu || "";
  const menuDnd = useListDnd((from, to, zone) => send({ cmd: "moveTo", key: from, ref: to, pos: zone === "before" ? "before" : "after" }));
  const make = () => {
    if (!name.trim()) return;
    send({ cmd: "addMenu", label: name.trim(), slug: slug || `menu${menus.length + 1}` });
    setName(""); setSlug(""); setNewOpen(false); toast?.("상단 메뉴를 만들었어요 · 이어서 속메뉴를 만들어요");
  };
  return (
    <div>
      <div className="px-4 pt-3.5 pb-2">
        <div className="text-[14px] font-black text-[#0F1A30]">메뉴 · 속메뉴</div>
        <Hint>메뉴 이름은 눌러서 바로 고쳐요. [화면 보기]를 누르면 가운데에 그 메뉴 화면만 보여요.</Hint>
      </div>
      <div className="px-3 pb-3 space-y-2">
        <button type="button" onClick={() => send({ cmd: "viewMenu", menu: "" })} className={cls("w-full h-9 rounded-lg border text-[12px] font-black flex items-center justify-center gap-1", !viewMenu ? "border-[#2D5BD8] bg-[#F5F8FF] text-[#2D5BD8]" : "border-[#E3E8F0] text-[#5B6B85] hover:bg-[#F7F9FC]")}>{!viewMenu ? <Check size={13} /> : null}방문자처럼 보기(메뉴 따라 바뀜)</button>
        {menus.map((m, i) => (
          <div key={m.id} {...menuDnd.rowProps(m.key, { canSwap: false })} className={cls("rounded-xl", menuDnd.dropCls(m.key))}>
            <MenuCard m={m} i={i} menus={menus} send={send} viewMenu={viewMenu} openWizard={openWizard} onScope={onScope} info={info} />
          </div>
        ))}
        {!newOpen ? (
          <button type="button" className={cls(btnDark, "w-full h-10 text-[13px]")} onClick={() => setNewOpen(true)} data-testid="add-menu"><Plus size={15} />상단 메뉴 만들기</button>
        ) : (
          <div className="rounded-xl border border-[#2D5BD8] bg-[#F5F8FF] p-2.5 space-y-1.5">
            <div className="text-[12.5px] font-black text-[#0F1A30]">새 상단 메뉴</div>
            <input autoFocus className={inp} value={name} onChange={(e) => setName(e.target.value.slice(0, 20))} onKeyDown={(e) => e.key === "Enter" && make()} placeholder="메뉴 이름 (예: 고객 사례)" data-testid="menu-name" />
            <input className={inp} value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))} placeholder="주소 이름(영문 · 비우면 자동)" />
            <div className="flex gap-1.5"><button type="button" className={cls(btn, "flex-1")} onClick={() => setNewOpen(false)}>그만두기</button><button type="button" className={cls(btnBlue, "flex-1")} disabled={!name.trim()} onClick={make} data-testid="menu-make">만들기</button></div>
          </div>
        )}
      </div>
      <div className="mx-3 mb-4 rounded-xl bg-[#F3F6FB] p-3 text-[11.5px] leading-relaxed text-[#5B6B85] space-y-1">
        <div className="flex gap-1.5"><ArrowLeftRight size={13} className="shrink-0 mt-0.5" /><span>칸(섹션)을 다른 칸 <b>가운데</b>에 놓으면 둘이 자리를 바꿔요. 위 · 아래 끝에 놓으면 그 앞 · 뒤로 가요.</span></div>
        <div className="flex gap-1.5"><Pencil size={13} className="shrink-0 mt-0.5" /><span>[구성 편집]을 누르면 그 화면 안의 글 · 사진 · 버튼 목록이 나와요. 거기서도 끌어서 순서를 바꿀 수 있어요.</span></div>
      </div>
    </div>
  );
}
