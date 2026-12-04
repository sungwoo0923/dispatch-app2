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
  // 🎙 2026-12-04 "안돼 저장해" · "아니 배차해" — 앞에 아니 · 안돼가 있어도 마지막 말이 시키는 말이면 그 말대로(예전엔 취소됐다)
  const rest = t.replace(/^(아니|아니요|아뇨|아냐|아니야|안\s*돼|안되|어\s*안돼)\s+/, "");
  if (rest !== t && rest && YES_WORDS.test(rest) && !/(하지\s*마|말고|안\s*돼|안돼|취소)/.test(rest)) return "yes";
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

// ── 말이 끝났는지 · 말투(물음표 · 느낌표) ──
// 🎙 2026-12-04 사용자 요청 — [보내기]를 안 눌러도 말이 끝난 것 같으면 로지가 알아서 보낸다.
//  휴대폰 음성 인식은 억양(올라가는 끝)을 알려 주지 않는다 → 한국어 끝말로 질문 · 시키기 · 감탄 · 이어짐을 가른다.
const strip = (t) => String(t || "").replace(/[.?!~,\s]+$/g, "").trim();
const Q_WORD = /(얼마|몇|뭐|무엇|무슨|어디|어느|언제|누구|누가|왜|어떻게|어때|어떤|있는지|없는지|인지|는지|ㄴ지)/;
const ASK_END = /(나요|까요|ㄹ까|을까|할까|될까|일까|니|냐|냐고|래요|대요|죠|지요|는지|인지|던가|었나|았나|했나|됐나|있나|없나|인가|건가)$/;
const ASK_SOFT = /(야|이야|예요|에요|이에요|어|아|해|돼|지|래|대|요)$/; // 물음말(얼마 · 몇 …)과 같이 있으면 질문
const ASK_STATE = /(있어|없어|있어요|없어요|됐어|됐어요|했어|했어요|끝났어|나왔어|들어왔어|맞아|맞아요|괜찮아|가능해|돼요)$/; // 비서에게 하는 이 말은 거의 묻는 말
const ORDER_END = /(줘|줘요|주세요|줄래|줄래요|주라|해라|하자|봐|봐요|해|해요|할게|할게요|부탁해|부탁해요|부탁합니다|넣어|빼|지워|바꿔|올려|내려|보내|불러|켜|꺼|열어|닫아|해놔|해 놔|해둬|해 둬|시켜|잡아|붙여|등록|저장|배차|수정|삭제|취소|적용|진행)$/;
const WOW_END = /(대박|우와|와우|좋아|좋네|좋다|최고|잘했어|잘했네|고마워|고마워요|감사합니다|됐다|살았다|역시)$/;
const MORE_END = /(고|서|는데|은데|ㄴ데|며|면서|면|으면|랑|이랑|하고|그리고|그래서|근데|그런데|또|에서|에|에는|을|를|이|가|은|는|도|으로|로|의|와|과|좀|그|그거|음|어|저|저기|이제|그러니까|그다음|다음에|까지|부터|한테|에게|보다|처럼|만|중에|말고|아니면|혹은|또는|및)$/;

/** 말의 종류: "ask"(묻기 ?) · "order"(시키기) · "wow"(감탄 !) · "more"(아직 이어짐) · ""(모름) */
export function sentenceKind(text) {
  const t = strip(text);
  if (!t) return "";
  if (/\?$/.test(String(text).trim())) return "ask";
  const last = t.split(/\s+/).pop();
  if (ASK_END.test(t)) return "ask";
  if (WOW_END.test(t) && t.length <= 12) return "wow";
  if (Q_WORD.test(t) && ASK_SOFT.test(t) && !/(줘|주세요|줄래)$/.test(t)) return "ask";
  if (ASK_STATE.test(t) && !/(해줘|해 줘)$/.test(t)) return "ask";
  if (ORDER_END.test(t)) return "order";
  if (WOW_END.test(t)) return "wow";
  if (MORE_END.test(last) && last.length <= 4) return "more";
  if (MORE_END.test(t) && /(고|서|는데|은데|면서|하고|그리고|에서|까지|부터|한테|에게)$/.test(t)) return "more";
  return "";
}

/** 말투대로 끝에 ? · ! 붙이기 — "이거 얼마야" → "이거 얼마야?" */
export function punctuate(text) {
  const raw = String(text || "").trim();
  if (!raw || /[.?!]$/.test(raw)) return raw;
  const k = sentenceKind(raw);
  return k === "ask" ? `${raw}?` : k === "wow" ? `${raw}!` : raw;
}

/** 말이 멈춘 뒤 몇 ms 기다렸다 보낼지 — 끝난 말이면 짧게, 이어질 말이면 길게 */
export function sendDelay(text) {
  const t = strip(text);
  if (!t) return Infinity;
  const k = sentenceKind(text);
  if (k === "ask" || k === "order" || k === "wow") return 1300;
  if (k === "more") return 7000;
  return t.length <= 3 ? 4000 : 2600;
}

// ── 받아 적은 글 다듬기(2026-12-04 사용자 요청 — "Claude 음성 입력처럼") ──
//  · 휴대폰 인식기가 스스로 붙이는 ? ! . 는 뺀다(억양을 잘못 읽어 "안돼?"처럼 붙는다)
//  · 인식기가 끊겼다 이어질 때 같은 말을 또 주면(누적 · 겹침) 한 번만 남긴다
//  · 이상한 띄어쓰기를 바로잡는다: "11 톤"→"11톤", "배차 해 줘"→"배차해 줘", 아는 이름("평택 초저온"→"평택초저온")
const PUNCT_RE = /[?？!！.。,，]+/g;
const sq = (t) => String(t || "").replace(/\s+/g, "");
export const cleanHeard = (t) => String(t || "").replace(PUNCT_RE, " ").replace(/\s+/g, " ").trim();

/** 앞에 받아 적은 글 + 새로 들은 조각 → 겹친 부분은 한 번만 */
export function mergeSpeech(prev, piece) {
  const a = cleanHeard(prev), b = cleanHeard(piece);
  if (!b) return a;
  if (!a) return b;
  const sa = sq(a), sb = sq(b);
  if (sb.startsWith(sa)) return b;          // 처음부터 다시 준 경우(누적)
  if (sa.endsWith(sb)) return a;            // 끝부분을 또 준 경우
  const aw = a.split(" "), bw = b.split(" ");
  for (let k = Math.min(aw.length, bw.length); k > 0; k--) {
    const tail = sq(aw.slice(-k).join("")), head = sq(bw.slice(0, k).join(""));
    if (tail === head && (k >= 2 || tail.length >= 3)) return [...aw, ...bw.slice(k)].join(" ");
  }
  return `${a} ${b}`;
}

const UNIT_RE = /(\d)\s+(톤|시|분|건|대|개|만|천|원|일|월|번|층|kg|키로|파레트|팔레트|파렛트|박스|포|명)/g;
const VERB_HEAD = "배차|저장|등록|수정|삭제|취소|확인|변경|입력|정리|조회|검색|연락|전화|문자|배정|추가|적용|진행|완료|출발|도착|상차|하차|정산|계산|발송|전송|요청";
const VERB_RE = new RegExp(`(${VERB_HEAD})\\s+(?=(해|하|했|할|함|돼|되|됐|된|될|시켜))`, "g");
const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** 띄어쓰기 바로잡기 — names: 거래처 · 상하차지 · 기사 · 용어 사전 이름(3글자 이상) */
export function fixSpacing(text, names = []) {
  let s = cleanHeard(text);
  if (!s) return s;
  s = s.replace(UNIT_RE, "$1$2").replace(UNIT_RE, "$1$2")
    .replace(VERB_RE, "$1")
    .replace(/\s+(님|씨)(?=\s|$)/g, "$1")
    .replace(/(해|해요)\s+(줘|주세요|줄래|봐|봐요)/g, "$1 $2");
  const flat = sq(s);
  const seen = new Set();
  for (const raw of names) {
    const n = sq(raw);
    if (n.length < 3 || n.length > 20 || seen.has(n) || !flat.includes(n)) continue;
    seen.add(n);
    const re = new RegExp(n.split("").map(escRe).join("\\s*"), "g");
    s = s.replace(re, n);
  }
  // 인식기가 같은 말을 바로 이어 두 번 적은 것("안돼 안돼", "평택 평택") → 한 번(두 글자 이상 낱말만)
  return s.replace(/(^|\s)(\S{2,})(?:\s+\2)+(?=\s|$)/g, "$1$2").replace(/\s+/g, " ").trim();
}

/** 끝말 하나 지우기(⌫) — 마지막 낱말 */
export const dropLastWord = (t) => cleanHeard(t).split(" ").slice(0, -1).join(" ");

// 자동 보내기(말이 끝난 것 같으면 알아서 보내기) — 기본은 끔(Claude처럼 [보내기]를 눌러야 보낸다)
export const AUTO_SEND_KEY = "kpLogiAutoSend";
export const readAutoSend = () => { try { return localStorage.getItem(AUTO_SEND_KEY) === "1"; } catch { return false; } };
export const writeAutoSend = (on) => { try { localStorage.setItem(AUTO_SEND_KEY, on ? "1" : "0"); } catch { /* 무시 */ } };
