// ======================= src/LogiVoice.jsx =======================
// 🎙 2026-12-03 AI비서 로지 — "로지야" 부르면 빅스비처럼 아래에서 올라오는 음성 비서 화면(모바일)
//  · 호출 켜짐(AI비서 창 [로지야 호출] 스위치)이면 화면이 켜져 있는 동안 "로지야"를 기다린다(이 휴대폰에만 저장)
//  · "로지야" → "네" 하고 듣기 시작. 말이 잠깐 멈춰도 끊지 않고 계속 받아 적는다(기기가 스스로 끊어도 이어 붙임)
//    → [보내기](위 화살표 버튼)를 누르거나, 🎙 2026-12-04 말이 끝난 것 같으면(…해줘 · 얼마야 · 배차해) 로지가 알아서 보낸다
//      "…에서 · …하고"처럼 이어질 말이면 더 기다린다(src/logiVoice.js sendDelay). 물음 · 감탄은 끝에 ? · ! 를 붙여 보낸다
//  · 아무 말이 없으면: 부르고 10초 → 닫기 / 대답 뒤 8초 → "더 궁금하신 거 있으세요?" → 8초 더 → 닫기
//  · 듣는 · 생각하는 · 말하는 동안은 화면이 꺼지지 않는다
//  · "로지야 내일 미배차 몇 건이야"처럼 이어 말하면 호출어 뒤 내용부터 받아 적는다
//  · 대답은 화면에 보여 주고 소리로 읽는다. 읽는 중 [말 끊기] · 다 읽으면 다시 듣기
//  · 확인 카드(기사 배정 · 수정 · 등록 · 일정)가 뜨면 "네 · 배차해"로 적용, "아니 · 취소"로 취소(삭제는 화면에서 눌러야 함)
//  · "닫아 · 그만 · 고마워"라고 하거나 [닫기]를 누르면 닫히고 다시 "로지야"를 기다린다
//  · 순수 함수(호출어 · 짧은 대답 · 읽을 글)는 src/logiVoice.js
//  · 직원용 앱 "LogisWeb 로지"(android-staff) 안에서는 휴대폰 음성 인식 · TTS를 쓰고(src/logiNative.js),
//    "로지야"는 휴대폰이 기다린다(화면이 꺼져 있거나 다른 앱을 쓰는 중에도) → wake 이벤트로 이 화면을 띄운다
import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X, ArrowUp, Delete, Square, MessageSquare } from "lucide-react";
import { findWake, yesNoOf, spokenOf, tidySpeech, punctuate, sendDelay, mergeSpeech, fixSpacing, dropLastWord, readAutoSend, writeAutoSend } from "./logiVoice";
import { logiPlugin, NativeRecognition, nativeSpeak, nativeHush, nativeSetWake, nativePauseWake, nativeResumeWake, onNativeWake, keepScreenOn } from "./logiNative";

// 로지 표시 — AI비서 버튼(✦)과 같은 남색 바탕 + 반짝임 그림(프로그램 아이콘 모양 그대로)
export function LogiMark({ size = 34, spin = false, live = false }) {
  const r = Math.round(size * 0.34);
  return (
    <span className={spin ? "logi-spin" : ""} aria-hidden="true" style={{ position: "relative", width: size, height: size, borderRadius: r, flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", color: "#fff", background: "linear-gradient(145deg,#0B1428,#1B2B4B 55%,#2D4C82)", boxShadow: "inset 0 0 0 1px rgba(255,255,255,0.08)" }}>
      <svg width={Math.round(size * 0.56)} height={Math.round(size * 0.56)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3l1.8 4.6L18 9.4l-4.2 1.8L12 16l-1.8-4.8L6 9.4l4.2-1.8z" /><path d="M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" /></svg>
      {live && <span className="logi-dot" style={{ position: "absolute", right: -2, top: -2, width: Math.max(8, size * 0.26), height: Math.max(8, size * 0.26), borderRadius: 99, background: "#12B76A", border: "2px solid #fff" }} />}
    </span>
  );
}

const NATIVE = () => !!logiPlugin(); // 직원용 앱(LogisWeb 로지) 안
const SRC = () => (typeof window === "undefined" ? null : NATIVE() ? NativeRecognition : (window.SpeechRecognition || window.webkitSpeechRecognition));
const hush = () => { if (NATIVE()) { nativeHush(); return; } try { window.speechSynthesis?.cancel(); } catch { /* 무시 */ } };
const CLOSE_RE = /^(닫아|닫아 줘|닫아줘|닫기|종료|그만|그만해|끝|끝내|꺼|꺼 줘|고마워|고마워요|감사합니다|수고했어|됐어 고마워|이제 됐어)[.!~ ]*$/;
// 아무 말이 없을 때(받아 적은 말이 있으면 절대 안 닫음)
const QUIET_FIRST_MS = 10000; // 부르고 나서 아무 말 없으면 닫기
const QUIET_AFTER_MS = 8000;  // 대답한 뒤 → "더 궁금하신 거 있으세요?" → 한 번 더 기다렸다 닫기
const QUIET_CARD_MS = 12000;  // 확인 카드("배차할까요?") 대답 기다리기
const NO_MORE_RE = /^(없어|없어요|없습니다|없다|없음|아니|아니요|아뇨|괜찮아|괜찮아요|됐어|됐어요|그만|그만해|끝|이제 없어)[.!~ ]*$/;
const PENDING_KINDS = new Set(["update", "bulk", "schedule", "create", "delete", "driver"]);

const pickVoice = () => {
  try {
    const ko = (window.speechSynthesis?.getVoices?.() || []).filter((v) => /^ko/i.test(v.lang));
    return ko.find((v) => /google|natural|neural|premium|enhanced/i.test(v.name)) || ko[0] || null;
  } catch { return null; }
};

// ── 귀: 켜 두면 계속 받아 적는다(조용해서 기기가 끊어도 다시 연결 · 받아 적은 글은 그대로) ──
function createEar({ onText, onDenied }) {
  const SR = SRC();
  let rec = null, want = false, committed = "", interim = "", quick = 0, startedAt = 0;
  const open = () => {
    if (!want || !SR) return;
    const r = new SR();
    r.lang = "ko-KR"; r.continuous = true; r.interimResults = true; r.maxAlternatives = 3;
    r.onresult = (e) => {
      let it = ""; const finals = [];
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i];
        const alts = Array.from({ length: res.length || 1 }, (_, k) => res[k]?.transcript || "").filter(Boolean);
        if (res.isFinal) { committed = mergeSpeech(committed, alts[0] || ""); finals.push(alts); } else it += alts[0] || "";
      }
      interim = it;
      onText({ committed, interim, finals });
    };
    r.onerror = (e) => { if (e?.error === "not-allowed" || e?.error === "service-not-allowed") { want = false; onDenied?.(); } };
    r.onend = () => {
      if (rec !== r) return;
      if (interim) { committed = mergeSpeech(committed, interim); interim = ""; onText({ committed, interim, finals: [] }); }
      rec = null;
      if (!want) return;
      // 바로바로 끊기면(권한 · 다른 앱이 마이크 사용) 점점 천천히 다시 시도
      quick = Date.now() - startedAt < 1500 ? quick + 1 : 0;
      setTimeout(open, quick > 4 ? Math.min(8000, 1000 * quick) : 200);
    };
    rec = r; startedAt = Date.now();
    try { r.start(); } catch { /* 이미 듣는 중 */ }
  };
  return {
    start() { if (want && rec) return; want = true; quick = 0; open(); },
    stop() { want = false; const r = rec; rec = null; if (r) { try { r.onresult = null; r.onend = null; r.onerror = null; r.abort(); } catch { /* 무시 */ } } if (interim) { committed = mergeSpeech(committed, interim); interim = ""; } },
    clear() { committed = ""; interim = ""; },
    // 지우기(⌫) 뒤 — 받아 적은 글을 바꾸고, 듣던 조각이 다시 붙지 않게 듣기를 새로 시작한다
    set(t) {
      committed = String(t || ""); interim = "";
      const r = rec;
      if (r && want) { rec = null; try { r.onresult = null; r.onend = null; r.onerror = null; r.abort(); } catch { /* 무시 */ } setTimeout(open, 150); }
    },
    text() { return mergeSpeech(committed, interim); },
    on() { return want; },
  };
}

function speakOut(text) {
  if (NATIVE()) return nativeSpeak(text);
  return new Promise((resolve) => {
    const ss = typeof window !== "undefined" ? window.speechSynthesis : null;
    if (!ss || !text) { resolve(); return; }
    try {
      ss.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "ko-KR"; u.rate = 1.08; u.pitch = 1.02;
      const v = pickVoice(); if (v) u.voice = v;
      let done = false;
      const fin = () => { if (!done) { done = true; resolve(); } };
      u.onend = fin; u.onerror = fin;
      setTimeout(fin, Math.min(30000, 1200 + text.length * 150)); // 어떤 기기는 onend가 안 온다
      ss.speak(u);
    } catch { resolve(); }
  });
}

/**
 * props
 *  wakeOn       — "로지야" 기다리기(이 휴대폰 설정)
 *  summon       — 숫자가 바뀌면 바로 듣기 시작(AI비서 창의 마이크 버튼)
 *  ask(text)    — AI비서 로지에게 보내기 → { msgs: [이번에 나온 대답 메시지] }
 *  messages     — AI비서 대화(카드 상태를 그대로 보여 주려고)
 *  renderMsg(m) — AI비서 창과 같은 모양으로 그리기
 *  confirm(id, yes) — 확인 카드 적용/취소 → 읽어 줄 한 줄
 *  onOpenChat() — [대화창에서 보기]
 *  onDenied()   — 마이크 권한 없음
 */
export default function LogiVoice({ wakeOn, summon = 0, ask, messages = [], renderMsg, confirm, onOpenChat, onDenied, names = [] }) {
  const [phase, setPhase] = useState("off"); // off(기다림) | listen | think | speak
  const [heard, setHeard] = useState("");
  const [turns, setTurns] = useState([]); // [{ q, ids, note }]
  const [toast, setToast] = useState("");
  const phaseRef = useRef("off");
  const heardTextRef = useRef("");
  const heardNow = () => heardTextRef.current;
  const earRef = useRef(null);
  const propsRef = useRef({});
  const idleRef = useRef(0);
  const turnsRef = useRef([]);
  const sheetRef = useRef(null);
  const heardRef = useRef(null);
  const aliveRef = useRef(true); // 화면이 사라진 뒤(오더 등록 화면으로 이동 등) 마이크가 다시 켜지지 않게
  const greetRef = useRef(false); // "로지야"만 부르고 멈추면 "네" 하고 대답하기(이어 말하면 안 함)
  const holdRef = useRef(0);
  const quietRef = useRef(0); // 말 없을 때 한 번 물어봤는지(0 아직 · 1 물어봄)
  const [autoPct, setAutoPct] = useState(0); // 알아서 보내기까지 남은 정도(보내기 버튼 둘레)
  // 🎙 2026-12-04 기본은 Claude처럼 [보내기]를 눌러야 보낸다 · 켜면 말이 끝난 것 같을 때 알아서 보낸다
  const [autoSend, setAutoSend] = useState(() => readAutoSend());
  const autoRef = useRef(autoSend); autoRef.current = autoSend;
  const namesRef = useRef(names); namesRef.current = names;
  const tidy = (t) => fixSpacing(t, namesRef.current);
  propsRef.current = { wakeOn, ask, messages, confirm, onDenied };
  heardTextRef.current = heard;
  const setP = (p) => { phaseRef.current = p; setPhase(p); };
  const supported = !!SRC();

  // 🎙 2026-12-04 마지막 대답에 뜬 확인 카드 전부(여러 기사를 한 번에 넣을 때 "네" 한 번으로 다 적용)
  const pendingCards = () => {
    for (let i = turnsRef.current.length - 1; i >= 0; i--) {
      const ids = new Set(turnsRef.current[i].ids || []);
      const list = propsRef.current.messages.filter((m) => ids.has(m.id) && PENDING_KINDS.has(m.kind) && m.kind !== "delete" && (!m.status || m.status === "pending") && !m.busy);
      if (list.length) return list;
    }
    return [];
  };
  const pendingCard = () => {
    const ids = new Set(turnsRef.current.flatMap((t) => t.ids || []));
    const list = propsRef.current.messages.filter((m) => ids.has(m.id) && PENDING_KINDS.has(m.kind) && (!m.status || m.status === "pending") && !m.busy);
    return list[list.length - 1] || null;
  };

  // 받아 적은 글 처리
  const onText = ({ committed, interim, finals }) => {
    const ph = phaseRef.current;
    if (ph === "off") {
      // 호출어 기다리는 중 — 대체 후보까지 본다
      const cands = [interim, ...finals.flat()].filter(Boolean);
      for (const c of cands) {
        const w = findWake(c);
        if (!w.hit) continue;
        wake(w.rest);
        return;
      }
      if (finals.length) earRef.current?.clear(); // 호출어가 아닌 말은 버린다
      return;
    }
    if (ph !== "listen") return;
    idleRef.current = Date.now();
    const all = mergeSpeech(committed, interim);
    if (all) setAutoPct(0);
    const w = findWake(all);
    const shown = tidy(w.hit ? w.rest : all);
    setHeard(shown);
    if (shown) greetRef.current = false;
    else if (greetRef.current && finals.length && !interim) { greetRef.current = false; earRef.current?.clear(); say("네"); return; }
    // 확인 카드 대답 · 닫기는 말이 끝나면(최종 결과) 바로 처리 — 보내기 안 눌러도 된다
    if (finals.length && !interim) {
      const t = shown.trim();
      const card = pendingCard();
      const yn = card ? yesNoOf(t) : "";
      if (card && yn) { earRef.current?.clear(); setHeard(""); answerCard(card, yn === "yes"); return; }
      if (CLOSE_RE.test(t) || (quietRef.current && NO_MORE_RE.test(t))) { earRef.current?.clear(); setHeard(""); close("네, 필요하시면 또 불러 주세요."); return; }
      if (quietRef.current && !card && yesNoOf(t) === "yes") { earRef.current?.clear(); setHeard(""); quietRef.current = 0; say("네, 말씀하세요."); }
    }
  };

  const ear = () => {
    if (!earRef.current) earRef.current = createEar({ onText: (x) => onText(x), onDenied: () => { setP("off"); propsRef.current.onDenied?.(); } });
    return earRef.current;
  };

  const listen = () => { if (!aliveRef.current) return; if (NATIVE()) nativePauseWake(); setP("listen"); idleRef.current = Date.now(); ear().start(); };
  const say = async (text, then = "listen") => {
    if (!text) { if (then === "listen") listen(); return; }
    ear().stop(); setP("speak");
    await speakOut(text);
    if (phaseRef.current !== "speak") return; // 말 끊기 · 닫기
    if (then === "listen") { ear().clear(); setHeard(""); listen(); } else rest();
  };
  const rest = () => { // 다시 "로지야" 기다리기
    ear().stop(); ear().clear(); setHeard(""); setP("off");
    if (NATIVE()) { if (propsRef.current.wakeOn) nativeResumeWake(); return; } // 앱에서는 휴대폰이 "로지야"를 기다린다
    if (aliveRef.current && propsRef.current.wakeOn && document.visibilityState === "visible") ear().start();
  };

  // 깨우기 — 마이크는 끊지 않는다(이어 말하는 중이면 그대로 받아 적기). "로지야"만 하고 멈추면 onText가 "네"라고 대답
  function wake(after = "", { greet = true } = {}) {
    try { navigator.vibrate?.(30); } catch { /* 무시 */ }
    hush();
    turnsRef.current = []; setTurns([]);
    quietRef.current = 0;
    greetRef.current = greet && !after;
    setHeard(after);
    listen();
  }
  const close = (bye = "") => {
    hush();
    if (bye) { ear().stop(); setP("speak"); speakOut(bye).then(() => { if (phaseRef.current === "speak") rest(); }); return; }
    rest();
  };

  async function answerCard(card, yes) {
    const t = { q: yes ? "네" : "아니요", ids: [], note: "" };
    turnsRef.current = [...turnsRef.current, t]; setTurns(turnsRef.current);
    ear().stop(); setP("think");
    let line = "";
    const all = card.kind === "delete" ? [card] : pendingCards();
    const list = all.length > 1 ? all : [card];
    if (list.length > 1) {
      let ok = 0; const bad = [];
      for (const c of list) {
        try { const l = await propsRef.current.confirm(c.id, yes); if (/못했|않았|없어요|권한/.test(l || "")) bad.push(l); else ok++; } catch (e) { bad.push(e?.message || "실패"); }
      }
      line = yes ? `${ok}건 적용했어요.${bad.length ? ` ${bad.length}건은 못 했어요. 화면에서 확인해 주세요.` : " 다른 건 말씀해 주세요."}` : `${list.length}건 모두 취소했어요.`;
    } else {
      try { line = await propsRef.current.confirm(card.id, yes); } catch (e) { line = `처리하지 못했어요. ${e?.message || ""}`; }
    }
    say(line || (yes ? "적용했어요." : "취소했어요."));
  }

  const send = async () => {
    const raw = tidy(tidySpeech(ear().text() || heardNow()));
    if (!raw) return;
    const text = punctuate(raw); // 말투대로 ? · ! (억양 대신 끝말로 알아챈다)
    ear().stop(); ear().clear(); setHeard(""); setAutoPct(0);
    if (CLOSE_RE.test(raw) || (quietRef.current && NO_MORE_RE.test(raw))) { close("네, 필요하시면 또 불러 주세요."); return; }
    quietRef.current = 0;
    const card = pendingCard();
    const yn = card ? yesNoOf(text) : "";
    if (card && yn) { answerCard(card, yn === "yes"); return; }
    const t = { q: text, ids: [], note: "" };
    turnsRef.current = [...turnsRef.current, t]; setTurns(turnsRef.current);
    setP("think");
    try {
      const out = await propsRef.current.ask(text);
      const msgs = out?.msgs || [];
      t.ids = msgs.map((m) => m.id);
      turnsRef.current = [...turnsRef.current]; setTurns(turnsRef.current);
      if (phaseRef.current !== "think") return; // 기다리는 동안 닫음
      // 읽어 줄 말 — 대답 글 + 확인 카드 안내
      const textOut = msgs.filter((m) => (!m.kind || m.kind === "text") && m.content).map((m) => m.content).join("\n");
      let line = spokenOf(textOut);
      const pc = msgs.find((m) => PENDING_KINDS.has(m.kind));
      const pcs = msgs.filter((m) => PENDING_KINDS.has(m.kind) && m.kind !== "delete");
      if (pcs.length > 1) {
        const allAssign = pcs.every((m) => m.kind === "update" && m.data?.kind === "assign");
        if (!/(까요|할래요|될까요)\?/.test(line)) line = `${line} ${pcs.length}건 모두 ${allAssign ? "배차할까요?" : "적용할까요?"}`.trim();
      } else if (pc) {
        const tail = pc.kind === "delete" ? "삭제는 화면에서 직접 눌러 주세요." : pc.kind === "driver" ? (pc.data?.assign ? "기사관리에 등록하고 배차할까요?" : "기사관리에 등록할까요?") : pc.kind === "create" ? "등록할까요? 네라고 하시면 등록 화면에 넣어 드려요." : pc.data?.kind === "assign" ? "배차할까요?" : "적용할까요?";
        if (!/(까요|할래요|될까요)\?/.test(line)) line = `${line} ${tail}`.trim(); else if (pc.kind === "delete") line = `${line} ${tail}`;
      } else if (msgs.some((m) => m.kind === "picker")) line = `${line} 화면에서 오더를 골라 주세요.`.trim();
      say(line || "화면을 확인해 주세요.");
    } catch (e) {
      say(`지금은 대답하지 못했어요. ${e?.message || ""}`.trim());
    }
  };

  // 켜기 · 끄기 · 화면 숨김
  useEffect(() => {
    if (!supported) return undefined;
    const native = NATIVE();
    if (native) {
      // 앱: 휴대폰 서비스가 "로지야"를 기다린다(화면이 꺼져 있어도) — 켜기 · 끄기만 알려 준다
      nativeSetWake(wakeOn).then((err) => { if (err === "not-allowed") propsRef.current.onDenied?.(); });
    } else {
      if (wakeOn && phaseRef.current === "off" && document.visibilityState === "visible") ear().start();
      if (!wakeOn && phaseRef.current === "off") ear().stop();
    }
    const onVis = () => {
      if (document.visibilityState !== "visible") { hush(); ear().stop(); if (phaseRef.current !== "think") { setP("off"); setHeard(""); if (native && propsRef.current.wakeOn) nativeResumeWake(); } return; }
      if (phaseRef.current === "off" && propsRef.current.wakeOn && !native) ear().start();
      if (phaseRef.current === "listen") ear().start();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [wakeOn, supported]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { aliveRef.current = true; return () => { aliveRef.current = false; earRef.current?.stop(); if (NATIVE()) nativeResumeWake(); }; }, []);
  // 앱: 휴대폰이 "로지야"를 들었다 → 바로 "네" 하고 듣기(호출어는 이미 휴대폰이 들었다)
  useEffect(() => onNativeWake(() => {
    if (!aliveRef.current || phaseRef.current === "think") return;
    ear().stop(); ear().clear(); wake("", { greet: false }); say("네");
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
  // 🎙 버튼으로 부르기
  const lastSummon = useRef(summon);
  useEffect(() => { if (summon !== lastSummon.current) { lastSummon.current = summon; if (supported) { ear().clear(); wake("", { greet: false }); } else setToast("이 브라우저는 음성 인식을 지원하지 않아요. 크롬이나 삼성 인터넷에서 열어 주세요."); } }, [summon]); // eslint-disable-line react-hooks/exhaustive-deps
  // 🎙 2026-12-04 말이 끝난 것 같으면 알아서 보내기 · 아무 말이 없으면 물어보고 닫기
  useEffect(() => {
    if (phase !== "listen") { setAutoPct(0); return undefined; }
    const t = setInterval(() => {
      if (phaseRef.current !== "listen") return;
      const quiet = Date.now() - idleRef.current;
      const said = ear().text();
      if (said) {
        const w = findWake(said);
        const shown = w.hit ? w.rest : said;
        if (!shown) return;
        if (!autoRef.current) return; // 기본: 말을 다 할 때까지 계속 듣는다(보내기를 눌러야 보냄)
        const wait = sendDelay(shown);
        if (quiet >= wait) { send(); return; }
        setAutoPct(quiet > 450 ? Math.min(1, quiet / wait) : 0);
        return;
      }
      const card = pendingCard();
      if (card) {
        if (quiet < QUIET_CARD_MS) return;
        if (!quietRef.current) { quietRef.current = 1; say(card.kind === "delete" ? "삭제는 화면에서 직접 눌러 주세요. 다른 건 없으세요?" : "적용할까요? 네 또는 아니요로 말씀해 주세요."); return; }
        close("네, 그대로 둘게요. 필요하시면 또 불러 주세요.");
        return;
      }
      if (!turnsRef.current.length) { if (quiet >= QUIET_FIRST_MS) close(); return; }
      if (quiet < QUIET_AFTER_MS) return;
      if (!quietRef.current) { quietRef.current = 1; say("더 궁금하신 거 있으세요?"); return; }
      close("네, 필요하시면 또 불러 주세요.");
    }, 200);
    return () => clearInterval(t);
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps
  // 듣는 · 생각하는 · 말하는 동안 화면 켜 두기
  useEffect(() => { keepScreenOn(phase !== "off"); }, [phase]);
  useEffect(() => () => { keepScreenOn(false); }, []);
  useEffect(() => { const el = sheetRef.current; if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" }); }, [turns, messages, phase]);
  useEffect(() => { const el = heardRef.current; if (el) el.scrollTop = el.scrollHeight; }, [heard]);
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(""), 4000); return () => clearTimeout(t); }, [toast]);

  // ⌫ 한 낱말씩 지우기(꾹 누르면 계속) · 모두 지우기
  const eraseOne = () => { const t = dropLastWord(ear().text() || heardTextRef.current); ear().set(t); setHeard(tidy(t)); idleRef.current = Date.now(); setAutoPct(0); };
  const clearAll = () => { ear().set(""); setHeard(""); idleRef.current = Date.now(); setAutoPct(0); };
  const holdErase = {
    onPointerDown: (e) => { e.preventDefault(); eraseOne(); clearInterval(holdRef.current); holdRef.current = setTimeout(() => { holdRef.current = setInterval(eraseOne, 160); }, 450); },
    onPointerUp: () => { clearTimeout(holdRef.current); clearInterval(holdRef.current); },
    onPointerLeave: () => { clearTimeout(holdRef.current); clearInterval(holdRef.current); },
    onPointerCancel: () => { clearTimeout(holdRef.current); clearInterval(holdRef.current); },
  };

  if (phase === "off") return toast ? createPortal(<div style={toastStyle}>{toast}</div>, document.body) : null;

  const byId = new Map(messages.map((m) => [m.id, m]));
  const status = phase === "think" ? "생각하는 중…" : phase === "speak" ? "말하는 중…" : heard ? "" : "듣는 중…";
  const card = pendingCard();
  return createPortal(
    <div data-ro-allow data-testid="logi-voice" style={{ position: "fixed", inset: 0, zIndex: 2147482500, display: "flex", flexDirection: "column", justifyContent: "flex-end", pointerEvents: "none" }}>
      <style>{CSS}</style>
      <div style={{ position: "absolute", inset: 0, background: "linear-gradient(180deg, rgba(11,20,40,0) 30%, rgba(11,20,40,0.38))" }} /* 배경을 잘못 눌러도 닫히지 않게(✕ · "닫아"로만 닫힘) */ />
      <div style={{ position: "relative", padding: "0 12px calc(14px + env(safe-area-inset-bottom, 0px))", display: "flex", flexDirection: "column", gap: 10, pointerEvents: "none" }}>
        {turns.length > 0 && (
          <div ref={sheetRef} className="logi-in" style={{ pointerEvents: "auto", maxHeight: "58vh", overflowY: "auto", overscrollBehavior: "contain", background: "rgba(255,255,255,0.97)", borderRadius: 24, padding: "12px 12px 10px", boxShadow: "0 18px 44px rgba(15,26,48,0.28)", display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ fontSize: 11, fontWeight: 900, letterSpacing: "0.18em", color: "#7A89A3" }}>AI비서 로지</span>
              <span style={{ flex: 1 }} />
              <button type="button" onClick={() => { close(); onOpenChat?.(); }} style={{ ...miniBtn, gap: 5 }}><MessageSquare size={13} strokeWidth={2.2} />대화창에서 보기</button>
              <button type="button" aria-label="닫기" onClick={() => close()} style={{ ...miniBtn, width: 28, padding: 0 }}><X size={15} strokeWidth={2.5} /></button>
            </div>
            {turns.map((t, i) => (
              <div key={i} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div style={{ alignSelf: "flex-end", maxWidth: "86%", background: "#1B2B4B", color: "#fff", borderRadius: "16px 16px 6px 16px", padding: "8px 12px", fontSize: 14.5, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>{t.q}</div>
                {(t.ids || []).map((id) => { const m = byId.get(id); return m ? <div key={id} style={{ display: "flex", flexDirection: "column" }}>{renderMsg(m)}</div> : null; })}
              </div>
            ))}
            {phase === "think" && <div style={{ display: "flex", gap: 5, padding: "6px 4px" }}>{[0, 150, 300].map((d) => <span key={d} className="animate-bounce" style={{ width: 7, height: 7, borderRadius: 9, background: "#98A2B3", animationDelay: `${d}ms` }} />)}</div>}
            {card && phase !== "think" && <div style={{ fontSize: 12.5, color: "#2D4C82", fontWeight: 800, padding: "2px 4px" }}>{card.kind === "delete" ? "삭제는 카드의 버튼을 직접 눌러 주세요." : (pendingCards().length > 1 ? `‘네’라고 하시면 ${pendingCards().length}건 모두 적용하고, ‘아니’라고 하시면 모두 취소해요.` : "‘네’라고 하시면 적용하고, ‘아니’라고 하시면 취소해요.")}</div>}
          </div>
        )}

        {/* 빅스비처럼 아래 둥근 막대 — 빛나는 테두리 */}
        <div className={`logi-pill ${phase === "listen" ? "logi-live" : ""}`} style={{ pointerEvents: "auto" }}>
          <div style={{ position: "relative", background: "#fff", borderRadius: 30, padding: "10px 10px 10px 14px", boxSizing: "border-box" }}>
            {heard && (
              <div ref={heardRef} data-testid="logi-heard-text" style={{ maxHeight: "28vh", overflowY: "auto", padding: "4px 4px 8px", fontSize: 17, lineHeight: 1.5, color: "#0F1A30", fontWeight: 650, wordBreak: "keep-all", overflowWrap: "anywhere" }}>
                {phase === "listen" ? punctuate(heard) : heard}{phase === "listen" && <span className="logi-caret" />}
              </div>
            )}
            <div style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 40 }}>
              <LogiMark size={34} spin={phase === "think"} live={phase === "listen"} />
              <div data-testid="logi-heard" style={{ flex: 1, minWidth: 0, fontSize: heard ? 13 : 16.5, color: "#7A89A3", fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                {status}
              </div>
              {phase === "listen" && !heard && <span className="logi-bars" aria-hidden="true"><i /><i /><i /><i /></span>}
              {phase === "speak" && <button type="button" onClick={() => { hush(); ear().clear(); setHeard(""); listen(); }} style={{ ...pillBtn("#EEF2F8", "#1B2B4B"), gap: 6 }}><Square size={11} strokeWidth={0} fill="currentColor" />말 끊기</button>}
              {phase === "listen" && heard
                ? <>
                  <button type="button" data-testid="logi-clear-all" aria-label="모두 지우기" onClick={clearAll} style={{ ...pillBtn("#F2F4F7", "#5B6B85"), padding: "0 10px", fontSize: 12 }}>모두 지우기</button>
                  <button type="button" data-testid="logi-backspace" aria-label="한 낱말 지우기" title="한 낱말씩 지우기(꾹 누르면 계속)" {...holdErase} style={{ ...pillBtn("#F2F4F7", "#1B2B4B"), width: 40, padding: 0, touchAction: "none" }}><Delete size={18} strokeWidth={2.2} /></button>
                </>
                : <button type="button" aria-label="닫기" data-testid="logi-close" onClick={() => close()} style={{ ...pillBtn("#F2F4F7", "#5B6B85"), width: 38, padding: 0 }}><X size={17} strokeWidth={2.5} /></button>}
              {phase === "listen" && heard && (
                // 둘레가 차오르면 알아서 보낸다(말을 이어 하면 다시 비워짐) · 눌러서 바로 보내기
                <span data-testid="logi-auto" data-pct={Math.round(autoPct * 100)} style={{ borderRadius: 25, padding: 3, flexShrink: 0, display: "inline-flex", background: autoPct > 0 ? `conic-gradient(#4C6EF5 ${Math.round(autoPct * 360)}deg, #E3E8F0 0)` : "transparent" }}>
                  <button type="button" data-testid="logi-send" aria-label="보내기" onClick={send} style={{ ...pillBtn("#1B2B4B", "#fff"), width: 44, padding: 0 }}><ArrowUp size={20} strokeWidth={2.6} /></button>
                </span>
              )}
            </div>
          </div>
        </div>
        {phase === "listen" && (
          <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 8, pointerEvents: "auto", fontSize: 12, color: "rgba(255,255,255,0.95)", fontWeight: 700, textShadow: "0 1px 3px rgba(0,0,0,0.45)" }}>
            <span>{autoSend ? "말이 끝나면 로지가 알아서 보내요" : "다 말씀하신 뒤 ↑ 보내기를 눌러 주세요 · 쉬어도 계속 들어요"}</span>
            <button type="button" data-testid="logi-auto-toggle" onClick={() => { const v = !autoSend; setAutoSend(v); writeAutoSend(v); setAutoPct(0); }}
              style={{ height: 24, padding: "0 9px", borderRadius: 12, border: "1px solid rgba(255,255,255,0.55)", background: autoSend ? "#fff" : "rgba(15,26,48,0.35)", color: autoSend ? "#1B2B4B" : "#fff", fontSize: 11, fontWeight: 800, cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0 }}>
              자동 보내기 {autoSend ? "켜짐" : "꺼짐"}
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

const miniBtn = { height: 26, padding: "0 9px", borderRadius: 8, border: "1px solid #E3E8F0", background: "#fff", color: "#33415C", fontSize: 11.5, fontWeight: 800, cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center" };
const pillBtn = (bg, fg) => ({ height: 38, minWidth: 38, padding: "0 12px", borderRadius: 19, border: "none", background: bg, color: fg, fontSize: 13, fontWeight: 900, cursor: "pointer", flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center" });
const toastStyle = { position: "fixed", left: 16, right: 16, bottom: "calc(90px + env(safe-area-inset-bottom, 0px))", zIndex: 2147482500, background: "#0F1A30", color: "#fff", borderRadius: 14, padding: "12px 14px", fontSize: 13.5, fontWeight: 700, textAlign: "center", boxShadow: "0 12px 30px rgba(0,0,0,0.3)" };
const CSS = `
@keyframes logiGlow{0%{background-position:0% 50%}100%{background-position:200% 50%}}
@keyframes logiIn{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}
@keyframes logiBar{0%,100%{transform:scaleY(.35)}50%{transform:scaleY(1)}}
@keyframes logiBlink{50%{opacity:0}}
@keyframes logiSpin{to{transform:rotate(360deg)}}
.logi-in{animation:logiIn .22s ease-out}
.logi-pill{position:relative;border-radius:33px;padding:3px;animation:logiIn .22s ease-out;background:linear-gradient(90deg,#2D4C82,#4C6EF5,#7FB2FF,#6E7BFF,#2D4C82);background-size:200% 100%;box-shadow:0 0 22px rgba(76,110,245,.42),0 0 44px rgba(45,76,130,.28)}
.logi-pill.logi-live{animation:logiIn .22s ease-out,logiGlow 2.4s linear infinite}
.logi-bars{display:inline-flex;align-items:center;gap:4px;height:38px;padding:0 8px;flex-shrink:0}
.logi-bars i{display:block;width:4px;height:24px;border-radius:2px;background:linear-gradient(180deg,#2D4C82,#4C6EF5);animation:logiBar 1s ease-in-out infinite}
.logi-bars i:nth-child(2){animation-delay:.15s;height:20px}.logi-bars i:nth-child(3){animation-delay:.3s}.logi-bars i:nth-child(4){animation-delay:.45s;height:18px}
.logi-caret{display:inline-block;width:2px;height:1.05em;margin-left:2px;vertical-align:-2px;background:#4C6EF5;animation:logiBlink 1s step-end infinite}
.logi-spin svg{animation:logiSpin 1.4s linear infinite}
@keyframes logiPulse{0%{box-shadow:0 0 0 0 rgba(18,183,106,.55)}100%{box-shadow:0 0 0 7px rgba(18,183,106,0)}}
.logi-dot{animation:logiPulse 1.4s ease-out infinite}
`;
