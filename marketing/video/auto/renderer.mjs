// ======================= marketing/video/auto/renderer.mjs =======================
// 🎬 2026-12-02 숨은 크롬 + vite 로 render.html 을 열어 영상 파일을 만든다(run.mjs 가 쓴다)
//  · src/promo/*.js(영상 편집실 재생기)를 그대로 쓰고, src/firebase.js 만 firebase-stub.js 로 바꿔 끼운다
//  · 영상 길이만큼 실제 시간이 걸린다(25초 숏츠 ≈ 30초)
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, "../../..");

export async function startRenderer({ port = 5199, log = console.log } = {}) {
  const { createServer } = await import("vite");
  const { chromium } = await import("playwright").catch(() => createRequire(import.meta.url)("playwright")); // 미리 깔린 playwright 도 찾는다
  const server = await createServer({
    root: ROOT, configFile: false, publicDir: path.join(ROOT, "public"), logLevel: "warn", clearScreen: false,
    resolve: { alias: [{ find: /^\.\.\/firebase(\.js)?$/, replacement: path.join(HERE, "firebase-stub.js") }] },
    optimizeDeps: { noDiscovery: true, include: [] },
    server: { port, strictPort: false, host: "127.0.0.1" },
  });
  await server.listen();
  const url = server.resolvedUrls.local[0].replace(/\/$/, "") + "/marketing/video/auto/render.html";
  const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"] });
  const page = await browser.newPage({ viewport: { width: 400, height: 800 } });
  page.on("console", (m) => { if (["warning", "error"].includes(m.type())) log(`[크롬 ${m.type()}] ${m.text()}`); });
  page.on("pageerror", (e) => log(`[크롬 오류] ${e.message}`));
  await page.goto(url);
  await page.waitForFunction(() => window.__ready === true, null, { timeout: 60000 });
  return {
    toProject: (doc) => page.evaluate((d) => window.toProject(d), doc),
    render: (P, voices) => page.evaluate(([p, v]) => window.renderVideo(p, v), [P, voices]),
    close: async () => { await browser.close().catch(() => {}); await server.close().catch(() => {}); },
  };
}
