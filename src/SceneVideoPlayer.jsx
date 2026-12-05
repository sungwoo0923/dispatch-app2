// ======================= src/SceneVideoPlayer.jsx =======================
// 🎬 2026-12-05 장면 영상 재생기 — 고친 글 · 시간 · 자막 · 배경음악을 "실제 영상과 똑같이" 바로 보여 준다
//  · 화면: public/videos/scene/<id>/index.html(mp4 를 만든 바로 그 장면)을 iframe 으로 띄우고 칸 크기에 맞춰 줄인다
//  · 수정: 장면 안 bridge.js 의 __applyEdits(글 · 시간 · 자막) → __seek(t) 로 그 순간을 그린다
//  · 소리: sceneEdits.audioPlan 이 고른 소리들(음악 · 효과음 · 목소리)을 <audio> 로 같이 틀고, 재생기 시계에 맞춰 어긋나면 바로잡는다
//  · 관리자센터(SceneVideoFixer) · 안전교육 화면(SafetyEdu)이 같이 쓴다. 불러오기에 실패하면 onError → 원래 mp4 로
import React from "react";
import { sceneDir, audioPlan, fmtSec } from "./sceneEdits";

/**
 * props: meta · edits · plan(소리 목록 — 없으면 audioPlan(meta, edits)) · controls · autoPlay · onTime(t) · onPlaying(bool) · onError(e) · maxH(px)
 * ref : { play, pause, toggle, seek(t), time() }
 */
const SceneVideoPlayer = React.forwardRef(function SceneVideoPlayer({ meta, edits, plan, controls = true, autoPlay = false, onTime, onPlaying, onError, maxH = 560, className = "" }, ref) {
  const W = meta?.w || 1920, H = meta?.h || 1080, D = meta?.duration || 1;
  const wrapRef = React.useRef(null);
  const frameRef = React.useRef(null);
  const winRef = React.useRef(null);
  const busyRef = React.useRef(false);
  const pendRef = React.useRef(null);
  const clockRef = React.useRef({ playing: false, t0: 0, p0: 0 });
  const audiosRef = React.useRef([]);
  const cbRef = React.useRef({ onTime, onPlaying, onError }); cbRef.current = { onTime, onPlaying, onError };
  const [box, setBox] = React.useState({ w: 320, s: 0.2 });
  const [ready, setReady] = React.useState(false);
  const [playing, setPlaying] = React.useState(false);
  const [t, setT] = React.useState(0);
  const sounds = React.useMemo(() => plan || audioPlan(meta, edits), [plan, meta, edits]);

  // 칸 크기 — 가로 영상은 폭에 맞추고, 세로 영상(숏츠)은 maxH 높이에 맞춘다
  React.useEffect(() => {
    const el = wrapRef.current; if (!el) return undefined;
    const fit = () => { const cw = el.clientWidth || 320; const s = Math.min(cw / W, maxH / H); setBox({ w: Math.round(W * s), s }); };
    fit();
    if (typeof ResizeObserver === "undefined") { window.addEventListener("resize", fit); return () => window.removeEventListener("resize", fit); }
    const ro = new ResizeObserver(fit); ro.observe(el); return () => ro.disconnect();
  }, [W, H, maxH]);

  const now = React.useCallback(() => { const c = clockRef.current; return c.playing ? Math.min(D, c.t0 + (performance.now() - c.p0) / 1000) : c.t0; }, [D]);
  const draw = React.useCallback(async (time) => {
    const w = winRef.current; if (!w) return;
    if (busyRef.current) { pendRef.current = time; return; }
    busyRef.current = true;
    try { await w.__seek(time); } catch (e) { cbRef.current.onError?.(e); }
    busyRef.current = false;
    if (pendRef.current != null) { const p = pendRef.current; pendRef.current = null; draw(p); }
  }, []);

  // 그림판 준비
  const onLoad = async () => {
    try {
      const w = frameRef.current?.contentWindow;
      if (!w || typeof w.__applyEdits !== "function") throw new Error("영상 화면을 불러오지 못했어요");
      await w.__ready();
      winRef.current = w; setReady(true);
    } catch (e) { cbRef.current.onError?.(e); }
  };
  React.useEffect(() => { setReady(false); winRef.current = null; clockRef.current = { playing: false, t0: 0, p0: 0 }; setPlaying(false); setT(0); }, [meta?.id]);
  // 수정이 바뀌면 다시 입히고 지금 순간을 다시 그린다
  React.useEffect(() => {
    if (!ready) return;
    try { winRef.current.__applyEdits(edits || {}); } catch (e) { cbRef.current.onError?.(e); }
    const t0 = now(); draw(t0 > 0 ? t0 : Math.min(0.8, D / 4)); // 0초는 아직 아무것도 안 나온 화면이라, 멈춰 있을 땐 조금 뒤 모습을 보여 준다
  }, [ready, edits, draw, now, D]);

  // 소리 — 목록이 바뀌면 새로 만든다
  React.useEffect(() => {
    const list = sounds.map((s) => { const a = new Audio(); a.preload = "auto"; a.src = s.url; a.loop = !!s.loop; a.volume = Math.min(1, s.vol); return { s, a }; });
    audiosRef.current = list;
    if (clockRef.current.playing) list.forEach(({ a }) => { a.currentTime = 0; a.play().catch(() => {}); });
    return () => { list.forEach(({ a }) => { a.pause(); a.src = ""; }); };
  }, [sounds]);
  const syncAudio = React.useCallback((force) => {
    const time = now(); const play = clockRef.current.playing;
    for (const { s, a } of audiosRef.current) {
      const d = a.duration || 0;
      const want = s.loop && d ? time % d : time;
      const over = !s.loop && d && time >= d;
      if (!play || over) { if (!a.paused) a.pause(); if (force && !over) { try { a.currentTime = want; } catch { /* 아직 */ } } continue; }
      if (force || Math.abs(a.currentTime - want) > 0.25) { try { a.currentTime = want; } catch { /* 아직 */ } }
      if (a.paused) a.play().catch(() => {});
    }
  }, [now]);

  // 재생 중에는 매 프레임 그리고, 0.5초마다 소리를 맞춘다
  React.useEffect(() => {
    if (!playing) return undefined;
    let raf = 0, last = 0, lastSync = 0;
    const tick = () => {
      const time = now(); draw(time);
      const ms = performance.now();
      if (ms - last > 120) { last = ms; setT(time); cbRef.current.onTime?.(time); }
      if (ms - lastSync > 500) { lastSync = ms; syncAudio(false); }
      if (time >= D) { clockRef.current = { playing: false, t0: D, p0: 0 }; setPlaying(false); cbRef.current.onPlaying?.(false); syncAudio(true); return; }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, now, draw, syncAudio, D]);

  const play = React.useCallback(() => {
    if (!winRef.current) return;
    const from = clockRef.current.t0 >= D - 0.05 ? 0 : clockRef.current.t0;
    clockRef.current = { playing: true, t0: from, p0: performance.now() };
    setPlaying(true); cbRef.current.onPlaying?.(true); syncAudio(true);
  }, [D, syncAudio]);
  const pause = React.useCallback(() => {
    clockRef.current = { playing: false, t0: now(), p0: 0 };
    setPlaying(false); cbRef.current.onPlaying?.(false); syncAudio(true);
    const time = clockRef.current.t0; setT(time); cbRef.current.onTime?.(time); draw(time);
  }, [now, syncAudio, draw]);
  const seek = React.useCallback((time) => {
    const v = Math.max(0, Math.min(D, Number(time) || 0));
    clockRef.current = { ...clockRef.current, t0: v, p0: performance.now() };
    setT(v); cbRef.current.onTime?.(v); draw(v); syncAudio(true);
  }, [D, draw, syncAudio]);
  const api = React.useMemo(() => ({ play, pause, toggle: () => (clockRef.current.playing ? pause() : play()), seek, time: now }), [play, pause, seek, now]);
  React.useImperativeHandle(ref, () => api, [api]);
  React.useEffect(() => { if (ready && autoPlay) play(); }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!meta) return null;
  return (
    <div className={`min-w-0 ${className}`}>
      <div ref={wrapRef} className="w-full flex justify-center">
        <div className="relative overflow-hidden rounded-xl bg-[#070D1C]" style={{ width: box.w, height: Math.round(H * box.s) }} onClick={controls ? api.toggle : undefined}>
          <iframe ref={frameRef} key={meta.id} title={meta.title || "영상"} src={`${sceneDir(meta.id)}index.html`} onLoad={onLoad} tabIndex={-1}
            style={{ position: "absolute", left: 0, top: 0, width: W, height: H, border: 0, transform: `scale(${box.s})`, transformOrigin: "0 0", pointerEvents: "none" }} />
          {!ready && <div className="absolute inset-0 grid place-items-center text-[13px] font-bold text-white/60">영상을 불러오는 중이에요…</div>}
          {controls && ready && !playing && (
            <span className="absolute inset-0 grid place-items-center pointer-events-none"><span className="w-14 h-14 rounded-full bg-white/90 grid place-items-center shadow-lg"><svg width="24" height="24" viewBox="0 0 24 24"><path d="M8 5v14l11-7z" fill="#0F1A30" /></svg></span></span>
          )}
        </div>
      </div>
      {controls && (
        <div className="mt-2 flex items-center gap-3 text-white">
          <button type="button" onClick={api.toggle} disabled={!ready} className="h-9 w-12 rounded-xl bg-white text-[#0F1A30] text-[14px] font-black disabled:opacity-50">{playing ? "❚❚" : "▶"}</button>
          <input type="range" min={0} max={D} step={0.05} value={Math.min(t, D)} onChange={(e) => seek(Number(e.target.value))} className="flex-1 min-w-0 accent-[#3D7BFF]" aria-label="재생 위치" />
          <span className="text-[12.5px] font-bold tabular-nums whitespace-nowrap text-white/80">{fmtSec(t)} / {fmtSec(D)}</span>
        </div>
      )}
    </div>
  );
});
export default SceneVideoPlayer;

// 고친 내용이 있으면 실시간 재생기, 없거나 실패하면 원래 mp4(fallback) — 안전교육 화면 등
export async function loadSceneMeta(id) {
  const r = await fetch(`${sceneDir(id)}meta.json`, { cache: "no-cache" });
  if (!r.ok) throw new Error("영상 정보를 못 불러왔어요");
  return r.json();
}
