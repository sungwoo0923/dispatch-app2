// ======================= src/homepageEditor/AiPanel.jsx =======================
// 🤖 2026-12-05 왼쪽 "AI" — 글 고치기 · 새로 쓰기 · 섹션 만들기 · 검색(SEO) · 색 조합 · 홈페이지 점검 · 이모지 추천 · 사진 설명
import React from "react";
import { Sparkles, PenLine, LayoutTemplate, Search, Palette, ClipboardCheck, Smile, ImageIcon, ChevronDown, ChevronRight, Check, Copy } from "lucide-react";
import { Hint, TplThumb, SECTION_TPLS, COLORS, cls, inp, btn, btnBlue } from "./ui";
import { AiTextTools } from "./StylePanel";

function Card({ icon: Icon, title, desc, children, open: open0 }) {
  const [open, setOpen] = React.useState(!!open0);
  return (
    <div className="rounded-xl border border-[#E3E8F0] bg-white overflow-hidden">
      <button type="button" onClick={() => setOpen(!open)} className="w-full flex items-center gap-2.5 px-3 py-2.5 text-left hover:bg-[#F7F9FC]">
        <span className="w-8 h-8 rounded-lg bg-[#EEF3FF] text-[#2D5BD8] grid place-items-center shrink-0"><Icon size={16} /></span>
        <span className="flex-1 min-w-0"><span className="block text-[13px] font-black text-[#0F1A30]">{title}</span><span className="block text-[11px] text-[#7A879C] truncate">{desc}</span></span>
        {open ? <ChevronDown size={15} className="text-[#9AA9C3]" /> : <ChevronRight size={15} className="text-[#9AA9C3]" />}
      </button>
      {open && <div className="px-3 pb-3 pt-1 space-y-2 border-t border-[#F0F3F8]">{children}</div>}
    </div>
  );
}
const useRun = (toast) => {
  const [busy, setBusy] = React.useState("");
  const run = async (key, fn) => {
    setBusy(key);
    try { return await fn(); } catch (e) { toast?.(e?.message || String(e)); return null; } finally { setBusy(""); }
  };
  return [busy, run];
};

export default function AiPanel({ info, meta, send, ai, getPageText, state, toast }) {
  const [busy, run] = useRun(toast);
  const [what, setWhat] = React.useState("heading");
  const [wPrompt, setWPrompt] = React.useState("");
  const [wOut, setWOut] = React.useState("");
  const [kind, setKind] = React.useState("section-cards");
  const [sPrompt, setSPrompt] = React.useState("");
  const [seo, setSeo] = React.useState(null);
  const [pPrompt, setPPrompt] = React.useState("");
  const [pal, setPal] = React.useState(null);
  const [review, setReview] = React.useState(null);
  const [emos, setEmos] = React.useState(null);
  const [altDone, setAltDone] = React.useState("");
  const selText = info && !info.multi?.length ? info.text || "" : "";
  const menuName = (meta?.menus || []).find((m) => m.id === meta?.viewMenu)?.label || "";
  const page = state?.page || {};

  return (
    <div className="p-3 space-y-2">
      <div className="rounded-xl bg-gradient-to-br from-[#0F1A30] to-[#1B2B4B] text-white p-3.5">
        <div className="flex items-center gap-1.5 text-[14px] font-black"><Sparkles size={16} className="text-[#8FB0F0]" />AI 도우미</div>
        <div className="text-[11.5px] text-[#C9D6F0] mt-0.5 leading-relaxed">글 쓰기 · 다듬기 · 번역 · 섹션 만들기 · 검색 설정 · 색 조합까지 AI가 도와줘요. 바뀐 내용은 [게시하기] 전까지 방문자에게 안 보여요.</div>
      </div>

      <Card icon={PenLine} title="고른 글 다듬기 · 번역" desc={selText ? `"${selText.slice(0, 24)}…"` : "홈페이지에서 글을 먼저 누르세요"} open>
        {selText ? <AiTextTools text={selText} ai={ai} onApply={(t) => send({ cmd: "setText", key: info.key, text: t })} /> : <Hint>가운데 홈페이지에서 제목이나 문장을 한 번 누르면 여기에서 바로 고칠 수 있어요.</Hint>}
      </Card>

      <Card icon={PenLine} title="새 글 쓰기" desc="제목 · 설명 · 버튼 · 슬로건을 요청대로">
        <div className="grid grid-cols-5 gap-1">
          {[["heading", "제목"], ["text", "설명"], ["button", "버튼"], ["list", "목록"], ["slogan", "슬로건"]].map(([k, l]) => <button key={k} type="button" onClick={() => setWhat(k)} className={cls(btn, "h-7 px-1 text-[11px]", what === k && "bg-[#0F1A30] text-white border-[#0F1A30] hover:bg-[#0F1A30]")}>{l}</button>)}
        </div>
        <textarea className={cls(inp, "h-16 py-1.5")} value={wPrompt} onChange={(e) => setWPrompt(e.target.value.slice(0, 500))} placeholder="예: 기사 앱으로 사진 한 장이면 인수증 처리가 끝난다는 점을 강조" />
        <button type="button" className={cls(btnBlue, "w-full")} disabled={!!busy || !wPrompt.trim()} onClick={() => run("w", async () => { const o = await ai("write", { what, prompt: wPrompt, context: menuName }); if (o?.text) setWOut(o.text); })}>{busy === "w" ? "쓰는 중…" : "AI로 쓰기"}</button>
        {wOut && (
          <div className="rounded-lg border border-[#D9E3FF] bg-[#F5F8FF] p-2 space-y-1.5">
            <div className="text-[12.5px] text-[#0F1A30] whitespace-pre-line">{wOut}</div>
            <div className="flex gap-1">
              <button type="button" className={cls(btn, "flex-1")} disabled={!info || !!info.multi?.length || info.kind === "image"} onClick={() => send({ cmd: "setText", key: info.key, text: wOut })}><Check size={13} />고른 글 바꾸기</button>
              <button type="button" className={cls(btn, "flex-1")} onClick={() => { navigator.clipboard?.writeText(wOut); toast?.("복사했어요"); }}><Copy size={13} />복사</button>
            </div>
          </div>
        )}
      </Card>

      <Card icon={LayoutTemplate} title="섹션 통째로 만들기" desc="틀을 고르고 설명하면 글까지 채워 넣어요">
        <div className="grid grid-cols-3 gap-1 max-h-[210px] overflow-y-auto">
          {SECTION_TPLS.filter(([k]) => k !== "section-blank").map(([k, name, , w, dark]) => (
            <button key={k} type="button" onClick={() => setKind(k)} className={cls("rounded-lg border p-1 text-left", kind === k ? "border-[#2D5BD8] ring-2 ring-[#2D5BD8]/20" : "border-[#E3E8F0]")}><TplThumb w={w} dark={dark} /><div className="text-[10.5px] font-black text-[#1B2B4B] truncate mt-0.5">{name}</div></button>
          ))}
        </div>
        <textarea className={cls(inp, "h-16 py-1.5")} value={sPrompt} onChange={(e) => setSPrompt(e.target.value.slice(0, 600))} placeholder="예: 도입 고객이 얻는 효과 4가지 — 배차 시간 단축, 정산 실수 감소, 실시간 위치 확인, 서류 없는 인수증" />
        <button type="button" className={cls(btnBlue, "w-full")} disabled={!!busy || !sPrompt.trim()} onClick={() => run("s", async () => { const o = await ai("section", { kind, prompt: sPrompt, menu: menuName }); if (o?.slots) { send({ cmd: "addFilled", kind: o.kind || kind, ref: info?.key, slots: o.slots }); toast?.("섹션을 넣었어요 · 글은 두 번 눌러 고칠 수 있어요"); } })} data-testid="ai-section">{busy === "s" ? "만드는 중…" : `섹션 만들어 넣기${menuName ? ` ('${menuName}' 화면)` : ""}`}</button>
        <Hint>{info ? "고른 섹션 바로 다음에" : "지금 보는 화면 맨 끝에"} 들어가요.</Hint>
      </Card>

      <Card icon={Search} title="검색 노출(SEO) 설정" desc="홈페이지 글을 읽고 제목 · 설명 · 검색어 만들기">
        <button type="button" className={cls(btnBlue, "w-full")} disabled={!!busy} onClick={() => run("seo", async () => { const text = await getPageText(); const o = await ai("seo", { text }); if (o) setSeo(o); })} data-testid="ai-seo">{busy === "seo" ? "읽는 중…" : "AI로 만들기"}</button>
        {seo && (
          <div className="rounded-lg border border-[#D9E3FF] bg-[#F5F8FF] p-2 space-y-1 text-[12px]">
            <div><b className="text-[#5B6B85]">제목</b> {seo.title} <span className="text-[#9AA9C3]">({seo.title.length}자)</span></div>
            <div><b className="text-[#5B6B85]">설명</b> {seo.description} <span className="text-[#9AA9C3]">({seo.description.length}자)</span></div>
            <div><b className="text-[#5B6B85]">검색어</b> {seo.keywords}</div>
            {(page.title || page.description) && <div className="text-[11px] text-[#9AA9C3]">지금: {page.title || "(기본)"} / {(page.description || "(기본)").slice(0, 40)}</div>}
            <button type="button" className={cls(btn, "w-full")} onClick={() => { send({ cmd: "setPage", page: { title: seo.title, description: seo.description, keywords: seo.keywords } }); toast?.("검색 설정에 넣었어요 · [사이트] 탭에서 확인해요"); setSeo(null); }}><Check size={13} />이대로 넣기</button>
          </div>
        )}
      </Card>

      <Card icon={Palette} title="색 조합 추천" desc="분위기를 말하면 버튼 · 배경 · 글자색을 맞춰요">
        <div className="flex flex-wrap gap-1">{["신뢰감 있는 파랑", "따뜻한 주황 포인트", "친환경 초록", "고급스러운 검정 · 금색", "밝고 산뜻하게"].map((t) => <button key={t} type="button" className={cls(btn, "h-7 px-2 text-[11px]")} onClick={() => setPPrompt(t)}>{t}</button>)}</div>
        <input className={inp} value={pPrompt} onChange={(e) => setPPrompt(e.target.value.slice(0, 200))} placeholder="원하는 분위기 (예: 신뢰감 있는 파랑)" />
        <button type="button" className={cls(btnBlue, "w-full")} disabled={!!busy} onClick={() => run("pal", async () => { const o = await ai("palette", { prompt: pPrompt }); if (o?.vars) setPal(o); })} data-testid="ai-palette">{busy === "pal" ? "고르는 중…" : "색 추천받기"}</button>
        {pal && (
          <div className="rounded-lg border border-[#D9E3FF] bg-[#F5F8FF] p-2 space-y-1.5">
            <div className="grid grid-cols-8 gap-1">{Object.entries(pal.vars).map(([k, v]) => <div key={k} title={`${(COLORS.find((c) => c[0] === k) || [])[1] || k} ${v}`} className="h-7 rounded-md border border-black/10" style={{ background: v }} />)}</div>
            {pal.note && <div className="text-[11.5px] text-[#3A4A66]">{pal.note}</div>}
            <div className="flex gap-1">
              <button type="button" className={cls(btn, "flex-1")} onClick={() => { send({ cmd: "setPage", page: { vars: { ...(page.vars || {}), ...pal.vars } } }); toast?.("색을 바꿨어요 · 마음에 안 들면 Ctrl+Z"); }}><Check size={13} />적용하기</button>
              <button type="button" className={cls(btn, "flex-1")} onClick={() => setPal(null)}>닫기</button>
            </div>
          </div>
        )}
      </Card>

      <Card icon={ClipboardCheck} title="홈페이지 점검" desc="방문자 눈으로 읽고 고칠 점 알려 주기">
        <button type="button" className={cls(btnBlue, "w-full")} disabled={!!busy} onClick={() => run("rv", async () => { const text = await getPageText(); const o = await ai("review", { text }); if (o?.items) setReview(o.items); })} data-testid="ai-review">{busy === "rv" ? "읽는 중… (30초 안팎)" : `${menuName ? `'${menuName}' 화면` : "지금 화면"} 점검하기`}</button>
        {review && (review.length ? review.map((r, i) => (
          <div key={i} className="rounded-lg border border-[#E3E8F0] p-2 text-[12px] space-y-0.5">
            <div className="font-black text-[#0F1A30]">{i + 1}. {r.title}</div>
            {r.why && <div className="text-[#7A879C]">{r.why}</div>}
            {r.fix && <div className="text-[#2D5BD8]">→ {r.fix}</div>}
          </div>
        )) : <Hint>고칠 점을 찾지 못했어요.</Hint>)}
      </Card>

      <Card icon={Smile} title="이모지 추천" desc="고른 글에 어울리는 이모지">
        <button type="button" className={cls(btnBlue, "w-full")} disabled={!!busy || !selText} onClick={() => run("emo", async () => { const o = await ai("emoji", { text: selText }); if (o?.items) setEmos(o.items); })}>{busy === "emo" ? "고르는 중…" : selText ? "추천받기" : "글을 먼저 누르세요"}</button>
        {emos && <div className="flex flex-wrap gap-1">{emos.map((e) => <button key={e} type="button" title="글 앞에 넣기" className="h-9 w-9 rounded-lg border border-[#E3E8F0] text-[18px] hover:border-[#2D5BD8]" onClick={() => info && send({ cmd: "prependEmoji", key: info.key, emoji: e })}>{e}</button>)}</div>}
        <Hint>누르면 고른 글 앞에 들어가요.</Hint>
      </Card>

      <Card icon={ImageIcon} title="사진 설명 한 번에 채우기" desc="설명(alt)이 빈 사진에 AI가 설명을 써요">
        {(() => {
          const empty = (meta?.images || []).filter((im) => !im.alt && !im.hidden);
          return <>
            <Hint>설명이 비어 있는 사진 {empty.length}장 · 검색 노출과 시각장애인 화면 읽기에 쓰여요.</Hint>
            <button type="button" className={cls(btnBlue, "w-full")} disabled={!!busy || !empty.length} onClick={() => run("alt", async () => {
              let n = 0;
              for (const im of empty.slice(0, 20)) { setAltDone(`${n + 1}/${Math.min(20, empty.length)}`); const o = await ai("alt", { src: im.src }); if (o?.text) { send({ cmd: "setAttr", key: im.key, name: "alt", value: o.text, label: "사진 설명" }); n++; } }
              setAltDone(""); toast?.(`사진 ${n}장에 설명을 넣었어요`);
            })}>{busy === "alt" ? `쓰는 중… ${altDone}` : "채우기"}</button>
          </>;
        })()}
      </Card>
    </div>
  );
}
