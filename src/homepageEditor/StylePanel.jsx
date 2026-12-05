// ======================= src/homepageEditor/StylePanel.jsx =======================
// 🧱 2026-12-05 오른쪽 "꾸미기" — 고른 요소의 글자 · 이모지/아이콘 · 효과 · 크기 · 위치 · 여백 · 배경 · 테두리 · 기기별 보이기
import React from "react";
import {
  ArrowUp, ArrowDown, Copy, EyeOff, Trash2, RotateCcw, Paintbrush, ClipboardPaste, Ungroup, Group, Type, Smile, Sparkles, Link2, Image as ImageIcon,
  Maximize2, Move, Square, LayoutGrid, Palette, Frame, Wand2, Monitor, Code2, Play, MousePointerClick, AlignLeft, AlignCenter, AlignRight, AlignStartVertical, AlignCenterVertical, AlignEndVertical,
  Columns3, Rows3, X, Layers, Eraser, BoxSelect,
} from "lucide-react";
// 배경 없애기 — 상자 꾸밈만 지우고 안의 내용은 남긴다
const NO_BG = { background: "none", backgroundColor: "transparent", backgroundImage: "none", borderColor: "transparent", boxShadow: "none", backdropFilter: "none" };
import { kpConfirm } from "../kpDialog";
import {
  Sec, Row, Hint, LazyInput, NumInput, ColorInput, Seg, Fold, SizeInput, BoxSides, GradientInput, cls, num, inp, btn, btnDark, btnBlue, onCls,
  FONTS, WEIGHTS, SIZE_PRESETS, BAGS, ANIM_IN, ANIM_LOOP, HOVER, EMOJIS, ADDS,
} from "./ui";
import { AI_STYLES, AI_LANGS } from "./aiApi";

const IconBtn = ({ icon: Icon, label, onClick, disabled, danger, title }) => (
  <button type="button" title={title || label} disabled={disabled} onClick={onClick} className={cls("flex flex-col items-center justify-center gap-0.5 h-[46px] rounded-lg border border-[#E3E8F0] bg-white hover:bg-[#F3F6FB] disabled:opacity-35 text-[10.5px] font-bold", danger ? "text-[#B42318]" : "text-[#3A4A66]")}>
    <Icon size={15} strokeWidth={2.1} />{label}
  </button>
);

// 아이콘 그림(홈페이지의 <symbol> 그대로)
export function SiteIcon({ def, size = 20 }) {
  if (!def) return null;
  return <svg viewBox={def.vb} width={size} height={size} style={{ stroke: "currentColor", fill: "none", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" }} dangerouslySetInnerHTML={{ __html: def.body }} />;
}

// 글 고치기 AI(고른 글에 바로)
export function AiTextTools({ text, ai, onApply }) {
  const [busy, setBusy] = React.useState("");
  const [alts, setAlts] = React.useState(null);
  const run = async (key, task, data) => {
    if (!String(text || "").trim()) return;
    setBusy(key);
    try {
      const out = await ai(task, { text, ...data });
      if (task === "variants") setAlts(out?.items || []);
      else if (out?.text) onApply(out.text);
    } finally { setBusy(""); }
  };
  return (
    <div data-ai-text className="rounded-xl border border-[#D9E3FF] bg-[#F5F8FF] p-2 space-y-1.5 transition-shadow">
      <div className="flex items-center gap-1 text-[11.5px] font-black text-[#2D5BD8]"><Sparkles size={13} />AI로 글 고치기</div>
      <div className="grid grid-cols-4 gap-1">
        {AI_STYLES.map(([k, l]) => <button key={k} type="button" disabled={!!busy} onClick={() => run(k, "rewrite", { style: k })} className={cls(btn, "h-7 px-1 text-[11px]", busy === k && "animate-pulse")}>{l}</button>)}
      </div>
      <div className="flex gap-1">
        <button type="button" disabled={!!busy} onClick={() => run("var", "variants")} className={cls(btn, "flex-1 h-7 text-[11px]", busy === "var" && "animate-pulse")}>다른 문구 3개</button>
        <select className={cls(inp, "h-7 text-[11px] w-[96px]")} value="" disabled={!!busy} onChange={(e) => e.target.value && run("tr", "translate", { lang: e.target.value })}>
          <option value="">번역하기…</option>{AI_LANGS.map(([k, l]) => <option key={k} value={k}>{l}로</option>)}
        </select>
      </div>
      {busy && <Hint>AI가 쓰는 중이에요…</Hint>}
      {alts && (
        <div className="space-y-1">
          {alts.map((t, i) => <button key={i} type="button" onClick={() => { onApply(t); setAlts(null); }} className="w-full text-left rounded-lg border border-[#DCE3EE] bg-white px-2 py-1.5 text-[12px] hover:border-[#2D5BD8]">{t}</button>)}
          <button type="button" className="text-[11px] font-bold text-[#9AA9C3]" onClick={() => setAlts(null)}>닫기</button>
        </div>
      )}
    </div>
  );
}

function FontPicker({ value, onPick }) {
  return (
    <div className="grid grid-cols-2 gap-1 max-h-[190px] overflow-y-auto pr-0.5">
      {FONTS.map(([v, l]) => (
        <button key={l} type="button" onClick={() => onPick(v)} className={cls("h-9 rounded-lg border px-2 text-left text-[14px] truncate", value === v ? "border-[#2D5BD8] bg-[#EEF3FF] text-[#0F1A30]" : "border-[#E3E8F0] bg-white text-[#1B2B4B] hover:border-[#4B6CB7]")} style={{ fontFamily: v ? `${v}, sans-serif` : "Pretendard, sans-serif" }}>{l}</button>
      ))}
    </div>
  );
}

function SizePicker({ value, computed, onPick }) {
  const cur = num(value) || num(computed) || 16;
  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <input type="range" min="10" max="96" step="1" value={cur} onChange={(e) => onPick(`${e.target.value}px`)} className="flex-1 accent-[#2D5BD8]" />
        <span className="text-[12px] font-black text-[#0F1A30] w-12 text-right tabular-nums">{Math.round(cur)}px</span>
        {value && <button type="button" title="원래대로" className="text-[#9AA9C3] hover:text-[#B42318] text-[13px]" onClick={() => onPick("")}>×</button>}
      </div>
      <div className="grid grid-cols-4 gap-1">
        {SIZE_PRESETS.map(([v, l]) => <button key={v} type="button" onClick={() => onPick(v)} className={cls(btn, "h-7 px-1 text-[11px]", onCls(value === v))}>{l}</button>)}
      </div>
    </div>
  );
}

function EmojiGrid({ onPick, small }) {
  return (
    <div className="grid grid-cols-9 gap-0.5 max-h-[150px] overflow-y-auto">
      {EMOJIS.map((e) => <button key={e} type="button" onClick={() => onPick(e)} className={cls("rounded-md hover:bg-[#EEF3FF] grid place-items-center", small ? "h-7 text-[16px]" : "h-8 text-[18px]")}>{e}</button>)}
    </div>
  );
}

export default function StylePanel(p) {
  const { sel, bag, setBag, send, meta, icons, busy, uploadTo, uploadBg, toast, linkOpts, abs, styleClip, setStyleClip, ai } = p;
  const [emoFor, setEmoFor] = React.useState(null); // 바꿀 이모지(글 속)

  if (!sel) return (
    <div className="p-5 text-[12.5px] leading-relaxed text-[#5B6B85] space-y-4">
      <div>
        <div className="text-[15px] font-black text-[#0F1A30]">홈페이지에서 고칠 곳을 누르세요</div>
        <div className="mt-1">고르면 여기에서 글자 · 색 · 크기 · 효과를 바꿀 수 있어요.</div>
      </div>
      <ol className="space-y-2.5">
        {[["한 번 누르기", "고르기 — 위에 도구줄이 나와요"], ["두 번 누르기", "글자 바로 고치기 — 굵게 · 색 · 이모지 도구가 나와요"], ["분홍 [끌어서 자리 옮기기]", "다른 요소 위 · 아래에 놓으면 그 자리로, 가운데에 놓으면 둘이 자리를 바꿔요"], ["Shift 누르고 여러 개 누르기", "함께 고르기 — 같이 끌면 묶을지 물어봐요"], ["사진 위에 파일 끌어 놓기", "사진 바꾸기"]].map(([a, b], i) => (
          <li key={i} className="flex gap-2.5"><span className="w-5 h-5 shrink-0 rounded-full bg-[#0F1A30] text-white text-[11px] font-black grid place-items-center">{i + 1}</span><div><b className="text-[#0F1A30]">{a}</b><div>{b}</div></div></li>
        ))}
      </ol>
      <div className="rounded-xl bg-[#F3F6FB] p-3 text-[11.5px] space-y-1">
        <div><b>Ctrl+Z</b> 되돌리기 · <b>Ctrl+D</b> 복제 · <b>Delete</b> 숨기기</div>
        <div><b>Ctrl+G</b> 묶기 · <b>Ctrl+Shift+G</b> 묶음 풀기 · <b>Esc</b> 바깥 상자 고르기</div>
        <div><b>방향키</b> 1px씩 · <b>Shift+방향키</b> 10px씩 옮기기</div>
      </div>
    </div>
  );

  // ── 여러 개 고름 ──
  if (sel.multi && sel.multi.length > 1) return (
    <div>
      <Sec title={`${sel.multi.length}개 골랐어요`} right={<button className="text-[11.5px] font-bold text-[#9AA9C3]" onClick={() => send({ cmd: "multiClear" })}>선택 풀기</button>}>
        <div className="flex flex-wrap gap-1">{sel.multi.map((m) => <span key={m.key} className="px-2 py-1 rounded-md bg-[#EEF3FF] text-[11px] font-bold text-[#2D5BD8] truncate max-w-[150px]">{m.label}</span>)}</div>
        <button className={cls(btnBlue, "w-full h-10 text-[13px]")} onClick={() => send({ cmd: "group" })}><Group size={15} />한 묶음으로 만들기 (Ctrl+G)</button>
        <Hint>묶으면 한 번에 고르고 옮길 수 있어요. 안쪽 하나만 고치려면 묶음을 한 번 더 누르면 돼요.</Hint>
      </Sec>
      <Sec title="줄 맞추기">
        <div className="grid grid-cols-3 gap-1">
          <IconBtn icon={AlignLeft} label="왼쪽" onClick={() => send({ cmd: "align", how: "left" })} />
          <IconBtn icon={AlignCenter} label="가운데" onClick={() => send({ cmd: "align", how: "center" })} />
          <IconBtn icon={AlignRight} label="오른쪽" onClick={() => send({ cmd: "align", how: "right" })} />
          <IconBtn icon={AlignStartVertical} label="위" onClick={() => send({ cmd: "align", how: "top" })} />
          <IconBtn icon={AlignCenterVertical} label="높이 가운데" onClick={() => send({ cmd: "align", how: "middle" })} />
          <IconBtn icon={AlignEndVertical} label="아래" onClick={() => send({ cmd: "align", how: "bottom" })} />
        </div>
        <div className="grid grid-cols-2 gap-1">
          <button className={btn} onClick={() => send({ cmd: "spread", dir: "h" })}><Columns3 size={14} />가로 같은 간격</button>
          <button className={btn} onClick={() => send({ cmd: "spread", dir: "v" })}><Rows3 size={14} />세로 같은 간격</button>
        </div>
        <Hint>같은 간격은 3개 이상 골랐을 때 써요.</Hint>
      </Sec>
      {sel.multi.length === 2 && <Sec title="두 요소"><button className={cls(btn, "w-full")} onClick={() => send({ cmd: "swap", a: sel.multi[0].key, b: sel.multi[1].key })}>↔ 두 요소 자리 바꾸기</button></Sec>}
      <Sec><button className={cls(btn, "w-full text-[#B42318]")} onClick={() => { sel.multi.forEach((m) => send({ cmd: "hide", key: m.key, hidden: true })); }}><EyeOff size={14} />함께 숨기기</button></Sec>
    </div>
  );

  const sv = (prop) => (sel[bag] || {})[prop] ?? "";
  const svH = (prop) => (sel.styleH || {})[prop] ?? "";
  const setS = (prop, value) => send({ cmd: "setStyle", key: sel.key, prop, value, bag });
  const setSs = (values, label) => send({ cmd: "setStyles", key: sel.key, values, bag, label });
  const setF = (name, value, label) => send({ cmd: "setField", key: sel.key, name, value, label });
  const isImg = sel.kind === "image", isIcon = sel.kind === "icon", isInput = sel.kind === "input" || sel.kind === "select";
  const hasText = !isImg && !isIcon && !isInput && sel.tag !== "video";
  const c = sel.computed || {};
  const disp = sv("display") || "";
  const pos = sv("position") || "";
  const ho = sel.hideOn || {};
  const tr = String(sv("translate") || "0px 0px").split(/\s+/);
  const setTr = (x, y) => setS("translate", `${x === "" ? 0 : x}px ${y === "" ? 0 : y}px`);
  const anim = sel.anim || {};
  const setAnim = (patch) => send({ cmd: "setAnim", key: sel.key, anim: { ...anim, ...patch } });
  const hoverNow = HOVER.find(([, , v]) => v && Object.keys(v).every((k) => String(svH(k)) === String(v[k])))?.[0] || (Object.keys(sel.styleH || {}).length ? "custom" : "");
  const menus = meta?.menus || [];

  return (
    <div>
      {/* 머리 — 경로 · 이름 · 자주 쓰는 버튼 */}
      <div className="px-4 pt-3 pb-3 bg-[#F7F9FC] border-b border-[#E8EDF4]">
        <div className="flex flex-wrap gap-1 text-[11px] mb-1.5">
          {sel.path.slice(-4).map((x, i, a) => (
            <React.Fragment key={x.key}>
              <button type="button" onClick={() => send({ cmd: "select", key: x.key })} className={cls("px-1.5 py-0.5 rounded-md truncate max-w-[110px]", i === a.length - 1 ? "bg-[#0F1A30] text-white font-black" : "bg-white border border-[#E3E8F0] text-[#5B6B85] hover:border-[#4B6CB7]")} title={x.label}>{x.label.split(" · ")[0]}</button>
              {i < a.length - 1 && <span className="text-[#C3CEE0]">›</span>}
            </React.Fragment>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          <div className="flex-1 min-w-0 text-[14px] font-black text-[#0F1A30] truncate">{sel.group ? "묶음" : sel.label}</div>
          {sel.group && <span className="text-[10.5px] font-black px-1.5 py-0.5 rounded bg-[#EEF3FF] text-[#2D5BD8]">묶음</span>}
        </div>
        <div className="grid grid-cols-5 gap-1 mt-2">
          <IconBtn icon={ArrowUp} label="앞으로" disabled={!sel.canUp} onClick={() => send({ cmd: "move", key: sel.key, dir: "up" })} />
          <IconBtn icon={ArrowDown} label="뒤로" disabled={!sel.canDown} onClick={() => send({ cmd: "move", key: sel.key, dir: "down" })} />
          <IconBtn icon={Copy} label="복제" onClick={() => send({ cmd: "duplicate", key: sel.key })} />
          <IconBtn icon={EyeOff} label="숨기기" title={sel.kids ? "안의 내용까지 같이 숨겨져요(밖으로 끌어 꺼내 둔 내용은 남아요) · 배경만 지우려면 [배경 없애기]" : "숨기기"} onClick={() => send({ cmd: "hide", key: sel.key, hidden: true })} />
          <IconBtn icon={Trash2} label="삭제" danger onClick={async () => { if (await kpConfirm(sel.top ? "이 섹션을 지울까요? (원래 있던 섹션은 숨겨져요 · 되돌리기 가능)" : "이 요소를 지울까요?")) send({ cmd: "remove", key: sel.key }); }} />
        </div>
        <div className="flex flex-wrap gap-1 mt-1.5">
          {sel.group && <button className={btn} onClick={() => send({ cmd: "ungroup", key: sel.key })}><Ungroup size={14} />묶음 풀기</button>}
          {!isImg && !isIcon && !isInput && <button className={btn} title="배경색 · 배경 사진 · 테두리 · 그림자만 지워요. 안의 글 · 사진은 그대로예요" onClick={() => setSs(NO_BG, "배경 없애기")}><Eraser size={14} />배경 없애기</button>}
          {sel.kids && !sel.top && !sel.group && <button className={btn} title="겉 상자만 빼고 안의 내용은 그 자리에 남겨요" onClick={() => send({ cmd: "unwrap", key: sel.key })}><BoxSelect size={14} />상자만 없애기</button>}
          {sel.edited && <button className={btn} onClick={async () => { if (await kpConfirm("이 요소에 한 편집(글 · 모양 · 효과)을 모두 지울까요?")) send({ cmd: "resetEl", key: sel.key }); }}><RotateCcw size={14} />원래대로</button>}
          <button className={btn} title="이 요소의 모양을 복사" onClick={() => { const sc = { style: sel.style, styleT: sel.styleT, styleM: sel.styleM, styleH: sel.styleH, css: sel.css }; setStyleClip(sc); send({ cmd: "styleClip", styles: sc }); toast("모양을 복사했어요 · 다른 요소를 고르고 [모양 붙여넣기]를 누르세요"); }}><Paintbrush size={14} />모양 복사</button>
          {styleClip && <button className={btn} onClick={() => send({ cmd: "pasteStyle", key: sel.key, styles: styleClip })}><ClipboardPaste size={14} />모양 붙여넣기</button>}
        </div>
      </div>
      <div className="sticky top-0 z-10 px-4 py-2 border-b border-[#E8EDF4] bg-white/95 backdrop-blur">
        <div className="flex items-center gap-1.5">
          <span className="text-[11px] font-black text-[#5B6B85] shrink-0">바꿀 화면</span>
          <div className="flex flex-1 rounded-lg bg-[#EEF1F6] p-0.5 text-[11px] font-black">
            {BAGS.map(([v, l]) => <button key={v} type="button" onClick={() => setBag(v)} className={cls("flex-1 px-1.5 py-1 rounded-md", bag === v ? "bg-white text-[#0F1A30] shadow" : "text-[#7A879C]")}>{l}</button>)}
          </div>
        </div>
        <div className="text-[10.5px] text-[#9AA9C3] mt-1">{bag === "style" ? "PC · 태블릿 · 모바일 모두 바뀌어요" : bag === "styleT" ? "태블릿(가로 721~1100px)에서만 바뀌어요" : "휴대폰(가로 720px 이하)에서만 바뀌어요"}</div>
      </div>

      {sel.top && !sel.global && menus.length > 0 && (
        <Sec title="이 섹션이 나오는 메뉴 화면">
          <select className={inp} value={sel.menu || ""} onChange={(e) => e.target.value && send({ cmd: "setSectionMenu", key: sel.key, menu: e.target.value })}>
            {menus.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
          <Hint>다른 메뉴를 고르면 그 메뉴 화면 맨 끝으로 옮겨져요.</Hint>
        </Sec>
      )}

      {hasText && (
        <Fold title="글자" icon={Type} open>
          <LazyInput textarea rows={Math.min(7, Math.max(2, Math.ceil((sel.text || "").length / 30)))} value={sel.text} onCommit={(v) => send({ cmd: "setText", key: sel.key, text: v })} />
          {ai && sel.text && <AiTextTools text={sel.text} ai={ai} onApply={(t) => send({ cmd: "setText", key: sel.key, text: t })} />}
          <div className="text-[11.5px] font-black text-[#3A4A66] pt-1">글씨체</div>
          <FontPicker value={sv("fontFamily")} onPick={(v) => setS("fontFamily", v)} />
          <div className="text-[11.5px] font-black text-[#3A4A66] pt-1">크기</div>
          <SizePicker value={sv("fontSize")} computed={c.fontSize} onPick={(v) => setS("fontSize", v)} />
          <Row label="굵기"><select className={inp} value={sv("fontWeight")} onChange={(e) => setS("fontWeight", e.target.value)}>{WEIGHTS.map(([v, l]) => <option key={v} value={v}>{l}{v === "" ? ` (${c.fontWeight})` : ""}</option>)}</select></Row>
          <Row label="글자색"><ColorInput value={sv("color")} fallback={c.color} onCommit={(v) => setS("color", v)} /></Row>
          <Row label="정렬"><Seg value={sv("textAlign")} onPick={(v) => setS("textAlign", v)} opts={[["left", "왼쪽"], ["center", "가운데"], ["right", "오른쪽"], ["justify", "양쪽"]]} small /></Row>
          <Row label="줄 간격"><NumInput unit="" value={sv("lineHeight")} placeholder={c.lineHeight === "normal" ? "1.5" : (num(c.lineHeight) / (num(c.fontSize) || 16)).toFixed(2)} onCommit={(v) => setS("lineHeight", v)} /></Row>
          <Row label="자간"><NumInput value={sv("letterSpacing")} placeholder={c.letterSpacing === "normal" ? "0" : num(c.letterSpacing)} onCommit={(v) => setS("letterSpacing", v)} /></Row>
          <Row label="꾸밈">
            <div className="flex flex-1 gap-1">
              <button type="button" className={cls(btn, "flex-1 italic", onCls(sv("fontStyle") === "italic"))} onClick={() => setS("fontStyle", sv("fontStyle") === "italic" ? "" : "italic")}>기울임</button>
              <button type="button" className={cls(btn, "flex-1 underline", onCls(sv("textDecoration") === "underline"))} onClick={() => setS("textDecoration", sv("textDecoration") === "underline" ? "" : "underline")}>밑줄</button>
              <button type="button" className={cls(btn, "flex-1 line-through", onCls(sv("textDecoration") === "line-through"))} onClick={() => setS("textDecoration", sv("textDecoration") === "line-through" ? "" : "line-through")}>취소선</button>
            </div>
          </Row>
          <Row label="그림자"><Seg value={sv("textShadow")} onPick={(v) => setS("textShadow", v)} opts={[["0 2px 8px rgba(0,0,0,.35)", "약하게"], ["0 4px 24px rgba(0,0,0,.6)", "진하게"], ["0 0 18px rgba(79,139,255,.8)", "빛나게"]]} small /></Row>
          <Row label="외곽선"><Seg value={sv("webkitTextStroke")} onPick={(v) => setS("webkitTextStroke", v)} opts={[["1px #0F1A30", "얇게"], ["2px #0F1A30", "두껍게"], ["1px #FFFFFF", "흰 선"]]} small /></Row>
          <Row label="줄바꿈"><Seg value={sv("whiteSpace")} onPick={(v) => setS("whiteSpace", v)} opts={[["nowrap", "한 줄로"], ["pre-line", "엔터 그대로"]]} small /></Row>
          {sel.html != null && (
            <details className="text-[12px]" open={/kp-html/.test(sel.cls) || undefined}><summary className="cursor-pointer text-[#4B6CB7] font-bold">HTML로 직접 고치기</summary>
              <LazyInput textarea rows={6} value={sel.html} onCommit={(v) => send({ cmd: "setHtml", key: sel.key, html: v })} className={cls(inp, "tabular-nums text-[11.5px]")} />
              <Hint>&lt;b&gt;굵게&lt;/b&gt; · &lt;br&gt; 줄바꿈 · 스크립트는 저장되지 않아요</Hint>
            </details>
          )}
        </Fold>
      )}

      {(isIcon || (hasText && sel.text)) && (
        <Fold title={isIcon ? "아이콘 · 이모지 바꾸기" : "이모지"} icon={Smile} open={isIcon} badge={sel.emoji || (sel.emojis || []).join("") || null}>
          {isIcon && <>
            <div className="text-[11.5px] font-black text-[#3A4A66]">아이콘</div>
            <div className="grid grid-cols-7 gap-1 max-h-[160px] overflow-y-auto">
              {(icons || []).map((d) => (
                <button key={d.id} type="button" title={d.id.replace(/^i-/, "")} onClick={() => { send({ cmd: "setIcon", key: sel.key, icon: d.id }); if (sel.emoji) send({ cmd: "setEmoji", key: sel.key, emoji: "" }); }} className={cls("h-9 rounded-lg border grid place-items-center", !sel.emoji && sel.icon === d.id ? "border-[#2D5BD8] bg-[#EEF3FF] text-[#2D5BD8]" : "border-[#E3E8F0] text-[#3A4A66] hover:border-[#4B6CB7]")}><SiteIcon def={d} size={18} /></button>
              ))}
            </div>
            <div className="text-[11.5px] font-black text-[#3A4A66] pt-1">아이콘 대신 이모지</div>
            <EmojiGrid onPick={(e) => send({ cmd: "setEmoji", key: sel.key, emoji: e })} />
            {sel.emoji && <button className={cls(btn, "w-full")} onClick={() => send({ cmd: "setEmoji", key: sel.key, emoji: "" })}>아이콘으로 되돌리기</button>}
            <Row label="크기"><SizeInput value={sv("width")} placeholder={num(c.width)} onCommit={(v) => setSs({ width: v, height: v }, "아이콘 크기")} /></Row>
            <Row label="색"><ColorInput value={sv("color")} fallback={c.color} onCommit={(v) => setS("color", v)} /></Row>
          </>}
          {!isIcon && <>
            {(sel.emojis || []).length > 0 && (
              <div className="space-y-1">
                <div className="text-[11.5px] font-black text-[#3A4A66]">글 속 이모지 바꾸기</div>
                <div className="flex flex-wrap gap-1">{sel.emojis.map((e) => <button key={e} type="button" onClick={() => setEmoFor(emoFor === e ? null : e)} className={cls("h-9 w-9 rounded-lg border text-[18px]", emoFor === e ? "border-[#2D5BD8] bg-[#EEF3FF]" : "border-[#E3E8F0]")}>{e}</button>)}</div>
                {emoFor && <>
                  <Hint>'{emoFor}'를 바꿀 이모지를 고르세요</Hint>
                  <EmojiGrid small onPick={(e) => { send({ cmd: "replaceInEl", key: sel.key, find: emoFor, replace: e }); setEmoFor(null); }} />
                  <button className={cls(btn, "w-full text-[#B42318]")} onClick={() => { send({ cmd: "replaceInEl", key: sel.key, find: emoFor, replace: "" }); setEmoFor(null); }}>이 이모지 빼기</button>
                </>}
              </div>
            )}
            <div className="text-[11.5px] font-black text-[#3A4A66]">글 앞에 이모지 넣기</div>
            <EmojiGrid small onPick={(e) => send({ cmd: "prependEmoji", key: sel.key, emoji: e })} />
            <Hint>글 가운데에 넣으려면 글을 두 번 눌러 고치는 중에 위 도구줄의 😀를 누르세요.</Hint>
          </>}
        </Fold>
      )}

      {(sel.kind === "link" || sel.attrs?.href != null) && (
        <Fold title="링크(누르면 갈 곳)" icon={Link2} open>
          <Row label="갈 곳"><LazyInput value={sel.attrs.href || ""} placeholder="#inquiry-form · ?p=페이지 · https://" onCommit={(v) => send({ cmd: "setAttr", key: sel.key, name: "href", value: v, label: "링크" })} /></Row>
          <Row label="빠른 선택">
            <select className={inp} value="" onChange={(e) => e.target.value && send({ cmd: "setAttr", key: sel.key, name: "href", value: e.target.value, label: "링크" })}>
              <option value="">페이지 · 위치 고르기…</option>
              {linkOpts.map(([h, l]) => <option key={h} value={h}>{l} ({h})</option>)}
            </select>
          </Row>
          <label className="flex items-center gap-2 text-[12.5px] font-bold text-[#3A4A66]"><input type="checkbox" checked={sel.attrs.target === "_blank"} onChange={(e) => send({ cmd: "setAttr", key: sel.key, name: "target", value: e.target.checked ? "_blank" : "", label: "새 창" })} />새 창으로 열기</label>
        </Fold>
      )}

      {(isImg || sel.tag === "video") && (
        <Fold title={isImg ? "사진" : "영상"} icon={ImageIcon} open>
          {isImg && <div className="rounded-xl overflow-hidden border border-[#E3E8F0] bg-[#F3F6FB]"><img src={abs(sel.attrs.src)} alt="" className="w-full max-h-[150px] object-contain" /></div>}
          {isImg && <label className={cls(btnDark, "w-full cursor-pointer")}>{busy ? "올리는 중…" : "새 사진 올리기"}<input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) uploadTo(sel.key, f); }} /></label>}
          <Row label={isImg ? "사진 주소" : "영상 주소"}><LazyInput value={sel.attrs.src || ""} placeholder={isImg ? "" : "video/brand-film.mp4"} onCommit={(v) => send({ cmd: "setAttr", key: sel.key, name: "src", value: v, label: isImg ? "사진 교체" : "영상 교체" })} /></Row>
          {isImg && <Row label="설명(alt)"><LazyInput value={sel.attrs.alt || ""} placeholder="검색 · 시각장애인용 사진 설명" onCommit={(v) => send({ cmd: "setAttr", key: sel.key, name: "alt", value: v, label: "사진 설명" })} /></Row>}
          {isImg && ai && <button className={cls(btn, "w-full")} onClick={async () => { const out = await ai("alt", { src: sel.attrs.src, context: sel.path.map((x) => x.label).join(" › ") }); if (out?.text) send({ cmd: "setAttr", key: sel.key, name: "alt", value: out.text, label: "사진 설명" }); }}><Sparkles size={13} />AI로 사진 설명 쓰기</button>}
          {isImg && meta?.images?.length > 0 && (
            <details><summary className="cursor-pointer text-[12px] font-bold text-[#4B6CB7]">홈페이지에 있는 다른 사진으로 바꾸기</summary>
              <div className="grid grid-cols-3 gap-1.5 mt-2 max-h-[200px] overflow-auto">
                {[...new Set(meta.images.map((x) => x.src))].map((src) => (
                  <button key={src} type="button" onClick={() => send({ cmd: "setAttr", key: sel.key, name: "src", value: src, label: "사진 교체" })} className={cls("rounded-lg overflow-hidden border", src === sel.attrs.src ? "border-[#2D5BD8] ring-2 ring-[#2D5BD8]/30" : "border-[#E3E8F0] hover:border-[#4B6CB7]")}><img src={abs(src)} alt="" className="w-full h-14 object-cover" /></button>
                ))}
              </div>
            </details>
          )}
          {isImg && <>
            <Row label="맞춤"><Seg value={sv("objectFit")} onPick={(v) => setS("objectFit", v)} opts={[["cover", "칸 채우기"], ["contain", "전체 보이기"], ["fill", "늘리기"]]} small /></Row>
            <Row label="가로세로"><Seg value={sv("aspectRatio")} onPick={(v) => setS("aspectRatio", v)} opts={[["1 / 1", "1:1"], ["4 / 3", "4:3"], ["16 / 9", "16:9"], ["3 / 4", "3:4"]]} small /></Row>
          </>}
        </Fold>
      )}

      {isInput && (
        <Fold title="입력칸" icon={Square} open>
          {sel.kind !== "select" && <Row label="안내 글자"><LazyInput value={sel.attrs.placeholder || ""} onCommit={(v) => send({ cmd: "setAttr", key: sel.key, name: "placeholder", value: v, label: "안내 글자" })} /></Row>}
          {sel.kind === "select" && <div><div className="text-[12px] font-bold text-[#5B6B85] mb-1">선택 항목 (한 줄에 하나)</div><LazyInput textarea rows={5} value={(sel.options || []).join("\n")} onCommit={(v) => send({ cmd: "setOptions", key: sel.key, options: v.split("\n") })} /></div>}
          <label className="flex items-center gap-2 text-[12.5px] font-bold text-[#3A4A66]"><input type="checkbox" checked={!!sel.attrs.required} onChange={(e) => send({ cmd: "setAttr", key: sel.key, name: "required", value: e.target.checked, label: "필수" })} />꼭 적어야 하는 칸</label>
        </Fold>
      )}

      <Fold title="효과(움직임)" icon={Wand2} badge={anim.in || anim.loop || hoverNow ? "사용 중" : null} open={!!(anim.in || anim.loop)}>
        <div className="text-[11.5px] font-black text-[#3A4A66]">나타날 때</div>
        <div className="grid grid-cols-3 gap-1">{ANIM_IN.map(([v, l]) => <button key={l} type="button" onClick={() => setAnim({ in: v })} className={cls(btn, "h-8 px-1 text-[11px]", onCls((anim.in || "") === v))}>{l}</button>)}</div>
        {anim.in && <>
          <Row label="속도"><input type="range" min="0.2" max="3" step="0.1" value={anim.dur ?? 0.8} onChange={(e) => setAnim({ dur: e.target.value })} className="flex-1 accent-[#2D5BD8]" /><span className="text-[11px] w-9 text-right tabular-nums">{Number(anim.dur ?? 0.8).toFixed(1)}초</span></Row>
          <Row label="기다렸다가"><input type="range" min="0" max="3" step="0.1" value={anim.delay ?? 0} onChange={(e) => setAnim({ delay: e.target.value })} className="flex-1 accent-[#2D5BD8]" /><span className="text-[11px] w-9 text-right tabular-nums">{Number(anim.delay ?? 0).toFixed(1)}초</span></Row>
        </>}
        <div className="text-[11.5px] font-black text-[#3A4A66] pt-1">계속 반복</div>
        <div className="grid grid-cols-4 gap-1">{ANIM_LOOP.map(([v, l]) => <button key={l} type="button" onClick={() => setAnim({ loop: v })} className={cls(btn, "h-8 px-1 text-[11px]", onCls((anim.loop || "") === v))}>{l}</button>)}</div>
        {anim.loop && <Row label="한 번에"><input type="range" min="0.5" max="10" step="0.5" value={anim.ldur ?? 2.4} onChange={(e) => setAnim({ ldur: e.target.value })} className="flex-1 accent-[#2D5BD8]" /><span className="text-[11px] w-9 text-right tabular-nums">{Number(anim.ldur ?? 2.4).toFixed(1)}초</span></Row>}
        {(anim.in || anim.loop) && <button className={cls(btn, "w-full")} onClick={() => send({ cmd: "playAnim", key: sel.key })}><Play size={13} />다시 보기</button>}
        <div className="text-[11.5px] font-black text-[#3A4A66] pt-1 flex items-center gap-1"><MousePointerClick size={13} />마우스를 올렸을 때</div>
        <div className="grid grid-cols-4 gap-1">
          {HOVER.map(([k, l, v]) => <button key={k || "none"} type="button" onClick={() => { send({ cmd: "clearStyle", key: sel.key, bag: "styleH" }); if (v) setTimeout(() => send({ cmd: "setStyles", key: sel.key, values: v, bag: "styleH", label: "마우스 효과" }), 20); }} className={cls(btn, "h-8 px-1 text-[11px]", onCls(hoverNow === k))}>{l}</button>)}
        </div>
        <Row label="올렸을 때 색"><ColorInput swatches={false} value={svH("color")} fallback={c.color} onCommit={(v) => send({ cmd: "setStyle", key: sel.key, prop: "color", value: v, bag: "styleH" })} /></Row>
        <Hint>나타날 때 효과는 방문자가 스크롤해서 이 요소가 보일 때 한 번 움직여요. [미리보기]로 확인해 보세요.</Hint>
      </Fold>

      <Fold title="크기" icon={Maximize2}>
        <Row label="너비"><SizeInput value={sv("width")} placeholder={num(c.width)} onCommit={(v) => { if (v && v !== "auto") setSs({ width: v, maxWidth: "none" }, "너비"); else setS("width", v); }} /></Row>
        <Row label="높이"><SizeInput value={sv("height")} placeholder={num(c.height)} onCommit={(v) => setS("height", v)} /></Row>
        <Row label="최대 너비"><SizeInput value={sv("maxWidth")} onCommit={(v) => setS("maxWidth", v)} /></Row>
        <Row label="최소 높이"><SizeInput value={sv("minHeight")} onCommit={(v) => setS("minHeight", v)} /></Row>
        <Row label="넘치는 것"><Seg value={sv("overflow")} onPick={(v) => setS("overflow", v)} opts={[["hidden", "잘라내기"], ["auto", "스크롤"], ["visible", "보이기"]]} small /></Row>
      </Fold>

      <Fold title="위치 · 회전 · 겹침" icon={Move}>
        <Row label="옮긴 거리">
          <span className="text-[11px] text-[#9AA9C3]">가로</span><LazyInput type="number" value={num(tr[0]) || ""} placeholder="0" onCommit={(v) => setTr(v, num(tr[1]) || 0)} />
          <span className="text-[11px] text-[#9AA9C3]">세로</span><LazyInput type="number" value={num(tr[1]) || ""} placeholder="0" onCommit={(v) => setTr(num(tr[0]) || 0, v)} />
          {sv("translate") && <button type="button" title="원래 자리로" className="text-[#9AA9C3] hover:text-[#B42318] text-[13px]" onClick={() => setS("translate", "")}>×</button>}
        </Row>
        <Row label="가운데로"><button type="button" className={cls(btn, "flex-1")} onClick={() => setSs({ marginLeft: "auto", marginRight: "auto", display: sv("display") || (c.display === "inline" ? "block" : "") }, "가운데 정렬")}>좌우 가운데</button><button type="button" className={cls(btn, "flex-1")} onClick={() => setSs({ marginLeft: "", marginRight: "" }, "가운데 풀기")}>풀기</button></Row>
        <Row label="회전"><NumInput unit="deg" value={sv("rotate")} placeholder="0" onCommit={(v) => setS("rotate", v)} /></Row>
        <Row label="크기 배율"><NumInput unit="" value={sv("scale")} placeholder="1" onCommit={(v) => setS("scale", v)} /></Row>
        <Row label="뒤집기"><Seg value={sv("transform")} onPick={(v) => setS("transform", v)} opts={[["scaleX(-1)", "좌우"], ["scaleY(-1)", "위아래"]]} small /></Row>
        <Row label="겹침 순서" hint="클수록 위"><NumInput unit="" value={sv("zIndex")} placeholder={c.zIndex === "auto" ? "자동" : c.zIndex} onCommit={(v) => setS("zIndex", v)} /></Row>
        <Row label="놓는 방식">
          <select className={inp} value={pos} onChange={(e) => setS("position", e.target.value)}>
            <option value="">기본({c.position})</option><option value="relative">제자리</option><option value="absolute">자유 위치(감싼 상자 기준)</option><option value="fixed">화면에 고정</option><option value="sticky">스크롤 따라 붙기</option>
          </select>
        </Row>
        {/^(absolute|fixed|sticky|relative)$/.test(pos) && (
          <div className="grid grid-cols-2 gap-1.5">{[["top", "위에서"], ["bottom", "아래에서"], ["left", "왼쪽에서"], ["right", "오른쪽에서"]].map(([q, l]) => <Row key={q} label={l}><SizeInput value={sv(q)} onCommit={(v) => setS(q, v)} compact /></Row>)}</div>
        )}
      </Fold>

      <Fold title="여백" icon={Frame}>
        <BoxSides label="바깥 여백" hint="다른 요소와의 거리" keys={["marginTop", "marginRight", "marginBottom", "marginLeft"]} sv={sv} c={c} onCommit={setSs} />
        <BoxSides label="안쪽 여백" hint="테두리와 내용 사이" keys={["paddingTop", "paddingRight", "paddingBottom", "paddingLeft"]} sv={sv} c={c} onCommit={setSs} />
      </Fold>

      <Fold title="안쪽 요소 배치" icon={LayoutGrid}>
        <Row label="배치"><select className={inp} value={disp} onChange={(e) => setS("display", e.target.value)}>
          <option value="">기본({c.display})</option><option value="block">한 줄 전체</option><option value="inline-block">글자처럼 나란히</option><option value="flex">가로로 나란히</option><option value="grid">격자(칸 나누기)</option>
        </select></Row>
        {(disp === "flex" || (!disp && /flex/.test(c.display))) && <>
          <Row label="방향"><Seg value={sv("flexDirection")} onPick={(v) => setS("flexDirection", v)} opts={[["row", "가로 →"], ["column", "세로 ↓"], ["row-reverse", "← 거꾸로"]]} small /></Row>
          <Row label="줄바꿈"><Seg value={sv("flexWrap")} onPick={(v) => setS("flexWrap", v)} opts={[["wrap", "다음 줄로"], ["nowrap", "한 줄로"]]} small /></Row>
        </>}
        {(disp === "grid" || (!disp && /grid/.test(c.display))) && (
          <Row label="칸 수"><div className="flex flex-1 gap-1">{[1, 2, 3, 4, 5, 6].map((n) => <button key={n} type="button" className={cls(btn, "flex-1 px-1", onCls(sv("gridTemplateColumns") === `repeat(${n}, 1fr)`))} onClick={() => setS("gridTemplateColumns", sv("gridTemplateColumns") === `repeat(${n}, 1fr)` ? "" : `repeat(${n}, 1fr)`)}>{n}</button>)}</div></Row>
        )}
        <Row label="간격"><NumInput value={sv("gap")} placeholder={num(c.gap) || "0"} onCommit={(v) => setS("gap", v)} /></Row>
        <Row label="가로 정렬"><Seg value={sv("justifyContent")} onPick={(v) => setS("justifyContent", v)} opts={[["flex-start", "앞"], ["center", "가운데"], ["flex-end", "끝"], ["space-between", "양끝"]]} small /></Row>
        <Row label="세로 정렬"><Seg value={sv("alignItems")} onPick={(v) => setS("alignItems", v)} opts={[["flex-start", "위"], ["center", "가운데"], ["flex-end", "아래"], ["stretch", "늘이기"]]} small /></Row>
      </Fold>

      <Fold title="배경" icon={Palette}>
        <Row label="배경색"><ColorInput value={sv("backgroundColor")} fallback={c.backgroundColor === "rgba(0, 0, 0, 0)" ? "#ffffff" : c.backgroundColor} onCommit={(v) => setSs({ backgroundColor: v, background: "", backgroundImage: sv("backgroundImage") || (v ? "none" : "") }, "배경색")} /></Row>
        <GradientInput value={sv("backgroundImage")} onCommit={(v) => setS("backgroundImage", v)} />
        <Row label="배경 사진">
          <label className={cls(btn, "cursor-pointer")}>{busy ? "올리는 중…" : "사진 올리기"}<input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) uploadBg(f, sv); }} /></label>
          {/url\(/.test(sv("backgroundImage")) && <button type="button" className={cls(btn, "text-[#B42318]")} onClick={() => setS("backgroundImage", "")}>빼기</button>}
        </Row>
        <Row label="사진 크기"><Seg value={sv("backgroundSize")} onPick={(v) => setS("backgroundSize", v)} opts={[["cover", "꽉 채우기"], ["contain", "전체 보이기"]]} small /></Row>
        <Row label="스크롤"><Seg value={sv("backgroundAttachment")} onPick={(v) => setS("backgroundAttachment", v)} opts={[["fixed", "사진 고정(입체감)"]]} small /></Row>
      </Fold>

      <Fold title="테두리 · 둥글기 · 그림자" icon={Square}>
        <Row label="두께"><NumInput value={sv("borderWidth")} placeholder={num(c.borderTopWidth)} onCommit={(v) => setSs({ borderWidth: v, borderStyle: v && !sv("borderStyle") ? "solid" : sv("borderStyle") }, "테두리")} /></Row>
        <Row label="모양"><Seg value={sv("borderStyle")} onPick={(v) => setS("borderStyle", v)} opts={[["solid", "실선"], ["dashed", "점선"], ["dotted", "동그라미"], ["none", "없음"]]} small /></Row>
        <Row label="색"><ColorInput swatches={false} value={sv("borderColor")} fallback={c.borderTopColor} onCommit={(v) => setS("borderColor", v)} /></Row>
        <Row label="둥글기"><Seg value={sv("borderRadius")} onPick={(v) => setS("borderRadius", v)} opts={[["0px", "각지게"], ["12px", "조금"], ["24px", "많이"], ["999px", "알약"]]} small /></Row>
        <Row label="그림자"><Seg value={sv("boxShadow")} onPick={(v) => setS("boxShadow", v)} opts={[["none", "없음"], ["0 10px 30px rgba(15,26,48,.18)", "약하게"], ["0 30px 80px -20px rgba(15,26,48,.4)", "진하게"], ["0 0 40px rgba(79,139,255,.45)", "빛나게"]]} small /></Row>
        <Row label="투명도"><input type="range" min="0.05" max="1" step="0.05" value={sv("opacity") || c.opacity || 1} onChange={(e) => setS("opacity", e.target.value === "1" ? "" : e.target.value)} className="flex-1 accent-[#2D5BD8]" /><span className="text-[11px] w-9 text-right">{Math.round((sv("opacity") || c.opacity || 1) * 100)}%</span></Row>
        <Row label="필터"><Seg value={sv("filter")} onPick={(v) => setS("filter", v)} opts={[["blur(4px)", "흐리게"], ["grayscale(1)", "흑백"], ["brightness(1.2)", "밝게"], ["brightness(.7)", "어둡게"]]} small /></Row>
      </Fold>

      <Fold title="기기별로 보이기" icon={Monitor} badge={Object.keys(ho).length ? "숨김 있음" : null}>
        <div className="grid grid-cols-3 gap-1.5">
          {[["pc", "PC"], ["tablet", "태블릿"], ["mobile", "모바일"]].map(([d, l]) => (
            <button key={d} type="button" onClick={() => send({ cmd: "setHideOn", key: sel.key, device: d, on: !ho[d] })} className={cls(btn, "h-auto py-1.5 flex-col", ho[d] ? "border-dashed text-[#B42318] bg-[#FFF5F5]" : "")}><span>{l}</span><span className="text-[10.5px] font-bold">{ho[d] ? "숨김" : "보임"}</span></button>
          ))}
        </div>
        <Hint>예) 긴 설명은 모바일에서만 숨기기 · 모바일 전용 버튼은 PC에서 숨기기</Hint>
      </Fold>

      {sel.top && !sel.global && (meta?.pages || []).length > 0 && (
        <Fold title="별도 페이지에 보이기" icon={Layers}>
          <select className={inp} value={sel.pg || ""} onChange={(e) => setF("pg", e.target.value, "보일 페이지")}>
            <option value="">첫 페이지(홈)</option>
            {(meta?.pages || []).map((x) => <option key={x.slug} value={x.slug}>{x.title || x.slug} (?p={x.slug})</option>)}
            <option value="*">모든 페이지에 보이기</option>
          </select>
        </Fold>
      )}

      <Fold title="고급 · 이름표 · CSS" icon={Code2} badge={sel.css || sel.anchor || sel.cls ? "사용 중" : null}>
        <Row label="이름표(#)" hint={sel.ownId ? "원래 이름" : ""}>
          {sel.ownId ? <span className="text-[12.5px] font-bold text-[#0F1A30]">#{sel.id}</span>
            : <LazyInput value={sel.anchor} placeholder="예: about (영문 · 숫자)" onCommit={(v) => setF("anchor", String(v || "").replace(/[^\w\-가-힣]/g, ""), "이름표")} />}
        </Row>
        <Hint>이름표를 붙이면 메뉴 · 버튼 링크에 <b>#이름표</b>를 넣어 여기로 바로 오게 할 수 있어요.</Hint>
        <Row label="추가 class"><LazyInput value={sel.cls} placeholder="예: btn btn-primary" onCommit={(v) => setF("cls", v, "class")} /></Row>
        <LazyInput textarea rows={3} value={sel.css} placeholder={"letter-spacing: 2px\nbox-shadow: 0 0 0 2px #4F8BFF"} onCommit={(v) => setF("css", v, "요소 CSS")} className={cls(inp, "tabular-nums text-[11.5px]")} />
      </Fold>

      {(Object.keys(sel.style || {}).length > 0 || Object.keys(sel.styleM || {}).length > 0 || Object.keys(sel.styleT || {}).length > 0) && (
        <div className="px-4 py-3 border-b border-[#E8EDF4] grid grid-cols-2 gap-1.5">
          {Object.keys(sel[bag] || {}).length > 0 && bag !== "style" && <button className={btn} onClick={() => send({ cmd: "clearStyle", key: sel.key, bag })}>{BAGS.find((b) => b[0] === bag)[1]} 모양 지우기</button>}
          <button className={cls(btn, bag === "style" || !Object.keys(sel[bag] || {}).length ? "col-span-2" : "")} onClick={() => send({ cmd: "clearStyle", key: sel.key })}><X size={13} />바꾼 모양 모두 지우기</button>
        </div>
      )}
      <Sec title={sel.top ? "이 섹션 안에 넣기" : "이 요소 바로 뒤에 넣기"}>
        <div className="grid grid-cols-3 gap-1.5">{ADDS.map(([k, l]) => <button key={k} className={cls(btn, "px-1")} onClick={() => send({ cmd: "add", kind: k, ref: sel.key })}>+ {l}</button>)}</div>
      </Sec>
    </div>
  );
}
