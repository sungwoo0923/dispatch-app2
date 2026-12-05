// ======================= src/SceneVideoFixer.jsx =======================
// 🎬 2026-12-05 관리자센터 › 홍보 › 홍보 영상 › [영상 고치기] — 유튜브 · 홍보 숏츠 · 안전교육 영상을 화면에서 바로 고친다
//  (사용자 요청: "지금까지 만든 모든 영상, 자막 하나하나 · 배경음까지 관리자센터에서 수정 가능해야 해")
//  · 왼쪽: 영상 목록(public/videos/scene/index.json) · 가운데: 실시간 재생기(SceneVideoPlayer — 고친 그대로 보인다)
//  · [글 · 자막] 화면 글 · 자막 글 고치기, 등장 · 사라지는 시각, 끄기 / [배경음악 · 소리] 곡 바꾸기 · 음악 없음 · 크기
//  · [영상 파일] 원래 영상 내려받기 · 고친 내용으로 mp4 만들기(GitHub 자동 작업 "고친 영상 만들기"가 만들어 Storage 에 올린다)
//  · 저장: Firestore siteConfig/sceneEdits { [id]: { items, audio } } — 고칠 때마다 1.2초 뒤 자동(최고관리자만)
//    만들기 요청: siteConfig/videoRenders { [id]: { status, at, by, url, error } }
//  · 교육 영상 1~14편은 [교육 영상 고치기](VideoFixer)에서 고친다(배경음악도 거기서)
import React from "react";
import { doc, onSnapshot, setDoc, updateDoc, deleteField, FieldPath, collection, query, orderBy, addDoc, serverTimestamp } from "firebase/firestore";
import { ref as sref, uploadBytes, getDownloadURL } from "firebase/storage";
import { auth, db, storage } from "./firebase";
import { G, NUM, GOLD_BTN, AdmPanel } from "./adminCenter/admUi";
import { kpConfirm } from "./kpDialog";
import { BGM_LIBRARY } from "./promo/promoKit";
import SceneVideoPlayer from "./SceneVideoPlayer";
import { SCENE_BASE, sceneDir, GROUPS, EMPTY_EDITS, audioOf, audioChanged, suggestVol, soundParts, setItem, editCount, editRows, rowActive, cleanEdits, fmtSec } from "./sceneEdits";

const inputCls = "w-full rounded-lg px-2.5 py-1.5 text-[13px] font-bold focus:outline-none";
const inputSty = { background: "rgba(255,255,255,.04)", border: `1px solid ${G.line}`, color: G.ink };
const ghost = { border: `1px solid ${G.line}`, color: G.sub };
function Btn({ gold, small, children, className = "", ...p }) {
  return <button type="button" {...p} className={`${small ? "h-7 px-2.5 text-[11.5px]" : "h-9 px-3.5 text-[12.5px]"} rounded-xl font-black whitespace-nowrap disabled:opacity-50 ${className}`} style={gold ? GOLD_BTN : ghost}>{children}</button>;
}
function Vol({ label, value, onChange, hint }) {
  return <label className="block mb-3">
    <div className="flex items-center justify-between text-[12.5px] font-black mb-1" style={{ color: G.sub }}><span>{label}</span><span style={{ ...NUM, color: G.gold }}>{Math.round(value * 100)}%</span></div>
    <input type="range" min={0} max={1} step={0.05} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[#D7BC82]" />
    {hint && <div className="text-[11px] mt-0.5" style={{ color: G.dim }}>{hint}</div>}
  </label>;
}
const secIn = (v) => (v == null || v === "" ? null : Number(v));

// ───── 글 · 자막 한 줄 ─────
function Row({ r, on, sel, onSel, onSeek, onChange, onReset }) {
  const [txt, setTxt] = React.useState(r.text);
  React.useEffect(() => setTxt(r.text), [r.text]);
  const multi = r.text.includes("\n") || r.text.length > 26;
  return (
    <div className="rounded-xl p-2.5 transition" onClick={onSel}
      style={{ border: `1px solid ${sel ? G.gold : on ? "rgba(143,176,240,.45)" : G.line2}`, background: r.changed ? "rgba(215,188,130,.07)" : on ? "rgba(143,176,240,.06)" : "transparent", opacity: r.off ? 0.55 : 1 }}>
      <div className="flex items-center gap-2 mb-1.5">
        <span className="text-[10.5px] font-black px-1.5 py-0.5 rounded" style={{ background: r.kind === "cap" ? "rgba(143,176,240,.18)" : "rgba(215,188,130,.16)", color: r.kind === "cap" ? G.iceHi : G.gold }}>{r.kind === "cap" ? "자막" : "화면 글"}</span>
        <button type="button" onClick={(e) => { e.stopPropagation(); onSeek(r.t0 + 0.4); }} className="text-[11.5px] font-black" style={{ ...NUM, color: G.ice }}>▶ {fmtSec(r.t0)}</button>
        {r.changed && <span className="text-[10.5px] font-black" style={{ color: G.gold }}>고침</span>}
        <span className="ml-auto flex gap-1">
          <Btn small onClick={(e) => { e.stopPropagation(); onChange({ off: !r.off }); }}>{r.off ? "다시 켜기" : "끄기"}</Btn>
          {r.changed && <Btn small onClick={(e) => { e.stopPropagation(); onReset(); }}>원래대로</Btn>}
        </span>
      </div>
      {multi
        ? <textarea rows={Math.min(5, txt.split("\n").length + 1)} value={txt} onChange={(e) => setTxt(e.target.value)} onBlur={() => txt !== r.text && onChange({ text: txt })} className={inputCls} style={inputSty} />
        : <input value={txt} onChange={(e) => setTxt(e.target.value)} onBlur={() => txt !== r.text && onChange({ text: txt })} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} className={inputCls} style={inputSty} />}
      {r.text !== r.orig && <div className="text-[11px] mt-1 truncate" style={{ color: G.dim }}>원래: {r.orig.replace(/\n/g, " / ")}</div>}
      {sel && r.timeKey && (
        <div className="grid grid-cols-2 gap-2 mt-2">
          <label className="text-[11.5px] font-bold" style={{ color: G.sub }}>나타나는 시각(초)
            <input type="number" step={0.1} min={0} defaultValue={r.t0} key={`a${r.t0}`} onBlur={(e) => onChange({ t0: secIn(e.target.value) }, true)} className={inputCls} style={{ ...inputSty, ...NUM }} /></label>
          <label className="text-[11.5px] font-bold" style={{ color: G.sub }}>사라지는 시각(초)
            <input type="number" step={0.1} min={0} defaultValue={r.t1 ?? ""} key={`b${r.t1}`} placeholder="끝까지" onBlur={(e) => onChange({ t1: secIn(e.target.value) }, true)} className={inputCls} style={{ ...inputSty, ...NUM }} /></label>
          {r.kind === "text" && <div className="col-span-2 text-[11px]" style={{ color: G.dim }}>이 글이 들어 있는 묶음(같이 나타나는 글들)의 시각이 함께 바뀌어요. 원래: {fmtSec(r.o0)} ~ {r.o1 == null ? "끝" : fmtSec(r.o1)}</div>}
        </div>
      )}
    </div>
  );
}

// ───── 배경음악 · 소리 ─────
let preview = null;
//  교육 영상 고치기(VideoFixer)도 같이 쓴다 — parts: 이 영상이 따로 가진 소리, suggest: 새 곡 기본 크기
export function SoundPanel({ parts, suggest = 0.85, ed, change, say }) {
  const A = audioOf(ed);
  const [mine, setMine] = React.useState([]); const [playing, setPlaying] = React.useState(""); const [up, setUp] = React.useState("");
  React.useEffect(() => onSnapshot(query(collection(db, "mktMusic"), orderBy("at", "desc")), (s) => setMine(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => {}), []);
  React.useEffect(() => () => { preview?.pause(); }, []);
  const setA = (patch) => change((e) => ({ ...e, audio: { ...audioOf(e), ...patch } }));
  const listen = (u) => { if (playing === u) { preview?.pause(); setPlaying(""); return; } preview?.pause(); preview = new Audio(u); preview.volume = 0.8; preview.play().catch(() => {}); preview.onended = () => setPlaying(""); setPlaying(u); };
  const use = (u, name) => { setA({ music: u, name, musicVol: A.music === "original" || A.music === "none" ? suggest : A.musicVol }); say(`배경음악을 [${name}]으로 바꿨어요.`); };
  const addMine = async (f) => {
    if (!f) return; if (!/^audio\//.test(f.type)) { say("mp3 · wav 같은 소리 파일만 올릴 수 있어요."); return; }
    setUp("올리는 중…");
    try {
      const r = sref(storage, `marketing/music/library/${Date.now()}-${f.name.replace(/[^\w.가-힣-]/g, "_")}`);
      await uploadBytes(r, f, { contentType: f.type, cacheControl: "public,max-age=31536000" }); const url = await getDownloadURL(r);
      await addDoc(collection(db, "mktMusic"), { name: f.name.replace(/\.[^.]+$/, ""), url, use: "직접 올린 곡", at: serverTimestamp() });
      use(url, f.name.replace(/\.[^.]+$/, ""));
    } catch (e) { say(e?.message || String(e)); } finally { setUp(""); }
  };
  const tracks = [...BGM_LIBRARY.map((t) => ({ url: t.url, name: t.name, use: t.use })), ...mine.map((t) => ({ url: t.url, name: t.name, use: t.use || "직접 올린 곡" }))];
  const pick = (k, label, sub) => (
    <button type="button" onClick={() => setA(k === "original" ? { music: "original", name: "", musicVol: 1 } : { music: "none", name: "" })} className="text-left px-3 py-2 rounded-xl"
      style={A.music === k ? { ...GOLD_BTN } : { border: `1px solid ${G.line}`, color: G.ink }}>
      <span className="block text-[13px] font-black">{label}</span><span className="block text-[11px] font-bold" style={{ opacity: 0.7 }}>{sub}</span>
    </button>);
  return <div>
    <div className="text-[12.5px] font-black mb-2" style={{ color: G.sub }}>배경음악</div>
    <div className="grid grid-cols-2 gap-1.5 mb-2">
      {pick("original", "원래 음악", parts.origMix ? "효과음까지 원래 그대로" : "처음 만든 그대로")}
      {pick("none", "음악 없음", parts.voice ? "목소리만" : parts.sfx ? "효과음만" : "소리 없이")}
    </div>
    <div className="rounded-xl p-2 mb-3" style={{ border: `1px solid ${G.line2}` }}>
      <div className="text-[11.5px] font-black mb-1.5" style={{ color: G.dim }}>다른 곡으로 바꾸기 · ▶ 로 미리 듣고 [쓰기]</div>
      <div className="grid gap-1.5 max-h-[260px] overflow-y-auto">
        {tracks.map((t) => { const on = A.music === t.url; return (
          <div key={t.url} className="flex items-center gap-2 px-2 py-1.5 rounded-lg" style={{ border: `1px solid ${on ? G.gold : G.line2}` }}>
            <button type="button" onClick={() => listen(t.url)} className="w-7 h-7 rounded-full shrink-0 text-[11px] font-black" style={ghost}>{playing === t.url ? "■" : "▶"}</button>
            <div className="min-w-0 flex-1"><div className="text-[12.5px] font-black truncate" style={{ color: G.ink }}>{t.name}</div><div className="text-[11px] truncate" style={{ color: G.dim }}>{t.use}</div></div>
            {on ? <span className="text-[11.5px] font-black" style={{ color: G.gold }}>사용 중</span> : <Btn small onClick={() => use(t.url, t.name)}>쓰기</Btn>}
          </div>); })}
      </div>
      <label className="mt-2 inline-flex h-8 px-3 text-[12px] rounded-xl font-black items-center cursor-pointer" style={ghost}>{up || "＋ 내 음악 올리기(mp3 · wav)"}<input type="file" accept="audio/*" className="hidden" onChange={(e) => addMine(e.target.files?.[0])} /></label>
    </div>
    {A.music !== "none" && <Vol label={A.music === "original" && parts.origMix ? "원래 소리 크기(음악 + 효과음)" : "배경음악 크기"} value={A.musicVol} onChange={(v) => setA({ musicVol: v })}
      hint={A.music !== "original" ? `지금 곡: ${A.name || "직접 고른 곡"} · 영상보다 짧으면 처음부터 다시 이어서 나와요` : ""} />}
    {parts.sfx && !(A.music === "original" && parts.origMix) && <Vol label="효과음 크기(전화벨 · 알림 · 딸깍)" value={A.sfxVol} onChange={(v) => setA({ sfxVol: v })} />}
    {parts.voice && <Vol label="목소리 크기" value={A.voiceVol} onChange={(v) => setA({ voiceVol: v })} />}
    {audioChanged(ed) && <Btn small onClick={() => setA({ music: "original", name: "", musicVol: 1, sfxVol: 1, voiceVol: 1 })}>소리 모두 원래대로</Btn>}
  </div>;
}

// ───── 영상 파일 ─────
export function FilePanel({ meta, ed, render, say }) {
  const n = editCount(ed);
  const ask = async () => {
    if (!n) { say("고친 내용이 없어요. 원래 영상을 내려받으면 돼요."); return; }
    if (!(await kpConfirm("지금 고친 내용으로 영상 파일(mp4)을 새로 만들까요?\n자동 작업이 1시간 안에 만들어 여기에 내려받기 단추를 띄워요.", { okText: "만들기 요청" }))) return;
    try { await setDoc(doc(db, "siteConfig", "videoRenders"), { [meta.id]: { status: "queued", at: Date.now(), by: auth.currentUser?.email || "", kind: /^ep\d\d$/.test(meta.id) ? "edu" : "scene" } }, { merge: true }); say("요청했어요. 만들어지면 여기서 내려받을 수 있어요."); }
    catch (e) { say(e?.code === "permission-denied" ? "최고관리자만 요청할 수 있어요" : e?.message || String(e)); }
  };
  const st = render?.status;
  return <div className="space-y-3">
    <div>
      <div className="text-[12.5px] font-black mb-1.5" style={{ color: G.sub }}>원래 영상</div>
      <a href={meta.mp4} download className="inline-flex h-9 px-3.5 rounded-xl text-[12.5px] font-black items-center" style={ghost}>원래 mp4 내려받기</a>
    </div>
    <div>
      <div className="text-[12.5px] font-black mb-1.5" style={{ color: G.sub }}>고친 영상 · 고친 곳 {n}개</div>
      <Btn gold onClick={ask} disabled={st === "queued" || st === "running"}>{st === "queued" ? "만들기 기다리는 중…" : st === "running" ? "만드는 중…" : "고친 내용으로 mp4 만들기"}</Btn>
      {st === "done" && render.url && <div className="mt-2 text-[12px]" style={{ color: G.ok }}>✓ {new Date(render.doneAt || render.at).toLocaleString("ko-KR")} 완성 · <a href={render.url} target="_blank" rel="noreferrer" className="underline font-black">고친 영상 내려받기</a>{render.stale ? <span style={{ color: G.warn }}> (그 뒤에 또 고쳤어요 — 다시 만들면 반영돼요)</span> : null}</div>}
      {st === "error" && <div className="mt-2 text-[12px]" style={{ color: G.bad }}>만들지 못했어요: {render.error || "알 수 없는 오류"} — 다시 요청해 주세요</div>}
      <div className="text-[11.5px] mt-2 leading-relaxed" style={{ color: G.dim }}>
        {/^ep\d\d$/.test(meta.id) ? "도움말 센터 영상은 저장하는 즉시 고친 그대로 나와요. 유튜브에 올리거나 업체에 보낼 파일이 필요할 때만 mp4 로 만들면 돼요."
          : meta.group === "safety" ? "안전교육 화면(직원 · 기사앱)은 mp4 를 만들면 그 영상으로 바뀌어요. 고친 뒤에는 꼭 [고친 내용으로 mp4 만들기]를 눌러 주세요. 다 원래대로 돌리면 원래 영상으로 돌아가요."
          : "유튜브에 올리거나 업체에 보낼 파일이 필요할 때 mp4 로 만들면 돼요."}
        {meta.group === "promo" && " 홍보 숏츠는 [영상 편집실]에서 장면을 새로 짜서 만들 수도 있어요."}
      </div>
    </div>
  </div>;
}

export default function SceneVideoFixer() {
  const [list, setList] = React.useState(null); const [listErr, setListErr] = React.useState("");
  const [id, setId] = React.useState(() => { try { return localStorage.getItem("kpSceneFixId") || ""; } catch { return ""; } });
  const [meta, setMeta] = React.useState(null); const [metaErr, setMetaErr] = React.useState("");
  const [remote, setRemote] = React.useState(null); const [remoteErr, setRemoteErr] = React.useState("");
  const [renders, setRenders] = React.useState({});
  const [ed, setEd] = React.useState(EMPTY_EDITS());
  const [status, setStatus] = React.useState("idle"); const [saveErr, setSaveErr] = React.useState("");
  const [tab, setTab] = React.useState("text");
  const [t, setT] = React.useState(0); const [sel, setSel] = React.useState(null);
  const [q, setQ] = React.useState(""); const [onlyNow, setOnlyNow] = React.useState(false); const [hideShort, setHideShort] = React.useState(true);
  const [msg, setMsg] = React.useState("");
  const player = React.useRef(null);
  const dirty = React.useRef(false); const loaded = React.useRef("");
  const say = (m) => { setMsg(m); setTimeout(() => setMsg((x) => (x === m ? "" : x)), 4000); };

  React.useEffect(() => { fetch(`${SCENE_BASE}/index.json`, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : Promise.reject(new Error("영상 목록을 못 불러왔어요")))).then(setList).catch((e) => setListErr(e.message)); }, []);
  React.useEffect(() => { if (list && list.length && !list.some((v) => v.id === id)) setId(list[0].id); }, [list, id]);
  React.useEffect(() => { try { if (id) localStorage.setItem("kpSceneFixId", id); } catch { /* 무시 */ } }, [id]);
  React.useEffect(() => onSnapshot(doc(db, "siteConfig", "sceneEdits"), (s) => { setRemote(s.exists() ? s.data() : {}); setRemoteErr(""); }, (e) => { setRemote({}); setRemoteErr(e?.code === "permission-denied" ? "최고관리자만 볼 수 있어요" : e?.message || "불러오지 못했어요"); }), []);
  React.useEffect(() => onSnapshot(doc(db, "siteConfig", "videoRenders"), (s) => setRenders(s.exists() ? s.data() : {}), () => {}), []);
  React.useEffect(() => {
    if (!id) return undefined; let dead = false; setMeta(null); setMetaErr(""); setSel(null); setT(0);
    fetch(`${sceneDir(id)}meta.json`, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : Promise.reject(new Error("영상 정보를 못 불러왔어요")))).then((m) => { if (!dead) setMeta(m); }).catch((e) => { if (!dead) setMetaErr(e.message); });
    return () => { dead = true; };
  }, [id]);
  React.useEffect(() => {
    if (!remote || !meta || loaded.current === meta.id) return;
    loaded.current = meta.id; dirty.current = false;
    const r = remote[meta.id]; setEd(r ? { items: r.items || {}, audio: r.audio || null } : EMPTY_EDITS());
    setStatus(r && editCount(r) ? "saved" : "idle");
  }, [remote, meta]);

  // 저장(고칠 때마다 1.2초 뒤)
  const save = React.useCallback(async (m, e) => {
    const ref = doc(db, "siteConfig", "sceneEdits");
    const payload = { ...cleanEdits(m, e), updatedAt: Date.now(), updatedBy: auth.currentUser?.email || "" };
    setStatus("saving");
    try {
      try { await updateDoc(ref, { [m.id]: payload }); } catch (err) { if (err?.code === "not-found") await setDoc(ref, { [m.id]: payload }, { merge: true }); else throw err; }
      // 다 원래대로 돌렸으면 안전교육 화면도 원래 영상으로(고친 mp4 주소를 지운다)
      if (!editCount(payload)) await updateDoc(ref, new FieldPath("_mp4", m.id), deleteField()).catch(() => {});
      dirty.current = false; setStatus("saved"); setSaveErr("");
    } catch (err) { setStatus("error"); setSaveErr(err?.code === "permission-denied" ? "최고관리자만 저장할 수 있어요" : err?.message || String(err)); }
  }, []);
  React.useEffect(() => {
    if (!dirty.current || !meta) return undefined;
    const h = setTimeout(() => save(meta, ed), 1200);
    return () => clearTimeout(h);
  }, [ed, meta, save]);
  const change = (fn) => { dirty.current = true; setStatus("dirty"); setEd((e) => fn(e)); };

  const rows = React.useMemo(() => editRows(meta, ed), [meta, ed]);
  const shown = rows.filter((r) => (!q || r.text.includes(q) || r.orig.includes(q)) && (!onlyNow || rowActive(r, t)) && (!hideShort || r.kind === "cap" || r.changed || r.orig.replace(/[\s*]/g, "").length > 2));
  const editRow = (r, patch, isTime) => change((e) => {
    if (isTime) {
      const key = r.timeKey; const o = { t0: r.o0, t1: r.o1 };
      return setItem(e, key, patch, o);
    }
    return setItem(e, r.key, patch, { text: r.orig });
  });
  const resetRow = (r) => change((e) => { let x = setItem(e, r.key, { text: null, off: null, t0: null, t1: null }); if (r.timeKey && r.timeKey !== r.key) x = setItem(x, r.timeKey, { t0: null, t1: null }); return x; });
  const resetAll = async () => { if (!(await kpConfirm("이 영상에서 고친 내용을 모두 원래대로 돌릴까요?", { okText: "모두 원래대로" }))) return; change(() => EMPTY_EDITS()); };
  const counts = (v) => editCount(remote?.[v.id]);
  const render = renders?.[id]; const renderView = render && render.status === "done" && (remote?.[id]?.updatedAt || 0) > (render.doneAt || 0) ? { ...render, stale: true } : render;

  if (listErr) return <AdmPanel code="VIDEO" title="영상 고치기"><div className="text-[13px]" style={{ color: G.bad }}>{listErr}</div></AdmPanel>;
  if (!list) return <div className="py-16 text-center text-[13px]" style={{ color: G.dim }}>영상 목록을 불러오는 중…</div>;
  return (
    <div className="grid gap-3 lg:grid-cols-[230px_minmax(0,1fr)_380px] min-w-0">
      <AdmPanel code="LIST" title="영상" bodyClass="p-2">
        {GROUPS.map(([g, gl]) => { const vs = list.filter((v) => v.group === g); if (!vs.length) return null; return (
          <div key={g} className="mb-2">
            <div className="px-1.5 pb-1 text-[11.5px] font-black" style={{ color: G.dim }}>{gl}</div>
            <div className="grid gap-1">{vs.map((v) => { const on = v.id === id; const c = counts(v); return (
              <button key={v.id} type="button" onClick={() => setId(v.id)} className="flex items-center gap-2 p-1.5 rounded-xl text-left" style={{ border: `1px solid ${on ? G.gold : "transparent"}`, background: on ? "rgba(215,188,130,.08)" : "transparent" }}>
                <img src={v.thumb} alt="" className="w-12 h-12 rounded-lg object-cover shrink-0 bg-black" loading="lazy" />
                <span className="min-w-0 flex-1"><span className="block text-[12.5px] font-black leading-tight" style={{ color: G.ink }}>{v.title}</span>
                  <span className="block text-[11px]" style={{ ...NUM, color: G.dim }}>{fmtSec(v.duration)} · {v.h > v.w ? "세로" : "가로"}{c ? <b style={{ color: G.gold }}> · 고침 {c}</b> : ""}</span></span>
              </button>); })}</div>
          </div>); })}
        <div className="px-1.5 pt-1 text-[11px] leading-relaxed" style={{ color: G.dim }}>교육 영상 1~14편은 위의 [교육 영상 고치기]에서 고쳐요(배경음악 포함).</div>
      </AdmPanel>

      <div className="min-w-0 space-y-3">
        <AdmPanel code="PREVIEW" title={meta?.title || "영상"} bodyClass="p-2.5 sm:p-3"
          right={<span className="text-[11.5px] font-black" style={{ color: status === "error" ? G.bad : status === "saved" ? G.ok : G.dim }}>{status === "saving" ? "저장 중…" : status === "dirty" ? "고치는 중…" : status === "saved" ? "저장됨" : status === "error" ? "저장 실패" : remoteErr || ""}</span>}>
          {metaErr && <div className="text-[13px]" style={{ color: G.bad }}>{metaErr}</div>}
          {meta && <SceneVideoPlayer ref={player} meta={meta} edits={ed} onTime={setT} maxH={560} />}
          {saveErr && <div className="mt-2 text-[12px]" style={{ color: G.bad }}>{saveErr}</div>}
          {msg && <div className="mt-2 text-[12px] font-bold" style={{ color: G.gold }}>{msg}</div>}
        </AdmPanel>
        <div className="text-[11.5px] leading-relaxed px-1" style={{ color: G.dim }}>
          글을 고치면 바로 화면에 반영되고 1.2초 뒤 저장돼요. <b style={{ color: G.sub }}>**글자**</b> 처럼 별표 두 개로 감싸면 원래 강조 모양(노란 밑줄 · 굵게)으로 나와요. 줄을 바꾸려면 Enter(긴 글 칸).
        </div>
      </div>

      <AdmPanel code="EDIT" title="고치기" bodyClass="p-2.5" right={editCount(ed) ? <Btn small onClick={resetAll}>모두 원래대로</Btn> : null}>
        <div className="flex gap-1.5 mb-2.5">
          {[["text", `글 · 자막 ${rows.length}`], ["sound", "배경음악 · 소리"], ["file", "영상 파일"]].map(([k, l]) => (
            <button key={k} type="button" onClick={() => setTab(k)} className="h-8 px-3 rounded-xl text-[12px] font-black whitespace-nowrap" style={tab === k ? GOLD_BTN : ghost}>{l}</button>))}
        </div>
        {meta && tab === "text" && <>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="글 찾기(예: 짬뽕)" className={inputCls + " mb-1.5"} style={inputSty} />
          <div className="flex flex-wrap gap-3 mb-2 text-[11.5px] font-bold" style={{ color: G.sub }}>
            <label className="inline-flex items-center gap-1"><input type="checkbox" checked={onlyNow} onChange={(e) => setOnlyNow(e.target.checked)} />지금 화면 글만</label>
            <label className="inline-flex items-center gap-1"><input type="checkbox" checked={hideShort} onChange={(e) => setHideShort(e.target.checked)} />한두 글자(표 칸 · 아이콘) 숨기기</label>
          </div>
          <div className="grid gap-1.5 max-h-[70vh] overflow-y-auto pr-0.5">
            {shown.map((r) => <Row key={r.key} r={r} on={rowActive(r, t)} sel={sel === r.key} onSel={() => setSel(r.key)} onSeek={(x) => player.current?.seek(x)}
              onChange={(p, isTime) => editRow(r, p, isTime)} onReset={() => resetRow(r)} />)}
            {!shown.length && <div className="py-6 text-center text-[12.5px]" style={{ color: G.dim }}>맞는 글이 없어요</div>}
          </div>
        </>}
        {meta && tab === "sound" && <SoundPanel parts={soundParts(meta)} suggest={suggestVol(meta)} ed={ed} change={change} say={say} />}
        {meta && tab === "file" && <FilePanel meta={meta} ed={ed} render={renderView} say={say} />}
      </AdmPanel>
    </div>
  );
}
