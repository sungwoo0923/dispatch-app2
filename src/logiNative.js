// ======================= src/logiNative.js =======================
// 🎙 2026-12-03 AI비서 로지 — 직원용 앱 "LogisWeb 로지"(android-staff) 안에서 휴대폰 기능 쓰기
//  앱 안 웹 화면(WebView)은 웹 음성 인식 · 말하기가 없다 → 휴대폰 기능(LogiVoicePlugin.java)으로 대신한다.
//  · NativeRecognition : 웹 음성 인식(SpeechRecognition)과 같은 모양 — LogiVoice.jsx의 귀(createEar)가 그대로 쓴다
//    휴대폰 인식은 조용하면 한 번씩 끝난다 → 귀가 끊긴 걸 보고 바로 다시 열어 이어 받아 적는다(받아 적은 글은 그대로)
//  · nativeSpeak / nativeHush : 휴대폰 TTS로 읽기 · 멈추기
//  · "로지야"는 앱이 꺼져 있거나 화면이 꺼져 있어도 휴대폰(LogiWakeService)이 기다렸다가 → wake 이벤트로 알려 준다
//  일반 브라우저 · 기사앱에서는 logiPlugin()이 null → 아무것도 안 바뀐다.

let cached;
export function logiPlugin() {
  if (cached !== undefined) return cached;
  cached = null;
  try {
    const Cap = typeof window !== "undefined" ? window.Capacitor : null;
    if (Cap?.isNativePlatform?.() && Cap.isPluginAvailable?.("LogiVoice")) cached = Cap.registerPlugin ? Cap.registerPlugin("LogiVoice") : Cap.Plugins?.LogiVoice || null;
  } catch { cached = null; }
  return cached;
}
export const isLogiApp = () => !!logiPlugin();

const listenOn = (p, ev, fn) => { try { return Promise.resolve(p.addListener(ev, fn)); } catch { return Promise.resolve(null); } };
const drop = (hs) => hs.forEach((h) => Promise.resolve(h).then((x) => x?.remove?.()).catch(() => {}));

// 웹 음성 인식 흉내 — start() 한 번 = 한 번 듣기(끝나면 onend)
export class NativeRecognition {
  constructor() {
    this.lang = "ko-KR"; this.continuous = true; this.interimResults = true; this.maxAlternatives = 3;
    this.onresult = null; this.onerror = null; this.onend = null;
    this.hs = []; this.done = false;
  }
  emit(texts, isFinal) {
    const res = texts.map((t) => ({ transcript: t, confidence: 0.9 }));
    res.isFinal = isFinal;
    this.onresult?.({ resultIndex: 0, results: [res] });
  }
  finish(error) {
    if (this.done) return;
    this.done = true;
    drop(this.hs); this.hs = [];
    if (error) this.onerror?.({ error });
    this.onend?.();
  }
  start() {
    const p = logiPlugin();
    if (!p) { setTimeout(() => this.finish("not-allowed"), 0); return; }
    this.hs = [
      listenOn(p, "speechPartial", (e) => { if (!this.done && e?.text) this.emit([e.text], false); }),
      listenOn(p, "speechFinal", (e) => { const t = (e?.texts || []).filter(Boolean); if (!this.done && t.length) this.emit(t.slice(0, this.maxAlternatives || 1), true); }),
      listenOn(p, "speechEnd", (e) => this.finish(e?.error === "not-allowed" ? "not-allowed" : "")),
    ];
    Promise.all(this.hs).then(() => p.startListening()).catch((err) => this.finish(err?.code === "not-allowed" ? "not-allowed" : "aborted"));
  }
  stop() { this.abort(); }
  abort() {
    const p = logiPlugin();
    try { p?.stopListening(); } catch { /* 무시 */ }
    this.finish("");
  }
}

export async function nativeSpeak(text) {
  const p = logiPlugin();
  if (!p || !text) return;
  try { await p.speak({ text }); } catch { /* 무시 */ }
}
export function nativeHush() { try { logiPlugin()?.stopSpeaking(); } catch { /* 무시 */ } }

// "로지야" 기다리기 켜기 · 끄기 → 실패하면 이유(마이크 권한 등)
export async function nativeSetWake(on) {
  const p = logiPlugin();
  if (!p) return "";
  try { await p.setWake({ on: !!on }); return ""; } catch (e) { return e?.code === "not-allowed" ? "not-allowed" : (e?.message || "error"); }
}
export const nativePauseWake = () => { try { logiPlugin()?.pauseWake(); } catch { /* 무시 */ } };
export const nativeResumeWake = () => { try { logiPlugin()?.resumeWake(); } catch { /* 무시 */ } };
export async function nativeInfo() { try { return (await logiPlugin()?.info()) || null; } catch { return null; } }
export const nativeOpenOverlay = () => { try { logiPlugin()?.openOverlaySettings(); } catch { /* 무시 */ } };
export const nativeOpenBattery = () => { try { logiPlugin()?.openBatterySettings(); } catch { /* 무시 */ } };
export function onNativeWake(fn) {
  const p = logiPlugin();
  if (!p) return () => {};
  const h = listenOn(p, "wake", () => fn());
  return () => drop([h]);
}

// ── 로지가 듣는 · 말하는 동안 화면 안 꺼지게(2026-12-04 사용자 요청) ──
//  앱: 휴대폰 화면 켜 두기(keepAwake) · 브라우저: 화면 켜짐 유지(Wake Lock — 크롬 · 삼성 인터넷)
let lockSentinel = null;
let wantAwake = false;
async function webLock(on) {
  try {
    if (!on) { const s = lockSentinel; lockSentinel = null; await s?.release?.(); return; }
    if (lockSentinel || typeof navigator === "undefined" || !navigator.wakeLock || document.visibilityState !== "visible") return;
    lockSentinel = await navigator.wakeLock.request("screen");
    lockSentinel.addEventListener?.("release", () => { lockSentinel = null; });
  } catch { lockSentinel = null; }
}
export async function keepScreenOn(on) {
  wantAwake = !!on;
  const p = logiPlugin();
  if (p) { try { await p.keepAwake({ on: wantAwake }); return; } catch { /* 예전 앱 — 아래 웹 방식 */ } }
  await webLock(wantAwake);
}
if (typeof document !== "undefined") {
  // 화면이 다시 보이면(잠깐 다른 앱 갔다 옴) 다시 잡는다 — 브라우저는 숨으면 저절로 풀린다
  document.addEventListener("visibilitychange", () => { if (wantAwake && document.visibilityState === "visible" && !logiPlugin()) webLock(true); });
}
