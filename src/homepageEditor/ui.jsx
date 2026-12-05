// ======================= src/homepageEditor/ui.jsx =======================
// 🧱 2026-12-05 홈페이지 편집기 공통 부품 · 상수(쉽게 고치기 개편 — 화면은 src/HomepageEditor.jsx)
import React from "react";

export const LOCAL = typeof location !== "undefined" && /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
// 🔢 이 편집기가 쓰는 홈페이지 엔진(landing-site/kp-site.js ENGINE_VER) 최소 번호
export const ENGINE_NEED = 20261205;
export const DEFAULT_URL = LOCAL ? "http://127.0.0.1:5500/" : "https://www.logisweb.co.kr/";
export const EMPTY = { v: 1, page: {}, ops: [], els: {} };
export const DEVICES = [["pc", "PC", 1440], ["tablet", "태블릿", 820], ["mobile", "모바일", 390]];
export const ANCHORS_BASE = [["#flow", "업무 흐름"], ["#control", "실시간 관제"], ["#dispatch", "배차"], ["#settle", "정산 · 마감"], ["#office", "그룹웨어"], ["#download", "다운로드"], ["#steps", "도입 절차"], ["#inquiry-form", "무료 체험 신청"], ["login.html", "로그인 안내 페이지"]];
// 글꼴 — 값은 CSS font-family, 이름은 화면에 보이는 이름(미리보기는 그 글꼴로 그린다)
export const FONTS = [["", "기본(프리텐다드)"], ["\"Noto Sans KR\"", "본고딕"], ["\"Nanum Gothic\"", "나눔고딕"], ["\"Nanum Myeongjo\"", "나눔명조"], ["\"Gothic A1\"", "고딕 A1"], ["\"IBM Plex Sans KR\"", "IBM 플렉스"], ["\"Gowun Dodum\"", "고운돋움"], ["\"Gowun Batang\"", "고운바탕"], ["\"Black Han Sans\"", "검은고딕"], ["\"Do Hyeon\"", "도현"], ["\"Jua\"", "주아"], ["\"Song Myung\"", "송명"], ["\"Nanum Pen Script\"", "나눔손글씨 펜"], ["system-ui", "기기 기본 글꼴"], ["serif", "명조 계열"]];
export const WEB_FONTS = "family=Noto+Sans+KR:wght@400;700;900&family=Nanum+Gothic:wght@400;800&family=Nanum+Myeongjo:wght@400;800&family=Gothic+A1:wght@400;800&family=IBM+Plex+Sans+KR:wght@400;700&family=Gowun+Dodum&family=Gowun+Batang&family=Black+Han+Sans&family=Do+Hyeon&family=Jua&family=Nanum+Pen+Script&family=Song+Myung";
export const WEIGHTS = [["", "기본"], ["400", "보통"], ["600", "조금 굵게"], ["700", "굵게"], ["800", "더 굵게"], ["900", "가장 굵게"]];
export const SIZE_PRESETS = [["13px", "아주 작게"], ["15px", "작게"], ["17px", "보통"], ["20px", "조금 크게"], ["26px", "소제목"], ["36px", "제목"], ["48px", "큰 제목"], ["64px", "특대"]];
export const SWATCHES = ["#FFFFFF", "#D3DFF5", "#8FB0F0", "#4F8BFF", "#2D5BD8", "#0F1A30", "#0B1428", "#FFD48A", "#F5A524", "#2BD17E", "#FF6B6B", "#B42318"];
export const BAGS = [["style", "모든 화면"], ["styleT", "태블릿만"], ["styleM", "모바일만"]];
export const UNITS = ["px", "%", "vw", "vh", "em", "auto"];
export const COLORS = [["--btn1", "버튼 색 1", "#2D5BD8"], ["--btn2", "버튼 색 2", "#4F8BFF"], ["--accent", "강조색", "#2D5BD8"], ["--glow", "빛나는 파랑", "#4F8BFF"], ["--sky", "하늘색 글자", "#8FB0F0"],
  ["--t1", "제목 글자색", "#FFFFFF"], ["--t2", "본문 글자색", "#D3DFF5"], ["--t3", "보조 글자색", "#A9C0EC"],
  ["--hero1", "맨 위 배경 1", "#08101F"], ["--hero2", "맨 위 배경 2", "#0F1A30"], ["--hero3", "맨 위 배경 3", "#13213D"], ["--band", "숫자 띠 배경", "#0F1A30"],
  ["--dark1", "어두운 섹션 배경 1", "#08101F"], ["--dark2", "어두운 섹션 배경 2", "#0F1A30"], ["--navy", "남색", "#0F1A30"], ["--navy2", "남색 2", "#1B2B4B"], ["--ok", "초록(완료)", "#2BD17E"], ["--warn", "노랑(주의)", "#F5A524"]];
// 나타나기 · 반복 · 마우스 효과(kp-site.js 의 kpa-* · kpl-* 와 같은 이름)
export const ANIM_IN = [["", "없음"], ["fade", "서서히"], ["up", "아래에서 위로"], ["down", "위에서 아래로"], ["left", "왼쪽에서"], ["right", "오른쪽에서"], ["zoom", "커지며"], ["zoomout", "작아지며"], ["pop", "톡 튀어나오기"], ["flip", "뒤집히며"], ["blur", "흐릿했다 선명하게"]];
export const ANIM_LOOP = [["", "없음"], ["float", "둥둥 뜨기"], ["pulse", "숨쉬기"], ["bounce", "통통 튀기"], ["shake", "흔들기"], ["glow", "반짝 빛나기"], ["blink", "깜빡이기"], ["spin", "빙글 돌기"]];
export const HOVER = [["", "없음", null], ["lift", "살짝 뜨기", { transform: "translateY(-4px)", boxShadow: "0 16px 40px rgba(15,26,48,.3)" }], ["grow", "조금 커지기", { transform: "scale(1.04)" }], ["press", "눌리기", { transform: "scale(.97)" }],
  ["glow", "빛나기", { boxShadow: "0 0 40px rgba(79,139,255,.55)" }], ["dim", "흐려지기", { opacity: ".75" }], ["tilt", "기울기", { transform: "rotate(-2deg) scale(1.02)" }]];
export const EMOJIS = "🚚 🚛 📦 🚀 ✅ ☑️ ✔️ ⭐ 🌟 ✨ 🔥 ⚡ 💡 📱 💻 🖥️ 📊 📈 🗺️ 📍 🧭 ⏱️ ⏰ 🔔 💬 📞 ✉️ 📝 📄 🧾 💰 💳 🏢 🏭 🤝 👍 👏 🎉 🛡️ 🔒 ⚙️ 🔧 🌐 📢 ❤️ 💙 🏆 🎯 📌 🔍 🗂️ 👨‍💼 👩‍💼 🙋 😊 😀 👉 ➡️ ⬆️ ❗ ❓ 🆕 🆓 💯".split(" ");
export const ADDS = [["heading", "제목"], ["text", "문장"], ["image", "사진"], ["button", "버튼"], ["card", "카드"], ["box", "상자"], ["columns", "두 칸"], ["list", "목록"], ["quote", "인용 · 후기"], ["table", "표"], ["gallery", "사진 3장"], ["video", "영상"], ["icon", "아이콘"], ["divider", "구분선"], ["spacer", "빈 여백"], ["faq-item", "질문 · 답"], ["html", "HTML 블록"]];
// 섹션(속메뉴 화면) 틀 — w: 미리보기 그림(줄 단위 막대) · d: 언제 쓰면 좋은지
export const SECTION_TPLS = [
  ["section-pagehero", "큰 제목 화면", "메뉴 첫 화면 · 큰 제목과 버튼 2개", ["h", "t", "btn"]],
  ["section", "제목 + 사진", "기능 하나를 사진과 함께 소개", ["s", "t", "img"]],
  ["section-split", "사진 + 설명 나란히", "왼쪽 사진, 오른쪽 설명", ["split"]],
  ["section-columns", "글 + 사진 두 칸", "설명과 버튼, 옆에 사진", ["split2"]],
  ["section-cards", "카드 4칸", "장점 · 단계 · 기능 여러 개", ["s", "t", "cards"]],
  ["section-faq", "자주 묻는 질문", "질문을 누르면 답이 펼쳐져요", ["s", "t", "rows"]],
  ["section-stats", "숫자 띠", "숫자로 보여 주는 성과", ["nums"]],
  ["section-text", "긴 글", "회사 소개 · 공지 · 약관", ["s", "t", "p", "p"]],
  ["section-gallery", "사진 모음", "사진 3장을 나란히", ["s", "t", "g3"]],
  ["section-video", "영상", "소개 영상 한 편", ["s", "t", "vid"]],
  ["section-cta", "신청 띠(버튼)", "무료 체험 · 문의로 이끄는 띠", ["t", "btn"]],
  ["section-dark", "제목 + 사진(어두운)", "어두운 바탕으로 강조", ["s", "t", "img"], true],
  ["section-blank", "빈 섹션", "직접 요소를 넣어 꾸미기", ["t"]],
];

export const cls = (...a) => a.filter(Boolean).join(" ");
export const toHex = (c) => {
  const m = String(c || "").match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!m) return /^#[0-9a-f]{6}$/i.test(c || "") ? c : "#000000";
  return "#" + [m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, "0")).join("");
};
export const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : ""; };
export const fmtTime = (ms) => { if (!ms) return ""; const d = new Date(ms); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

export const inp = "w-full h-8 px-2.5 rounded-lg border border-[#DCE3EE] bg-white text-[12.5px] text-[#0F1A30] outline-none focus:border-[#4B6CB7] min-w-0";
export const btn = "h-8 px-2.5 rounded-lg border border-[#DCE3EE] bg-white text-[12px] font-bold text-[#1B2B4B] hover:bg-[#F3F6FB] disabled:opacity-40 whitespace-nowrap inline-flex items-center justify-center gap-1";
export const btnDark = "h-8 px-3 rounded-lg bg-[#0F1A30] text-white text-[12px] font-black hover:bg-[#1B2B4B] disabled:opacity-40 whitespace-nowrap inline-flex items-center justify-center gap-1";
export const btnBlue = "h-8 px-3 rounded-lg bg-[#2D5BD8] text-white text-[12px] font-black hover:bg-[#3A66E0] disabled:opacity-40 whitespace-nowrap inline-flex items-center justify-center gap-1";
export const onCls = (v) => v && "bg-[#0F1A30] text-white border-[#0F1A30] hover:bg-[#0F1A30]";

export function Sec({ title, right, children, className = "" }) {
  return (
    <div className={cls("border-b border-[#E8EDF4] px-4 py-3.5", className)}>
      {(title || right) && <div className="flex items-center justify-between gap-2 mb-2.5"><div className="text-[12.5px] font-black text-[#0F1A30]">{title}</div>{right}</div>}
      <div className="space-y-2">{children}</div>
    </div>
  );
}
export function Row({ label, children, hint }) {
  return (
    <label className="flex items-center gap-2 text-[12.5px]">
      <span className="w-[70px] shrink-0 text-[#5B6B85] font-bold">{label}</span>
      <div className="flex-1 min-w-0 flex items-center gap-1.5">{children}</div>
      {hint && <span className="text-[11px] text-[#9AA9C3]">{hint}</span>}
    </label>
  );
}
export const Hint = ({ children }) => <div className="text-[11px] leading-relaxed text-[#8494AE]">{children}</div>;

// 값 입력 — 엔터 · 포커스 아웃 때만 반영(입력 중 매번 다시 그리지 않게)
export function LazyInput({ value, onCommit, className = inp, placeholder, type = "text", textarea, rows = 3, ...rest }) {
  const [v, setV] = React.useState(value ?? "");
  React.useEffect(() => { setV(value ?? ""); }, [value]);
  const done = () => { if (String(v) !== String(value ?? "")) onCommit(v); };
  if (textarea) return <textarea {...rest} value={v} rows={rows} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={done} className={cls(className, "h-auto py-2 leading-relaxed resize-y")} />;
  return <input {...rest} type={type} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} className={className} />;
}
export function NumInput({ value, placeholder, onCommit, unit = "px" }) {
  return (
    <div className="flex items-center gap-1 w-full">
      <LazyInput type="number" value={value === "" || value == null ? "" : num(value)} placeholder={placeholder} onCommit={(v) => onCommit(v === "" ? "" : `${v}${unit}`)} className={inp} />
      <span className="text-[11px] text-[#9AA9C3] w-6">{unit}</span>
      {value !== "" && value != null && <button type="button" title="원래대로" className="text-[#9AA9C3] hover:text-[#B42318] text-[13px]" onClick={() => onCommit("")}>×</button>}
    </div>
  );
}
export function ColorInput({ value, fallback, onCommit, swatches = true }) {
  return (
    <div className="w-full space-y-1">
      <div className="flex items-center gap-1.5 w-full">
        <input type="color" value={toHex(value || fallback)} onChange={(e) => onCommit(e.target.value)} className="w-9 h-8 rounded-lg border border-[#DCE3EE] bg-white p-0.5 cursor-pointer shrink-0" />
        <LazyInput value={value || ""} placeholder={toHex(fallback)} onCommit={onCommit} />
        {!!value && <button type="button" title="원래대로" className="text-[#9AA9C3] hover:text-[#B42318] text-[13px]" onClick={() => onCommit("")}>×</button>}
      </div>
      {swatches && (
        <div className="flex flex-wrap gap-1">
          {SWATCHES.map((c) => <button key={c} type="button" title={c} onClick={() => onCommit(c)} className={cls("w-5 h-5 rounded-full border", String(value).toUpperCase() === c ? "ring-2 ring-[#2D5BD8] ring-offset-1 border-white" : "border-[#DCE3EE]")} style={{ background: c }} />)}
        </div>
      )}
    </div>
  );
}
export function Seg({ value, opts, onPick, small, cols }) {
  return (
    <div className={cls("flex-1 gap-1", cols ? "grid" : "flex flex-wrap")} style={cols ? { gridTemplateColumns: `repeat(${cols}, minmax(0,1fr))` } : undefined}>
      {opts.map(([v, l]) => <button key={l} type="button" onClick={() => onPick(value === v ? "" : v)} className={cls(btn, !cols && "flex-1", small && "px-1 text-[11px]", onCls(value === v))}>{l}</button>)}
    </div>
  );
}
// 접었다 펴는 묶음(열어 둔 상태는 다른 요소를 골라도 그대로)
const foldMemory = {};
export function Fold({ title, open, badge, icon: Icon, children }) {
  const [o, setO] = React.useState(foldMemory[title] ?? !!open);
  return (
    <div className="border-b border-[#E8EDF4]">
      <button type="button" onClick={() => { foldMemory[title] = !o; setO(!o); }} className="w-full flex items-center gap-2 px-4 py-3 text-left hover:bg-[#F7F9FC]">
        {Icon && <Icon size={15} strokeWidth={2.2} className="text-[#5B6B85] shrink-0" />}
        <span className="flex-1 text-[12.5px] font-black text-[#0F1A30]">{title}</span>
        {badge && <span className="text-[10.5px] font-black px-1.5 py-0.5 rounded-md bg-[#EEF3FF] text-[#2D5BD8]">{badge}</span>}
        <span className={cls("text-[10px] text-[#9AA9C3] transition-transform", o && "rotate-90")}>▶</span>
      </button>
      {o && <div className="px-4 pb-3.5 space-y-2">{children}</div>}
    </div>
  );
}
// 숫자 + 단위(px · % · vw · vh · em · auto)
export function SizeInput({ value, placeholder, onCommit, units = UNITS, compact }) {
  const m = String(value ?? "").match(/^(-?[\d.]+)\s*([a-z%]*)$/i);
  const unit0 = value === "auto" ? "auto" : m ? (m[2] || "px") : "px";
  const [unit, setUnit] = React.useState(unit0);
  React.useEffect(() => { setUnit(unit0); }, [unit0]);
  const n = m ? m[1] : "";
  return (
    <div className="flex items-center gap-1 w-full">
      {unit !== "auto" && <LazyInput type="number" value={n} placeholder={placeholder === "" || placeholder == null ? "" : String(placeholder)} onCommit={(v) => onCommit(v === "" ? "" : `${v}${unit}`)} className={inp} />}
      <select value={unit} onChange={(e) => { const u = e.target.value; setUnit(u); if (u === "auto") onCommit("auto"); else if (n !== "") onCommit(`${n}${u}`); else if (value === "auto") onCommit(""); }} className={cls(inp, compact ? "w-[52px] px-1" : "w-[58px] px-1", unit === "auto" && "flex-1 w-full")}>
        {units.map((u) => <option key={u} value={u}>{u === "auto" ? "자동" : u}</option>)}
      </select>
      {value !== "" && value != null && <button type="button" title="원래대로" className="text-[#9AA9C3] hover:text-[#B42318] text-[13px]" onClick={() => onCommit("")}>×</button>}
    </div>
  );
}
// 위 · 오른쪽 · 아래 · 왼쪽 여백(가운데 칸에 넣으면 네 면 같이)
export function BoxSides({ label, hint, keys, sv, c, onCommit }) {
  const names = ["위", "오른쪽", "아래", "왼쪽"];
  const all = keys.map((k) => sv(k));
  const same = all.every((v) => v === all[0]) ? all[0] : "";
  const cell = (k, i) => (
    <div key={k} className="flex flex-col items-center gap-0.5">
      <span className="text-[10px] text-[#9AA9C3] font-bold">{names[i]}</span>
      <LazyInput type="number" value={num(sv(k))} placeholder={String(num(c[k]) === "" ? "" : num(c[k]))} onCommit={(v) => onCommit({ [k]: v === "" ? "" : `${v}px` }, label)} className={cls(inp, "w-[60px] text-center px-1")} />
    </div>
  );
  return (
    <div className="rounded-xl border border-[#E8EDF4] bg-[#FAFBFD] p-2">
      <div className="flex items-center justify-between mb-1"><span className="text-[12px] font-black text-[#3A4A66]">{label}</span><span className="text-[10.5px] text-[#9AA9C3]">{hint}</span></div>
      <div className="grid grid-cols-3 gap-1 items-center justify-items-center">
        <div />{cell(keys[0], 0)}<div />
        {cell(keys[3], 3)}
        <div className="flex flex-col items-center gap-0.5"><span className="text-[10px] text-[#2D5BD8] font-black">네 면</span>
          <LazyInput type="number" value={num(same)} placeholder="같이" onCommit={(v) => onCommit(Object.fromEntries(keys.map((k) => [k, v === "" ? "" : `${v}px`])), label)} className={cls(inp, "w-[60px] text-center px-1 border-[#B9C9EC]")} />
        </div>
        {cell(keys[1], 1)}
        <div />{cell(keys[2], 2)}<div />
      </div>
    </div>
  );
}
// 그라데이션 배경(두 색 + 방향)
export function GradientInput({ value, onCommit }) {
  const m = String(value || "").match(/linear-gradient\((\d+)deg,\s*(#[0-9a-f]{3,8}),\s*(#[0-9a-f]{3,8})\)/i);
  const [a, setA] = React.useState(m ? m[2] : "#0F1A30");
  const [b, setB] = React.useState(m ? m[3] : "#2D5BD8");
  const [deg, setDeg] = React.useState(m ? m[1] : "135");
  const apply = (x = a, y = b, d = deg) => onCommit(`linear-gradient(${d}deg, ${x}, ${y})`);
  return (
    <Row label="그라데이션">
      <input type="color" value={a} onChange={(e) => setA(e.target.value)} onBlur={() => m && apply()} className="w-8 h-8 rounded-lg border border-[#DCE3EE] p-0.5" />
      <input type="color" value={b} onChange={(e) => setB(e.target.value)} onBlur={() => m && apply()} className="w-8 h-8 rounded-lg border border-[#DCE3EE] p-0.5" />
      <select value={deg} onChange={(e) => { setDeg(e.target.value); if (m) apply(a, b, e.target.value); }} className={cls(inp, "w-[70px] px-1")}>
        {[["180", "↓"], ["90", "→"], ["135", "↘"], ["45", "↗"], ["0", "↑"]].map(([d, l]) => <option key={d} value={d}>{l} {d}°</option>)}
      </select>
      <button type="button" className={btn} onClick={() => apply()}>{m ? "바꾸기" : "넣기"}</button>
      {m && <button type="button" title="빼기" className="text-[#9AA9C3] hover:text-[#B42318] text-[13px]" onClick={() => onCommit("")}>×</button>}
    </Row>
  );
}
// 섹션 틀 미리보기 그림(막대 · 상자로 대략적인 모양)
export function TplThumb({ w = [], dark }) {
  const bar = (wd, h = 4, c = dark ? "#8FB0F0" : "#B9C6DC") => <div style={{ width: wd, height: h, background: c, borderRadius: 2 }} />;
  const box = (h, c = dark ? "#2B3F66" : "#DCE4F0") => <div style={{ height: h, background: c, borderRadius: 3 }} className="w-full" />;
  return (
    <div className="rounded-lg p-1.5 h-[54px] flex flex-col justify-center gap-1 overflow-hidden" style={{ background: dark ? "#0F1A30" : "#F3F6FB" }}>
      {w.map((x, i) => {
        if (x === "s") return <div key={i} className="flex justify-center">{bar("30%", 3, "#4F8BFF")}</div>;
        if (x === "t") return <div key={i} className="flex justify-center">{bar("60%", 5, dark ? "#fff" : "#5B6B85")}</div>;
        if (x === "h") return <div key={i} className="flex justify-center">{bar("70%", 7, dark ? "#fff" : "#0F1A30")}</div>;
        if (x === "p") return <div key={i} className="flex flex-col items-center gap-0.5">{bar("85%", 2)}{bar("80%", 2)}</div>;
        if (x === "btn") return <div key={i} className="flex justify-center gap-1">{bar(18, 6, "#2D5BD8")}{bar(18, 6, "#9AA9C3")}</div>;
        if (x === "img") return <div key={i} className="px-3">{box(18)}</div>;
        if (x === "vid") return <div key={i} className="px-3 relative">{box(20, "#0B1428")}<div className="absolute inset-0 grid place-items-center"><div style={{ width: 0, height: 0, borderLeft: "6px solid #fff", borderTop: "4px solid transparent", borderBottom: "4px solid transparent" }} /></div></div>;
        if (x === "split") return <div key={i} className="flex gap-1.5 items-center px-1"><div className="flex-1">{box(30)}</div><div className="flex-1 space-y-1">{bar("60%", 3, "#4F8BFF")}{bar("90%", 4, "#5B6B85")}{bar("80%", 2)}</div></div>;
        if (x === "split2") return <div key={i} className="flex gap-1.5 items-center px-1"><div className="flex-1 space-y-1">{bar("90%", 4, "#5B6B85")}{bar("80%", 2)}{bar(18, 5, "#2D5BD8")}</div><div className="flex-1">{box(30)}</div></div>;
        if (x === "cards") return <div key={i} className="grid grid-cols-4 gap-0.5 px-1">{[0, 1, 2, 3].map((j) => <div key={j}>{box(14)}</div>)}</div>;
        if (x === "g3") return <div key={i} className="grid grid-cols-3 gap-0.5 px-2">{[0, 1, 2].map((j) => <div key={j}>{box(14)}</div>)}</div>;
        if (x === "rows") return <div key={i} className="space-y-0.5 px-3">{[0, 1, 2].map((j) => <div key={j}>{box(5)}</div>)}</div>;
        if (x === "nums") return <div key={i} className="grid grid-cols-4 gap-1 px-1">{[0, 1, 2, 3].map((j) => <div key={j} className="flex flex-col items-center gap-0.5">{bar("70%", 6, dark ? "#fff" : "#0F1A30")}{bar("90%", 2)}</div>)}</div>;
        return null;
      })}
    </div>
  );
}
// 끌어서 놓기(목록) — 위쪽 30%: 앞에 · 아래쪽 30%: 뒤에 · 가운데: 자리 바꾸기
export function useListDnd(onDrop) {
  const [drag, setDrag] = React.useState(null);
  const [over, setOver] = React.useState(null);
  const rowProps = (key, { canSwap = true } = {}) => ({
    draggable: true,
    onDragStart: (e) => { setDrag(key); try { e.dataTransfer.setData("text/plain", key); e.dataTransfer.effectAllowed = "move"; } catch { /* 무시 */ } },
    onDragEnd: () => { setDrag(null); setOver(null); },
    onDragOver: (e) => {
      if (!drag || drag === key) return;
      e.preventDefault();
      const r = e.currentTarget.getBoundingClientRect(), f = (e.clientY - r.top) / Math.max(1, r.height);
      const zone = f < 0.3 ? "before" : f > 0.7 ? "after" : canSwap ? "swap" : f < 0.5 ? "before" : "after";
      if (!over || over.key !== key || over.zone !== zone) setOver({ key, zone });
    },
    onDragLeave: (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOver((o) => (o && o.key === key ? null : o)); },
    onDrop: (e) => { e.preventDefault(); const from = drag || e.dataTransfer.getData("text/plain"); const z = over?.zone || "after"; setDrag(null); setOver(null); if (from && from !== key) onDrop(from, key, z); },
  });
  const zoneOf = (key) => (over && over.key === key && drag && drag !== key ? over.zone : null);
  const dropCls = (key) => { const z = zoneOf(key); return z === "before" ? "shadow-[inset_0_3px_0_#FF3D7F]" : z === "after" ? "shadow-[inset_0_-3px_0_#FF3D7F]" : z === "swap" ? "ring-2 ring-[#FF3D7F] bg-[#FFF0F5]" : ""; };
  return { drag, rowProps, zoneOf, dropCls };
}
