// ======================= src/adminCenter/SalesDecks.jsx =======================
// 🎤 2026-12-03 관리자센터 › 영업 · 계약 › 발표자료 — 회사 소개 · 요금 안내 · 사업계획서를 모아 보고 · 고치고 · 발표한다(사용자 요청)
//  · 목록: 종류별 · 검색 · 표지 그림 / [미리보기] [발표하기] [고치기] [PDF]
//  · 미리보기: 장마다 크게 + 발표 메모 · 발표하기: 전체 화면(← → · 영상은 소리와 함께 재생 · N 메모)
//  · 고치기: 화면 글을 바로 눌러 고침 · 그림 바꾸기(보관 그림 · 올리기) · 장 추가 · 복제 · 순서 · 삭제 · 발표 메모 · 이전 버전 되돌리기
//  · 저장: Firestore salesDecks/{id}(최고관리자 · 부관리자만) — 처음 들어 있는 자료는 src/salesDeckSeeds.js
import React from "react";
import { createPortal } from "react-dom";
import { collection, deleteDoc, doc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, addDoc, getDoc } from "firebase/firestore";
import { ref as sref, uploadBytes, getDownloadURL } from "firebase/storage";
import { db, storage, auth } from "../firebase";
import { kpConfirm, kpAlert } from "../kpDialog";
import { G, NUM, GOLD_BTN, AdmHero, AdmPanel, AdmBtn, AdmEmpty, Seg, kstToday } from "./admUi";
import { DECK_SEEDS } from "../salesDeckSeeds";
import { Volume2 } from "lucide-react";
import {
  DECK_KINDS, kindLabel, mergeDecks, filterDecks, deckHtml, withVideos, slideTitle, hasVideo, sanitizeSlide, newSlideId, setSectionId,
  moveItem, SLIDE_TEMPLATES, blankDeck, deckForSave, deckBytes, DECK_MAX_BYTES, SLIDE_W, SLIDE_H,
} from "../salesDecks";

const COL = "salesDecks";
// 팝업은 관리자센터 안(.kp-adm)에 붙여야 버튼 모양(adm-btn)이 그대로 보인다
const portalHost = () => document.querySelector(".kp-adm") || document.body;
const VERSION_KEEP = 20;
const LIB_IMAGES = [...new Set(DECK_SEEDS.flatMap((d) => d.slides.flatMap((s) => [...s.html.matchAll(/src="(\/decks\/[^"]+\.(?:jpg|png))"/g)].map((m) => m[1]))))];

// ─── 한 장 그리기(iframe · 스크립트 안 돎) ───
function useWidth(ref) {
  const [w, setW] = React.useState(0);
  React.useLayoutEffect(() => {
    const el = ref.current; if (!el) return undefined;
    const ro = new ResizeObserver(() => setW(el.clientWidth)); ro.observe(el); setW(el.clientWidth);
    return () => ro.disconnect();
  }, [ref]);
  return w;
}
const cleanSection = (sec) => {
  const c = sec.cloneNode(true);
  c.removeAttribute("contenteditable"); c.removeAttribute("spellcheck");
  c.querySelectorAll(".kp-pick").forEach((e) => { e.classList.remove("kp-pick"); if (!e.getAttribute("class")) e.removeAttribute("class"); });
  return sanitizeSlide(c.outerHTML);
};
function Slide({ css, html, pageNo = 1, play = false, editing = false, rev = 0, onEdit, onPickImg, fit = false, maxH, round = 10 }) {
  const box = React.useRef(null);
  const frame = React.useRef(null);
  const w = useWidth(box);
  const hRef = React.useRef(html); hRef.current = html;
  // 고치는 중에는 글자를 칠 때마다 다시 그리지 않는다(커서가 튐) — 그림 바꾸기 등은 rev 를 올려 다시 그린다
  const src = React.useMemo(() => deckHtml(css, play ? withVideos(hRef.current) : hRef.current, { pageNo, editing }), // eslint-disable-line react-hooks/exhaustive-deps
    editing ? [css, pageNo, rev, editing] : [css, html, pageNo, play, editing]);
  const onLoad = () => {
    const d = frame.current?.contentDocument; const sec = d?.querySelector("section");
    if (!sec || !editing) return;
    sec.setAttribute("contenteditable", "true"); sec.setAttribute("spellcheck", "false");
    let t = 0;
    sec.addEventListener("input", () => { window.clearTimeout(t); t = window.setTimeout(() => onEdit?.(cleanSection(sec)), 250); });
    sec.addEventListener("click", (e) => {
      const img = e.target.closest?.("img");
      sec.querySelectorAll(".kp-pick").forEach((x) => x.classList.remove("kp-pick"));
      if (img) { img.classList.add("kp-pick"); onPickImg?.([...sec.querySelectorAll("img")].indexOf(img)); } else onPickImg?.(-1);
    });
  };
  let scale = w / SLIDE_W;
  if (fit && maxH) scale = Math.min(scale, maxH / SLIDE_H);
  return (
    <div ref={box} style={{ width: "100%", height: fit && maxH ? Math.min(maxH, (w * SLIDE_H) / SLIDE_W) : (w * SLIDE_H) / SLIDE_W, position: "relative", overflow: "hidden", borderRadius: round, background: "#0B1324" }}>
      {w > 0 && (
        <iframe ref={frame} title="slide" srcDoc={src} onLoad={onLoad} sandbox="allow-same-origin" allow="autoplay; fullscreen" tabIndex={editing ? 0 : -1}
          style={{ position: "absolute", left: fit ? `calc(50% - ${(SLIDE_W * scale) / 2}px)` : 0, top: 0, width: SLIDE_W, height: SLIDE_H, border: 0, transform: `scale(${scale})`, transformOrigin: "0 0", pointerEvents: editing || play ? "auto" : "none" }} />
      )}
    </div>
  );
}

// ─── PDF(인쇄) — 영상은 첫 화면 그림으로 ───
function printDeck(d) {
  const w = window.open("", "_blank");
  if (!w) { kpAlert("팝업이 막혀 있어요. 브라우저에서 팝업을 허용한 뒤 다시 눌러 주세요."); return; }
  w.document.open();
  w.document.write(deckHtml(d.css, d.slides.map((s) => s.html), { print: true }).replace("<head>", `<head><title>${String(d.title || "발표자료").replace(/[<>&]/g, "")}</title>`));
  w.document.close();
  const go = () => { try { w.focus(); w.print(); } catch { /* 무시 */ } };
  (w.document.fonts?.ready || Promise.resolve()).then(() => window.setTimeout(go, 900), () => window.setTimeout(go, 1500));
}

// ─── 전체 화면 발표 ───
function Presenter({ deck, start = 0, onClose }) {
  const [i, setI] = React.useState(start);
  const [notes, setNotes] = React.useState(false);
  const [vh, setVh] = React.useState(window.innerHeight);
  const root = React.useRef(null);
  const n = deck.slides.length;
  React.useEffect(() => {
    const k = (e) => {
      if (e.target?.tagName === "TEXTAREA") return;
      if (e.key === "Escape") { e.stopPropagation(); onClose(); }
      else if (["ArrowRight", "PageDown", " "].includes(e.key)) { e.preventDefault(); setI((x) => Math.min(n - 1, x + 1)); }
      else if (["ArrowLeft", "PageUp"].includes(e.key)) { e.preventDefault(); setI((x) => Math.max(0, x - 1)); }
      else if (e.key === "n" || e.key === "N" || e.key === "ㅜ") setNotes((v) => !v);
    };
    const r = () => setVh(window.innerHeight);
    window.addEventListener("keydown", k, true); window.addEventListener("resize", r);
    root.current?.requestFullscreen?.().catch(() => {});
    const onFs = () => { if (!document.fullscreenElement) { /* Esc 로 전체 화면만 풀린 경우 — 창은 그대로 */ } };
    document.addEventListener("fullscreenchange", onFs);
    return () => { window.removeEventListener("keydown", k, true); window.removeEventListener("resize", r); document.removeEventListener("fullscreenchange", onFs); if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {}); };
  }, [n, onClose]);
  const s = deck.slides[i];
  const bar = 46; const noteH = notes ? 150 : 0;
  const btn = { height: 34, padding: "0 12px", borderRadius: 10, fontSize: 13, fontWeight: 900, color: "#fff", background: "rgba(255,255,255,.08)", border: "1px solid rgba(255,255,255,.14)", cursor: "pointer" };
  return createPortal(
    <div ref={root} data-kp="deck-present" style={{ position: "fixed", inset: 0, zIndex: 100080, background: "#000", display: "flex", flexDirection: "column", fontFamily: NUM.fontFamily }}>
      <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", minHeight: 0 }}>
        <div style={{ width: "100%" }}><Slide key={s.id} css={deck.css} html={s.html} pageNo={i + 1} play fit maxH={vh - bar - noteH} round={0} /></div>
      </div>
      {notes && <div style={{ height: noteH, overflow: "auto", padding: "10px 22px", fontSize: 17, lineHeight: 1.65, color: "#E6ECF7", background: "#0B1324", borderTop: "1px solid #24365C" }}>{s.notes || "발표 메모가 없어요."}</div>}
      <div style={{ height: bar, display: "flex", alignItems: "center", gap: 8, padding: "0 14px", background: "#05080F", color: "#9FB0D0", fontSize: 13 }}>
        <button type="button" style={btn} onClick={() => setI((x) => Math.max(0, x - 1))} disabled={i === 0}>‹ 이전</button>
        <span style={{ ...NUM, fontWeight: 900, color: "#fff", minWidth: 64, textAlign: "center" }}>{i + 1} / {n}</span>
        <button type="button" style={btn} onClick={() => setI((x) => Math.min(n - 1, x + 1))} disabled={i === n - 1}>다음 ›</button>
        <button type="button" style={btn} onClick={() => setNotes((v) => !v)}>{notes ? "메모 숨기기" : "발표 메모 (N)"}</button>
        <span style={{ flex: 1, overflow: "hidden", whiteSpace: "nowrap", textOverflow: "ellipsis" }}>{deck.title}{hasVideo(s.html) ? <> · <Volume2 size={14} strokeWidth={2.2} className="inline-block align-[-2px] mr-1 shrink-0" />영상(소리 있음)</> : ""}</span>
        <span className="hidden sm:inline">← → 넘기기 · Esc 끝내기</span>
        <button type="button" style={btn} onClick={onClose}>끝내기 ✕</button>
      </div>
    </div>, portalHost());
}

// ─── 미리보기 ───
function Viewer({ deck, onClose, onEdit, onPresent }) {
  const [i, setI] = React.useState(0);
  const s = deck.slides[i];
  React.useEffect(() => {
    const k = (e) => {
      if (e.key === "Escape") { e.stopPropagation(); onClose(); }
      if (e.key === "ArrowRight") setI((x) => Math.min(deck.slides.length - 1, x + 1));
      if (e.key === "ArrowLeft") setI((x) => Math.max(0, x - 1));
    };
    window.addEventListener("keydown", k, true);
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", k, true); document.body.style.overflow = prev; };
  }, [deck.slides.length, onClose]);
  return createPortal(
    <div data-kp="deck-viewer" style={{ position: "fixed", inset: 0, zIndex: 100060, background: "#05080F", display: "flex", flexDirection: "column", fontFamily: NUM.fontFamily }}>
      <div style={{ flex: "none", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "12px 16px", borderBottom: `1px solid ${G.goldLine}`, background: "linear-gradient(180deg,#0E1A33,#070C18)" }}>
        <div style={{ minWidth: 0, flex: "1 1 260px" }}>
          <div style={{ ...NUM, fontSize: 10.5, fontWeight: 800, letterSpacing: "0.26em", color: G.gold }}>PREVIEW · {kindLabel(deck.kind)} · {i + 1} / {deck.slides.length}</div>
          <div style={{ fontSize: 17, fontWeight: 900, color: "#fff", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{deck.title}</div>
        </div>
        <AdmBtn onClick={() => onPresent(i)}>▶ 여기부터 발표</AdmBtn>
        <AdmBtn onClick={() => printDeck(deck)}>PDF · 인쇄</AdmBtn>
        {deck.link && <AdmBtn onClick={() => window.open(deck.link, "_blank", "noopener")}>원본 슬라이드 ↗</AdmBtn>}
        <AdmBtn gold onClick={onEdit}>고치기</AdmBtn>
        <AdmBtn onClick={onClose}>닫기 ✕</AdmBtn>
      </div>
      <div style={{ flex: 1, minHeight: 0 }} className="grid grid-cols-1 sm:grid-cols-[minmax(0,1fr)_230px]">
        <div style={{ overflow: "auto", padding: 18 }}>
          <div style={{ maxWidth: 1240, margin: "0 auto" }}>
            <Slide key={s.id} css={deck.css} html={s.html} pageNo={i + 1} play round={14} />
            <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
              <AdmBtn onClick={() => setI((x) => Math.max(0, x - 1))} disabled={i === 0}>‹ 이전</AdmBtn>
              <AdmBtn onClick={() => setI((x) => Math.min(deck.slides.length - 1, x + 1))} disabled={i === deck.slides.length - 1}>다음 ›</AdmBtn>
            </div>
            <div style={{ marginTop: 12, padding: "12px 16px", borderRadius: 14, border: `1px solid ${G.goldLine}`, background: "rgba(215,188,130,.06)" }}>
              <div style={{ ...NUM, fontSize: 10.5, fontWeight: 800, letterSpacing: "0.22em", color: G.goldDim, marginBottom: 6 }}>NOTES · 발표 메모</div>
              <div style={{ fontSize: 14, lineHeight: 1.75, color: G.sub, whiteSpace: "pre-wrap" }}>{s.notes || "메모가 없어요."}</div>
            </div>
          </div>
        </div>
        <div style={{ overflow: "auto", padding: "12px 12px 30px", borderLeft: `1px solid ${G.line2}` }} className="max-sm:hidden">
          {deck.slides.map((x, k) => (
            <button key={x.id} type="button" onClick={() => setI(k)} style={{ display: "block", width: "100%", marginBottom: 10, textAlign: "left", opacity: k === i ? 1 : 0.72 }}>
              <div style={{ borderRadius: 8, outline: k === i ? `2px solid ${G.gold}` : "none", outlineOffset: 2 }}><Slide css={deck.css} html={x.html} pageNo={k + 1} round={6} /></div>
              <div style={{ fontSize: 11.5, color: k === i ? G.goldHi : G.dim, marginTop: 4, fontWeight: 800, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{k + 1}. {slideTitle(x.html)}</div>
            </button>
          ))}
        </div>
      </div>
    </div>, portalHost());
}

// ─── 그림 고르기(보관 그림 · 새로 올리기 · 주소) ───
function ImagePicker({ onPick, onClose }) {
  const [busy, setBusy] = React.useState(false);
  const [url, setUrl] = React.useState("");
  const upload = async (f) => {
    if (!f) return;
    if (!/^image\//.test(f.type)) { kpAlert("그림 파일(jpg · png · webp)만 올릴 수 있어요."); return; }
    if (f.size > 8 * 1024 * 1024) { kpAlert("8MB 보다 작은 그림을 올려 주세요."); return; }
    setBusy(true);
    try {
      const r = sref(storage, `marketing/decks/${Date.now()}_${f.name.replace(/[^\w.-]+/g, "_")}`);
      await uploadBytes(r, f, { contentType: f.type, cacheControl: "public,max-age=31536000" });
      onPick(await getDownloadURL(r));
    } catch (e) { kpAlert(`올리지 못했어요: ${e?.code || e?.message || e}`); } finally { setBusy(false); }
  };
  return createPortal(
    <div style={{ position: "fixed", inset: 0, zIndex: 100090, background: "rgba(4,7,14,.8)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{ width: "min(900px,100%)", maxHeight: "88vh", overflow: "auto", borderRadius: 18, background: G.panel, border: `1px solid ${G.goldLine}`, padding: 18, fontFamily: NUM.fontFamily }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <div style={{ fontSize: 17, fontWeight: 900, color: "#fff", flex: 1 }}>그림 바꾸기</div>
          <label className="adm-btn adm-btn-gold h-10 px-4 rounded-xl text-[13.5px] font-black inline-flex items-center cursor-pointer">{busy ? "올리는 중…" : "내 PC에서 올리기"}<input type="file" accept="image/*" hidden disabled={busy} onChange={(e) => upload(e.target.files?.[0])} /></label>
          <AdmBtn onClick={onClose}>닫기</AdmBtn>
        </div>
        <div style={{ display: "flex", gap: 8, marginBottom: 14 }}>
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="그림 주소(https://…) 붙여 넣기" style={{ flex: 1, height: 40, borderRadius: 10, padding: "0 12px", background: G.base, color: G.ink, border: `1px solid ${G.line2}`, fontSize: 13.5 }} />
          <AdmBtn disabled={!/^https:\/\//.test(url)} onClick={() => onPick(url)}>이 주소로</AdmBtn>
        </div>
        <div style={{ fontSize: 12, fontWeight: 800, color: G.goldDim, marginBottom: 8 }}>보관된 프로그램 화면(예시 데이터)</div>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(150px,1fr))", gap: 10 }}>
          {LIB_IMAGES.map((u) => (
            <button key={u} type="button" onClick={() => onPick(u)} style={{ borderRadius: 10, overflow: "hidden", border: `1px solid ${G.line2}`, background: "#0B1324" }}>
              <img src={u} alt="" loading="lazy" style={{ width: "100%", height: 96, objectFit: "cover", display: "block" }} />
              <div style={{ fontSize: 11, color: G.dim, padding: "4px 6px", textAlign: "left", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{u.split("/").pop()}</div>
            </button>
          ))}
        </div>
      </div>
    </div>, portalHost());
}

// ─── 이전 버전 ───
function Versions({ id, onRestore, onClose }) {
  const [list, setList] = React.useState(null);
  React.useEffect(() => { getDocs(query(collection(db, COL, id, "versions"), orderBy("savedAt", "desc"), limit(VERSION_KEEP))).then((s) => setList(s.docs.map((d) => ({ vid: d.id, ...d.data() }))), () => setList([])); }, [id]);
  const when = (v) => { const ms = v?.toMillis?.() || 0; return ms ? new Date(ms + 9 * 3600e3).toISOString().slice(0, 16).replace("T", " ") : "-"; };
  return createPortal(
    <div style={{ position: "fixed", inset: 0, zIndex: 100090, background: "rgba(4,7,14,.8)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{ width: "min(560px,100%)", maxHeight: "80vh", overflow: "auto", borderRadius: 18, background: G.panel, border: `1px solid ${G.goldLine}`, padding: 18, fontFamily: NUM.fontFamily }}>
        <div style={{ display: "flex", alignItems: "center", marginBottom: 10 }}><div style={{ fontSize: 17, fontWeight: 900, color: "#fff", flex: 1 }}>이전 버전</div><AdmBtn onClick={onClose}>닫기</AdmBtn></div>
        <div style={{ fontSize: 12.5, color: G.dim, marginBottom: 10 }}>저장할 때마다 그 전 모습이 남아요(최근 {VERSION_KEEP}개). 고르면 편집 화면에 불러오고, [저장]을 눌러야 바뀌어요.</div>
        {!list ? <AdmEmpty /> : !list.length ? <AdmEmpty>아직 이전 버전이 없어요</AdmEmpty> : list.map((v) => (
          <div key={v.vid} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 4px", borderBottom: `1px solid ${G.line2}` }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ ...NUM, fontSize: 13.5, fontWeight: 900, color: G.ink }}>{when(v.savedAt)}</div>
              <div style={{ fontSize: 12, color: G.dim, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{v.title} · {(v.slides || []).length}장{v.savedBy ? ` · ${v.savedBy}` : ""}</div>
            </div>
            <AdmBtn onClick={() => onRestore(v)}>불러오기</AdmBtn>
          </div>
        ))}
      </div>
    </div>, portalHost());
}

// ─── 고치기 ───
const inp = { width: "100%", borderRadius: 10, padding: "8px 10px", background: G.base, color: G.ink, border: `1px solid ${G.line2}`, fontSize: 13.5 };
const lab = { fontSize: 11.5, fontWeight: 800, color: G.goldDim, marginBottom: 4, display: "block" };
function Editor({ deck: initial, onBack, onPresent }) {
  const [d, setD] = React.useState(() => JSON.parse(JSON.stringify(initial)));
  const [cur, setCur] = React.useState(0);
  const [rev, setRev] = React.useState(0);
  const [dirty, setDirty] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [pick, setPick] = React.useState(-1);
  const [imgOpen, setImgOpen] = React.useState(false);
  const [verOpen, setVerOpen] = React.useState(false);
  const [addOpen, setAddOpen] = React.useState(false);
  const [src, setSrc] = React.useState(false);
  const [preview, setPreview] = React.useState(false);
  const s = d.slides[cur] || d.slides[0];
  const set = (patch) => { setD((x) => ({ ...x, ...patch })); setDirty(true); };
  const setSlide = (k, patch, redraw = false) => { setD((x) => ({ ...x, slides: x.slides.map((y, j) => (j === k ? { ...y, ...patch } : y)) })); setDirty(true); if (redraw) setRev((r) => r + 1); };
  const go = (k) => { setCur(k); setPick(-1); setRev((r) => r + 1); };
  React.useEffect(() => {
    const warn = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } };
    window.addEventListener("beforeunload", warn); return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const back = async () => { if (dirty && !(await kpConfirm("저장하지 않은 내용이 있어요. 그냥 나갈까요?"))) return; onBack(); };
  const save = async () => {
    const body = deckForSave(d);
    if (deckBytes(d) > DECK_MAX_BYTES) { kpAlert("자료가 너무 커요(900KB 넘음). 그림은 [그림 바꾸기]로 올려서 넣어 주세요."); return; }
    setSaving(true);
    try {
      const who = auth.currentUser?.email || "";
      if (d.id) {
        const prev = await getDoc(doc(db, COL, d.id));
        if (prev.exists() && !prev.data().deleted) {
          const p = prev.data();
          await addDoc(collection(db, COL, d.id, "versions"), { title: p.title || "", kind: p.kind || "", audience: p.audience || "", date: p.date || "", link: p.link || "", desc: p.desc || "", css: p.css || "", slides: p.slides || [], savedAt: serverTimestamp(), savedBy: p.updatedBy || "" });
          const old = await getDocs(query(collection(db, COL, d.id, "versions"), orderBy("savedAt", "desc")));
          await Promise.all(old.docs.slice(VERSION_KEEP).map((x) => deleteDoc(x.ref)));
        }
        await setDoc(doc(db, COL, d.id), { ...body, deleted: false, updatedAt: serverTimestamp(), updatedBy: who });
      } else {
        const r = await addDoc(collection(db, COL), { ...body, deleted: false, createdAt: serverTimestamp(), updatedAt: serverTimestamp(), updatedBy: who });
        setD((x) => ({ ...x, id: r.id }));
      }
      setDirty(false);
    } catch (e) { kpAlert(`저장하지 못했어요: ${e?.code || e?.message || e}`); } finally { setSaving(false); }
  };
  const addSlide = (html) => {
    const id = newSlideId(d.slides);
    const at = cur + 1;
    setD((x) => ({ ...x, slides: [...x.slides.slice(0, at), { id, html: setSectionId(html, id), notes: "" }, ...x.slides.slice(at)] }));
    setDirty(true); setAddOpen(false); go(at);
  };
  const delSlide = async () => {
    if (d.slides.length <= 1) { kpAlert("마지막 한 장은 지울 수 없어요."); return; }
    if (!(await kpConfirm(`${cur + 1}번째 장 "${slideTitle(s.html)}"을 지울까요?`))) return;
    setD((x) => ({ ...x, slides: x.slides.filter((_, j) => j !== cur) })); setDirty(true); go(Math.max(0, cur - 1));
  };
  const move = (dir) => { const to = cur + dir; if (to < 0 || to >= d.slides.length) return; setD((x) => ({ ...x, slides: moveItem(x.slides, cur, to) })); setDirty(true); setCur(to); };
  const replaceImg = (url) => {
    const tmp = document.createElement("div"); tmp.innerHTML = s.html;
    const img = tmp.querySelectorAll("img")[pick];
    if (img) { img.setAttribute("src", url); img.removeAttribute("data-video"); img.removeAttribute("data-video-sound"); setSlide(cur, { html: tmp.innerHTML }, true); }
    setImgOpen(false); setPick(-1);
  };
  const restore = (v) => { setD((x) => ({ ...x, title: v.title, kind: v.kind, audience: v.audience, date: v.date, link: v.link, desc: v.desc, css: v.css, slides: v.slides })); setDirty(true); setVerOpen(false); go(0); };

  const side = { borderRadius: 16, border: `1px solid ${G.line2}`, background: G.panel, padding: 12 };
  return (
    <div data-kp="deck-editor">
      <AdmHero en="SALES · DECK EDITOR" title={d.title || "발표자료"} desc="화면 글자를 눌러 바로 고쳐요. 그림은 눌러서 고른 뒤 [그림 바꾸기]. 다 고쳤으면 [저장]을 눌러 주세요."
        right={<div className="flex gap-2 flex-wrap">
          <AdmBtn onClick={back}>‹ 목록</AdmBtn>
          <AdmBtn onClick={() => setPreview(true)}>미리보기</AdmBtn>
          <AdmBtn onClick={() => onPresent(d, cur)}>▶ 발표</AdmBtn>
          <AdmBtn onClick={() => printDeck(d)}>PDF</AdmBtn>
          {d.id && <AdmBtn onClick={() => setVerOpen(true)}>이전 버전</AdmBtn>}
          <AdmBtn gold onClick={save} disabled={saving || !dirty}>{saving ? "저장 중…" : dirty ? "저장" : "저장됨 ✓"}</AdmBtn>
        </div>} />
      <div className="grid gap-3 xl:grid-cols-[220px_minmax(0,1fr)_320px] lg:grid-cols-[200px_minmax(0,1fr)]">
        {/* 장 목록 */}
        <div style={{ ...side, maxHeight: "calc(100vh - 220px)", overflow: "auto" }} className="max-lg:order-2">
          <div className="flex items-center justify-between mb-2"><span style={lab}>슬라이드 {d.slides.length}장</span><AdmBtn className="!h-8 !px-3 !text-[12px]" onClick={() => setAddOpen((v) => !v)}>+ 장 추가</AdmBtn></div>
          {addOpen && (
            <div style={{ marginBottom: 10, padding: 8, borderRadius: 10, background: G.base, border: `1px solid ${G.goldLine}` }}>
              <div style={{ fontSize: 11.5, color: G.dim, marginBottom: 6 }}>{cur + 1}번째 장 뒤에 넣어요</div>
              <button type="button" className="block w-full text-left text-[12.5px] font-bold py-1.5" style={{ color: G.goldHi }} onClick={() => addSlide(s.html)}>지금 장 복제</button>
              {SLIDE_TEMPLATES.map((t) => <button key={t.id} type="button" className="block w-full text-left text-[12.5px] font-bold py-1.5" style={{ color: G.ink }} onClick={() => addSlide(t.html)}>{t.label}</button>)}
            </div>
          )}
          {d.slides.map((x, k) => (
            <button key={`${x.id}-${k}`} type="button" onClick={() => go(k)} className="block w-full text-left mb-2" style={{ opacity: k === cur ? 1 : 0.7 }}>
              <div style={{ borderRadius: 7, outline: k === cur ? `2px solid ${G.gold}` : "none", outlineOffset: 2 }}><Slide css={d.css} html={x.html} pageNo={k + 1} round={6} /></div>
              <div style={{ fontSize: 11.5, color: k === cur ? G.goldHi : G.dim, marginTop: 3, fontWeight: 800, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{k + 1}. {slideTitle(x.html)}</div>
            </button>
          ))}
        </div>
        {/* 가운데 — 바로 고치기 */}
        <div className="min-w-0 max-lg:order-1">
          <div className="flex items-center gap-2 flex-wrap mb-2">
            <span style={{ ...NUM, fontSize: 13, fontWeight: 900, color: G.goldHi }}>{cur + 1} / {d.slides.length}</span>
            <AdmBtn className="!h-8 !px-3 !text-[12px]" onClick={() => move(-1)} disabled={cur === 0}>↑ 앞으로</AdmBtn>
            <AdmBtn className="!h-8 !px-3 !text-[12px]" onClick={() => move(1)} disabled={cur === d.slides.length - 1}>↓ 뒤로</AdmBtn>
            <AdmBtn className="!h-8 !px-3 !text-[12px]" onClick={() => addSlide(s.html)}>복제</AdmBtn>
            <AdmBtn className="!h-8 !px-3 !text-[12px]" disabled={pick < 0} onClick={() => setImgOpen(true)}>{pick < 0 ? "그림을 눌러 고르세요" : "그림 바꾸기"}</AdmBtn>
            <AdmBtn className="!h-8 !px-3 !text-[12px]" onClick={() => setSrc((v) => !v)}>{src ? "HTML 닫기" : "HTML 직접"}</AdmBtn>
            <span className="flex-1" />
            <AdmBtn className="!h-8 !px-3 !text-[12px]" onClick={delSlide}><span style={{ color: G.bad }}>이 장 지우기</span></AdmBtn>
          </div>
          <div style={{ borderRadius: 12, boxShadow: `0 0 0 1px ${G.goldLine}` }}>
            <Slide key={`${s.id}-${cur}`} css={d.css} html={s.html} pageNo={cur + 1} editing rev={rev} round={12}
              onEdit={(html) => setSlide(cur, { html })} onPickImg={setPick} />
          </div>
          {hasVideo(s.html) && <div style={{ fontSize: 12.5, color: G.warn, marginTop: 6 }}><Volume2 size={14} strokeWidth={2.2} className="inline-block align-[-2px] mr-1 shrink-0" />영상 장이에요 — 고치는 화면에는 첫 화면 그림이 보이고, 발표 · 미리보기에서 소리와 함께 재생돼요. PDF 에는 그림으로 들어가요.</div>}
          {src && (
            <div style={{ marginTop: 10 }}>
              <span style={lab}>이 장 HTML (고친 뒤 [적용])</span>
              <SourceBox key={`${s.id}-${rev}`} value={s.html} onApply={(html) => setSlide(cur, { html: sanitizeSlide(html) }, true)} />
            </div>
          )}
          <div style={{ marginTop: 10 }}>
            <span style={lab}>발표 메모(이 장에서 할 말 — 발표 화면에서 N)</span>
            <textarea value={s.notes || ""} onChange={(e) => setSlide(cur, { notes: e.target.value })} rows={4} style={{ ...inp, lineHeight: 1.6, resize: "vertical" }} />
          </div>
        </div>
        {/* 자료 정보 */}
        <div style={side} className="max-xl:lg:col-span-2 max-lg:order-3">
          <span style={lab}>제목</span><input style={inp} value={d.title || ""} onChange={(e) => set({ title: e.target.value })} />
          <div className="grid grid-cols-2 gap-2 mt-2">
            <div><span style={lab}>종류</span><select style={inp} value={d.kind || "etc"} onChange={(e) => set({ kind: e.target.value })}>{DECK_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}</select></div>
            <div><span style={lab}>날짜</span><input style={inp} type="date" value={d.date || ""} onChange={(e) => set({ date: e.target.value })} /></div>
          </div>
          <div className="mt-2"><span style={lab}>대상(누구에게 보여 주나요)</span><input style={inp} value={d.audience || ""} onChange={(e) => set({ audience: e.target.value })} placeholder="예: ○○운송 대표 미팅" /></div>
          <div className="mt-2"><span style={lab}>설명</span><textarea style={{ ...inp, resize: "vertical" }} rows={3} value={d.desc || ""} onChange={(e) => set({ desc: e.target.value })} /></div>
          <div className="mt-2"><span style={lab}>원본 슬라이드 주소(선택)</span><input style={inp} value={d.link || ""} onChange={(e) => set({ link: e.target.value })} placeholder="https://…" /></div>
          <details className="mt-3">
            <summary style={{ ...lab, cursor: "pointer" }}>디자인(CSS) — 글꼴 크기 · 색을 한꺼번에</summary>
            <SourceBox key={`css-${rev}`} value={d.css || ""} rows={12} onApply={(css) => { set({ css }); setRev((r) => r + 1); }} />
          </details>
          <div style={{ fontSize: 11.5, color: G.dim, marginTop: 12, lineHeight: 1.6 }}>
            · 글자: 화면에서 바로 누르고 고쳐요(줄바꿈은 Shift+Enter)<br />
            · 그림: 화면의 그림을 누른 뒤 [그림 바꾸기]<br />
            · 크기: {Math.round(deckBytes(d) / 1024)}KB / 900KB
          </div>
        </div>
      </div>
      {imgOpen && <ImagePicker onPick={replaceImg} onClose={() => setImgOpen(false)} />}
      {verOpen && d.id && <Versions id={d.id} onRestore={restore} onClose={() => setVerOpen(false)} />}
      {preview && <Viewer deck={d} onClose={() => setPreview(false)} onEdit={() => setPreview(false)} onPresent={(k) => { setPreview(false); onPresent(d, k); }} />}
    </div>
  );
}
function SourceBox({ value, onApply, rows = 8 }) {
  const [v, setV] = React.useState(value);
  return (
    <div>
      <textarea value={v} onChange={(e) => setV(e.target.value)} rows={rows} spellCheck={false} style={{ ...inp, fontFamily: "ui-monospace,Menlo,Consolas,monospace", fontSize: 12, lineHeight: 1.5, resize: "vertical" }} />
      <div className="flex gap-2 mt-1"><AdmBtn className="!h-8 !px-3 !text-[12px]" onClick={() => onApply(v)} disabled={v === value}>적용</AdmBtn><AdmBtn className="!h-8 !px-3 !text-[12px]" onClick={() => setV(value)} disabled={v === value}>되돌리기</AdmBtn></div>
    </div>
  );
}

// ─── 목록 ───
function DeckCard({ d, onView, onEdit, onPresent, onMore }) {
  return (
    <div data-kp="deck-card" style={{ borderRadius: 16, overflow: "hidden", border: `1px solid ${G.line2}`, background: G.panel2, display: "flex", flexDirection: "column" }}>
      <button type="button" onClick={onView} style={{ display: "block", padding: 10, paddingBottom: 0 }}><Slide css={d.css} html={(d.slides.find((x) => !/class="vid"/.test(x.html)) || d.slides[0]).html} round={8} /></button>
      <div style={{ padding: "10px 12px 12px", display: "flex", flexDirection: "column", gap: 6, flex: 1 }}>
        <div className="flex items-center gap-1.5 flex-wrap">
          <span style={{ fontSize: 11.5, fontWeight: 900, padding: "2px 8px", borderRadius: 6, ...GOLD_BTN }}>{kindLabel(d.kind)}</span>
          <span style={{ ...NUM, fontSize: 12, color: G.dim }}>{d.date || "-"} · {d.slides.length}장{d.slides.some((x) => hasVideo(x.html)) ? <> · <Volume2 size={14} strokeWidth={2.2} className="inline-block align-[-2px] mr-1 shrink-0" />영상</> : ""}</span>
          {d.edited && d.seed && <span style={{ fontSize: 11, fontWeight: 800, color: G.ok }}>고침</span>}
        </div>
        <div style={{ fontSize: 15.5, fontWeight: 900, color: "#fff", lineHeight: 1.35 }}>{d.title}</div>
        {d.audience && <div style={{ fontSize: 12.5, color: G.iceHi }}>대상 · {d.audience}</div>}
        {d.desc && <div style={{ fontSize: 12.5, color: G.dim, lineHeight: 1.55 }}>{d.desc}</div>}
        <div className="flex gap-1.5 flex-wrap mt-auto pt-1">
          <AdmBtn className="!h-9 !px-3 !text-[12.5px]" onClick={onView}>미리보기</AdmBtn>
          <AdmBtn className="!h-9 !px-3 !text-[12.5px]" onClick={onPresent}>▶ 발표</AdmBtn>
          <AdmBtn className="!h-9 !px-3 !text-[12.5px]" onClick={() => printDeck(d)}>PDF</AdmBtn>
          <AdmBtn gold className="!h-9 !px-3 !text-[12.5px]" onClick={onEdit}>고치기</AdmBtn>
          <AdmBtn className="!h-9 !px-2.5 !text-[12.5px]" onClick={onMore} aria-label="더보기">⋯</AdmBtn>
        </div>
      </div>
    </div>
  );
}

export default function SalesDecks() {
  const [docs, setDocs] = React.useState(null);
  const [kind, setKind] = React.useState("all");
  const [q, setQ] = React.useState("");
  const [view, setView] = React.useState(null);
  const [edit, setEdit] = React.useState(null);
  const [present, setPresent] = React.useState(null);
  const [more, setMore] = React.useState(null);
  React.useEffect(() => onSnapshot(collection(db, COL), (s) => setDocs(s.docs.map((x) => ({ id: x.id, ...x.data() }))), () => setDocs([])), []);
  const all = React.useMemo(() => mergeDecks(DECK_SEEDS, docs || []), [docs]);
  const list = filterDecks(all, { kind, q });
  const counts = Object.fromEntries(DECK_KINDS.map((k) => [k.id, all.filter((d) => d.kind === k.id).length]));

  const create = (base) => {
    const css = (base || all[0] || DECK_SEEDS[0]).css;
    setEdit(base ? { ...JSON.parse(JSON.stringify(base)), id: undefined, seed: false, title: `${base.title} (사본)`, date: kstToday() } : blankDeck(css, { date: kstToday(), title: "새 사업계획서" }));
  };
  const remove = async (d) => {
    if (!(await kpConfirm(`"${d.title}"을 보관함에서 지울까요?${d.seed ? "\n(처음 들어 있던 자료예요. 지워도 프로그램 안 원본은 남아요.)" : ""}`))) return;
    try { if (d.seed) await setDoc(doc(db, COL, d.id), { deleted: true, updatedAt: serverTimestamp() }); else await deleteDoc(doc(db, COL, d.id)); } catch (e) { kpAlert(`지우지 못했어요: ${e?.code || e?.message || e}`); }
  };
  const revert = async (d) => {
    if (!(await kpConfirm(`"${d.title}"을 처음 들어 있던 내용으로 되돌릴까요? 고친 내용은 사라져요.`))) return;
    try { await deleteDoc(doc(db, COL, d.id)); } catch (e) { kpAlert(`되돌리지 못했어요: ${e?.code || e?.message || e}`); }
  };
  const restoreSeeds = async () => {
    const gone = DECK_SEEDS.filter((s) => (docs || []).some((x) => x.id === s.id && x.deleted));
    await Promise.all(gone.map((s) => deleteDoc(doc(db, COL, s.id)).catch(() => {})));
  };

  if (edit) return <><Editor deck={edit} onBack={() => setEdit(null)} onPresent={(d, k) => setPresent({ deck: d, start: k })} />{present && <Presenter deck={present.deck} start={present.start} onClose={() => setPresent(null)} />}</>;
  const hiddenSeeds = DECK_SEEDS.filter((s) => (docs || []).some((x) => x.id === s.id && x.deleted)).length;
  return (
    <div data-kp="sales-decks">
      <AdmHero en="SALES · PRESENTATIONS" title="발표자료"
        desc="회사 소개 · 요금 안내 · 사업계획서를 한곳에 모아요. [미리보기]로 장마다 보고, [▶ 발표]로 전체 화면 발표(영상은 소리와 함께), [고치기]로 글 · 그림을 바로 고쳐요. [PDF]는 영상 대신 첫 화면 그림으로 뽑혀요."
        right={<div className="flex gap-2"><AdmBtn onClick={() => create(null)}>+ 새 사업계획서</AdmBtn></div>} />
      <AdmPanel code="DECKS" title={`보관 ${all.length}개`} right={
        <div className="flex items-center gap-2 flex-wrap">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="제목 · 내용 검색" style={{ ...inp, width: 200, height: 36, padding: "0 12px" }} />
          <Seg value={kind} onChange={setKind} size="sm" items={[["all", "전체", all.length], ...DECK_KINDS.filter((k) => counts[k.id]).map((k) => [k.id, k.label, counts[k.id]])]} />
        </div>}>
        {!docs ? <AdmEmpty /> : !list.length ? <AdmEmpty>{q ? "찾는 자료가 없어요" : "아직 자료가 없어요 — [+ 새 사업계획서]로 만들어 보세요"}</AdmEmpty> : (
          <div className="grid gap-3" style={{ gridTemplateColumns: "repeat(auto-fill,minmax(300px,1fr))" }}>
            {list.map((d) => <DeckCard key={d.id} d={d} onView={() => setView(d)} onEdit={() => setEdit(d)} onPresent={() => setPresent({ deck: d, start: 0 })} onMore={() => setMore(more === d.id ? null : d.id)} />)}
          </div>
        )}
        {more && (() => { const d = all.find((x) => x.id === more); if (!d) return null; return (
          <div className="flex gap-2 flex-wrap mt-3 p-3 rounded-xl" style={{ border: `1px solid ${G.goldLine}`, background: G.base }}>
            <span style={{ fontSize: 13, fontWeight: 900, color: G.goldHi, alignSelf: "center" }}>{d.title}</span><span className="flex-1" />
            <AdmBtn onClick={() => { create(d); setMore(null); }}>복사해서 새로 만들기</AdmBtn>
            {d.link && <AdmBtn onClick={() => window.open(d.link, "_blank", "noopener")}>원본 슬라이드 ↗</AdmBtn>}
            {d.seed && d.edited && <AdmBtn onClick={() => { revert(d); setMore(null); }}>원본으로 되돌리기</AdmBtn>}
            <AdmBtn onClick={() => { remove(d); setMore(null); }}><span style={{ color: G.bad }}>지우기</span></AdmBtn>
            <AdmBtn onClick={() => setMore(null)}>닫기</AdmBtn>
          </div>); })()}
        {hiddenSeeds > 0 && <div className="mt-3 text-[12.5px]" style={{ color: G.dim }}>지운 기본 자료 {hiddenSeeds}개 · <button type="button" className="underline" style={{ color: G.iceHi }} onClick={restoreSeeds}>다시 꺼내기</button></div>}
      </AdmPanel>
      {view && <Viewer deck={view} onClose={() => setView(null)} onEdit={() => { setEdit(view); setView(null); }} onPresent={(k) => { setPresent({ deck: view, start: k }); setView(null); }} />}
      {present && <Presenter deck={present.deck} start={present.start} onClose={() => setPresent(null)} />}
    </div>
  );
}
