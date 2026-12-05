// marketing/youtube/ep01/gen-images.mjs — 유튜브 1편 '배차왕 김대리의 하루' 장면 그림(Gemini 이미지 · 글자 없는 3D 캐릭터)
//  node marketing/youtube/ep01/gen-images.mjs          → 없는 그림만
//  node marketing/youtube/ep01/gen-images.mjs office   → 그 그림만 다시
import fs from "node:fs"; import path from "node:path"; import url from "node:url";
const ROOT = path.dirname(url.fileURLToPath(import.meta.url));
const DIR = path.join(ROOT, "images"); fs.mkdirSync(DIR, { recursive: true });
const KIM = "The main character is Kim, a Korean male office worker in his early 30s, short neat black hair, round face, thin black-rimmed glasses, light blue shirt with rolled sleeves, dark navy lanyard ID badge.";
const STYLE = "Stylized 3D animated film still, Pixar-like character design, expressive comedic face, cinematic soft lighting, shallow depth of field, warm realistic Korean small logistics company office details, 16:9 frame. Absolutely no readable text, no letters, no numbers, no logos, no watermark; all screens show only blurred abstract shapes.";
const IMAGES = {
  office: `${KIM} Early morning in a cramped Korean freight dispatch office. Kim sits at a desk with three monitors glowing with spreadsheets and a call program, two smartphones vibrating on the desk, sticky notes everywhere, an untouched paper cup of instant coffee. He looks at the camera with a tired forced smile. Medium wide shot.`,
  typing: `${KIM} Close-up from the side: Kim typing frantically on a keyboard with both hands, phone wedged between ear and shoulder, eyes wide behind glasses, a single drop of sweat on his temple, monitor glow on his face. Dynamic comedic energy.`,
  calls: `${KIM} Kim holding one smartphone to each ear, a third desk phone ringing with its handset bouncing, his face in comedic despair looking up at the ceiling, papers flying slightly. Medium shot, office background.`,
  lunch_hot: `${KIM} Lunchtime in a small Korean Chinese restaurant. A big red bowl of steaming hot jjamppong spicy seafood noodle soup in front of Kim, steam rising, he holds chopsticks lifting the first bite of noodles with a blissful happy face. His smartphone lies face-down on the table. Warm cozy light.`,
  lunch_phone: `${KIM} Same small Korean Chinese restaurant. Kim hunched over his smartphone with both thumbs, squinting hard, pinch-zooming, chopsticks abandoned across the bowl of jjamppong whose steam is fading. Comedic frustrated expression. The phone screen shows only a tiny blurry grid.`,
  soggy: `Close-up still life on a cluttered office desk next to a keyboard: a takeout bowl of jjamppong noodles that has gone cold and bloated, soggy swollen noodles absorbed all the soup, a sad limp shrimp on top, plastic wrap half peeled, chopsticks resting. Melancholic comedic mood, cool office light, no people.`,
  ending: `${KIM} Same small Korean Chinese restaurant. Kim relaxed and smiling, leaning back, holding his smartphone casually in one hand like he just finished something easily, the bowl of jjamppong in front of him still steaming hot and half eaten. Bright warm happy light, satisfied expression.`,
};
const MODELS = ["gemini-3-pro-image", "gemini-3.1-flash-image"];
async function gen(name, prompt) {
  const body = JSON.stringify({ contents: [{ parts: [{ text: `${prompt} ${STYLE}` }] }], generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "16:9" } } });
  for (const m of MODELS) for (let a = 0; a < 3; a++) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`, { method: "POST", headers: { "Content-Type": "application/json" }, body });
    if (r.ok) { const p = (await r.json())?.candidates?.[0]?.content?.parts?.find((x) => x.inlineData); if (p) { fs.writeFileSync(path.join(DIR, `${name}.jpg`), Buffer.from(p.inlineData.data, "base64")); return m; } }
    else { const t = await r.text(); console.error(`${name} ${m} ${r.status} ${t.slice(0, 160)}`); if (r.status !== 429 && r.status < 500) break; }
    await new Promise((z) => setTimeout(z, 5000 * (a + 1)));
  }
  throw new Error("그림 실패: " + name);
}
const only = process.argv.slice(2);
const names = Object.keys(IMAGES).filter((n) => (only.length ? only.includes(n) : !fs.existsSync(path.join(DIR, `${n}.jpg`))));
const work = async () => { while (names.length) { const n = names.shift(); try { console.log(n, await gen(n, IMAGES[n])); } catch (e) { console.log("실패", n, e.message); } } };
await Promise.all([work(), work(), work()]);
