// ======================= functions/promoTts.js =======================
// 🎙 2026-12-02 Gemini TTS(나레이션 음성) — functions/promo.js 에서 떼어 냄
//  · 서버(mktAi tts)와 GitHub 자동 작업 "유튜브 숏츠 자동 올리기"(marketing/video/auto/run.mjs)가 같이 쓴다
//  · 다른 패키지를 쓰지 않는다(Node 18+ fetch 만)
const clip = (s, n) => String(s ?? "").trim().slice(0, n);
const userErr = (msg, status = 400) => { const e = new Error(msg); e.user = true; e.status = status; return e; };

async function geminiKey(db) {
  const env = String(process.env.GEMINI_API_KEY || "").trim();
  if (env) return env;
  try { const s = await db.doc("platformSecrets/gemini").get(); return s.exists ? String(s.data().key || "").trim() : ""; } catch { return ""; }
}
function wavFromPcm(pcm, rate = 24000) {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0); h.writeUInt32LE(36 + pcm.length, 4); h.write("WAVE", 8); h.write("fmt ", 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write("data", 36); h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
// 🔇 2026-11-24 Gemini 음성 = WAV(머리말 + data + C2PA 'AI 생성' 표시 상자) — 소리(data)만 꺼낸다.
//  예전엔 머리말 44바이트만 떼고 나머지를 소리로 읽어, 문장 끝마다 C2PA 상자(약 7.6KB)가 0.17초짜리 큰 '지직' 잡음으로 들어갔다.
function pcmOnly(buf) {
  let pcm = buf;
  if (buf.length > 12 && buf.subarray(0, 4).toString() === "RIFF") {
    pcm = buf.subarray(44);
    for (let o = 12; o + 8 <= buf.length;) {
      const id = buf.subarray(o, o + 4).toString(), sz = buf.readUInt32LE(o + 4);
      if (id === "data") { pcm = buf.subarray(o + 8, Math.min(buf.length, o + 8 + sz)); break; }
      o += 8 + sz + (sz & 1);
    }
  }
  const i = pcm.indexOf("C2PA");
  if (i > 0 && pcm.subarray(i + 12, i + 16).toString() === "jumb") pcm = pcm.subarray(0, i - (i % 2));
  return pcm;
}
// 앞뒤 조용한 부분 잘라 내기(말 시작이 장면 시작에 딱 맞게)
function trimSilence(pcm) {
  const n = pcm.length >> 1; const th = 700; let a = 0, b = n - 1;
  while (a < n && Math.abs(pcm.readInt16LE(a * 2)) < th) a++;
  while (b > a && Math.abs(pcm.readInt16LE(b * 2)) < th) b--;
  a = Math.max(0, a - 1200); b = Math.min(n - 1, b + 2400);
  return pcm.subarray(a * 2, (b + 1) * 2);
}
const TTS_MODELS = ["gemini-2.5-flash-preview-tts", "gemini-3.1-flash-tts-preview", "gemini-2.5-pro-preview-tts"];
async function runTts({ db, text, voice, style }) {
  const key = await geminiKey(db);
  if (!key) throw userErr("Gemini API 키가 없어요. 관리자센터 › 홍보 › 홍보 설정에서 키를 넣어 주세요.", 412);
  const t = clip(text, 600); if (!t) throw userErr("읽을 글이 없어요.");
  const v = /^[A-Za-z]{3,20}$/.test(String(voice || "")) ? voice : "Puck";
  const body = JSON.stringify({
    contents: [{ parts: [{ text: style ? `${clip(style, 200)}: ${t}` : t }] }],
    generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: v } } } },
  });
  let last = "";
  for (const m of TTS_MODELS) {
    for (let a = 0; a < 2; a++) {
      const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: "POST", headers: { "Content-Type": "application/json", "x-goog-api-key": key }, body });
      if (r.ok) {
        const j = await r.json();
        const d = j?.candidates?.[0]?.content?.parts?.find((p) => p.inlineData)?.inlineData?.data;
        if (!d) { last = "음성이 비어 있어요"; break; }
        const pcm = trimSilence(pcmOnly(Buffer.from(d, "base64")));
        return { wav: wavFromPcm(pcm).toString("base64"), dur: Math.round((pcm.length / 2 / 24000) * 100) / 100, model: m, voice: v };
      }
      last = `${r.status} ${(await r.text()).slice(0, 200)}`;
      if (r.status === 400 && /API key/i.test(last)) throw userErr("Gemini API 키가 맞지 않아요. 홍보 설정에서 다시 넣어 주세요.", 412);
      if (r.status === 404 || r.status === 400) break;
      if (r.status === 429) await new Promise((s) => setTimeout(s, 4000 * (a + 1)));
    }
  }
  throw userErr(`음성을 만들지 못했어요(${last.slice(0, 120)})`, 502);
}

module.exports = { geminiKey, runTts, wavFromPcm };
