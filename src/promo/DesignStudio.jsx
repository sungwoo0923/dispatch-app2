// ======================= src/promo/DesignStudio.jsx =======================
// 🎨 2026-12-04 관리자센터 › 홍보 › AI 디자인 — Claude(문구 · 그림 지시) + GPT(그림) 같이 쓰기
//  · [만들기] → 서버 mktAi design: Claude 가 문구 · 그림 지시문을 쓰고 → GPT 가 그림을 그린다(서버 functions/promoDesign.js)
//  · 한글은 GPT 가 그리면 글자가 깨질 때가 많아, 기본은 "글씨 없는 그림 + 화면이 한글을 또렷하게 얹기"(캔버스)
//  · 문구는 바로 고치고, 그림 지시문을 고쳐 [그림만 다시]로 GPT 만 다시 부를 수 있다
//  · [저장] → Storage marketing/design/ 에 완성본(PNG) · 배경 그림을 올리고 mktDesigns 에 기록 · [내려받기]
import React from "react";
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, serverTimestamp, limit as qlimit } from "firebase/firestore";
import { ref as sref, uploadBytes, getDownloadURL } from "firebase/storage";
import { db, storage } from "../firebase";
import { G, GOLD_BTN, AdmPanel } from "../adminCenter/admUi";
import { mktCall } from "./promoKit";
import { composeDesign } from "./designCompose";

export const DESIGN_PURPOSES = [["sns", "SNS · 블로그 카드"], ["notice", "공지 · 안내"], ["poster", "포스터 · 전단"], ["banner", "홈페이지 배너"], ["thumb", "유튜브 썸네일"]];
export const DESIGN_SIZES = [["square", "정사각 1:1", 1024, 1024], ["portrait", "세로 2:3", 1024, 1536], ["landscape", "가로 3:2", 1536, 1024]];
const AREAS = [["top", "위"], ["bottom", "아래"], ["left", "왼쪽"], ["right", "오른쪽"], ["center", "가운데"]];
const inp = { background: "rgba(255,255,255,.04)", border: `1px solid ${G.line2}`, color: G.ink };
function Btn({ gold, children, small, ...p }) { return <button type="button" {...p} className={`${small ? "h-8 px-2.5 text-[12px]" : "h-9 px-3.5 text-[13px]"} rounded-xl font-black whitespace-nowrap disabled:opacity-40`} style={gold ? GOLD_BTN : { border: `1px solid ${G.line}`, color: G.ink, ...(p.style || {}) }}>{children}</button>; }

const b64ToBlob = (b64, type = "image/png") => { const bin = atob(b64); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return new Blob([u], { type }); };
const loadImg = (src) => new Promise((ok, no) => { const im = new Image(); im.crossOrigin = "anonymous"; im.onload = () => ok(im); im.onerror = no; im.src = src; });
export default function DesignStudio() {
  const [f, setF] = React.useState({ topic: "", detail: "", style: "", purpose: "sns", size: "square", textInImage: false });
  const [d, setD] = React.useState(null); // { headline, sub, points, cta, imagePrompt, palette, textArea, textColor, altText, textInImage, size, purpose, topic }
  const [imgSrc, setImgSrc] = React.useState(""); // data: 또는 저장된 주소
  const [busy, setBusy] = React.useState(""); const [err, setErr] = React.useState(""); const [msg, setMsg] = React.useState("");
  const [saved, setSaved] = React.useState([]);
  const canvasRef = React.useRef(null);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e?.target ? (e.target.type === "checkbox" ? e.target.checked : e.target.value) : e }));
  const setDd = (k, v) => setD((x) => ({ ...x, [k]: v }));

  React.useEffect(() => onSnapshot(query(collection(db, "mktDesigns"), orderBy("createdAt", "desc"), qlimit(60)), (s) => setSaved(s.docs.map((x) => ({ id: x.id, ...x.data() }))), () => setSaved([])), []);

  // 문구 · 그림이 바뀌면 다시 얹는다
  React.useEffect(() => {
    if (!imgSrc || !d || !canvasRef.current) return;
    let live = true;
    (document.fonts?.ready || Promise.resolve()).then(() => loadImg(imgSrc)).then((im) => { if (live) composeDesign(canvasRef.current, im, d); }).catch(() => live && setErr("그림을 불러오지 못했어요."));
    return () => { live = false; };
  }, [imgSrc, d]);

  const run = async (action) => {
    setErr(""); setMsg("");
    if (action !== "designDraw" && !f.topic.trim()) { setErr("주제를 적어 주세요."); return; }
    setBusy(action === "designDraw" ? "GPT가 그림을 다시 그리는 중… (30초~1분)" : action === "designBrief" ? "Claude가 문구를 쓰는 중… (10~20초)" : "Claude가 문구 · 그림 지시를 쓰고, GPT가 그림을 그리는 중… (1~2분)");
    try {
      const input = action === "designDraw" ? { imagePrompt: d?.imagePrompt, size: d?.size || f.size } : f;
      const r = await mktCall(action, input);
      if (r.brief) setD({ ...r.brief, textInImage: f.textInImage, size: f.size, purpose: f.purpose, topic: f.topic });
      if (r.image?.b64) setImgSrc(`data:${r.image.mime || "image/png"};base64,${r.image.b64}`);
    } catch (e) { setErr(e.message); }
    setBusy("");
  };

  const download = () => {
    const c = canvasRef.current; if (!c) return;
    c.toBlob((b) => { const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = `logisweb-design-${Date.now()}.png`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); }, "image/png");
  };
  const save = async () => {
    const c = canvasRef.current; if (!c || !d) return;
    setBusy("저장하는 중…"); setErr("");
    try {
      const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
      const up = async (path, blob) => { const r = sref(storage, path); await uploadBytes(r, blob, { contentType: blob.type, cacheControl: "public,max-age=31536000" }); return getDownloadURL(r); };
      const final = await new Promise((ok) => c.toBlob(ok, "image/png"));
      const url = await up(`marketing/design/${id}.png`, final);
      const bgUrl = imgSrc.startsWith("data:") ? await up(`marketing/design/${id}-bg.png`, b64ToBlob(imgSrc.split(",")[1])) : imgSrc;
      await addDoc(collection(db, "mktDesigns"), { ...JSON.parse(JSON.stringify(d)), url, bgUrl, createdAt: serverTimestamp() });
      setMsg("저장했어요. 아래 '저장한 디자인'에서 다시 열 수 있어요.");
    } catch (e) { setErr(`저장하지 못했어요: ${e.message}`); }
    setBusy("");
  };
  const open = (s) => { const { id: _i, url: _u, bgUrl, createdAt: _c, ...rest } = s; setD(rest); setImgSrc(bgUrl); setF((x) => ({ ...x, topic: s.topic || x.topic, size: s.size || x.size, purpose: s.purpose || x.purpose, textInImage: !!s.textInImage })); window.scrollTo?.({ top: 0, behavior: "smooth" }); };
  const sizeInfo = DESIGN_SIZES.find((s) => s[0] === (d?.size || f.size)) || DESIGN_SIZES[0];

  return <div className="space-y-4">
    <AdmPanel code="AI" title="무엇을 만들까요?" right={<span className="text-[11.5px] font-black" style={{ color: G.dim }}>Claude 문구 · GPT 그림</span>}>
      <div className="text-[12.5px] leading-relaxed mb-3" style={{ color: G.sub }}>주제만 적고 [만들기]를 누르면 돼요. <b style={{ color: G.ink }}>Claude</b>가 홍보 기준표에 맞춰 문구와 그림 지시문을 쓰고, <b style={{ color: G.ink }}>GPT</b>가 그 지시대로 그림을 그려요. 한글은 화면이 그림 위에 또렷하게 얹어요.</div>
      <div className="grid md:grid-cols-2 gap-3">
        <div className="space-y-2">
          <label className="block text-[12.5px] font-black" style={{ color: G.ink }}>주제</label>
          <input value={f.topic} onChange={set("topic")} placeholder="예: 오더 사진 한 장이면 배차 등록 끝" className="w-full h-9 rounded-lg px-3 text-[13px]" style={inp} />
          <label className="block text-[12.5px] font-black pt-1" style={{ color: G.ink }}>더 하고 싶은 말 <span style={{ color: G.dim }}>(선택)</span></label>
          <textarea value={f.detail} onChange={set("detail")} rows={3} placeholder="예: 12월 한 달 도입비 면제 · 운송사 대표님 대상" className="w-full rounded-lg px-3 py-2 text-[13px]" style={inp} />
          <label className="block text-[12.5px] font-black pt-1" style={{ color: G.ink }}>원하는 느낌 <span style={{ color: G.dim }}>(선택)</span></label>
          <input value={f.style} onChange={set("style")} placeholder="예: 밤 고속도로 · 고급스럽게 / 밝은 일러스트" className="w-full h-9 rounded-lg px-3 text-[13px]" style={inp} />
        </div>
        <div className="space-y-2">
          <div className="text-[12.5px] font-black" style={{ color: G.ink }}>어디에 쓸까요?</div>
          <div className="flex flex-wrap gap-1.5">{DESIGN_PURPOSES.map(([k, t]) => <button key={k} type="button" onClick={() => set("purpose")(k)} className="h-8 px-3 rounded-lg text-[12.5px] font-black" style={f.purpose === k ? GOLD_BTN : { border: `1px solid ${G.line}`, color: G.sub }}>{t}</button>)}</div>
          <div className="text-[12.5px] font-black pt-1" style={{ color: G.ink }}>크기</div>
          <div className="flex flex-wrap gap-1.5">{DESIGN_SIZES.map(([k, t]) => <button key={k} type="button" onClick={() => set("size")(k)} className="h-8 px-3 rounded-lg text-[12.5px] font-black" style={f.size === k ? GOLD_BTN : { border: `1px solid ${G.line}`, color: G.sub }}>{t}</button>)}</div>
          <label className="flex gap-2 items-start rounded-xl p-2.5 cursor-pointer mt-2" style={{ border: `1px solid ${f.textInImage ? G.warn : G.line2}` }}>
            <input type="checkbox" className="mt-1" checked={f.textInImage} onChange={set("textInImage")} />
            <span><b className="text-[13px]" style={{ color: G.ink }}>제목 글씨도 GPT가 그리기</b><span className="block text-[11.5px] leading-relaxed mt-0.5" style={{ color: G.sub }}>글씨가 그림과 더 자연스럽게 어울려요. 대신 한글이 틀리거나 깨질 수 있어 꼭 확인해야 해요. 끄면 화면이 한글을 정확하게 얹어요(추천).</span></span>
          </label>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 mt-3">
        <Btn gold disabled={!!busy} onClick={() => run("design")}>✨ 만들기</Btn>
        <Btn disabled={!!busy} onClick={() => run("designBrief")}>문구만 먼저 보기</Btn>
        {busy && <span className="text-[12.5px] font-bold" style={{ color: G.gold }}>{busy}</span>}
      </div>
      {err && <div className="mt-2 rounded-lg px-3 py-2 text-[12.5px]" style={{ background: "rgba(255,138,122,.1)", border: "1px solid rgba(255,138,122,.4)", color: "#FFC3B8" }}>⚠ {err}</div>}
      {msg && <div className="mt-2 text-[12.5px] font-bold" style={{ color: G.ok }}>{msg}</div>}
    </AdmPanel>

    {d && <div className="grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-4">
      <AdmPanel code="VIEW" title="미리 보기" right={<span className="text-[11.5px]" style={{ color: G.dim }}>{sizeInfo[1]} · {sizeInfo[2]}×{sizeInfo[3]}</span>}>
        {imgSrc ? <canvas ref={canvasRef} className="w-full h-auto rounded-xl" style={{ border: `1px solid ${G.line2}` }} aria-label={d.altText || "AI 디자인"} />
          : <div className="rounded-xl grid place-items-center text-[13px] text-center p-6" style={{ border: `1px dashed ${G.line}`, color: G.dim, aspectRatio: `${sizeInfo[2]} / ${sizeInfo[3]}` }}>아직 그림이 없어요.<br />오른쪽 그림 지시문을 확인하고 [그림 그리기]를 누르면 GPT가 그려요.</div>}
        <div className="flex flex-wrap gap-2 mt-3">
          <Btn gold disabled={!imgSrc || !!busy} onClick={save}>저장</Btn>
          <Btn disabled={!imgSrc} onClick={download}>PNG 내려받기</Btn>
        </div>
      </AdmPanel>
      <AdmPanel code="EDIT" title="문구 · 그림 고치기">
        {!d.textInImage && <div className="space-y-2">
          <label className="block text-[12px] font-black" style={{ color: G.sub }}>큰 제목 (줄바꿈 Enter)</label>
          <textarea value={d.headline} onChange={(e) => setDd("headline", e.target.value)} rows={2} className="w-full rounded-lg px-3 py-2 text-[13px] font-black" style={inp} />
          <label className="block text-[12px] font-black" style={{ color: G.sub }}>부제</label>
          <input value={d.sub} onChange={(e) => setDd("sub", e.target.value)} className="w-full h-9 rounded-lg px-3 text-[13px]" style={inp} />
          <label className="block text-[12px] font-black" style={{ color: G.sub }}>핵심 3개</label>
          {[0, 1, 2].map((i) => <input key={i} value={d.points?.[i] || ""} onChange={(e) => { const p = [...(d.points || [])]; p[i] = e.target.value; setDd("points", p); }} className="w-full h-8 rounded-lg px-3 text-[12.5px]" style={inp} />)}
          <label className="block text-[12px] font-black" style={{ color: G.sub }}>버튼 문구</label>
          <input value={d.cta} onChange={(e) => setDd("cta", e.target.value)} className="w-full h-9 rounded-lg px-3 text-[13px]" style={inp} />
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <span className="text-[12px] font-black mr-1" style={{ color: G.sub }}>글자 자리</span>
            {AREAS.map(([k, t]) => <button key={k} type="button" onClick={() => setDd("textArea", k)} className="h-7 px-2.5 rounded-md text-[12px] font-black" style={d.textArea === k ? GOLD_BTN : { border: `1px solid ${G.line}`, color: G.sub }}>{t}</button>)}
            <button type="button" onClick={() => setDd("textColor", d.textColor === "dark" ? "light" : "dark")} className="h-7 px-2.5 rounded-md text-[12px] font-black ml-1" style={{ border: `1px solid ${G.line}`, color: G.ink }}>글씨 {d.textColor === "dark" ? "어둡게" : "밝게"}</button>
          </div>
          <div className="flex items-center gap-2 pt-1"><span className="text-[12px] font-black" style={{ color: G.sub }}>색</span>{(d.palette || []).map((c, i) => <input key={i} type="color" value={c} onChange={(e) => { const p = [...d.palette]; p[i] = e.target.value; setDd("palette", p); }} className="w-8 h-7 rounded bg-transparent" title={["주색", "보조색", "강조색(줄 · 버튼)"][i]} />)}</div>
        </div>}
        <label className="block text-[12px] font-black mt-3" style={{ color: G.sub }}>GPT 그림 지시문 <span style={{ color: G.dim }}>(Claude가 씀 · 고쳐서 다시 그릴 수 있어요)</span></label>
        <textarea value={d.imagePrompt} onChange={(e) => setDd("imagePrompt", e.target.value)} rows={6} className="w-full rounded-lg px-3 py-2 text-[12px] leading-relaxed font-mono" style={inp} />
        <div className="mt-2"><Btn disabled={!!busy || !d.imagePrompt?.trim()} onClick={() => run("designDraw")}>{imgSrc ? "🎨 그림만 다시 그리기" : "🎨 그림 그리기"}</Btn></div>
      </AdmPanel>
    </div>}

    <AdmPanel code="LIB" title="저장한 디자인" right={<span className="text-[12px]" style={{ color: G.dim }}>{saved.length}개</span>}>
      {!saved.length ? <div className="text-[12.5px]" style={{ color: G.dim }}>아직 없어요. 만든 디자인에서 [저장]을 누르면 여기에 모여요.</div>
        : <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">{saved.map((s) => <div key={s.id} className="rounded-xl overflow-hidden" style={{ border: `1px solid ${G.line2}` }}>
          <button type="button" onClick={() => open(s)} className="block w-full" title="열어서 고치기"><img src={s.url} alt={s.altText || s.headline || "디자인"} className="w-full aspect-square object-cover" loading="lazy" /></button>
          <div className="p-2 flex items-center gap-1">
            <div className="flex-1 min-w-0 text-[11.5px] font-black truncate" style={{ color: G.ink }}>{String(s.headline || s.topic || "").replace(/\n/g, " ")}</div>
            <a href={s.url} target="_blank" rel="noreferrer" className="text-[11px] px-1" style={{ color: G.ice }}>원본</a>
            <button type="button" className="text-[11px] px-1" style={{ color: G.bad }} onClick={() => { if (window.confirm("이 디자인을 목록에서 지울까요?")) deleteDoc(doc(db, "mktDesigns", s.id)).catch(() => {}); }}>✕</button>
          </div></div>)}</div>}
    </AdmPanel>
  </div>;
}
