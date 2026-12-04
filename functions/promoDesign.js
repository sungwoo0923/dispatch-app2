// ======================= functions/promoDesign.js =======================
// 🎨 2026-12-04 관리자센터 › 홍보 › AI 디자인 — Claude(기능 · 글) + GPT(디자인 · 그림) 같이 쓰기
//  1) Claude: 주제 · 용도를 받아 홍보 기준표(사실)에 맞는 문구(제목 · 부제 · 핵심 3개 · 행동 문구)와
//     GPT에게 줄 "그림 지시문"(영어) · 색 · 글씨 놓을 자리를 JSON 으로 만든다
//  2) GPT(OpenAI 이미지): 그 지시문으로 그림을 그린다(기본은 글씨 없는 배경 — 한글은 화면이 또렷하게 얹는다)
//  · OpenAI 키는 Gemini 키처럼 Firestore platformSecrets/openai 에 둔다(관리자센터 › 홍보 설정에서 넣음 · 화면에서는 못 읽음)
//    또는 Firebase 비밀값/환경변수 OPENAI_API_KEY. 키가 없어도 서버 배포가 깨지지 않는다
//  · 그림 모델은 siteConfig/mktSettings.openaiImageModel(기본 gpt-image-2)
//  · 다른 패키지를 쓰지 않는다(Node 18+ fetch 만)
const AnthropicMod = require("@anthropic-ai/sdk");
const Anthropic = AnthropicMod.default || AnthropicMod;

const MODEL = "claude-sonnet-5-5";
const DEFAULT_IMAGE_MODEL = "gpt-image-2";
const SIZES = { square: "1024x1024", portrait: "1024x1536", landscape: "1536x1024" };
const PURPOSES = { sns: "SNS · 블로그 카드", notice: "공지 · 안내 이미지", poster: "포스터 · 전단", banner: "홈페이지 배너", thumb: "유튜브 썸네일" };
const cleanKey = () => String(process.env.ANTHROPIC_API_KEY || "").trim().replace(/^["']|["']$/g, "").trim();
const clip = (s, n) => String(s ?? "").trim().slice(0, n);
const userErr = (msg, status = 400) => { const e = new Error(msg); e.user = true; e.status = status; return e; };

async function openaiKey(db) {
  const env = String(process.env.OPENAI_API_KEY || "").trim();
  if (env) return env;
  try { const s = await db.doc("platformSecrets/openai").get(); return s.exists ? String(s.data().key || "").trim() : ""; } catch { return ""; }
}
// 붙여 넣을 때 딸려 온 공백 · 따옴표 · "OPENAI_API_KEY=" 앞말을 떼고 본다
function normOpenaiKey(raw) {
  return String(raw || "").replace(/^\s*[A-Z_]*KEY\s*[=:]\s*/i, "").replace(/[\s"'`]/g, "");
}
const okOpenaiKey = (k) => /^sk-[A-Za-z0-9._-]{20,300}$/.test(k);

const BRIEF = {
  type: "object", additionalProperties: false,
  required: ["headline", "sub", "points", "cta", "imagePrompt", "palette", "textArea", "textColor", "altText"],
  properties: {
    headline: { type: "string", description: "큰 제목 · 18자 안팎, 줄바꿈은 \\n(2줄 이내)" },
    sub: { type: "string", description: "부제 한 문장 · 40자 이내" },
    points: { type: "array", items: { type: "string" }, description: "핵심 3개 · 각 16자 이내" },
    cta: { type: "string", description: "행동 문구 · 예: 무료 체험 신청하기 · 14자 이내" },
    imagePrompt: { type: "string", description: "이미지 모델에게 줄 영어 지시문. 장면 · 구도 · 조명 · 색 · 분위기. 글씨를 놓을 자리(textArea)는 비워 두게 지시" },
    palette: { type: "array", items: { type: "string" }, description: "#RRGGBB 3개: 주색 · 보조색 · 강조색" },
    textArea: { type: "string", enum: ["top", "bottom", "left", "right", "center"] },
    textColor: { type: "string", enum: ["light", "dark"], description: "그 자리 배경 위에서 잘 읽히는 글씨색" },
    altText: { type: "string", description: "그림 설명(대체 텍스트) 한 문장" },
  },
};

function briefPrompt(x, facts) {
  const withText = !!x.textInImage;
  return `로지스웹 홍보용 이미지를 만들어요. 당신은 문구와 디자인 지시를 맡고, 그림은 다른 이미지 AI가 그려요.
[용도] ${PURPOSES[x.purpose] || PURPOSES.sns}
[화면 비율] ${x.size || "square"}
[주제] ${clip(x.topic, 300)}
${x.detail ? `[더 하고 싶은 말] ${clip(x.detail, 600)}\n` : ""}${x.style ? `[원하는 느낌] ${clip(x.style, 200)}\n` : ""}
규칙
- 문구는 아래 [사실]에 있는 것만. 확인 안 된 숫자 · "업계 1위" · "% 절감" 금지. 실제 고객사 · 사람 이름 금지.
- 문구 말투: 짧게, "~해요 / ~하세요".
- imagePrompt(영어): 화물 운송 · 물류 현장(트럭, 상하차, 배차 사무실, 지도, 휴대폰 화면 등)에 맞는 장면. 깨끗한 현대적 광고 사진 또는 플랫 일러스트.
  ${withText
    ? `이미지 안에 한국어 제목 "{headline}"을 크고 또렷하게 넣으라고 지시하고, 그 외 글씨는 넣지 말라고 해요.`
    : `"no text, no letters, no logos, no watermark" 를 꼭 넣고, textArea 쪽은 단색 또는 부드러운 그라데이션으로 넉넉히 비워 두라고 해요(한글은 나중에 얹어요).`}
  실제 회사 로고 · 브랜드 · 유명인 금지.
- palette 는 로지스웹 기본(네이비 #0B1B3A · 골드 #D7BC82)을 바탕으로 주제에 맞게.
[사실]
${facts}`;
}

async function makeBrief({ db, input, loadFacts }) {
  const key = cleanKey();
  if (!key) throw userErr("Claude API 키가 등록되지 않았어요(Firebase 비밀값 ANTHROPIC_API_KEY).", 500);
  const facts = loadFacts ? await loadFacts(db) : "";
  const client = new Anthropic({ apiKey: key, timeout: 120000, maxRetries: 1 });
  const res = await client.messages.create({
    model: MODEL,
    max_tokens: 4000,
    system: [{ type: "text", text: "당신은 화물 운송사용 배차 프로그램 로지스웹(LogisWeb)의 광고 카피라이터 겸 아트 디렉터예요. 한국어로, 사실만 씁니다.", cache_control: { type: "ephemeral" } }],
    messages: [{ role: "user", content: briefPrompt(input, facts) }],
    output_config: { effort: "low", format: { type: "json_schema", schema: BRIEF } },
  });
  if (res?.stop_reason === "refusal") throw userErr("AI가 이 내용으로는 만들지 않았어요. 주제를 바꿔 주세요.", 422);
  const raw = (res?.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
  let out; try { out = JSON.parse(raw); } catch { throw userErr("AI 답을 읽지 못했어요. 다시 눌러 주세요.", 502); }
  out.points = (out.points || []).slice(0, 3).map((p) => clip(p, 30));
  out.palette = (out.palette || []).filter((c) => /^#[0-9a-f]{6}$/i.test(c)).slice(0, 3);
  while (out.palette.length < 3) out.palette.push(["#0B1B3A", "#1E3A6E", "#D7BC82"][out.palette.length]);
  if (input.textInImage) out.imagePrompt = String(out.imagePrompt || "").replace(/\{headline\}/g, out.headline.replace(/\n/g, " "));
  const u = res?.usage || {};
  return { brief: out, usage: { input: u.input_tokens || 0, output: u.output_tokens || 0 }, model: res?.model || MODEL };
}

async function drawImage({ db, prompt, size = "square", model }) {
  const key = await openaiKey(db);
  if (!key) throw userErr("OpenAI API 키가 없어요. 홍보 설정 › AI 디자인(OpenAI 키)에서 넣어 주세요.", 400);
  const p = clip(prompt, 3800);
  if (!p) throw userErr("그림 지시문이 비었어요.");
  const r = await fetch("https://api.openai.com/v1/images/generations", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ model: model || DEFAULT_IMAGE_MODEL, prompt: p, size: SIZES[size] || SIZES.square, n: 1, quality: "high" }),
    signal: AbortSignal.timeout(170000),
  }).catch((e) => { throw userErr(`OpenAI에 연결하지 못했어요(${e?.name === "TimeoutError" ? "시간 초과" : e?.message || e}).`, 504); });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) {
    const m = String(j?.error?.message || "");
    if (r.status === 401) throw userErr("OpenAI 키가 올바르지 않아요. 홍보 설정에서 키를 다시 넣어 주세요.", 502);
    if (r.status === 429) throw userErr("OpenAI 사용 한도(또는 결제 잔액)를 넘었어요. platform.openai.com › Billing 을 확인해 주세요.", 429);
    if (/model/i.test(m) && /(not exist|not found|access)/i.test(m)) throw userErr(`그림 모델(${model || DEFAULT_IMAGE_MODEL})을 쓸 수 없어요. 홍보 설정에서 모델 이름을 바꿔 주세요. (${m.slice(0, 160)})`, 400);
    if (/safety|moderation|policy/i.test(m)) throw userErr("OpenAI 안전 기준에 걸려 그리지 않았어요. 주제나 지시문을 바꿔 주세요.", 422);
    throw userErr(`OpenAI 오류(${r.status}): ${m.slice(0, 200) || "알 수 없음"}`, 502);
  }
  const b64 = j?.data?.[0]?.b64_json;
  if (!b64) throw userErr("OpenAI가 그림을 돌려주지 않았어요. 다시 눌러 주세요.", 502);
  return { b64, mime: "image/png", size: SIZES[size] || SIZES.square, model: model || DEFAULT_IMAGE_MODEL, usage: j?.usage || null };
}

async function imageModel(db) {
  try { const s = await db.doc("siteConfig/mktSettings").get(); return clip(s.exists ? s.data().openaiImageModel : "", 60) || DEFAULT_IMAGE_MODEL; } catch { return DEFAULT_IMAGE_MODEL; }
}

// action: designBrief(Claude만) · designDraw(GPT만 — 지시문을 고쳐 다시 그리기) · design(둘 다)
async function runDesign({ db, action, input = {}, loadFacts }) {
  const x = { ...input, size: SIZES[input.size] ? input.size : "square", purpose: PURPOSES[input.purpose] ? input.purpose : "sns" };
  if (action === "designDraw") return { image: await drawImage({ db, prompt: x.imagePrompt, size: x.size, model: await imageModel(db) }) };
  if (!clip(x.topic, 300)) throw userErr("주제를 적어 주세요.");
  const b = await makeBrief({ db, input: x, loadFacts });
  if (action === "designBrief") return b;
  const image = await drawImage({ db, prompt: b.brief.imagePrompt, size: x.size, model: await imageModel(db) });
  return { ...b, image };
}

module.exports = { runDesign, openaiKey, normOpenaiKey, okOpenaiKey, SIZES, PURPOSES, DEFAULT_IMAGE_MODEL, briefPrompt };
