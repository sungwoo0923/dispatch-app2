// ======================= src/logiVoice.js =======================
// 🎙 2026-12-03 AI비서 로지 — "로지야" 호출 · 음성 대화에 쓰는 순수 함수(화면 없음 · 테스트: scripts/logiVoice.test.mjs)
//  · findWake(text)     : 음성 인식 글자에서 "로지야"(잘못 알아들은 소리 포함)를 찾아 뒤에 이어 말한 내용까지 돌려준다
//  · yesNoOf(text)      : 확인 카드가 떠 있을 때 "네 · 배차해 · 아니 · 취소" 같은 짧은 대답 판단
//  · spokenOf(markdown) : AI 답을 소리로 읽기 좋게(표 · 굵게 · 기호 빼기, 너무 길면 앞부분만)
//  · glossaryHint(text, items) : 회사 용어 사전(에이제이 = AJ네트웍스) 중 말에 나온 것만 AI에 같이 보낸다
//  · tidySpeech(text)   : 음성 인식이 자주 틀리는 표현 고치기(숫자 톤수 · 띄어쓰기 · 로지 이름 오인식)

// 한국어 음성 인식이 "로지야"를 받아 적는 여러 모양(실제 안드로이드 크롬 · 삼성 인터넷에서 나온 것 위주)
const WAKE_HEADS = ["로지", "로찌", "로쥐", "노지", "로저", "로즈", "로제", "로이지", "도지", "logi", "loji", "rozy", "rogi"];
// "야 · 이야 · 여"는 바로 뒤에 말이 붙어도(로지야내일) 호출, "아 · 씨 · 님 · 요"는 낱말이 끝날 때만(로지아파트 X)
const WAKE_RE = new RegExp(`(?:^|[^가-힣a-z])(?:${WAKE_HEADS.join("|")})\\s*(?:이야|야|여|(?:아|씨|님|요)(?![가-힣]))`, "i");
// "로지" 한 단어만 단독으로 부른 경우(앞뒤에 다른 글자 없음)
const WAKE_ALONE_RE = new RegExp(`^\\s*(?:헤이|하이|hey|hi|야|저기)?\\s*(?:${WAKE_HEADS.join("|")})\\s*[.!?~]*\\s*$`, "i");
// 호출어로 오해하기 쉬운 일반 낱말(로지스틱스 · 로지스웹 · 노지 재배 …) — 바로 뒤에 이 글자가 오면 호출 아님
const NOT_WAKE_RE = /(로지스|로지텍|로지스틱|노지\s*재배|노지\s*작물|도지사|로즈마리|로제\s*파스타|로저\s*페더러)/;

/** 음성 인식 글자 → { hit, rest } — rest는 호출어 뒤에 바로 이어 말한 내용("로지야 내일 미배차 몇 건이야") */
export function findWake(text) {
  const raw = String(text || "").replace(/\s+/g, " ").trim();
  if (!raw) return { hit: false, rest: "" };
  if (WAKE_ALONE_RE.test(raw)) return { hit: true, rest: "" };
  if (NOT_WAKE_RE.test(raw) && !WAKE_RE.test(raw.replace(NOT_WAKE_RE, " "))) return { hit: false, rest: "" };
  const s = ` ${raw}`;
  const m = s.match(WAKE_RE);
  if (!m) return { hit: false, rest: "" };
  const rest = s.slice(m.index + m[0].length).replace(/^[\s,.!?~]+/, "").trim();
  return { hit: true, rest };
}

// ── 짧은 대답(확인 카드가 떠 있을 때만 쓴다) ──
const YES_WORDS = /^(네|넵|넹|예|예스|yes|응|어|엉|그래|그래요|그렇게|그렇게\s*해|좋아|좋아요|맞아|맞아요|맞습니다|오케이|ok|오키|확인|적용|적용해|배차|배차해|배정|배정해|넣어|넣어\s*줘|등록|등록해|저장|저장해|해\s*줘|해줘|진행|진행해|부탁해|고|ㄱㄱ|그걸로|그거로|바꿔|바꿔\s*줘)/i;
const NO_WORDS = /^(아니|아니요|아뇨|아냐|노|no|취소|취소해|하지\s*마|안\s*해|됐어|됐어요|그만|잠깐|잠깐만|기다려|아니야|틀렸어|다시)/i;
/** "yes" | "no" | "" — 길게 말한 문장(새 지시)은 판단하지 않는다 */
export function yesNoOf(text) {
  const t = String(text || "").replace(/[.!?~,]/g, " ").replace(/\s+/g, " ").trim();
  if (!t || t.length > 16) return "";
  if (NO_WORDS.test(t)) return "no";
  if (/(하지\s*마|말고|안\s*돼|안돼)/.test(t)) return "no";
  if (YES_WORDS.test(t)) return "yes";
  return "";
}

// ── 소리로 읽을 글 ──
/** 마크다운 답 → 읽을 글. 표는 "화면에 표로 보여 드렸어요"로 바꾸고, 너무 길면 앞부분만 읽는다 */
export function spokenOf(md, { max = 260 } = {}) {
  const lines = String(md || "").replace(/\r/g, "").split("\n");
  const out = [];
  let inTable = false;
  for (const ln0 of lines) {
    const ln = ln0.trim();
    if (/^\|.*\|$/.test(ln)) { if (!inTable) out.push("자세한 내용은 화면에 표로 보여 드렸어요."); inTable = true; continue; }
    inTable = false;
    if (!ln || /^[-=*_]{3,}$/.test(ln)) continue;
    const t = ln.replace(/^#+\s*/, "").replace(/^[-*•·]\s+/, "").replace(/^(\d+)[.)]\s+/, "$1번, ");
    out.push(/[.?!,:]$/.test(t) ? t : `${t}.`); // 줄마다 끊어 읽게(목록이 한 줄로 이어지지 않게)
  }
  let s = out.join(" ")
    .replace(/\*\*|__|`/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\s*[→⇒]\s*/g, "에서 ")
    .replace(/~/g, " 부터 ")
    .replace(/(\d)\s*\/\s*(\d)/g, "$1월 $2일")
    .replace(/[|#>]/g, " ")
    .replace(/\s*·\s*/g, ", ")
    .replace(/\(\s*\)/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (s.length > max) {
    const cut = s.slice(0, max);
    const end = Math.max(cut.lastIndexOf("요."), cut.lastIndexOf("다."), cut.lastIndexOf("요?"), cut.lastIndexOf("까?"));
    s = `${end > 60 ? cut.slice(0, end + 2) : cut} 나머지는 화면에서 확인해 주세요.`;
  }
  return s;
}

// ── 용어 사전 ──
const squash = (s) => String(s || "").replace(/\s+/g, "").toLowerCase();
/** 말에 나온 용어만 골라 "[용어 사전 에이제이=AJ네트웍스, …]" 한 줄(없으면 "") */
export function glossaryHint(text, items) {
  const t = squash(text);
  if (!t) return "";
  const hit = (Array.isArray(items) ? items : []).filter((x) => x?.from && x?.to && t.includes(squash(x.from))).slice(0, 12);
  return hit.length ? `[용어 사전 ${hit.map((x) => `${x.from}=${x.to}`).join(", ")}]` : "";
}

// ── 음성 인식 다듬기 ──
const NUM_WORD = { 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9, 십: 10, 십일: 11, 십이: 12, 십사: 14, 십팔: 18, 이십오: 25 };
/** 음성 인식 결과를 AI가 읽기 쉽게: "십일 톤" → "11톤", "오 톤" → "5톤", 앞의 "로지야" 떼기 */
export function tidySpeech(text) {
  let s = String(text || "").replace(/\s+/g, " ").trim();
  const w = findWake(s);
  if (w.hit && w.rest) s = w.rest;
  s = s.replace(/(십일|십이|십사|십팔|이십오|일|이|삼|사|오|육|칠|팔|구|십)\s*톤/g, (m, k) => `${NUM_WORD[k]}톤`)
    .replace(/(\d+(?:\.\d+)?)\s+톤/g, "$1톤")
    .replace(/(\d)\s*쩜\s*(\d)/g, "$1.$2")
    .replace(/(\d+)\s*점\s*(\d)\s*톤/g, "$1.$2톤");
  return s.trim();
}

// ── 이 기기 설정 ──
export const WAKE_KEY = "kpLogiWake"; // "1"이면 이 휴대폰에서 "로지야" 호출 켜짐
export const readWakeOn = () => { try { return localStorage.getItem(WAKE_KEY) === "1"; } catch { return false; } };
export const writeWakeOn = (on) => { try { localStorage.setItem(WAKE_KEY, on ? "1" : "0"); } catch { /* 무시 */ } };
export const speechSupported = () => typeof window !== "undefined" && (!!(window.SpeechRecognition || window.webkitSpeechRecognition)
  || !!(window.Capacitor?.isNativePlatform?.() && window.Capacitor.isPluginAvailable?.("LogiVoice"))); // 직원용 앱(LogisWeb 로지)은 휴대폰 음성 인식
