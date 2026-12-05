// ======================= src/HomepageEditor.jsx =======================
// 🌐 2026-11-03 관리자센터 › 운영 › 홈페이지 — 소개 홈페이지(landing-site) 전체 편집기 (최고관리자 전용)
//  · 저장: 바꿀 때마다 임시 저장(siteConfig/homepageDraft) → [게시하기]를 눌러야 방문자 화면에 반영(siteConfig/landing.homepage).
//    게시할 때마다 이전 버전을 siteConfig/homepageHistory에 남겨 되돌릴 수 있다.
//  · 홈페이지 쪽 엔진: landing-site/kp-site.js (편집 내용 구조 설명도 그 파일 위에 있음)
//  🧱 2026-12-05 쉽게 고치기 전면 개편 — 가운데: 홈페이지 / 위: 메뉴 화면 고르기 / 왼쪽: 메뉴 · 레이어 · 추가 · AI · 사이트 /
//    오른쪽: 꾸미기(고른 요소). 고르면 탭이 바뀌지 않고 오른쪽 꾸미기만 바뀐다. 부품은 src/homepageEditor/*
import React from "react";
import { doc, getDoc, onSnapshot, setDoc, serverTimestamp } from "firebase/firestore";
import { ref as storageRef, uploadBytes, getDownloadURL } from "firebase/storage";
import { Menu as MenuIcon, Layers, PlusSquare, Sparkles, Settings2, Undo2, Redo2, ExternalLink, Maximize2, Minimize2, Monitor, Tablet, Smartphone, PanelRightClose, PanelRightOpen, Pencil, Eye, PlayCircle, X } from "lucide-react";
import { auth, db, storage } from "./firebase";
import { kpConfirm } from "./kpDialog";
import { LOCAL, DEFAULT_URL, ENGINE_NEED, EMPTY, DEVICES, ANCHORS_BASE, WEB_FONTS, cls, fmtTime } from "./homepageEditor/ui";
import { homepageAi } from "./homepageEditor/aiApi";
import StylePanel from "./homepageEditor/StylePanel";
import MenuPanel, { SubmenuWizard } from "./homepageEditor/MenuPanel";
import LayerPanel from "./homepageEditor/LayerPanel";
import AddPanel from "./homepageEditor/AddPanel";
import AiPanel from "./homepageEditor/AiPanel";
import SitePanel from "./homepageEditor/SitePanel";

const MONO = "'Noto Sans KR','Apple SD Gothic Neo','맑은 고딕','Malgun Gothic',sans-serif";
const TABS = [["menu", "메뉴", MenuIcon], ["layer", "레이어", Layers], ["add", "추가", PlusSquare], ["ai", "AI", Sparkles], ["site", "사이트", Settings2]];
const DEV_ICON = { pc: Monitor, tablet: Tablet, mobile: Smartphone };

// 사진 줄이기(가로 2400px · 품질 0.86) — PNG 투명·GIF·SVG는 그대로
async function shrinkImage(file) {
  if (!/^image\/(jpeg|jpg|webp|png)$/i.test(file.type) || file.size < 600 * 1024) return file;
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const r = Math.min(1, 2400 / Math.max(img.width, img.height));
    const c = document.createElement("canvas"); c.width = Math.round(img.width * r); c.height = Math.round(img.height * r);
    const g = c.getContext("2d");
    if (file.type === "image/png") g.clearRect(0, 0, c.width, c.height); else { g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); }
    g.drawImage(img, 0, 0, c.width, c.height);
    const type = file.type === "image/png" ? "image/png" : "image/jpeg";
    const blob = await new Promise((res) => c.toBlob(res, type, 0.86));
    return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, type === "image/png" ? ".png" : ".jpg"), { type }) : file;
  } finally { URL.revokeObjectURL(url); }
}

export default function HomepageEditor() {
  const iframeRef = React.useRef(null);
  const wrapRef = React.useRef(null);
  const [siteUrl, setSiteUrl0] = React.useState(DEFAULT_URL);
  const [frameKey, setFrameKey] = React.useState(1);
  const [ready, setReady] = React.useState(false);
  const [state, setState] = React.useState(null); // null = 불러오는 중
  const [liveJson, setLiveJson] = React.useState("null");
  const [meta, setMeta] = React.useState(null);
  const [icons, setIcons] = React.useState([]);
  const [info, setInfo] = React.useState(null);
  const [tab, setTab] = React.useState("menu");
  const [rightOpen, setRightOpen] = React.useState(true);
  const [scope, setScope] = React.useState(""); // 레이어: 이 섹션만 보기
  const [wizard, setWizard] = React.useState(""); // 속메뉴 만들기 창(메뉴 id)
  const [device, setDevice] = React.useState("pc");
  const [preview, setPreview] = React.useState(false);
  const [bag, setBag] = React.useState("style"); // 모양을 저장할 곳: 모든 화면 / 태블릿만 / 모바일만
  const [styleClip, setStyleClip] = React.useState(null);
  const [howto, setHowto] = React.useState(false); // 🎬 사용법 영상(public/videos/homepage-editor.mp4)
  const [engineOld, setEngineOld] = React.useState(false); // 홈페이지 엔진이 예전 것(배포가 덜 됨)
  const [saveState, setSaveState] = React.useState("saved");
  const [msg, setMsg] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [history, setHistory] = React.useState([]);
  const [full, setFull] = React.useState(false);
  const [scale, setScale] = React.useState(1);
  const undoRef = React.useRef([]); const redoRef = React.useRef([]);
  const [, force] = React.useReducer((x) => x + 1, 0);
  const stateRef = React.useRef(null); stateRef.current = state;
  const saveTimer = React.useRef(null);
  const textWait = React.useRef({});
  const me = auth.currentUser?.email || "";

  const toast = React.useCallback((t) => { setMsg(t); clearTimeout(toast.t); toast.t = setTimeout(() => setMsg(""), 3200); }, []);
  const send = React.useCallback((m) => { const w = iframeRef.current?.contentWindow; if (w) w.postMessage({ t: "kp:cmd", ...m }, "*"); }, []);
  const ai = React.useCallback(async (task, data) => {
    try { return await homepageAi(task, data); } catch (e) { toast("AI: " + (e?.message || e)); return null; }
  }, [toast]);
  const getPageText = React.useCallback(() => new Promise((resolve) => {
    const id = Math.random().toString(36).slice(2);
    const t = setTimeout(() => { delete textWait.current[id]; resolve(""); }, 3000);
    textWait.current[id] = (txt) => { clearTimeout(t); delete textWait.current[id]; resolve(txt); };
    send({ cmd: "pageText", id });
  }), [send]);

  // 글꼴 미리보기(편집기 화면에서도 글꼴 모양 그대로 보이게)
  React.useEffect(() => {
    if (document.getElementById("kp-editor-fonts")) return;
    const l = document.createElement("link"); l.id = "kp-editor-fonts"; l.rel = "stylesheet";
    l.href = `https://fonts.googleapis.com/css2?${WEB_FONTS}&display=swap`;
    document.head.appendChild(l);
  }, []);

  // ── 불러오기: 임시 저장본 → 없으면 게시본 → 없으면 빈 상태 ──
  React.useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const [d, l, h] = await Promise.all([getDoc(doc(db, "siteConfig", "homepageDraft")), getDoc(doc(db, "siteConfig", "landing")), getDoc(doc(db, "siteConfig", "homepageHistory"))]);
        if (!alive) return;
        const live = l.exists() && l.data().homepage ? l.data().homepage : "null";
        setLiveJson(live);
        const dd = d.exists() ? d.data() : {};
        if (dd.siteUrl && !LOCAL) setSiteUrl0(dd.siteUrl);
        const s = dd.data ? JSON.parse(dd.data) : live !== "null" ? JSON.parse(live) : EMPTY;
        setState({ ...EMPTY, ...s });
        setHistory(h.exists() ? h.data().items || [] : []);
      } catch (e) {
        if (alive) { setState({ ...EMPTY }); toast("불러오기 실패: " + (e?.code || e?.message || e)); }
      }
    })();
    const unsub = onSnapshot(doc(db, "siteConfig", "homepageHistory"), (s) => setHistory(s.exists() ? s.data().items || [] : []), () => {});
    return () => { alive = false; unsub(); };
  }, [toast]);

  // ── 임시 저장(바꾼 뒤 1.2초) ──
  const saveDraft = React.useCallback(async (s) => {
    setSaveState("saving");
    try {
      await setDoc(doc(db, "siteConfig", "homepageDraft"), { data: JSON.stringify(s), siteUrl, updatedAt: serverTimestamp(), updatedBy: me }, { merge: true });
      setSaveState("saved");
    } catch (e) { setSaveState("error"); toast("임시 저장 실패: " + (e?.code || e?.message)); }
  }, [siteUrl, me, toast]);
  const scheduleSave = React.useCallback((s) => { setSaveState("unsaved"); clearTimeout(saveTimer.current); saveTimer.current = setTimeout(() => saveDraft(s), 1200); }, [saveDraft]);

  const applyNew = React.useCallback((next) => {
    const prev = stateRef.current;
    if (prev) { undoRef.current.push(JSON.stringify(prev)); if (undoRef.current.length > 80) undoRef.current.shift(); }
    redoRef.current = [];
    setState(next); scheduleSave(next); force();
  }, [scheduleSave]);

  const undo = React.useCallback(() => {
    if (!undoRef.current.length) return;
    redoRef.current.push(JSON.stringify(stateRef.current));
    const s = JSON.parse(undoRef.current.pop());
    setState(s); scheduleSave(s); send({ cmd: "load", state: s, keepKey: info?.key }); force();
  }, [scheduleSave, send, info]);
  const redo = React.useCallback(() => {
    if (!redoRef.current.length) return;
    undoRef.current.push(JSON.stringify(stateRef.current));
    const s = JSON.parse(redoRef.current.pop());
    setState(s); scheduleSave(s); send({ cmd: "load", state: s, keepKey: info?.key }); force();
  }, [scheduleSave, send, info]);

  // ── 편집 화면(iframe)과 주고받기 ──
  const flushRef = React.useRef(null);
  React.useEffect(() => {
    const on = (ev) => {
      if (!iframeRef.current || ev.source !== iframeRef.current.contentWindow) return;
      const m = ev.data || {};
      if (m.t === "kp:ready") {
        setReady(true); setMeta(m.meta); if (Array.isArray(m.icons)) setIcons(m.icons);
        setEngineOld(!(Number(m.engine) >= ENGINE_NEED));
        send({ cmd: "bag", bag }); send({ cmd: "tree", on: tab === "layer" });
        if (stateRef.current) send({ cmd: "load", state: stateRef.current });
        send({ cmd: "preview", on: false });
      }
      else if (m.t === "kp:change") applyNew(m.state);
      else if (m.t === "kp:select") { setInfo(m.info); if (m.info && !m.quiet) setRightOpen(true); }
      else if (m.t === "kp:meta") setMeta(m.meta);
      else if (m.t === "kp:menuMade") { setTab("menu"); setWizard(m.menu); }
      else if (m.t === "kp:pageText") { const f = textWait.current[m.id]; if (f) f(m.text || ""); }
      else if (m.t === "kp:flushed") { if (flushRef.current) flushRef.current(m.state); }
      else if (m.t === "kp:undo") undo();
      else if (m.t === "kp:redo") redo();
      else if (m.t === "kp:save") saveDraft(stateRef.current);
      else if (m.t === "kp:replaced") toast(m.count ? `${m.count}곳을 바꿨어요` : "찾는 글자가 없어요");
      else if (m.t === "kp:upload" && m.file) uploadTo(m.key, m.file);
      else if (m.t === "kp:styleClip") setStyleClip(m.styles || null);
      // 🖱 2026-12-05 오른쪽 마우스 메뉴 — 탭 열기 · AI 글 다듬기로 바로 가기
      else if (m.t === "kp:ctx") {
        if (m.act === "tab" && m.tab) setTab(m.tab);
        else if (m.act === "ai") {
          setRightOpen(true);
          setTimeout(() => { const el = document.querySelector("[data-ai-text]"); if (!el) { toast("이 요소는 AI로 고칠 글이 없어요"); return; } el.scrollIntoView({ block: "center", behavior: "smooth" }); el.style.boxShadow = "0 0 0 3px rgba(45,91,216,.45)"; setTimeout(() => { el.style.boxShadow = ""; }, 1600); }, 250);
        }
      }
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }); // 최신 함수 사용

  React.useEffect(() => { if (ready) send({ cmd: "preview", on: preview }); }, [preview, ready, send]);
  React.useEffect(() => { setBag(device === "mobile" ? "styleM" : device === "tablet" ? "styleT" : "style"); }, [device]);
  React.useEffect(() => { if (ready) send({ cmd: "bag", bag }); }, [bag, ready, send]);
  React.useEffect(() => { if (ready) send({ cmd: "tree", on: tab === "layer" }); }, [tab, ready, send]);

  // 화면 폭에 맞춰 줄여 보기
  React.useEffect(() => {
    const el = wrapRef.current; if (!el) return undefined;
    const w = (DEVICES.find((d) => d[0] === device) || DEVICES[0])[2];
    const fit = () => setScale(Math.min(1, (el.clientWidth - 24) / w));
    fit(); const ro = new ResizeObserver(fit); ro.observe(el);
    return () => ro.disconnect();
  }, [device, full, rightOpen]);

  // 단축키(편집기 바깥 영역)
  React.useEffect(() => {
    const k = (e) => {
      const t = e.target; if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); }
      if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); saveDraft(stateRef.current); }
      // 왼쪽 목록에서 여러 개 고른 뒤 눌러도 되게(편집 화면 밖에 포커스가 있을 때)
      if (mod && e.key.toLowerCase() === "g") { e.preventDefault(); send({ cmd: e.shiftKey ? "ungroup" : "group" }); }
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [undo, redo, saveDraft, send]);

  // ── 사진 올리기 ──
  const uploadFile = async (file) => {
    if (!file || !/^image\//.test(file.type)) throw new Error("사진 파일만 올릴 수 있어요");
    if (file.size > 15 * 1024 * 1024) throw new Error("15MB 이하 사진만 올릴 수 있어요");
    const f = await shrinkImage(file);
    const ext = (f.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
    const r = storageRef(storage, `siteConfig/homepage-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`);
    await uploadBytes(r, f, { contentType: f.type, cacheControl: "public,max-age=31536000" });
    return getDownloadURL(r);
  };
  async function uploadTo(key, file) {
    setBusy(true);
    try { const url = await uploadFile(file); send({ cmd: "setAttr", key, name: "src", value: url, label: "사진 교체" }); toast("사진을 바꿨어요"); }
    catch (e) { toast("사진 올리기 실패: " + (e?.message || e)); }
    finally { setBusy(false); }
  }
  const uploadBg = async (file, sv) => {
    if (!info) return;
    setBusy(true);
    try { const url = await uploadFile(file); send({ cmd: "setStyles", key: info.key, bag, values: { backgroundImage: `url("${url}")`, backgroundSize: sv("backgroundSize") || "cover", backgroundPosition: sv("backgroundPosition") || "center" }, label: "배경 사진" }); toast("배경 사진을 넣었어요"); }
    catch (e) { toast("사진 올리기 실패: " + (e?.message || e)); } finally { setBusy(false); }
  };
  const uploadPageImg = async (file, field) => {
    setBusy(true);
    try { const url = await uploadFile(file); send({ cmd: "setPage", page: { [field]: url } }); toast("올렸어요"); }
    catch (e) { toast("사진 올리기 실패: " + (e?.message || e)); } finally { setBusy(false); }
  };

  // ── 게시 ── 게시 직전에 편집 화면에서 쓰던 글까지 확정해서 받아 온다
  const flushFrame = () => new Promise((resolve) => {
    const t = setTimeout(() => { flushRef.current = null; resolve(stateRef.current); }, 1500);
    flushRef.current = (s) => { clearTimeout(t); flushRef.current = null; resolve(s); };
    send({ cmd: "flush" });
  });
  const publish = async () => {
    if (!state) return;
    setBusy(true);
    try {
      const latest = (await flushFrame()) || stateRef.current;
      setState(latest);
      clearTimeout(saveTimer.current); await saveDraft(latest);
      const json = JSON.stringify(latest);
      await setDoc(doc(db, "siteConfig", "landing"), { homepage: json, homepageAt: serverTimestamp(), homepageBy: me }, { merge: true });
      const items = [{ at: Date.now(), by: me, data: json, note: `게시 · 편집 ${Object.keys(latest.els || {}).length}곳` }, ...history];
      let keep = items.slice(0, 15);
      while (keep.length > 1 && JSON.stringify(keep).length > 850000) keep = keep.slice(0, -1);
      await setDoc(doc(db, "siteConfig", "homepageHistory"), { items: keep, updatedAt: serverTimestamp() });
      setLiveJson(json);
      toast("게시했어요 · 홈페이지에 바로 반영돼요");
    } catch (e) { toast("게시 실패: " + (e?.code || e?.message || e)); }
    finally { setBusy(false); }
  };
  const restore = async (item) => {
    if (!item?.data) return;
    if (!(await kpConfirm(`${fmtTime(item.at)} 버전으로 되돌릴까요? 지금 편집 중인 내용은 실행취소로 되돌릴 수 있어요.`))) return;
    const s = JSON.parse(item.data); applyNew(s); send({ cmd: "load", state: s }); toast("되돌렸어요 · 확인 후 [게시하기]를 누르세요");
  };
  const resetAll = async () => {
    if (!(await kpConfirm("모든 편집 내용을 지우고 처음 홈페이지로 돌아갈까요? (게시하기 전까지 방문자 화면은 그대로예요)", { danger: true }))) return;
    applyNew({ ...EMPTY }); send({ cmd: "load", state: { ...EMPTY } });
  };
  const exportJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `homepage-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const importJson = (file) => {
    const fr = new FileReader();
    fr.onload = () => { try { const s = JSON.parse(fr.result); if (!s || typeof s !== "object" || !s.els) throw new Error(); applyNew({ ...EMPTY, ...s }); send({ cmd: "load", state: { ...EMPTY, ...s } }); toast("백업을 불러왔어요"); } catch { toast("올바른 백업 파일이 아니에요"); } };
    fr.readAsText(file);
  };
  const setSiteUrl = (v) => { setSiteUrl0(v); setReady(false); setFrameKey((x) => x + 1); };

  const dirtyVsLive = state && JSON.stringify(state) !== liveJson && !(liveJson === "null" && JSON.stringify(state) === JSON.stringify(EMPTY));
  const devW = (DEVICES.find((d) => d[0] === device) || DEVICES[0])[2];
  const frameSrc = `${siteUrl.replace(/[?#].*$/, "")}${siteUrl.includes("?") ? "&" : "?"}kpedit=1&v=${frameKey}`;
  const siteBase = `${siteUrl.replace(/[?#].*$/, "").replace(/\/?$/, "/")}`;
  const abs = (src) => (/^https?:|^data:/.test(src || "") ? src : `${siteBase}${src || ""}`);
  const linkOpts = React.useMemo(() => {
    const seen = new Set(); const out = [];
    const push = (h, l) => { if (!h || seen.has(h)) return; seen.add(h); out.push([h, l]); };
    (meta?.anchors || []).forEach((a) => push(`#${a.id}`, a.label));
    (meta?.menus || []).forEach((m) => m.subs.forEach((s) => push(s.href, `${m.label} › ${s.text}`)));
    ANCHORS_BASE.forEach(([h, l]) => push(h, l));
    push("./", "첫 페이지(홈)");
    (meta?.pages || []).forEach((p) => push(`?p=${p.slug}`, `새 페이지 · ${p.title || p.slug}`));
    return out;
  }, [meta]);
  const menus = meta?.menus || [];
  const viewMenu = meta?.viewMenu || "";
  const viewLabel = viewMenu ? (menus.find((m) => m.id === viewMenu)?.label || viewMenu) : "방문자처럼 보기";
  const onScope = (key, menuId) => { if (menuId) send({ cmd: "viewMenu", menu: menuId }); setScope(key); setTab("layer"); setTimeout(() => send({ cmd: "select", key, scroll: true }), 80); };

  const panel = (() => {
    if (!state) return <div className="p-6 text-[13px] text-[#7A879C]">불러오는 중…</div>;
    if (tab === "menu") return <MenuPanel meta={meta} send={send} info={info} openWizard={setWizard} onScope={onScope} toast={toast} />;
    if (tab === "layer") return <LayerPanel tree={meta?.tree} info={info} send={send} scope={scope} setScope={setScope} viewLabel={viewLabel} />;
    if (tab === "add") return <AddPanel meta={meta} info={info} send={send} />;
    if (tab === "ai") return <AiPanel info={info} meta={meta} send={send} ai={ai} getPageText={getPageText} state={state} toast={toast} />;
    return <SitePanel state={state} meta={meta} send={send} busy={busy} uploadPageImg={uploadPageImg} uploadTo={uploadTo} siteBase={siteBase} abs={abs} toast={toast} linkOpts={linkOpts} history={history} restore={restore} exportJson={exportJson} importJson={importJson} resetAll={resetAll} siteUrl={siteUrl} setSiteUrl={setSiteUrl} />;
  })();

  const statusText = { saved: "임시 저장됨", saving: "저장 중…", unsaved: "저장 대기", error: "저장 실패" }[saveState];
  const topBtn = "h-8 px-2.5 rounded-lg bg-white/10 hover:bg-white/15 text-[12px] font-black inline-flex items-center gap-1 disabled:opacity-35";
  return (
    <div className={cls("flex flex-col bg-[#EEF1F6]", full ? "fixed inset-0 z-[80] p-3" : "rounded-[18px] border border-[#E3E8F0] overflow-hidden")} style={full ? undefined : { height: "calc(100vh - 150px)", minHeight: 620 }}>
      {/* 상단 도구줄 */}
      <div className="flex items-center gap-2 flex-wrap px-3 py-2 bg-[#0F1A30] text-white rounded-t-[14px]">
        <div className="flex items-center gap-2 mr-1">
          <span className="text-[10px] font-extrabold tracking-[0.24em] text-[#8FB0F0]" style={{ fontFamily: MONO }}>HOMEPAGE</span>
          <span className="text-[14px] font-black">홈페이지 편집</span>
        </div>
        <div className="flex rounded-lg bg-white/10 p-0.5">
          <button type="button" onClick={() => setPreview(false)} className={cls("h-7 px-2.5 rounded-md text-[12px] font-black inline-flex items-center gap-1", !preview ? "bg-white text-[#0F1A30]" : "text-white/70")}><Pencil size={13} />편집</button>
          <button type="button" onClick={() => setPreview(true)} className={cls("h-7 px-2.5 rounded-md text-[12px] font-black inline-flex items-center gap-1", preview ? "bg-white text-[#0F1A30]" : "text-white/70")}><Eye size={13} />미리보기</button>
        </div>
        <div className="flex rounded-lg bg-white/10 p-0.5">
          {DEVICES.map(([k, l]) => { const I = DEV_ICON[k]; return <button key={k} type="button" title={l} onClick={() => setDevice(k)} className={cls("h-7 px-2.5 rounded-md text-[12px] font-black inline-flex items-center gap-1", device === k ? "bg-white text-[#0F1A30]" : "text-white/70")}><I size={13} />{l}</button>; })}
        </div>
        <button type="button" onClick={undo} disabled={!undoRef.current.length} className={topBtn} title="되돌리기 (Ctrl+Z)"><Undo2 size={14} />되돌리기</button>
        <button type="button" onClick={redo} disabled={!redoRef.current.length} className={topBtn} title="다시 하기 (Ctrl+Y)"><Redo2 size={14} /></button>
        <span className={cls("text-[11.5px] font-bold", saveState === "error" ? "text-[#FFB3B5]" : "text-white/55")}>{statusText}</span>
        <div className="flex-1" />
        {msg && <span className="text-[12px] font-bold text-[#CFE0FF] truncate max-w-[340px]" data-testid="toast">{msg}</span>}
        <span className={cls("text-[11.5px] font-black px-2 py-1 rounded-md", dirtyVsLive ? "bg-[#F5A524]/20 text-[#FFD48A]" : "bg-[#2BD17E]/15 text-[#7EF0B5]")}>{dirtyVsLive ? "게시 안 한 변경 있음" : "홈페이지와 같음"}</span>
        <button type="button" data-testid="howto-video" onClick={() => setHowto(true)} className={topBtn} title="편집기 사용법 영상(약 3분)"><PlayCircle size={13} />사용법 영상</button>
        <a href={siteUrl} target="_blank" rel="noopener noreferrer" className={topBtn}><ExternalLink size={13} />홈페이지</a>
        <button type="button" onClick={() => setFull((x) => !x)} className={topBtn} title={full ? "창 작게" : "전체 화면"}>{full ? <Minimize2 size={14} /> : <Maximize2 size={14} />}</button>
        <button type="button" onClick={publish} disabled={busy || !state} className="h-8 px-3.5 rounded-lg bg-[#2D5BD8] text-white text-[12.5px] font-black disabled:opacity-40 hover:bg-[#3A66E0]">게시하기</button>
      </div>

      {/* 메뉴 화면 고르기 */}
      <div className="flex items-center gap-1.5 px-3 py-1.5 bg-white border-b border-[#E3E8F0] overflow-x-auto" data-testid="menu-strip">
        <span className="text-[11px] font-black text-[#7A879C] shrink-0 mr-1">보는 화면</span>
        <button type="button" onClick={() => send({ cmd: "viewMenu", menu: "" })} className={cls("h-7 px-2.5 rounded-full text-[11.5px] font-black shrink-0", !viewMenu ? "bg-[#0F1A30] text-white" : "bg-[#F3F6FB] text-[#5B6B85] hover:bg-[#E8EDF5]")}>방문자처럼</button>
        {menus.map((m) => <button key={m.id} type="button" onClick={() => send({ cmd: "viewMenu", menu: m.id })} data-chip={m.id} className={cls("h-7 px-2.5 rounded-full text-[11.5px] font-black shrink-0", viewMenu === m.id ? "bg-[#2D5BD8] text-white" : "bg-[#F3F6FB] text-[#3A4A66] hover:bg-[#E8EDF5]", m.hidden && "line-through opacity-60")}>{m.label}<span className="ml-1 opacity-60">{m.sections.length}</span></button>)}
        <div className="flex-1" />
        <span className="text-[11px] text-[#9AA9C3] shrink-0 hidden xl:inline">누르기 고르기 · 두 번 누르기 글 고치기 · 오른쪽 마우스 메뉴 · 분홍 손잡이로 자리 옮기기 · Shift+누르기 여러 개</span>
      </div>

      <div className="flex-1 min-h-0 flex">
        {/* 왼쪽: 세로 탭 + 패널 */}
        <nav className="w-[62px] shrink-0 bg-[#F7F9FC] border-r border-[#E3E8F0] flex flex-col items-stretch py-2 gap-1">
          {TABS.map(([k, l, I]) => (
            <button key={k} type="button" onClick={() => setTab(k)} data-tab={k} className={cls("mx-1.5 h-[52px] rounded-xl flex flex-col items-center justify-center gap-1 text-[11px] font-black", tab === k ? "bg-[#0F1A30] text-white" : "text-[#5B6B85] hover:bg-white")}>
              <I size={18} strokeWidth={2} />{l}
            </button>
          ))}
        </nav>
        <aside className="w-[300px] shrink-0 bg-white border-r border-[#E3E8F0] flex flex-col min-h-0">
          <div className="flex-1 min-h-0 overflow-y-auto">{panel}</div>
        </aside>

        {/* 가운데: 홈페이지 */}
        <div ref={wrapRef} className="flex-1 min-w-0 overflow-hidden relative flex justify-center pt-3" style={{ background: "linear-gradient(rgba(27,43,75,.05) 1px, transparent 1px) 0 0/22px 22px, linear-gradient(90deg, rgba(27,43,75,.05) 1px, transparent 1px) 0 0/22px 22px, #E6EBF3" }}>
          {!ready && <div className="absolute inset-0 grid place-items-center text-[13px] text-[#5B6B85] font-bold pointer-events-none z-10">
            <div className="text-center bg-white/90 rounded-2xl px-6 py-5 shadow">홈페이지를 불러오는 중…<div className="text-[11.5px] text-[#9AA9C3] mt-1 font-semibold">계속 안 뜨면 [사이트 › 이력 · 백업]에서 홈페이지 주소를 확인하세요<br />{siteUrl}</div></div>
          </div>}
          {ready && engineOld && <div data-testid="engine-old" className="absolute left-3 right-14 top-2 z-20 rounded-xl bg-[#B42318] text-white px-4 py-2.5 text-[12.5px] font-bold shadow-lg">
            홈페이지 쪽 편집 엔진이 예전 버전이에요 — 새 버튼(추가 · 복제 · 오른쪽 마우스 메뉴 등)이 동작하지 않을 수 있어요.
            <span className="font-semibold opacity-90"> 홈페이지(landing-site) 배포가 끝났는지 확인한 뒤, 이 화면을 새로고침(Ctrl+Shift+R)해 주세요.</span>
          </div>}
          <div style={{ width: devW, height: `calc((100% - 12px) / ${scale})`, transform: `scale(${scale})`, transformOrigin: "top center" }} className={cls("bg-white shadow-[0_20px_60px_rgba(15,26,48,.18)] shrink-0", device !== "pc" && "rounded-[18px] overflow-hidden ring-8 ring-[#0B1428]")}>
            <iframe key={frameKey} ref={iframeRef} title="홈페이지 편집" src={frameSrc} className="w-full h-full border-0 block" />
          </div>
          <button type="button" onClick={() => setRightOpen((x) => !x)} title={rightOpen ? "꾸미기 닫기" : "꾸미기 열기"} className="absolute right-2 top-2 z-10 h-8 px-2 rounded-lg bg-white shadow border border-[#E3E8F0] text-[#3A4A66] inline-flex items-center gap-1 text-[11.5px] font-black">
            {rightOpen ? <PanelRightClose size={15} /> : <><PanelRightOpen size={15} />꾸미기</>}
          </button>
        </div>

        {/* 오른쪽: 꾸미기 */}
        {rightOpen && (
          <aside className="w-[330px] shrink-0 bg-white border-l border-[#E3E8F0] flex flex-col min-h-0" data-testid="style-panel">
            <div className="flex-1 min-h-0 overflow-y-auto">
              <StylePanel sel={info} bag={bag} setBag={setBag} send={send} meta={meta} icons={icons} busy={busy} uploadTo={uploadTo} uploadBg={uploadBg} toast={toast} linkOpts={linkOpts} abs={abs} styleClip={styleClip} setStyleClip={setStyleClip} ai={ai} />
            </div>
          </aside>
        )}
      </div>
      {howto && <div className="fixed inset-0 z-[3000] bg-[rgba(8,14,30,.72)] grid place-items-center p-6" onClick={(e) => { if (e.target === e.currentTarget) setHowto(false); }} onKeyDown={(e) => { if (e.key === "Escape") setHowto(false); }}>
        <div className="w-[min(1280px,94vw)] rounded-2xl bg-[#0B1428] shadow-2xl overflow-hidden">
          <div className="flex items-center gap-2 px-4 h-11 text-white text-[13px] font-black"><PlayCircle size={16} />홈페이지 편집기 사용법<span className="text-[#8FB0F0] font-bold text-[12px]">약 3분 · 자막</span>
            <button type="button" autoFocus onClick={() => setHowto(false)} className="ml-auto h-8 w-8 grid place-items-center rounded-lg hover:bg-white/10" title="닫기(Esc)"><X size={16} /></button></div>
          <video data-testid="howto-player" src="/videos/homepage-editor.mp4" poster="/videos/homepage-editor.jpg" controls autoPlay playsInline className="w-full block bg-black aspect-video" />
        </div>
      </div>}
      {wizard && <SubmenuWizard menu={wizard} menus={menus} send={send} ai={ai} toast={toast} onClose={(made) => { setWizard(""); if (made) toast("속메뉴를 만들었어요 · 글을 두 번 눌러 고치면 돼요"); }} />}
    </div>
  );
}
