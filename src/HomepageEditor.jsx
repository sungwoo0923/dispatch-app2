// ======================= src/HomepageEditor.jsx =======================
// 🌐 2026-11-03 관리자센터 › 운영 › 홈페이지 — 소개 홈페이지(landing-site) 전체 편집기 (최고관리자 전용)
//  · 가운데: 실제 홈페이지를 편집 모드(?kpedit=1)로 띄운다. 누르면 고르기 · 두 번 누르면 글 수정 ·
//    끌어서 옮기기 · 모서리를 끌어 크기 조절 · 사진 위에 파일을 끌어다 놓으면 교체.
//  · 왼쪽: 고른 요소 속성(글자·색·크기·위치·여백·링크·사진·아이콘) / 페이지(제목·색·글꼴·CSS·찾아 바꾸기) /
//    섹션(순서·숨김·복제·추가) / 상단 메뉴 · 하단 링크 / 신청서(질문·안내 글자·필수·선택 항목·질문 추가) / 사진 / 요소 추가 / 이력.
//  · 저장: 바꿀 때마다 임시 저장(siteConfig/homepageDraft) → [게시하기]를 눌러야 방문자 화면에 반영(siteConfig/landing.homepage).
//    게시할 때마다 이전 버전을 siteConfig/homepageHistory에 남겨 되돌릴 수 있다.
//  · 홈페이지 쪽 엔진: landing-site/kp-site.js (편집 내용 구조 설명도 그 파일 위에 있음)
//  🧩 2026-12-04 "홈페이지 전부를 관리자센터에서 만들고 고치기" — 구조(모든 요소 트리) · 새 페이지(?p=주소) ·
//    적용 범위(모든 화면/태블릿만/모바일만) · 상하좌우 여백 · 테두리 · 배경 사진/그라데이션 · 가로/격자 배치 · 회전 · 겹침 순서 ·
//    자유 위치 · 마우스 올렸을 때 · 기기별 숨기기 · 이름표(#링크) · 요소 CSS · 글 서식 도구 · 섹션 틀 12종 · 파비콘/공유 이미지
import React from "react";
import { doc, getDoc, onSnapshot, setDoc, serverTimestamp } from "firebase/firestore";
import { ref as storageRef, uploadBytes, getDownloadURL } from "firebase/storage";
import { auth, db, storage } from "./firebase";
import { kpConfirm } from "./kpDialog";

const MONO = "'Noto Sans KR','Apple SD Gothic Neo','맑은 고딕','Malgun Gothic',sans-serif";
const LOCAL = typeof location !== "undefined" && /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const DEFAULT_URL = LOCAL ? "http://127.0.0.1:5500/" : "https://www.logisweb.co.kr/";
const EMPTY = { v: 1, page: {}, ops: [], els: {} };
const DEVICES = [["pc", "PC", 1440], ["tablet", "태블릿", 820], ["mobile", "모바일", 390]];
const ANCHORS_BASE = [["#flow", "업무 흐름"], ["#control", "실시간 관제"], ["#dispatch", "배차"], ["#erp", "정산 · ERP"], ["#approval", "전자결재"], ["#mobile", "모바일 · 기사앱"], ["#groupware", "그룹웨어·보안"], ["#download", "다운로드"], ["#steps", "도입 절차"], ["#inquiry-form", "무료 체험 신청"], ["login.html", "로그인 안내 페이지"]];
const FONTS = [["", "기본(Pretendard)"], ["\"Noto Sans KR\"", "본고딕(Noto Sans KR)"], ["\"Nanum Gothic\"", "나눔고딕"], ["\"Nanum Myeongjo\"", "나눔명조"], ["\"Gothic A1\"", "고딕 A1"], ["\"IBM Plex Sans KR\"", "IBM 플렉스"], ["\"Gowun Dodum\"", "고운돋움"], ["\"Gowun Batang\"", "고운바탕"], ["\"Black Han Sans\"", "검은고딕(굵은 제목)"], ["\"Do Hyeon\"", "도현"], ["\"Jua\"", "주아"], ["\"Song Myung\"", "송명"], ["\"Nanum Pen Script\"", "나눔손글씨 펜"], ["system-ui", "기기 기본 글꼴"], ["\"Apple SD Gothic Neo\",\"Malgun Gothic\"", "애플고딕·맑은고딕"], ["serif", "명조 계열"]];
const WEIGHTS = [["", "기본"], ["400", "보통"], ["600", "조금 굵게"], ["700", "굵게"], ["800", "더 굵게"], ["900", "가장 굵게"]];
const ADDS = [["heading", "제목"], ["text", "문장"], ["image", "사진"], ["button", "버튼"], ["card", "카드"], ["box", "상자"], ["columns", "두 칸"], ["list", "목록"], ["quote", "인용 · 후기"], ["table", "표"], ["gallery", "사진 3장"], ["video", "영상"], ["icon", "아이콘"], ["divider", "구분선"], ["spacer", "빈 여백"], ["faq-item", "질문 · 답"], ["html", "HTML 블록"]];
const SECTION_ADDS = [["section-pagehero", "페이지 제목(큰 글씨)"], ["section", "제목 + 사진"], ["section-dark", "제목 + 사진(어두운)"], ["section-split", "사진 + 설명 나란히"], ["section-columns", "글 + 사진 두 칸"], ["section-cards", "카드 4칸"], ["section-faq", "자주 묻는 질문"], ["section-stats", "숫자 띠"], ["section-text", "긴 글(소개 · 공지 · 약관)"], ["section-gallery", "사진 모음"], ["section-video", "영상"], ["section-cta", "신청 띠(버튼)"], ["section-blank", "빈 섹션(직접 꾸미기)"]];
const BAGS = [["style", "모든 화면"], ["styleT", "태블릿만"], ["styleM", "모바일만"]];
const UNITS = ["px", "%", "vw", "vh", "em", "auto"];
// 홈페이지(home.css :root)의 실제 색 이름 · 기본값
const COLORS = [["--btn1", "버튼 색 1", "#2D5BD8"], ["--btn2", "버튼 색 2", "#4F8BFF"], ["--accent", "강조색", "#2D5BD8"], ["--glow", "빛나는 파랑", "#4F8BFF"], ["--sky", "하늘색 글자", "#8FB0F0"],
  ["--t1", "제목 글자색", "#FFFFFF"], ["--t2", "본문 글자색", "#D3DFF5"], ["--t3", "보조 글자색", "#A9C0EC"],
  ["--hero1", "맨 위 배경 1", "#08101F"], ["--hero2", "맨 위 배경 2", "#0F1A30"], ["--hero3", "맨 위 배경 3", "#13213D"], ["--band", "숫자 띠 배경", "#0F1A30"],
  ["--dark1", "어두운 섹션 배경 1", "#08101F"], ["--dark2", "어두운 섹션 배경 2", "#0F1A30"], ["--navy", "남색", "#0F1A30"], ["--navy2", "남색 2", "#1B2B4B"], ["--ok", "초록(완료)", "#2BD17E"], ["--warn", "노랑(주의)", "#F5A524"]];

const cls = (...a) => a.filter(Boolean).join(" ");
const toHex = (c) => {
  const m = String(c || "").match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (!m) return /^#[0-9a-f]{6}$/i.test(c || "") ? c : "#000000";
  return "#" + [m[1], m[2], m[3]].map((x) => Number(x).toString(16).padStart(2, "0")).join("");
};
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : ""; };
const fmtTime = (ms) => { if (!ms) return ""; const d = new Date(ms); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };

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

// ── 작은 부품 ──
function Sec({ title, right, children }) {
  return (
    <div className="border-b border-[#E8EDF4] px-4 py-3.5">
      <div className="flex items-center justify-between mb-2.5"><div className="text-[12.5px] font-black text-[#0F1A30]">{title}</div>{right}</div>
      <div className="space-y-2">{children}</div>
    </div>
  );
}
function Row({ label, children, hint }) {
  return (
    <label className="flex items-center gap-2 text-[12.5px]">
      <span className="w-[74px] shrink-0 text-[#5B6B85] font-bold">{label}</span>
      <div className="flex-1 min-w-0 flex items-center gap-1.5">{children}</div>
      {hint && <span className="text-[11px] text-[#9AA9C3]">{hint}</span>}
    </label>
  );
}
const inp = "w-full h-8 px-2.5 rounded-lg border border-[#DCE3EE] bg-white text-[12.5px] text-[#0F1A30] outline-none focus:border-[#4B6CB7] min-w-0";
const btn = "h-8 px-2.5 rounded-lg border border-[#DCE3EE] bg-white text-[12px] font-bold text-[#1B2B4B] hover:bg-[#F3F6FB] disabled:opacity-40 whitespace-nowrap";
const btnDark = "h-8 px-3 rounded-lg bg-[#0F1A30] text-white text-[12px] font-black hover:bg-[#1B2B4B] disabled:opacity-40 whitespace-nowrap";

// 값 입력 — 엔터·포커스 아웃 때만 반영(입력 중 매번 다시 그리지 않게)
function LazyInput({ value, onCommit, className = inp, placeholder, type = "text", textarea, rows = 3 }) {
  const [v, setV] = React.useState(value ?? "");
  React.useEffect(() => { setV(value ?? ""); }, [value]);
  const done = () => { if (String(v) !== String(value ?? "")) onCommit(v); };
  if (textarea) return <textarea value={v} rows={rows} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={done} className={cls(className, "h-auto py-2 leading-relaxed resize-y")} />;
  return <input type={type} value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === "Enter") { e.currentTarget.blur(); } }} className={className} />;
}
function NumInput({ value, placeholder, onCommit, unit = "px", step = 1 }) {
  return (
    <div className="flex items-center gap-1 w-full">
      <LazyInput type="number" value={value === "" || value == null ? "" : num(value)} placeholder={placeholder} onCommit={(v) => onCommit(v === "" ? "" : `${v}${unit}`)} className={inp} />
      <span className="text-[11px] text-[#9AA9C3] w-6">{unit}</span>
      {value !== "" && value != null && <button type="button" title="원래대로" className="text-[#9AA9C3] hover:text-[#B42318] text-[13px]" onClick={() => onCommit("")}>×</button>}
      <input type="hidden" step={step} />
    </div>
  );
}
function ColorInput({ value, fallback, onCommit }) {
  const has = !!value;
  return (
    <div className="flex items-center gap-1.5 w-full">
      <input type="color" value={toHex(value || fallback)} onChange={(e) => onCommit(e.target.value)} className="w-9 h-8 rounded-lg border border-[#DCE3EE] bg-white p-0.5 cursor-pointer" />
      <LazyInput value={value || ""} placeholder={toHex(fallback)} onCommit={onCommit} />
      {has && <button type="button" title="원래대로" className="text-[#9AA9C3] hover:text-[#B42318] text-[13px]" onClick={() => onCommit("")}>×</button>}
    </div>
  );
}

export default function HomepageEditor() {
  const iframeRef = React.useRef(null);
  const wrapRef = React.useRef(null);
  const [siteUrl, setSiteUrl] = React.useState(DEFAULT_URL);
  const [frameKey, setFrameKey] = React.useState(1);
  const [ready, setReady] = React.useState(false);
  const [state, setState] = React.useState(null); // null = 불러오는 중
  const [liveJson, setLiveJson] = React.useState("null");
  const [meta, setMeta] = React.useState(null);
  const [info, setInfo] = React.useState(null);
  const [tab, setTab] = React.useState("select");
  const [device, setDevice] = React.useState("pc");
  const [preview, setPreview] = React.useState(false);
  const [bag, setBag] = React.useState("style"); // 모양을 저장할 곳: 모든 화면 / 태블릿만 / 모바일만
  const [styleClip, setStyleClip] = React.useState(null); // 스타일 복사해 둔 것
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
  const me = auth.currentUser?.email || "";

  const toast = React.useCallback((t) => { setMsg(t); clearTimeout(toast.t); toast.t = setTimeout(() => setMsg(""), 2600); }, []);
  const send = React.useCallback((m) => { const w = iframeRef.current?.contentWindow; if (w) w.postMessage({ t: "kp:cmd", ...m }, "*"); }, []);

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
        if (dd.siteUrl && !LOCAL) setSiteUrl(dd.siteUrl);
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

  const applyNew = React.useCallback((next, label) => {
    const prev = stateRef.current;
    if (prev) { undoRef.current.push(JSON.stringify(prev)); if (undoRef.current.length > 80) undoRef.current.shift(); }
    redoRef.current = [];
    setState(next); scheduleSave(next); force();
    if (label) setMsg("");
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
  React.useEffect(() => {
    const on = (ev) => {
      if (!iframeRef.current || ev.source !== iframeRef.current.contentWindow) return;
      const m = ev.data || {};
      if (m.t === "kp:ready") { setReady(true); setMeta(m.meta); send({ cmd: "bag", bag }); send({ cmd: "tree", on: tab === "tree" }); if (stateRef.current) send({ cmd: "load", state: stateRef.current }); send({ cmd: "preview", on: false }); }
      else if (m.t === "kp:change") applyNew(m.state, m.label);
      else if (m.t === "kp:select") { setInfo(m.info); if (m.info && !m.quiet) setTab("select"); }
      else if (m.t === "kp:meta") setMeta(m.meta);
      else if (m.t === "kp:flushed") { if (flushRef.current) flushRef.current(m.state); }
      else if (m.t === "kp:undo") undo();
      else if (m.t === "kp:redo") redo();
      else if (m.t === "kp:save") saveDraft(stateRef.current);
      else if (m.t === "kp:replaced") toast(m.count ? `${m.count}곳을 바꿨습니다` : "찾는 글자가 없습니다");
      else if (m.t === "kp:upload" && m.file) uploadTo(m.key, m.file);
    };
    window.addEventListener("message", on);
    return () => window.removeEventListener("message", on);
  }); // 최신 함수 사용

  React.useEffect(() => { if (ready) send({ cmd: "preview", on: preview }); }, [preview, ready, send]);
  React.useEffect(() => { setBag(device === "mobile" ? "styleM" : device === "tablet" ? "styleT" : "style"); }, [device]);
  React.useEffect(() => { if (ready) send({ cmd: "bag", bag }); }, [bag, ready, send]);
  React.useEffect(() => { if (ready) send({ cmd: "tree", on: tab === "tree" }); }, [tab, ready, send]);

  // 화면 폭에 맞춰 줄여 보기
  React.useEffect(() => {
    const el = wrapRef.current; if (!el) return undefined;
    const w = (DEVICES.find((d) => d[0] === device) || DEVICES[0])[2];
    const fit = () => setScale(Math.min(1, (el.clientWidth - 24) / w));
    fit(); const ro = new ResizeObserver(fit); ro.observe(el);
    return () => ro.disconnect();
  }, [device, full]);

  // 단축키(편집기 바깥 영역)
  React.useEffect(() => {
    const k = (e) => {
      const t = e.target; if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable) return;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? redo() : undo(); }
      if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); redo(); }
      if (mod && e.key.toLowerCase() === "s") { e.preventDefault(); saveDraft(stateRef.current); }
    };
    window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k);
  }, [undo, redo, saveDraft]);

  // ── 사진 올리기 ──
  const uploadFile = async (file) => {
    if (!file || !/^image\//.test(file.type)) throw new Error("사진 파일만 올릴 수 있습니다");
    if (file.size > 15 * 1024 * 1024) throw new Error("15MB 이하 사진만 올릴 수 있습니다");
    const f = await shrinkImage(file);
    const ext = (f.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
    const r = storageRef(storage, `siteConfig/homepage-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.${ext}`);
    await uploadBytes(r, f, { contentType: f.type, cacheControl: "public,max-age=31536000" });
    return getDownloadURL(r);
  };
  async function uploadTo(key, file) {
    setBusy(true);
    try { const url = await uploadFile(file); send({ cmd: "setAttr", key, name: "src", value: url, label: "사진 교체" }); toast("사진을 바꿨습니다"); }
    catch (e) { toast("사진 올리기 실패: " + (e?.message || e)); }
    finally { setBusy(false); }
  }

  // ── 게시 ──
  // 게시 직전에 편집 화면에서 쓰던 글까지 확정해서 받아 온다(고치는 중에 [게시하기]를 눌러도 빠지지 않게)
  const flushRef = React.useRef(null);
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
      // 이력(최근 15개 · 문서 한도 넘지 않게)
      const items = [{ at: Date.now(), by: me, data: json, note: `게시 · 편집 ${Object.keys(latest.els || {}).length}곳` }, ...history];
      let keep = items.slice(0, 15);
      while (keep.length > 1 && JSON.stringify(keep).length > 850000) keep = keep.slice(0, -1);
      await setDoc(doc(db, "siteConfig", "homepageHistory"), { items: keep, updatedAt: serverTimestamp() });
      setLiveJson(json);
      toast("게시했습니다 · 홈페이지에 바로 반영됩니다");
    } catch (e) { toast("게시 실패: " + (e?.code || e?.message || e)); }
    finally { setBusy(false); }
  };
  const restore = async (item) => {
    if (!item?.data) return;
    if (!(await kpConfirm(`${fmtTime(item.at)} 버전으로 되돌릴까요? 지금 편집 중인 내용은 실행취소로 되돌릴 수 있습니다.`))) return;
    const s = JSON.parse(item.data); applyNew(s, "되돌리기"); send({ cmd: "load", state: s }); toast("되돌렸습니다 · 확인 후 [게시하기]를 누르세요");
  };
  const resetAll = async () => {
    if (!(await kpConfirm("모든 편집 내용을 지우고 처음 홈페이지로 돌아갈까요? (게시하기 전까지 방문자 화면은 그대로입니다)", { danger: true }))) return;
    applyNew({ ...EMPTY }, "초기화"); send({ cmd: "load", state: { ...EMPTY } });
  };
  const exportJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `homepage-backup-${new Date().toISOString().slice(0, 10)}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };
  const importJson = (file) => {
    const fr = new FileReader();
    fr.onload = () => { try { const s = JSON.parse(fr.result); if (!s || typeof s !== "object" || !s.els) throw new Error(); applyNew({ ...EMPTY, ...s }, "가져오기"); send({ cmd: "load", state: { ...EMPTY, ...s } }); toast("백업을 불러왔습니다"); } catch { toast("올바른 백업 파일이 아닙니다"); } };
    fr.readAsText(file);
  };

  const dirtyVsLive = state && JSON.stringify(state) !== liveJson && !(liveJson === "null" && JSON.stringify(state) === JSON.stringify(EMPTY));
  const devW = (DEVICES.find((d) => d[0] === device) || DEVICES[0])[2];
  const frameSrc = `${siteUrl.replace(/[?#].*$/, "")}${siteUrl.includes("?") ? "&" : "?"}kpedit=1&v=${frameKey}`;

  // ── 고른 요소 속성 ──
  const sel = info;
  const sv = (p) => (sel ? (sel[bag] || {})[p] ?? "" : "");
  const svH = (p) => (sel ? (sel.styleH || {})[p] ?? "" : "");
  const setS = (prop, value) => send({ cmd: "setStyle", key: sel.key, prop, value, bag });
  const setSs = (values, label) => send({ cmd: "setStyles", key: sel.key, values, bag, label });
  const setH = (prop, value) => send({ cmd: "setStyle", key: sel.key, prop, value, bag: "styleH" });
  const setF = (name, value, label) => send({ cmd: "setField", key: sel.key, name, value, label });
  const tr = String(sv("translate") || "0px 0px").split(/\s+/);
  const setTr = (x, y) => setS("translate", `${x === "" ? 0 : x}px ${y === "" ? 0 : y}px`);
  const siteBase = `${siteUrl.replace(/[?#].*$/, "").replace(/\/?$/, "/")}`;
  const abs = (src) => (/^https?:|^data:/.test(src || "") ? src : `${siteBase}${src || ""}`);
  // 링크로 고를 수 있는 곳 — 지금 페이지의 위치 + 원래 위치 + 새 페이지
  const linkOpts = React.useMemo(() => {
    const seen = new Set(); const out = [];
    const push = (h, l) => { if (!h || seen.has(h)) return; seen.add(h); out.push([h, l]); };
    (meta?.anchors || []).forEach((a) => push(`#${a.id}`, a.label));
    ANCHORS_BASE.forEach(([h, l]) => push(h, l));
    push("./", "첫 페이지(홈)");
    (meta?.pages || []).forEach((p) => push(`?p=${p.slug}`, `새 페이지 · ${p.title || p.slug}`));
    return out;
  }, [meta]);
  const pageName = (slug) => (slug === "*" ? "모든 페이지" : !slug ? "첫 페이지(홈)" : ((meta?.pages || []).find((p) => p.slug === slug)?.title || slug));
  const viewPage = meta?.viewPage || "";
  const goPage = (slug) => send({ cmd: "viewPage", page: slug });
  const uploadBg = async (file) => {
    setBusy(true);
    try { const url = await uploadFile(file); setSs({ backgroundImage: `url("${url}")`, backgroundSize: sv("backgroundSize") || "cover", backgroundPosition: sv("backgroundPosition") || "center" }, "배경 사진"); toast("배경 사진을 넣었습니다"); }
    catch (e) { toast("사진 올리기 실패: " + (e?.message || e)); } finally { setBusy(false); }
  };
  const uploadPageImg = async (file, field) => {
    setBusy(true);
    try { const url = await uploadFile(file); send({ cmd: "setPage", page: { [field]: url } }); toast("올렸습니다"); }
    catch (e) { toast("사진 올리기 실패: " + (e?.message || e)); } finally { setBusy(false); }
  };

  const tabs = [["select", "속성"], ["tree", "구조"], ["pages", "페이지"], ["sections", "섹션"], ["add", "추가"], ["nav", "메뉴"], ["form", "신청서"], ["images", "사진"], ["page", "사이트"], ["history", "이력"]];
  const on = (v) => v && "bg-[#0F1A30] text-white border-[#0F1A30] hover:bg-[#0F1A30]";
  const Seg = ({ value, opts, onPick, small }) => (
    <div className="flex flex-1 gap-1 flex-wrap">{opts.map(([v, l]) => <button key={l} type="button" onClick={() => onPick(value === v ? "" : v)} className={cls(btn, "flex-1", small && "px-1 text-[11px]", on(value === v))}>{l}</button>)}</div>
  );

  const panel = (() => {
    if (!state) return <div className="p-6 text-[13px] text-[#7A879C]">불러오는 중…</div>;
    if (tab === "select") {
      if (!sel) return (
        <div className="p-5 text-[13px] leading-relaxed text-[#5B6B85] space-y-3">
          <div className="text-[14px] font-black text-[#0F1A30]">홈페이지에서 고칠 곳을 누르세요</div>
          <ul className="space-y-1.5 list-disc pl-4">
            <li><b>한 번 누르기</b> · 고르기 (속성이 여기에 나와요)</li>
            <li><b>두 번 누르기</b> · 글자 바로 고치기 (위에 굵게 · 색 · 링크 도구가 나와요)</li>
            <li><b>고른 요소 끌기</b> · 위치 옮기기 (Shift: 10px씩 · Alt: 안내선 없이)</li>
            <li><b>오른쪽·아래 손잡이</b> · 크기 조절</li>
            <li><b>사진 위에 파일 끌어 놓기</b> · 사진 교체</li>
            <li><b>Delete</b> 숨기기 · <b>Ctrl+D</b> 복제 · <b>방향키</b> 1px 이동 · <b>Esc</b> 상위 요소</li>
            <li><b>Ctrl+Z / Ctrl+Y</b> 실행취소 · 다시실행</li>
          </ul>
          <div className="rounded-xl bg-[#F3F6FB] p-3 text-[12px]">너무 작아서 누르기 어려운 요소는 <b>[구조]</b> 탭에서 이름을 눌러 고르면 돼요. 탭 안의 내용(예: 배차 › 실시간배차현황)은 그 탭 버튼을 먼저 눌러 연 뒤 고르면 돼요.</div>
        </div>
      );
      const isImg = sel.kind === "image", isIcon = sel.kind === "icon", isInput = sel.kind === "input" || sel.kind === "select";
      const hasText = !isImg && !isIcon && !isInput;
      const c = sel.computed || {};
      const disp = sv("display") || "";
      const pos = sv("position") || "";
      const ho = sel.hideOn || {};
      return (
        <div>
          <div className="px-4 pt-3 pb-2 bg-[#F7F9FC]">
            <div className="flex flex-wrap gap-1 text-[11px] mb-1.5">
              {sel.path.slice(-4).map((p, i, a) => (
                <React.Fragment key={p.key}>
                  <button type="button" onClick={() => send({ cmd: "select", key: p.key })} className={cls("px-1.5 py-0.5 rounded-md truncate max-w-[120px]", i === a.length - 1 ? "bg-[#0F1A30] text-white font-black" : "bg-white border border-[#E3E8F0] text-[#5B6B85] hover:border-[#4B6CB7]")} title={p.label}>{p.label.split(" · ")[0]}</button>
                  {i < a.length - 1 && <span className="text-[#C3CEE0]">›</span>}
                </React.Fragment>
              ))}
            </div>
            <div className="flex items-center gap-1.5">
              <div className="flex-1 min-w-0 text-[13.5px] font-black text-[#0F1A30] truncate">{sel.label}</div>
              <span className="text-[10px] font-bold text-[#9AA9C3] tabular-nums">{sel.key}</span>
            </div>
            <div className="grid grid-cols-4 gap-1 mt-2">
              <button className={cls(btn, "px-1")} title="감싸는 요소 고르기" onClick={() => send({ cmd: "nav", dir: "parent" })}>↖ 상위</button>
              <button className={cls(btn, "px-1")} title="안에 든 첫 요소 고르기" disabled={!sel.kids} onClick={() => send({ cmd: "nav", dir: "child" })}>↘ 안쪽</button>
              <button className={cls(btn, "px-1")} title="앞 요소 고르기" disabled={!sel.canUp} onClick={() => send({ cmd: "nav", dir: "prev" })}>◀ 앞</button>
              <button className={cls(btn, "px-1")} title="다음 요소 고르기" disabled={!sel.canDown} onClick={() => send({ cmd: "nav", dir: "next" })}>다음 ▶</button>
            </div>
            <div className="flex flex-wrap gap-1 mt-1.5">
              <button className={btn} onClick={() => send({ cmd: "move", key: sel.key, dir: "up" })} disabled={!sel.canUp}>▲ 앞으로</button>
              <button className={btn} onClick={() => send({ cmd: "move", key: sel.key, dir: "down" })} disabled={!sel.canDown}>▼ 뒤로</button>
              <button className={btn} onClick={() => send({ cmd: "duplicate", key: sel.key })}>복제</button>
              <button className={btn} onClick={() => send({ cmd: "hide", key: sel.key, hidden: true })}>숨기기</button>
              <button className={cls(btn, "text-[#B42318]")} onClick={() => send({ cmd: "remove", key: sel.key })}>삭제</button>
              {sel.edited && <button className={btn} onClick={async () => { if (await kpConfirm("이 요소에 한 편집(글·스타일·속성)을 모두 지울까요?")) send({ cmd: "resetEl", key: sel.key }); }}>원래대로</button>}
              <button className={btn} title="이 요소의 모양(모든 화면 · 태블릿 · 모바일 · 마우스 올렸을 때 · CSS)을 복사" onClick={() => { setStyleClip({ style: sel.style, styleT: sel.styleT, styleM: sel.styleM, styleH: sel.styleH, css: sel.css }); toast("모양을 복사했습니다 · 다른 요소를 고르고 [모양 붙여넣기]"); }}>모양 복사</button>
              {styleClip && <button className={btn} onClick={() => send({ cmd: "pasteStyle", key: sel.key, styles: styleClip })}>모양 붙여넣기</button>}
            </div>
          </div>
          <div className="sticky top-0 z-10 px-4 py-2 border-y border-[#E8EDF4] bg-[#F7F9FC]/95 backdrop-blur">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-black text-[#5B6B85] shrink-0">적용 범위</span>
              <div className="flex flex-1 rounded-lg bg-[#EEF1F6] p-0.5 text-[11px] font-black">
                {BAGS.map(([v, l]) => <button key={v} type="button" onClick={() => setBag(v)} className={cls("flex-1 px-1.5 py-1 rounded-md", bag === v ? "bg-white text-[#0F1A30] shadow" : "text-[#7A879C]")}>{l}</button>)}
              </div>
            </div>
            <div className="text-[10.5px] text-[#9AA9C3] mt-1">{bag === "style" ? "PC · 태블릿 · 모바일 모두 바뀌어요(태블릿 · 모바일에서 따로 정한 값이 있으면 그게 먼저예요)" : bag === "styleT" ? "태블릿(가로 721~1100px)에서만 바뀌어요 · 끌어서 옮긴 것도 태블릿에만 저장돼요" : "휴대폰(가로 720px 이하)에서만 바뀌어요 · 끌어서 옮긴 것도 모바일에만 저장돼요"}</div>
          </div>

          {hasText && (
            <Sec title="글자 내용" right={<span className="text-[11px] text-[#9AA9C3]">홈페이지에서 두 번 눌러도 돼요</span>}>
              <LazyInput textarea rows={Math.min(8, Math.max(2, Math.ceil((sel.text || "").length / 34)))} value={sel.text} onCommit={(v) => send({ cmd: "setText", key: sel.key, text: v })} />
              {sel.html != null && (
                <details className="text-[12px]" open={/^kp-html/.test(sel.cls) || undefined}><summary className="cursor-pointer text-[#4B6CB7] font-bold">HTML로 직접 고치기(굵게 · 줄바꿈 · 표 등)</summary>
                  <LazyInput textarea rows={6} value={sel.html} onCommit={(v) => send({ cmd: "setHtml", key: sel.key, html: v })} className={cls(inp, "tabular-nums text-[11.5px]")} />
                  <div className="text-[11px] text-[#9AA9C3] mt-1">&lt;b&gt;굵게&lt;/b&gt; · &lt;br&gt; 줄바꿈 · &lt;span style="color:#2D5BD8"&gt;색&lt;/span&gt; · 스크립트는 저장되지 않아요</div>
                </details>
              )}
            </Sec>
          )}

          {(sel.kind === "link" || sel.attrs?.href != null) && (
            <Sec title="링크">
              <Row label="이동할 곳"><LazyInput value={sel.attrs.href || ""} placeholder="#inquiry-form · ?p=페이지 · https://" onCommit={(v) => send({ cmd: "setAttr", key: sel.key, name: "href", value: v, label: "링크" })} /></Row>
              <Row label="빠른 선택">
                <select className={inp} value="" onChange={(e) => e.target.value && send({ cmd: "setAttr", key: sel.key, name: "href", value: e.target.value, label: "링크" })}>
                  <option value="">페이지 · 위치 고르기…</option>
                  {linkOpts.map(([h, l]) => <option key={h} value={h}>{l} ({h})</option>)}
                </select>
              </Row>
              <label className="flex items-center gap-2 text-[12.5px] font-bold text-[#3A4A66]"><input type="checkbox" checked={sel.attrs.target === "_blank"} onChange={(e) => send({ cmd: "setAttr", key: sel.key, name: "target", value: e.target.checked ? "_blank" : "", label: "새 창" })} />새 창으로 열기</label>
            </Sec>
          )}

          {(isImg || sel.tag === "video") && (
            <Sec title={isImg ? "사진" : "영상"}>
              {isImg && <div className="rounded-xl overflow-hidden border border-[#E3E8F0] bg-[#F3F6FB]"><img src={abs(sel.attrs.src)} alt="" className="w-full max-h-[160px] object-contain" /></div>}
              {isImg && <div className="flex gap-1.5">
                <label className={cls(btnDark, "inline-flex items-center cursor-pointer")}>{busy ? "올리는 중…" : "새 사진 올리기"}<input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) uploadTo(sel.key, f); }} /></label>
              </div>}
              <Row label={isImg ? "사진 주소" : "영상 주소"}><LazyInput value={sel.attrs.src || ""} placeholder={isImg ? "" : "video/brand-film.mp4 · https://…mp4"} onCommit={(v) => send({ cmd: "setAttr", key: sel.key, name: "src", value: v, label: isImg ? "사진 교체" : "영상 교체" })} /></Row>
              {isImg && <Row label="설명(alt)"><LazyInput value={sel.attrs.alt || ""} placeholder="검색·시각장애인용 사진 설명" onCommit={(v) => send({ cmd: "setAttr", key: sel.key, name: "alt", value: v, label: "사진 설명" })} /></Row>}
              {isImg && meta?.images?.length > 0 && (
                <details><summary className="cursor-pointer text-[12px] font-bold text-[#4B6CB7]">홈페이지에 있는 다른 사진으로 바꾸기</summary>
                  <div className="grid grid-cols-3 gap-1.5 mt-2 max-h-[220px] overflow-auto">
                    {[...new Set(meta.images.map((x) => x.src))].map((src) => (
                      <button key={src} type="button" onClick={() => send({ cmd: "setAttr", key: sel.key, name: "src", value: src, label: "사진 교체" })} className={cls("rounded-lg overflow-hidden border", src === sel.attrs.src ? "border-[#2D5BD8] ring-2 ring-[#2D5BD8]/30" : "border-[#E3E8F0] hover:border-[#4B6CB7]")}>
                        <img src={abs(src)} alt="" className="w-full h-14 object-cover" />
                      </button>
                    ))}
                  </div>
                </details>
              )}
              <Row label="맞춤"><Seg value={sv("objectFit")} onPick={(v) => setS("objectFit", v)} opts={[["cover", "칸 채우기"], ["contain", "전체 보이기"], ["fill", "늘리기"]]} small /></Row>
              <Row label="보일 부분"><Seg value={sv("objectPosition")} onPick={(v) => setS("objectPosition", v)} opts={[["top", "위"], ["center", "가운데"], ["bottom", "아래"], ["left", "왼쪽"], ["right", "오른쪽"]]} small /></Row>
              <Row label="가로세로"><Seg value={sv("aspectRatio")} onPick={(v) => setS("aspectRatio", v)} opts={[["1 / 1", "1:1"], ["4 / 3", "4:3"], ["16 / 9", "16:9"], ["3 / 4", "3:4"], ["9 / 16", "9:16"]]} small /></Row>
            </Sec>
          )}

          {isIcon && meta?.icons && (
            <Sec title="아이콘 바꾸기">
              <div className="grid grid-cols-6 gap-1">
                {meta.icons.map((id) => (
                  <button key={id} type="button" title={id} onClick={() => send({ cmd: "setIcon", key: sel.key, icon: id })} className={cls("h-9 rounded-lg border text-[10px] font-bold", sel.icon === id ? "border-[#2D5BD8] bg-[#EEF3FF] text-[#2D5BD8]" : "border-[#E3E8F0] text-[#5B6B85] hover:border-[#4B6CB7]")}>{id.replace("i-", "")}</button>
                ))}
              </div>
              <Row label="크기"><SizeInput value={sv("width")} placeholder={num(c.width)} onCommit={(v) => setSs({ width: v, height: v }, "아이콘 크기")} /></Row>
              <Row label="색"><ColorInput value={sv("color")} fallback={c.color} onCommit={(v) => setS("color", v)} /></Row>
            </Sec>
          )}

          {isInput && (
            <Sec title="입력칸">
              {sel.kind !== "select" && <Row label="안내 글자"><LazyInput value={sel.attrs.placeholder || ""} onCommit={(v) => send({ cmd: "setAttr", key: sel.key, name: "placeholder", value: v, label: "안내 글자" })} /></Row>}
              {sel.kind === "select" && <div><div className="text-[12px] font-bold text-[#5B6B85] mb-1">선택 항목 (한 줄에 하나 · 첫 줄은 "선택해 주세요")</div><LazyInput textarea rows={5} value={(sel.options || []).join("\n")} onCommit={(v) => send({ cmd: "setOptions", key: sel.key, options: v.split("\n") })} /></div>}
              <label className="flex items-center gap-2 text-[12.5px] font-bold text-[#3A4A66]"><input type="checkbox" checked={!!sel.attrs.required} onChange={(e) => send({ cmd: "setAttr", key: sel.key, name: "required", value: e.target.checked, label: "필수" })} />필수 입력</label>
            </Sec>
          )}

          {hasText && (
            <Fold title="글자 모양" open>
              <Row label="글자 크기"><SizeInput value={sv("fontSize")} placeholder={num(c.fontSize)} units={["px", "em", "vw"]} onCommit={(v) => setS("fontSize", v)} /></Row>
              <Row label="굵기"><select className={inp} value={sv("fontWeight")} onChange={(e) => setS("fontWeight", e.target.value)}>{WEIGHTS.map(([v, l]) => <option key={v} value={v}>{l}{v === "" ? ` (${c.fontWeight})` : ""}</option>)}</select></Row>
              <Row label="글꼴"><select className={inp} value={sv("fontFamily")} onChange={(e) => setS("fontFamily", e.target.value)}>{FONTS.map(([v, l]) => <option key={l} value={v}>{l}</option>)}</select></Row>
              <Row label="글자색"><ColorInput value={sv("color")} fallback={c.color} onCommit={(v) => setS("color", v)} /></Row>
              <Row label="정렬"><Seg value={sv("textAlign")} onPick={(v) => setS("textAlign", v)} opts={[["left", "왼쪽"], ["center", "가운데"], ["right", "오른쪽"], ["justify", "양쪽"]]} small /></Row>
              <Row label="줄 간격"><NumInput unit="" value={sv("lineHeight")} placeholder={c.lineHeight === "normal" ? "1.5" : (num(c.lineHeight) / (num(c.fontSize) || 16)).toFixed(2)} onCommit={(v) => setS("lineHeight", v)} /></Row>
              <Row label="자간"><NumInput value={sv("letterSpacing")} placeholder={c.letterSpacing === "normal" ? "0" : num(c.letterSpacing)} onCommit={(v) => setS("letterSpacing", v)} /></Row>
              <Row label="꾸밈">
                <div className="flex flex-1 gap-1">
                  <button type="button" className={cls(btn, "flex-1 italic", on(sv("fontStyle") === "italic"))} onClick={() => setS("fontStyle", sv("fontStyle") === "italic" ? "" : "italic")}>기울임</button>
                  <button type="button" className={cls(btn, "flex-1 underline", on(sv("textDecoration") === "underline"))} onClick={() => setS("textDecoration", sv("textDecoration") === "underline" ? "" : "underline")}>밑줄</button>
                  <button type="button" className={cls(btn, "flex-1 line-through", on(sv("textDecoration") === "line-through"))} onClick={() => setS("textDecoration", sv("textDecoration") === "line-through" ? "" : "line-through")}>취소선</button>
                  <button type="button" className={cls(btn, "flex-1", on(sv("textTransform") === "uppercase"))} onClick={() => setS("textTransform", sv("textTransform") === "uppercase" ? "" : "uppercase")}>ABC</button>
                </div>
              </Row>
              <Row label="줄바꿈"><Seg value={sv("whiteSpace")} onPick={(v) => setS("whiteSpace", v)} opts={[["nowrap", "한 줄로"], ["pre-line", "엔터 그대로"]]} small /></Row>
              <Row label="글자 그림자"><Seg value={sv("textShadow")} onPick={(v) => setS("textShadow", v)} opts={[["none", "없음"], ["0 2px 8px rgba(0,0,0,.35)", "약하게"], ["0 4px 24px rgba(0,0,0,.6)", "진하게"], ["0 0 18px rgba(79,139,255,.8)", "빛나게"]]} small /></Row>
            </Fold>
          )}

          <Fold title="크기" open>
            <Row label="너비"><SizeInput value={sv("width")} placeholder={num(c.width)} onCommit={(v) => { if (v && v !== "auto") setSs({ width: v, maxWidth: "none" }, "너비"); else setS("width", v); }} /></Row>
            <Row label="높이"><SizeInput value={sv("height")} placeholder={num(c.height)} onCommit={(v) => setS("height", v)} /></Row>
            <Row label="최소 너비"><SizeInput value={sv("minWidth")} onCommit={(v) => setS("minWidth", v)} /></Row>
            <Row label="최대 너비"><SizeInput value={sv("maxWidth")} onCommit={(v) => setS("maxWidth", v)} /></Row>
            <Row label="최소 높이"><SizeInput value={sv("minHeight")} onCommit={(v) => setS("minHeight", v)} /></Row>
            <Row label="최대 높이"><SizeInput value={sv("maxHeight")} onCommit={(v) => setS("maxHeight", v)} /></Row>
            <Row label="넘치는 것"><Seg value={sv("overflow")} onPick={(v) => setS("overflow", v)} opts={[["hidden", "잘라내기"], ["auto", "스크롤"], ["visible", "보이기"]]} small /></Row>
          </Fold>

          <Fold title="위치 · 회전 · 겹침" open>
            <Row label="위치 이동">
              <span className="text-[11px] text-[#9AA9C3]">가로</span><LazyInput type="number" value={num(tr[0]) || ""} placeholder="0" onCommit={(v) => setTr(v, num(tr[1]) || 0)} />
              <span className="text-[11px] text-[#9AA9C3]">세로</span><LazyInput type="number" value={num(tr[1]) || ""} placeholder="0" onCommit={(v) => setTr(num(tr[0]) || 0, v)} />
              {sv("translate") && <button type="button" title="원래 자리로" className="text-[#9AA9C3] hover:text-[#B42318] text-[13px]" onClick={() => setS("translate", "")}>×</button>}
            </Row>
            <Row label="가운데로"><button type="button" className={cls(btn, "flex-1")} onClick={() => setSs({ marginLeft: "auto", marginRight: "auto", display: sv("display") || (c.display === "inline" ? "block" : "") }, "가운데 정렬")}>좌우 가운데 놓기</button><button type="button" className={cls(btn, "flex-1")} onClick={() => setSs({ marginLeft: "", marginRight: "" }, "가운데 풀기")}>풀기</button></Row>
            <Row label="회전"><NumInput unit="deg" value={sv("rotate")} placeholder="0" onCommit={(v) => setS("rotate", v)} /></Row>
            <Row label="크기 배율"><NumInput unit="" value={sv("scale")} placeholder="1" onCommit={(v) => setS("scale", v)} /></Row>
            <Row label="겹침 순서" hint="클수록 위"><NumInput unit="" value={sv("zIndex")} placeholder={c.zIndex === "auto" ? "자동" : c.zIndex} onCommit={(v) => setS("zIndex", v)} /></Row>
            <Row label="놓는 방식">
              <select className={inp} value={pos} onChange={(e) => setS("position", e.target.value)}>
                <option value="">기본({c.position})</option><option value="relative">제자리(겹침 기준)</option><option value="absolute">자유 위치(감싼 상자 기준)</option><option value="fixed">화면에 고정</option><option value="sticky">스크롤 따라 붙기</option>
              </select>
            </Row>
            {/^(absolute|fixed|sticky|relative)$/.test(pos) && <>
              <div className="grid grid-cols-2 gap-1.5">
                {[["top", "위에서"], ["bottom", "아래에서"], ["left", "왼쪽에서"], ["right", "오른쪽에서"]].map(([p, l]) => <Row key={p} label={l}><SizeInput value={sv(p)} onCommit={(v) => setS(p, v)} compact /></Row>)}
              </div>
              <div className="text-[11px] text-[#9AA9C3]">자유 위치는 감싼 상자 안에서, 화면에 고정은 스크롤해도 같은 자리에 있어요. 감싼 상자를 [제자리]로 두면 그 안에서 움직여요.</div>
            </>}
          </Fold>

          <Fold title="여백" open>
            <BoxSides label="바깥 여백" hint="다른 요소와의 거리" keys={["marginTop", "marginRight", "marginBottom", "marginLeft"]} sv={sv} c={c} onCommit={setSs} />
            <BoxSides label="안쪽 여백" hint="테두리와 내용 사이" keys={["paddingTop", "paddingRight", "paddingBottom", "paddingLeft"]} sv={sv} c={c} onCommit={setSs} />
          </Fold>

          <Fold title="안쪽 요소 배치">
            <Row label="배치"><select className={inp} value={disp} onChange={(e) => setS("display", e.target.value)}>
              <option value="">기본({c.display})</option><option value="block">한 줄 전체</option><option value="inline-block">글자처럼 나란히</option><option value="flex">가로로 나란히</option><option value="grid">격자(칸 나누기)</option><option value="none">안 보이기</option>
            </select></Row>
            {(disp === "flex" || (!disp && /flex/.test(c.display))) && <>
              <Row label="방향"><Seg value={sv("flexDirection")} onPick={(v) => setS("flexDirection", v)} opts={[["row", "가로 →"], ["column", "세로 ↓"], ["row-reverse", "← 거꾸로"]]} small /></Row>
              <Row label="줄바꿈"><Seg value={sv("flexWrap")} onPick={(v) => setS("flexWrap", v)} opts={[["wrap", "넘치면 다음 줄"], ["nowrap", "한 줄로"]]} small /></Row>
            </>}
            {(disp === "grid" || (!disp && /grid/.test(c.display))) && (
              <Row label="칸 수"><div className="flex flex-1 gap-1">{[1, 2, 3, 4, 5, 6].map((n) => <button key={n} type="button" className={cls(btn, "flex-1 px-1", on(sv("gridTemplateColumns") === `repeat(${n}, 1fr)`))} onClick={() => setS("gridTemplateColumns", sv("gridTemplateColumns") === `repeat(${n}, 1fr)` ? "" : `repeat(${n}, 1fr)`)}>{n}</button>)}</div></Row>
            )}
            <Row label="간격"><NumInput value={sv("gap")} placeholder={num(c.gap) || "0"} onCommit={(v) => setS("gap", v)} /></Row>
            <Row label="가로 정렬"><Seg value={sv("justifyContent")} onPick={(v) => setS("justifyContent", v)} opts={[["flex-start", "앞"], ["center", "가운데"], ["flex-end", "끝"], ["space-between", "양끝"]]} small /></Row>
            <Row label="세로 정렬"><Seg value={sv("alignItems")} onPick={(v) => setS("alignItems", v)} opts={[["flex-start", "위"], ["center", "가운데"], ["flex-end", "아래"], ["stretch", "늘이기"]]} small /></Row>
            <div className="text-[11px] text-[#9AA9C3]">이 상자 안에 든 요소들을 어떻게 놓을지 정해요(카드 줄 · 버튼 줄 등).</div>
          </Fold>

          <Fold title="배경">
            <Row label="배경색"><ColorInput value={sv("backgroundColor")} fallback={c.backgroundColor === "rgba(0, 0, 0, 0)" ? "#ffffff" : c.backgroundColor} onCommit={(v) => setSs({ backgroundColor: v, background: "", backgroundImage: sv("backgroundImage") || (v ? "none" : "") }, "배경색")} /></Row>
            <GradientInput value={sv("backgroundImage")} onCommit={(v) => setS("backgroundImage", v)} />
            <Row label="배경 사진">
              <label className={cls(btn, "inline-flex items-center cursor-pointer")}>{busy ? "올리는 중…" : "사진 올리기"}<input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) uploadBg(f); }} /></label>
              {/url\(/.test(sv("backgroundImage")) && <button type="button" className={cls(btn, "text-[#B42318]")} onClick={() => setS("backgroundImage", "")}>빼기</button>}
            </Row>
            <Row label="사진 크기"><Seg value={sv("backgroundSize")} onPick={(v) => setS("backgroundSize", v)} opts={[["cover", "꽉 채우기"], ["contain", "전체 보이기"], ["auto", "원래 크기"]]} small /></Row>
            <Row label="사진 위치"><Seg value={sv("backgroundPosition")} onPick={(v) => setS("backgroundPosition", v)} opts={[["top", "위"], ["center", "가운데"], ["bottom", "아래"]]} small /></Row>
            <Row label="스크롤"><Seg value={sv("backgroundAttachment")} onPick={(v) => setS("backgroundAttachment", v)} opts={[["fixed", "사진 고정(입체감)"]]} small /></Row>
            {sv("background") && <button type="button" className={cls(btn, "w-full")} onClick={() => setS("background", "")}>예전에 정한 배경 지우기</button>}
          </Fold>

          <Fold title="테두리 · 둥글기">
            <Row label="두께"><NumInput value={sv("borderWidth")} placeholder={num(c.borderTopWidth)} onCommit={(v) => setSs({ borderWidth: v, borderStyle: v && !sv("borderStyle") ? "solid" : sv("borderStyle") }, "테두리")} /></Row>
            <Row label="모양"><Seg value={sv("borderStyle")} onPick={(v) => setS("borderStyle", v)} opts={[["solid", "실선"], ["dashed", "점선"], ["dotted", "동그라미"], ["none", "없음"]]} small /></Row>
            <Row label="색"><ColorInput value={sv("borderColor")} fallback={c.borderTopColor} onCommit={(v) => setS("borderColor", v)} /></Row>
            <Row label="둥글기"><NumInput value={sv("borderRadius")} placeholder={num(c.borderRadius)} onCommit={(v) => setS("borderRadius", v)} /></Row>
            <Row label="빠르게"><Seg value={sv("borderRadius")} onPick={(v) => setS("borderRadius", v)} opts={[["0px", "각지게"], ["12px", "조금"], ["24px", "많이"], ["999px", "알약"]]} small /></Row>
          </Fold>

          <Fold title="효과">
            <Row label="투명도"><input type="range" min="0.05" max="1" step="0.05" value={sv("opacity") || c.opacity || 1} onChange={(e) => setS("opacity", e.target.value === "1" ? "" : e.target.value)} className="flex-1" /><span className="text-[11px] w-8 text-right">{Math.round((sv("opacity") || c.opacity || 1) * 100)}%</span></Row>
            <Row label="그림자"><Seg value={sv("boxShadow")} onPick={(v) => setS("boxShadow", v)} opts={[["none", "없음"], ["0 10px 30px rgba(15,26,48,.18)", "약하게"], ["0 30px 80px -20px rgba(15,26,48,.4)", "진하게"], ["0 0 40px rgba(79,139,255,.45)", "빛나게"]]} small /></Row>
            <Row label="필터"><Seg value={sv("filter")} onPick={(v) => setS("filter", v)} opts={[["blur(4px)", "흐리게"], ["grayscale(1)", "흑백"], ["brightness(1.2)", "밝게"], ["brightness(.7)", "어둡게"]]} small /></Row>
            <Row label="뒤쪽 흐림"><Seg value={sv("backdropFilter")} onPick={(v) => setS("backdropFilter", v)} opts={[["blur(10px)", "유리처럼"]]} small /></Row>
          </Fold>

          <Fold title="마우스를 올렸을 때" badge={Object.keys(sel.styleH || {}).length || null}>
            <Row label="글자색"><ColorInput value={svH("color")} fallback={c.color} onCommit={(v) => setH("color", v)} /></Row>
            <Row label="배경색"><ColorInput value={svH("backgroundColor")} fallback={c.backgroundColor === "rgba(0, 0, 0, 0)" ? "#ffffff" : c.backgroundColor} onCommit={(v) => setH("backgroundColor", v)} /></Row>
            <Row label="움직임"><Seg value={svH("transform")} onPick={(v) => setH("transform", v)} opts={[["translateY(-4px)", "살짝 뜨기"], ["scale(1.04)", "조금 커지기"], ["scale(.97)", "눌리기"]]} small /></Row>
            <Row label="그림자"><Seg value={svH("boxShadow")} onPick={(v) => setH("boxShadow", v)} opts={[["0 16px 40px rgba(15,26,48,.3)", "그림자"], ["0 0 40px rgba(79,139,255,.55)", "빛나게"]]} small /></Row>
            <Row label="투명도"><Seg value={svH("opacity")} onPick={(v) => setH("opacity", v)} opts={[["1", "선명하게"], [".8", "조금 흐리게"]]} small /></Row>
            {Object.keys(sel.styleH || {}).length > 0 && <button type="button" className={cls(btn, "w-full")} onClick={() => send({ cmd: "clearStyle", key: sel.key, bag: "styleH" })}>마우스 효과 모두 지우기</button>}
            <div className="text-[11px] text-[#9AA9C3]">미리보기에서 마우스를 올려 확인하세요.</div>
          </Fold>

          <Fold title="기기별로 보이기" badge={Object.keys(ho).length ? "숨김 있음" : null}>
            <div className="grid grid-cols-3 gap-1.5">
              {[["pc", "PC"], ["tablet", "태블릿"], ["mobile", "모바일"]].map(([d, l]) => (
                <button key={d} type="button" onClick={() => send({ cmd: "setHideOn", key: sel.key, device: d, on: !ho[d] })} className={cls(btn, "h-auto py-1.5 flex flex-col items-center", ho[d] ? "border-dashed text-[#B42318] bg-[#FFF5F5]" : "")}>
                  <span>{l}</span><span className="text-[10.5px] font-bold">{ho[d] ? "숨김" : "보임"}</span>
                </button>
              ))}
            </div>
            <div className="text-[11px] text-[#9AA9C3]">예) 긴 설명은 모바일에서만 숨기기 · 모바일 전용 버튼은 PC에서 숨기기</div>
          </Fold>

          {sel.top && !sel.global && (
            <Fold title="이 섹션을 보일 페이지" open>
              <select className={inp} value={sel.pg || ""} onChange={(e) => setF("pg", e.target.value, "보일 페이지")}>
                <option value="">첫 페이지(홈)</option>
                {(meta?.pages || []).map((p) => <option key={p.slug} value={p.slug}>{p.title || p.slug} (?p={p.slug})</option>)}
                <option value="*">모든 페이지에 보이기</option>
              </select>
              {(meta?.pages || []).length > 0 && (
                <select className={inp} value="" onChange={(e) => { if (e.target.value !== "") send({ cmd: "copyToPage", key: sel.key, page: e.target.value === "~home" ? "" : e.target.value }); }}>
                  <option value="">복사해서 다른 페이지에도 넣기…</option>
                  <option value="~home">첫 페이지(홈)</option>
                  {(meta?.pages || []).map((p) => <option key={p.slug} value={p.slug}>{p.title || p.slug}</option>)}
                </select>
              )}
            </Fold>
          )}

          <Fold title="고급 · 이름표 · CSS" badge={sel.css || sel.anchor || sel.cls ? "사용 중" : null}>
            <Row label="이름표(#)" hint={sel.ownId ? "원래 이름" : ""}>
              {sel.ownId ? <span className="text-[12.5px] font-bold text-[#0F1A30]">#{sel.id}</span>
                : <LazyInput value={sel.anchor} placeholder="예: about (영문·숫자)" onCommit={(v) => setF("anchor", String(v || "").replace(/[^\w\-가-힣]/g, ""), "이름표")} />}
            </Row>
            <div className="text-[11px] text-[#9AA9C3]">이름표를 붙이면 메뉴 · 버튼 링크에 <b>#이름표</b>를 넣어 여기로 바로 오게 할 수 있어요.</div>
            <Row label="추가 class"><LazyInput value={sel.cls} placeholder="예: btn btn-primary" onCommit={(v) => setF("cls", v, "class")} /></Row>
            <div><div className="text-[12px] font-bold text-[#5B6B85] mb-1">이 요소에만 쓰는 CSS (한 줄에 하나)</div>
              <LazyInput textarea rows={4} value={sel.css} placeholder={"letter-spacing: 2px\nbox-shadow: 0 0 0 2px #4F8BFF"} onCommit={(v) => setF("css", v, "요소 CSS")} className={cls(inp, "tabular-nums text-[11.5px]")} />
            </div>
          </Fold>

          {(Object.keys(sel.style || {}).length > 0 || Object.keys(sel.styleM || {}).length > 0 || Object.keys(sel.styleT || {}).length > 0) && (
            <div className="px-4 py-3 border-b border-[#E8EDF4] grid grid-cols-2 gap-1.5">
              {Object.keys(sel[bag] || {}).length > 0 && bag !== "style" && <button className={btn} onClick={() => send({ cmd: "clearStyle", key: sel.key, bag })}>{BAGS.find((b) => b[0] === bag)[1]} 모양 지우기</button>}
              <button className={cls(btn, bag === "style" || !Object.keys(sel[bag] || {}).length ? "col-span-2" : "")} onClick={() => send({ cmd: "clearStyle", key: sel.key })}>모양 바꾼 것 모두 지우기</button>
            </div>
          )}
          <Sec title={sel.top ? "이 섹션 안에 넣기" : "이 요소 뒤에 넣기"}>
            <div className="grid grid-cols-3 gap-1.5">{ADDS.map(([k, l]) => <button key={k} className={cls(btn, "px-1")} onClick={() => send({ cmd: "add", kind: k, ref: sel.key })}>+ {l}</button>)}</div>
            {sel.kids && !sel.top && <button className={cls(btn, "w-full")} onClick={() => send({ cmd: "add", kind: "text", ref: sel.key, pos: "inside" })}>+ 이 상자 안 맨 끝에 문장 넣기</button>}
          </Sec>
        </div>
      );
    }
    if (tab === "tree") return <TreePanel tree={meta?.tree} selKey={sel?.key} selPath={sel?.path} send={send} pageLabel={pageName(viewPage)} />;
    if (tab === "pages") return <PagesPanel meta={meta} send={send} siteBase={siteBase} toast={toast} />;
    if (tab === "page") {
      const p = state.page || {};
      const vars = p.vars || {};
      const setPage = (patch) => send({ cmd: "setPage", page: patch });
      return (
        <div>
          <Sec title="검색 · 브라우저 탭">
            <Row label="페이지 제목"><LazyInput value={p.title || ""} placeholder={meta?.title} onCommit={(v) => setPage({ title: String(v || "").slice(0, 40) })} /></Row>
            {/* 🔎 2026-11-14 네이버 서치어드바이저 — 제목 40자 · 설명 80자 이내(넘으면 사이트 간단 체크에서 경고) */}
            <div><div className="text-[12px] font-bold text-[#5B6B85] mb-1">검색 설명</div><LazyInput textarea rows={3} value={p.description || ""} placeholder={meta?.description} onCommit={(v) => setPage({ description: String(v || "").slice(0, 80) })} /><div className="text-[11px] text-[#9AA9C3] mt-1">네이버 기준: 제목 40자 · 설명 80자 이내(넘는 글자는 잘려요)</div></div>
            <div><div className="text-[12px] font-bold text-[#5B6B85] mb-1">검색 단어(쉼표로 나눠요)</div><LazyInput textarea rows={2} value={p.keywords || ""} placeholder="배차관리 프로그램, 화물 정산, …" onCommit={(v) => setPage({ keywords: v })} /></div>
            <div className="text-[11px] text-[#9AA9C3]">새 페이지의 제목 · 설명은 [페이지] 탭에서 따로 정해요.</div>
          </Sec>
          <Sec title="링크 미리보기(카톡 · 문자 공유)">
            <Row label="공유 제목"><LazyInput value={p.ogTitle || ""} placeholder="로지스웹 LogisWeb | 운송사 통합 운송관리시스템(TMS)" onCommit={(v) => setPage({ ogTitle: v })} /></Row>
            <Row label="공유 설명"><LazyInput value={p.ogDesc || ""} placeholder="오더 접수 · 배차 · 실시간 관제 · 정산 · 전자결재를…" onCommit={(v) => setPage({ ogDesc: v })} /></Row>
            <Row label="공유 사진">
              {p.ogImage && <img src={p.ogImage} alt="" className="h-8 rounded border border-[#E3E8F0]" />}
              <label className={cls(btn, "inline-flex items-center cursor-pointer")}>{busy ? "올리는 중…" : "올리기(1200×630)"}<input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) uploadPageImg(f, "ogImage"); }} /></label>
              {p.ogImage && <button type="button" className="text-[#9AA9C3] hover:text-[#B42318]" onClick={() => setPage({ ogImage: "" })}>×</button>}
            </Row>
            <div className="text-[11px] text-[#9AA9C3]">구글 검색에는 반영돼요. 카카오톡 · 문자 미리보기는 홈페이지를 실행하지 않고 읽어 가서 여기서 바꾼 값이 안 보일 수 있어요(그때는 og-image.png 파일을 바꿔 배포해야 해요).</div>
          </Sec>
          <Sec title="탭 아이콘 · 주소창 색">
            <Row label="파비콘">
              <img src={p.favicon || `${siteBase}icons/sflow-icon.png`} alt="" className="w-7 h-7 rounded border border-[#E3E8F0] bg-[#0B1428]" />
              <label className={cls(btn, "inline-flex items-center cursor-pointer")}>{busy ? "올리는 중…" : "올리기(정사각형 PNG)"}<input type="file" accept="image/png,image/svg+xml,image/x-icon,image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) uploadPageImg(f, "favicon"); }} /></label>
              {p.favicon && <button type="button" className="text-[#9AA9C3] hover:text-[#B42318]" onClick={() => setPage({ favicon: "" })}>×</button>}
            </Row>
            <Row label="주소창 색"><ColorInput value={p.themeColor || ""} fallback="#0B1428" onCommit={(v) => setPage({ themeColor: v })} /></Row>
          </Sec>
          <Sec title="색상" right={Object.keys(vars).length > 0 && <button className="text-[11.5px] font-bold text-[#B42318]" onClick={() => setPage({ vars: {} })}>색 원래대로</button>}>
            {COLORS.map(([v, l, d]) => <Row key={v} label={l}><ColorInput value={vars[v] || ""} fallback={d} onCommit={(val) => setPage({ vars: { ...vars, [v]: val } })} /></Row>)}
          </Sec>
          <Sec title="글꼴(홈페이지 전체)">
            <select className={inp} value={p.font || ""} onChange={(e) => setPage({ font: e.target.value })}>{FONTS.map(([v, l]) => <option key={l} value={v}>{l}</option>)}</select>
            <div className="text-[11px] text-[#9AA9C3]">한 요소만 바꾸려면 그 요소를 고른 뒤 [글자 모양 › 글꼴]에서 골라요.</div>
          </Sec>
          <Sec title="전체 글자 찾아 바꾸기"><FindReplace onRun={(find, replace) => send({ cmd: "replaceText", find, replace })} /></Sec>
          <Sec title="직접 CSS (고급 · 홈페이지 전체)">
            <LazyInput textarea rows={6} value={p.css || ""} placeholder={".hero h1 { font-size: 60px; }"} onCommit={(v) => setPage({ css: v })} className={cls(inp, "tabular-nums text-[11.5px]")} />
          </Sec>
        </div>
      );
    }
    if (tab === "sections") return (
      <div>
        <PageSwitch meta={meta} viewPage={viewPage} goPage={goPage} />
        <Sec title={`섹션 순서 · 보이기 — ${pageName(viewPage)}`} right={<span className="text-[11px] text-[#9AA9C3]">이름을 누르면 그곳으로</span>}>
          {(meta?.sections || []).filter((s) => !s.global).map((s, i, a) => (
            <div key={s.key} className={cls("rounded-xl border px-2.5 py-2 space-y-1.5", s.hidden ? "border-dashed border-[#DCE3EE] bg-[#F7F9FC] opacity-70" : "border-[#E3E8F0] bg-white")}>
              <div className="flex items-center gap-1.5">
                <button type="button" onClick={() => send({ cmd: "select", key: s.key, scroll: true })} className="flex-1 min-w-0 text-left text-[12.5px] font-bold text-[#0F1A30] truncate">{s.label || "영역"}</button>
                <button className={cls(btn, "px-1.5")} disabled={i === 0} onClick={() => send({ cmd: "move", key: s.key, dir: "up" })}>▲</button>
                <button className={cls(btn, "px-1.5")} disabled={i === a.length - 1} onClick={() => send({ cmd: "move", key: s.key, dir: "down" })}>▼</button>
                <button className={cls(btn, "px-1.5")} onClick={() => send({ cmd: "hide", key: s.key, hidden: !s.hidden })}>{s.hidden ? "보이기" : "숨김"}</button>
                <button className={cls(btn, "px-1.5")} onClick={() => send({ cmd: "duplicate", key: s.key })}>복제</button>
              </div>
              {(meta?.pages || []).length > 0 && (
                <div className="flex items-center gap-1.5 text-[11px]">
                  <span className="font-black text-[#9AA9C3] shrink-0">보일 페이지</span>
                  <select className={cls(inp, "h-7 text-[11.5px]")} value={s.pg || ""} onChange={(e) => send({ cmd: "setField", key: s.key, name: "pg", value: e.target.value, label: "보일 페이지" })}>
                    <option value="">첫 페이지(홈)</option>
                    {(meta?.pages || []).map((p) => <option key={p.slug} value={p.slug}>{p.title || p.slug}</option>)}
                    <option value="*">모든 페이지</option>
                  </select>
                </div>
              )}
            </div>
          ))}
        </Sec>
        <Sec title="모든 페이지에 늘 나오는 것">
          {(meta?.sections || []).filter((s) => s.global).map((s) => (
            <div key={s.key} className="flex items-center gap-1.5">
              <button type="button" onClick={() => send({ cmd: "select", key: s.key, scroll: true })} className="flex-1 min-w-0 text-left text-[12.5px] font-bold text-[#3A4A66] truncate">{s.label}</button>
              <button className={cls(btn, "px-1.5")} onClick={() => send({ cmd: "hide", key: s.key, hidden: !s.hidden })}>{s.hidden ? "보이기" : "숨김"}</button>
            </div>
          ))}
        </Sec>
        <Sec title="새 섹션 넣기" right={<span className="text-[11px] text-[#9AA9C3]">{info ? "고른 섹션 다음에" : "이 페이지 맨 끝에"}</span>}>
          <div className="grid grid-cols-2 gap-1.5">{SECTION_ADDS.map(([k, l]) => <button key={k} className={cls(btn, "h-auto py-1.5 whitespace-normal text-left")} onClick={() => send({ cmd: "add", kind: k, ref: info?.key })}>+ {l}</button>)}</div>
        </Sec>
      </div>
    );
    if (tab === "nav") {
      const navRow = (n, i, a) => (
        <div key={n.key} className="rounded-xl border border-[#E3E8F0] bg-white p-2 space-y-1.5">
          <div className="flex items-center gap-1.5">
            <span className="text-[10.5px] font-black text-[#9AA9C3] w-14 shrink-0">{n.group || "링크"}</span>
            <LazyInput value={n.text} onCommit={(v) => send({ cmd: "setText", key: n.key, text: v })} />
            <button className={cls(btn, "px-1.5")} disabled={i === 0} onClick={() => send({ cmd: "move", key: n.key, dir: "up" })}>▲</button>
            <button className={cls(btn, "px-1.5")} disabled={i === a.length - 1} onClick={() => send({ cmd: "move", key: n.key, dir: "down" })}>▼</button>
            <button className={cls(btn, "px-1.5 text-[#B42318]")} onClick={() => send({ cmd: "remove", key: n.key })}>×</button>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10.5px] font-black text-[#9AA9C3] w-14 shrink-0">이동</span>
            <select className={inp} value={linkOpts.some(([h]) => h === n.href) ? n.href : ""} onChange={(e) => e.target.value && send({ cmd: "setAttr", key: n.key, name: "href", value: e.target.value, label: "메뉴 링크" })}>
              <option value="">{n.href}</option>{linkOpts.map(([h, l]) => <option key={h} value={h}>{l}</option>)}
            </select>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[10.5px] font-black text-[#9AA9C3] w-14 shrink-0">직접</span>
            <LazyInput value={n.href || ""} placeholder="https:// · #위치 · ?p=페이지" onCommit={(v) => send({ cmd: "setAttr", key: n.key, name: "href", value: v, label: "메뉴 링크" })} />
          </div>
        </div>
      );
      const nav = (meta?.nav || []).filter((n) => n.group === "메뉴"), cta = (meta?.nav || []).filter((n) => n.group !== "메뉴");
      return (
        <div>
          <Sec title="상단 메뉴" right={<button className={btnDark} onClick={() => send({ cmd: "add", kind: "nav-link" })}>+ 메뉴 추가</button>}>{nav.map(navRow)}</Sec>
          <Sec title="상단 오른쪽 버튼">{cta.map(navRow)}</Sec>
          <Sec title="하단 링크">{(meta?.footer || []).map((n, i, a) => navRow({ ...n, group: "하단" }, i, a))}</Sec>
        </div>
      );
    }
    if (tab === "form") {
      const f = meta?.form || [];
      return (
        <div>
          <Sec title="무료 체험 신청서 질문" right={<span className="text-[11px] text-[#9AA9C3]">{f.length}개</span>}>
            {f.map((q, i) => (
              <div key={q.key} className="rounded-xl border border-[#E3E8F0] bg-white p-2.5 space-y-1.5">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10.5px] font-black text-[#9AA9C3] w-10 shrink-0">질문</span>
                  {q.labelKey ? <LazyInput value={q.label} onCommit={(v) => send({ cmd: "setText", key: q.labelKey, text: v })} /> : <span className="text-[12px]">{q.label}</span>}
                  <button className={cls(btn, "px-1.5")} disabled={i === 0} onClick={() => send({ cmd: "move", key: q.key, dir: "up" })}>▲</button>
                  <button className={cls(btn, "px-1.5")} disabled={i === f.length - 1} onClick={() => send({ cmd: "move", key: q.key, dir: "down" })}>▼</button>
                  <button className={cls(btn, "px-1.5 text-[#B42318]")} title={q.extra ? "삭제" : "숨기기(기본 질문은 저장 구조 때문에 숨기기만 됩니다)"} onClick={() => send({ cmd: "remove", key: q.key })}>×</button>
                </div>
                {q.type !== "select" ? (
                  <div className="flex items-center gap-1.5"><span className="text-[10.5px] font-black text-[#9AA9C3] w-10 shrink-0">안내</span><LazyInput value={q.placeholder} onCommit={(v) => send({ cmd: "setAttr", key: q.inputKey, name: "placeholder", value: v, label: "안내 글자" })} /></div>
                ) : (
                  <div><span className="text-[10.5px] font-black text-[#9AA9C3]">선택 항목(한 줄에 하나)</span><LazyInput textarea rows={4} value={(q.options || []).join("\n")} onCommit={(v) => send({ cmd: "setOptions", key: q.inputKey, options: v.split("\n") })} /></div>
                )}
                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-1.5 text-[12px] font-bold text-[#3A4A66]"><input type="checkbox" checked={q.required} onChange={(e) => send({ cmd: "setAttr", key: q.inputKey, name: "required", value: e.target.checked, label: "필수" })} />필수</label>
                  <button type="button" className="text-[11.5px] font-bold text-[#4B6CB7]" onClick={() => send({ cmd: "select", key: q.key, scroll: true })}>위치 보기</button>
                  {q.extra && <span className="text-[10.5px] font-black text-[#12A150]">추가한 질문 · 신청 내역에 함께 저장</span>}
                </div>
              </div>
            ))}
          </Sec>
          <Sec title="질문 추가">
            <div className="grid grid-cols-3 gap-1.5">
              <button className={btn} onClick={() => send({ cmd: "add", kind: "field-text" })}>+ 한 줄</button>
              <button className={btn} onClick={() => send({ cmd: "add", kind: "field-textarea" })}>+ 여러 줄</button>
              <button className={btn} onClick={() => send({ cmd: "add", kind: "field-select" })}>+ 선택</button>
            </div>
          </Sec>
          {meta?.submit && <Sec title="신청 버튼"><LazyInput value={meta.submit.text} onCommit={(v) => send({ cmd: "setText", key: meta.submit.key, text: v })} /></Sec>}
        </div>
      );
    }
    if (tab === "images") return (
      <Sec title="홈페이지 사진" right={<span className="text-[11px] text-[#9AA9C3]">{meta?.images?.length || 0}장</span>}>
        <div className="grid grid-cols-2 gap-2">
          {(meta?.images || []).map((im) => (
            <div key={im.key} className={cls("rounded-xl border overflow-hidden bg-white", im.hidden ? "opacity-50 border-dashed" : "border-[#E3E8F0]")}>
              <button type="button" onClick={() => send({ cmd: "select", key: im.key, scroll: true })} className="block w-full"><img src={/^https?:/.test(im.src) ? im.src : `${siteUrl.replace(/[?#].*$/, "").replace(/\/?$/, "/")}${im.src}`} alt="" className="w-full h-20 object-cover bg-[#F3F6FB]" /></button>
              <div className="p-1.5 flex gap-1">
                <label className={cls(btn, "flex-1 inline-flex items-center justify-center cursor-pointer px-1 text-[11px]")}>교체<input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) uploadTo(im.key, f); }} /></label>
                <button className={cls(btn, "px-1.5 text-[11px]")} onClick={() => send({ cmd: "hide", key: im.key, hidden: !im.hidden })}>{im.hidden ? "보이기" : "숨김"}</button>
              </div>
            </div>
          ))}
        </div>
      </Sec>
    );
    if (tab === "add") return (
      <div>
        <PageSwitch meta={meta} viewPage={viewPage} goPage={goPage} />
        <Sec title={info ? (info.top ? `고른 섹션(${info.label.split(" · ")[0]}) 안에 넣기` : `고른 요소(${info.label.split(" · ")[0]}) 뒤에 넣기`) : "먼저 홈페이지에서 넣을 위치를 누르세요"}>
          <div className="grid grid-cols-3 gap-1.5">{ADDS.map(([k, l]) => <button key={k} className={cls(btn, "px-1")} disabled={!info} onClick={() => send({ cmd: "add", kind: k, ref: info?.key })}>+ {l}</button>)}</div>
          <div className="text-[11px] text-[#9AA9C3]">섹션을 고르면 그 섹션 안 맨 끝에, 글 · 사진 같은 요소를 고르면 바로 뒤에 들어가요.</div>
        </Sec>
        <Sec title="섹션 넣기" right={<span className="text-[11px] text-[#9AA9C3]">{viewPage ? "이 페이지에" : "첫 페이지에"}</span>}>
          <div className="grid grid-cols-2 gap-1.5">{SECTION_ADDS.map(([k, l]) => <button key={k} className={cls(btn, "h-auto py-1.5 whitespace-normal text-left")} onClick={() => send({ cmd: "add", kind: k, ref: info?.key })}>+ {l}</button>)}</div>
        </Sec>
        <Sec title="숨긴 요소" right={<span className="text-[11px] text-[#9AA9C3]">{meta?.hidden?.length || 0}개</span>}>
          {(meta?.hidden || []).length === 0 && <div className="text-[12px] text-[#9AA9C3]">숨긴 요소가 없어요</div>}
          {(meta?.hidden || []).map((h) => (
            <div key={h.key} className="flex items-center gap-1.5 text-[12.5px]"><span className="flex-1 truncate">{h.label}</span><button className={btn} onClick={() => send({ cmd: "hide", key: h.key, hidden: false })}>다시 보이기</button></div>
          ))}
        </Sec>
      </div>
    );
    if (tab === "history") return (
      <div>
        <Sec title="게시 이력" right={<span className="text-[11px] text-[#9AA9C3]">최근 15개</span>}>
          {history.length === 0 && <div className="text-[12px] text-[#9AA9C3]">아직 게시한 적이 없습니다</div>}
          {history.map((h, i) => (
            <div key={h.at + "-" + i} className="flex items-center gap-2 rounded-xl border border-[#E3E8F0] bg-white px-2.5 py-2">
              <div className="flex-1 min-w-0"><div className="text-[12.5px] font-black text-[#0F1A30]">{fmtTime(h.at)}{i === 0 && <span className="ml-1.5 text-[10.5px] text-[#12A150]">지금 게시본</span>}</div><div className="text-[11px] text-[#7A879C] truncate">{h.note} · {h.by}</div></div>
              <button className={btn} onClick={() => restore(h)}>되돌리기</button>
            </div>
          ))}
        </Sec>
        <Sec title="백업 · 초기화">
          <div className="grid grid-cols-2 gap-1.5">
            <button className={btn} onClick={exportJson}>백업 파일 받기</button>
            <label className={cls(btn, "inline-flex items-center justify-center cursor-pointer")}>백업 불러오기<input type="file" accept="application/json,.json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) importJson(f); }} /></label>
            <button className={cls(btn, "col-span-2 text-[#B42318]")} onClick={resetAll}>처음 홈페이지로 초기화</button>
          </div>
        </Sec>
        <Sec title="홈페이지 주소">
          <LazyInput value={siteUrl} onCommit={(v) => { setSiteUrl(v || DEFAULT_URL); setReady(false); setFrameKey((x) => x + 1); }} />
          <div className="text-[11px] text-[#9AA9C3]">도메인을 새로 연결하면 여기 주소만 바꾸세요.</div>
        </Sec>
      </div>
    );
    return null;
  })();

  const statusText = { saved: "임시 저장됨", saving: "저장 중…", unsaved: "저장 대기", error: "저장 실패" }[saveState];
  return (
    <div className={cls("flex flex-col bg-[#EEF1F6]", full ? "fixed inset-0 z-[80] p-3" : "rounded-[18px] border border-[#E3E8F0] overflow-hidden")} style={full ? undefined : { height: "calc(100vh - 150px)", minHeight: 620 }}>
      {/* 상단 도구줄 */}
      <div className="flex items-center gap-2 flex-wrap px-3 py-2 bg-[#0F1A30] text-white rounded-t-[14px]">
        <div className="flex items-center gap-2 mr-1">
          <span className="text-[10px] font-extrabold tracking-[0.24em] text-[#8FB0F0]" style={{ fontFamily: MONO, fontVariantNumeric: "tabular-nums" }}>HOMEPAGE</span>
          <span className="text-[14px] font-black">홈페이지 편집</span>
        </div>
        <div className="flex rounded-lg bg-white/10 p-0.5">
          <button type="button" onClick={() => setPreview(false)} className={cls("h-7 px-2.5 rounded-md text-[12px] font-black", !preview ? "bg-white text-[#0F1A30]" : "text-white/70")}>편집</button>
          <button type="button" onClick={() => setPreview(true)} className={cls("h-7 px-2.5 rounded-md text-[12px] font-black", preview ? "bg-white text-[#0F1A30]" : "text-white/70")}>미리보기</button>
        </div>
        <div className="flex rounded-lg bg-white/10 p-0.5">
          {DEVICES.map(([k, l]) => <button key={k} type="button" onClick={() => setDevice(k)} className={cls("h-7 px-2.5 rounded-md text-[12px] font-black", device === k ? "bg-white text-[#0F1A30]" : "text-white/70")}>{l}</button>)}
        </div>
        <button type="button" onClick={undo} disabled={!undoRef.current.length} className="h-8 px-2.5 rounded-lg bg-white/10 text-[12px] font-black disabled:opacity-35" title="실행취소 (Ctrl+Z)">↶ 실행취소</button>
        <button type="button" onClick={redo} disabled={!redoRef.current.length} className="h-8 px-2.5 rounded-lg bg-white/10 text-[12px] font-black disabled:opacity-35" title="다시실행 (Ctrl+Y)">↷ 다시실행</button>
        <span className={cls("text-[11.5px] font-bold", saveState === "error" ? "text-[#FFB3B5]" : "text-white/55")}>{statusText}</span>
        <div className="flex-1" />
        {msg && <span className="text-[12px] font-bold text-[#CFE0FF] truncate max-w-[300px]">{msg}</span>}
        <span className={cls("text-[11.5px] font-black px-2 py-1 rounded-md", dirtyVsLive ? "bg-[#F5A524]/20 text-[#FFD48A]" : "bg-[#2BD17E]/15 text-[#7EF0B5]")}>{dirtyVsLive ? "게시 안 한 변경 있음" : "홈페이지와 같음"}</span>
        <a href={siteUrl} target="_blank" rel="noopener noreferrer" className="h-8 px-2.5 rounded-lg bg-white/10 text-[12px] font-black inline-flex items-center">홈페이지 열기 ↗</a>
        <button type="button" onClick={() => setFull((x) => !x)} className="h-8 px-2.5 rounded-lg bg-white/10 text-[12px] font-black">{full ? "창 작게" : "전체 화면"}</button>
        <button type="button" onClick={publish} disabled={busy || !state} className="h-8 px-3.5 rounded-lg bg-[#2D5BD8] text-white text-[12.5px] font-black disabled:opacity-40 hover:bg-[#3A66E0]">게시하기</button>
      </div>

      <div className="flex-1 min-h-0 flex">
        {/* 왼쪽 패널 */}
        <aside className="w-[360px] shrink-0 bg-white border-r border-[#E3E8F0] flex flex-col min-h-0">
          <div className="grid grid-cols-5 gap-1 p-2 border-b border-[#E8EDF4] bg-[#F7F9FC]">
            {tabs.map(([k, l]) => <button key={k} type="button" onClick={() => setTab(k)} className={cls("h-8 rounded-lg text-[12px] font-black", tab === k ? "bg-[#0F1A30] text-white" : "text-[#5B6B85] hover:bg-white")}>{l}</button>)}
          </div>
          <div className="flex-1 min-h-0 overflow-y-auto">{panel}</div>
        </aside>

        {/* 가운데: 홈페이지 */}
        <div ref={wrapRef} className="flex-1 min-w-0 overflow-hidden relative flex justify-center pt-3" style={{ background: "linear-gradient(rgba(27,43,75,.05) 1px, transparent 1px) 0 0/22px 22px, linear-gradient(90deg, rgba(27,43,75,.05) 1px, transparent 1px) 0 0/22px 22px, #E6EBF3" }}>
          {!ready && <div className="absolute inset-0 grid place-items-center text-[13px] text-[#5B6B85] font-bold pointer-events-none z-10">
            <div className="text-center bg-white/90 rounded-2xl px-6 py-5 shadow">홈페이지를 불러오는 중…<div className="text-[11.5px] text-[#9AA9C3] mt-1 font-semibold">계속 안 뜨면 [이력] 탭에서 홈페이지 주소를 확인하세요<br />{siteUrl}</div></div>
          </div>}
          <div style={{ width: devW, height: `calc((100% - 12px) / ${scale})`, transform: `scale(${scale})`, transformOrigin: "top center" }} className={cls("bg-white shadow-[0_20px_60px_rgba(15,26,48,.18)] shrink-0", device !== "pc" && "rounded-[18px] overflow-hidden ring-8 ring-[#0B1428]")}>
            <iframe key={frameKey} ref={iframeRef} title="홈페이지 편집" src={frameSrc} className="w-full h-full border-0 block" onLoad={() => setTimeout(() => setReady((r) => r), 0)} />
          </div>
        </div>
      </div>
    </div>
  );
}

function FindReplace({ onRun }) {
  const [a, setA] = React.useState(""); const [b, setB] = React.useState("");
  return (
    <div className="space-y-1.5">
      <input className={inp} value={a} onChange={(e) => setA(e.target.value)} placeholder="찾을 글자 (예: LogisWeb)" />
      <input className={inp} value={b} onChange={(e) => setB(e.target.value)} placeholder="바꿀 글자" />
      <button type="button" className={cls(btnDark, "w-full")} disabled={!a} onClick={() => onRun(a, b)}>모두 바꾸기</button>
    </div>
  );
}

// ── 🧩 2026-12-04 세부 편집 부품 ──
// 접었다 펴는 묶음(열어 둔 상태는 다음에 다른 요소를 골라도 그대로)
const foldMemory = {};
function Fold({ title, open, badge, children }) {
  const [o, setO] = React.useState(foldMemory[title] ?? !!open);
  return (
    <div className="border-b border-[#E8EDF4]">
      <button type="button" onClick={() => { foldMemory[title] = !o; setO(!o); }} className="w-full flex items-center gap-2 px-4 py-3 text-left hover:bg-[#F7F9FC]">
        <span className={cls("text-[10px] text-[#9AA9C3] transition-transform", o && "rotate-90")}>▶</span>
        <span className="flex-1 text-[12.5px] font-black text-[#0F1A30]">{title}</span>
        {badge && <span className="text-[10.5px] font-black px-1.5 py-0.5 rounded-md bg-[#EEF3FF] text-[#2D5BD8]">{badge}</span>}
      </button>
      {o && <div className="px-4 pb-3.5 space-y-2">{children}</div>}
    </div>
  );
}
// 숫자 + 단위(px · % · vw · vh · em · auto)
function SizeInput({ value, placeholder, onCommit, units = UNITS, compact }) {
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
function BoxSides({ label, hint, keys, sv, c, onCommit }) {
  const names = ["위", "오른쪽", "아래", "왼쪽"];
  const all = keys.map((k) => sv(k));
  const same = all.every((v) => v === all[0]) ? all[0] : "";
  const cell = (k, i) => (
    <div key={k} className="flex flex-col items-center gap-0.5">
      <span className="text-[10px] text-[#9AA9C3] font-bold">{names[i]}</span>
      <LazyInput type="number" value={num(sv(k))} placeholder={String(num(c[k]) === "" ? "" : num(c[k]))} onCommit={(v) => onCommit({ [k]: v === "" ? "" : `${v}px` }, label)} className={cls(inp, "w-[62px] text-center px-1")} />
    </div>
  );
  return (
    <div className="rounded-xl border border-[#E8EDF4] bg-[#FAFBFD] p-2">
      <div className="flex items-center justify-between mb-1"><span className="text-[12px] font-black text-[#3A4A66]">{label}</span><span className="text-[10.5px] text-[#9AA9C3]">{hint}</span></div>
      <div className="grid grid-cols-3 gap-1 items-center justify-items-center">
        <div />{cell(keys[0], 0)}<div />
        {cell(keys[3], 3)}
        <div className="flex flex-col items-center gap-0.5"><span className="text-[10px] text-[#2D5BD8] font-black">네 면</span>
          <LazyInput type="number" value={num(same)} placeholder="같이" onCommit={(v) => onCommit(Object.fromEntries(keys.map((k) => [k, v === "" ? "" : `${v}px`])), label)} className={cls(inp, "w-[62px] text-center px-1 border-[#B9C9EC]")} />
        </div>
        {cell(keys[1], 1)}
        <div />{cell(keys[2], 2)}<div />
      </div>
    </div>
  );
}
// 그라데이션 배경(두 색 + 방향)
function GradientInput({ value, onCommit }) {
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
// 지금 보는 페이지 바꾸기
function PageSwitch({ meta, viewPage, goPage }) {
  const pages = meta?.pages || [];
  if (!pages.length) return null;
  return (
    <div className="px-4 py-2.5 border-b border-[#E8EDF4] bg-[#F7F9FC] flex items-center gap-2">
      <span className="text-[11.5px] font-black text-[#5B6B85] shrink-0">보는 페이지</span>
      <select className={inp} value={viewPage} onChange={(e) => goPage(e.target.value)}>
        <option value="">첫 페이지(홈)</option>
        {pages.map((p) => <option key={p.slug} value={p.slug}>{p.title || p.slug}</option>)}
      </select>
    </div>
  );
}
// 구조 — 홈페이지의 모든 요소를 나무 모양으로(작아서 누르기 어려운 것도 이름으로 고르기)
function TreePanel({ tree, selKey, selPath, send, pageLabel }) {
  const [open, setOpen] = React.useState(() => new Set());
  const [q, setQ] = React.useState("");
  // 고른 요소까지 펼치기
  React.useEffect(() => {
    if (!selPath?.length) return;
    setOpen((o) => { const n = new Set(o); selPath.slice(0, -1).forEach((p) => n.add(p.key)); return n; });
  }, [selKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const selRef = React.useRef(null);
  React.useEffect(() => { selRef.current?.scrollIntoView({ block: "nearest" }); }, [selKey, tree]);
  if (!tree) return <div className="p-5 text-[12.5px] text-[#7A879C]">구조를 불러오는 중…</div>;
  const query = q.trim().toLowerCase();
  const rows = [];
  if (query) tree.forEach((n) => { if (n.l.toLowerCase().includes(query) || n.k === query) rows.push({ ...n, d: Math.min(n.d, 3), kids: false }); });
  else {
    let hideBelow = Infinity;
    tree.forEach((n, i) => {
      if (n.d > hideBelow) return;
      hideBelow = Infinity;
      const kids = tree[i + 1] && tree[i + 1].d > n.d;
      rows.push({ ...n, kids });
      if (kids && !open.has(n.k)) hideBelow = n.d;
    });
  }
  const toggle = (k) => setOpen((o) => { const n = new Set(o); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  return (
    <div>
      <div className="sticky top-0 z-10 bg-white px-3 pt-3 pb-2 border-b border-[#E8EDF4] space-y-1.5">
        <input className={inp} value={q} onChange={(e) => setQ(e.target.value)} placeholder="글자로 찾기 (예: 요금제, 무료 체험)" />
        <div className="flex items-center gap-1.5 text-[11px] text-[#9AA9C3]">
          <span className="flex-1">{pageLabel} · 요소 {tree.length}개</span>
          <button type="button" className="font-bold text-[#4B6CB7]" onClick={() => setOpen(new Set(tree.filter((n) => n.d === 0).map((n) => n.k)))}>섹션만 펼치기</button>
          <button type="button" className="font-bold text-[#4B6CB7]" onClick={() => setOpen(new Set())}>모두 접기</button>
        </div>
      </div>
      <div className="py-1">
        {rows.slice(0, 1500).map((n) => (
          <div key={n.k} ref={n.k === selKey ? selRef : null} className={cls("group flex items-center gap-1 pr-2 h-7 text-[12px]", n.k === selKey ? "bg-[#EEF3FF]" : "hover:bg-[#F7F9FC]", n.h && "opacity-50")} style={{ paddingLeft: 8 + n.d * 14 }}>
            <button type="button" onClick={() => n.kids && toggle(n.k)} className={cls("w-4 shrink-0 text-[9px] text-[#9AA9C3]", !n.kids && "invisible")}>{open.has(n.k) ? "▼" : "▶"}</button>
            <button type="button" onClick={() => send({ cmd: "select", key: n.k, scroll: true })} className={cls("flex-1 min-w-0 text-left truncate", n.d === 0 ? "font-black text-[#0F1A30]" : "font-semibold text-[#3A4A66]", n.k === selKey && "text-[#2D5BD8]")} title={n.l}>
              <span className="text-[#9AA9C3] font-bold mr-1">{n.l.split(" · ")[0]}</span>{n.l.split(" · ").slice(1).join(" · ")}
            </button>
            {n.ed && <span title="바꾼 요소" className="w-1.5 h-1.5 rounded-full bg-[#2D5BD8] shrink-0" />}
            <button type="button" title={n.h ? "다시 보이기" : "숨기기"} onClick={() => send({ cmd: "hide", key: n.k, hidden: !n.h })} className={cls("text-[11px] font-bold shrink-0", n.h ? "text-[#B42318]" : "text-[#C3CEE0] opacity-0 group-hover:opacity-100")}>{n.h ? "숨김" : "숨기기"}</button>
          </div>
        ))}
        {query && rows.length === 0 && <div className="p-4 text-[12px] text-[#9AA9C3]">찾는 글자가 없어요</div>}
      </div>
    </div>
  );
}
// 페이지 — 새 페이지 만들기 · 이름 · 설명 · 주소 · 메뉴에 넣기 · 삭제
function PagesPanel({ meta, send, siteBase, toast }) {
  const pages = meta?.pages || [];
  const view = meta?.viewPage || "";
  const [title, setTitle] = React.useState("");
  const [slug, setSlug] = React.useState("");
  const autoSlug = () => { let i = pages.length + 1; while (pages.some((p) => p.slug === `page${i}`)) i++; return `page${i}`; };
  const make = () => {
    const sl = (slug || autoSlug()).toLowerCase().replace(/[^a-z0-9-]/g, "");
    if (!sl) { toast("주소는 영문 · 숫자 · - 만 쓸 수 있어요"); return; }
    if (pages.some((p) => p.slug === sl)) { toast("이미 있는 주소예요"); return; }
    send({ cmd: "addPage", slug: sl, title: title || "새 페이지" }); setTitle(""); setSlug("");
  };
  const copy = (text) => { navigator.clipboard?.writeText(text).then(() => toast("주소를 복사했어요"), () => toast(text)); };
  const home = siteBase.replace(/\/$/, "/");
  return (
    <div>
      <Sec title="새 페이지 만들기">
        <Row label="페이지 이름"><input className={inp} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="예: 회사 소개, 요금 안내, 채용" /></Row>
        <Row label="주소(영문)"><input className={inp} value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))} placeholder={`예: about (비우면 ${autoSlug()})`} /></Row>
        <div className="text-[11px] text-[#9AA9C3] break-all">만들면 주소가 {home}?p={slug || autoSlug()} 이 돼요. 상단바 · 하단은 모든 페이지에 같이 나와요.</div>
        <button type="button" className={cls(btnDark, "w-full")} onClick={make}>+ 페이지 만들기</button>
      </Sec>
      <Sec title="페이지 목록" right={<span className="text-[11px] text-[#9AA9C3]">{pages.length + 1}개</span>}>
        <div className={cls("rounded-xl border p-2.5 flex items-center gap-1.5", view === "" ? "border-[#2D5BD8] bg-[#F5F8FF]" : "border-[#E3E8F0] bg-white")}>
          <div className="flex-1 min-w-0"><div className="text-[12.5px] font-black text-[#0F1A30]">첫 페이지(홈)</div><div className="text-[11px] text-[#9AA9C3] truncate">{home}</div></div>
          {view === "" ? <span className="text-[11px] font-black text-[#2D5BD8]">보는 중</span> : <button className={btn} onClick={() => send({ cmd: "viewPage", page: "" })}>열기</button>}
        </div>
        {pages.map((p) => (
          <div key={p.slug} className={cls("rounded-xl border p-2.5 space-y-1.5", view === p.slug ? "border-[#2D5BD8] bg-[#F5F8FF]" : "border-[#E3E8F0] bg-white")}>
            <div className="flex items-center gap-1.5">
              <div className="flex-1 min-w-0 text-[11px] text-[#9AA9C3] truncate">?p={p.slug}</div>
              {view === p.slug ? <span className="text-[11px] font-black text-[#2D5BD8]">보는 중</span> : <button className={btn} onClick={() => send({ cmd: "viewPage", page: p.slug })}>열기</button>}
            </div>
            <Row label="이름"><LazyInput value={p.title} onCommit={(v) => send({ cmd: "setPageInfo", slug: p.slug, info: { title: String(v || "").slice(0, 40) } })} /></Row>
            <Row label="검색 설명"><LazyInput value={p.description} placeholder="80자 이내" onCommit={(v) => send({ cmd: "setPageInfo", slug: p.slug, info: { description: String(v || "").slice(0, 80) } })} /></Row>
            <div className="grid grid-cols-3 gap-1">
              <button className={cls(btn, "px-1")} onClick={() => copy(`${home}?p=${p.slug}`)}>주소 복사</button>
              <button className={cls(btn, "px-1")} onClick={() => { send({ cmd: "add", kind: "nav-link", href: `?p=${p.slug}`, text: p.title || p.slug }); toast("상단 메뉴 맨 끝에 넣었어요 · [메뉴] 탭에서 순서를 바꿔요"); }}>메뉴에 넣기</button>
              <button className={cls(btn, "px-1 text-[#B42318]")} onClick={async () => { if (await kpConfirm(`'${p.title || p.slug}' 페이지를 지울까요? 이 페이지에만 새로 넣은 섹션도 같이 지워지고, 옮겨 온 원래 섹션은 첫 페이지로 돌아가요.`, { danger: true })) send({ cmd: "delPage", slug: p.slug }); }}>삭제</button>
            </div>
          </div>
        ))}
      </Sec>
      <div className="px-4 py-3 text-[11.5px] leading-relaxed text-[#7A879C] space-y-1">
        <div>· 페이지를 연 채로 [섹션]이나 [추가] 탭에서 섹션을 넣으면 그 페이지에 들어가요.</div>
        <div>· 첫 페이지의 섹션을 옮기려면 그 섹션을 고르고 <b>[이 섹션을 보일 페이지]</b>를 바꿔요. 복사도 돼요.</div>
        <div>· 버튼 · 메뉴 링크에 <b>?p=주소</b>를 넣으면 그 페이지로, <b>./</b>를 넣으면 첫 페이지로 가요.</div>
      </div>
    </div>
  );
}
