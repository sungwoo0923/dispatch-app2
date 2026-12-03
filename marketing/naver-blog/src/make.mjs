// 사용: node marketing/naver-blog/src/make.mjs   (Pretendard 글꼴이 컴퓨터에 깔려 있어야 함)
// scenes.html 의 장면을 찍어 marketing/naver-blog/ 에 네이버 블로그 꾸미기 이미지를 만든다.
import { createRequire } from "node:module";
import path from "node:path"; import url from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");
const SRC = path.dirname(url.fileURLToPath(import.meta.url));
const OUT = path.dirname(SRC);
const tpl = url.pathToFileURL(path.join(SRC, "scenes.html")).href;

// 카테고리 표지(글 대표 이미지) — 블로그 카드와 같은 모양
const CATS = [
  ["cat-1-notice", { cat: "공지사항", title: "로지스웹\n**새 소식**", sub: "업데이트 · 새 기능 · 점검 안내", img: "real-home.jpg", label: "LogisWeb · 홈 대시보드", crop: "30% 0%" }],
  ["cat-2-intro", { cat: "로지스웹 소개", title: "배차부터 정산까지\n**한 화면에서**", sub: "현직 배차팀장이 만든 운송사 통합 TMS", img: "real-dispatch.jpg", label: "LogisWeb · 배차관리", crop: "0% 25%" }],
  ["cat-3-howto", { cat: "사용법", title: "따라 하면 끝나는\n**사용법**", sub: "배차 · 정산 · 기사앱, 화면 그대로 안내", img: "real-settle.jpg", label: "LogisWeb · 정산관리", crop: "0% 12%" }],
  ["cat-4-cases", { cat: "활용 사례", title: "현장에서\n**이렇게 씁니다**", sub: "운송사 도입 사례와 업무 팁", img: "real-livemap.jpg", label: "LogisWeb · 실시간 관제", crop: "100% 30%" }],
  ["cat-5-story", { cat: "물류 이야기", title: "배차팀장이 쓰는\n**물류 이야기**", sub: "업계 소식 · 화물 운송 상식", img: "real-board.jpg", label: "LogisWeb · 실시간배차현황", crop: "0% 0%" }],
];
const JOBS = [
  ["01-title-966x300.png", "title", 1],
  ["02-skin-bg-tile.png", "tile", 1],
  ["03-widget-trial.png", "w-trial", 2],
  ["03-widget-howto.png", "w-howto", 2],
  ["03-widget-driverapp.png", "w-driver", 2],
  ["05-post-end-banner.png", "endbanner", 2],
  ["06-mobile-cover-1440x1080.jpg", "mcover", 1],
  ...CATS.map(([n, c]) => [`04-${n}.jpg`, "card|" + JSON.stringify(c), 1]),
];
const browser = await chromium.launch();
for (const [file, hash, dpr] of JOBS) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 1200 }, deviceScaleFactor: dpr });
  await page.goto(tpl + "#" + encodeURIComponent(hash));
  await page.evaluate(() => window.__ready); await page.waitForTimeout(400);
  const el = await page.$(".scene.on");
  await el.screenshot({ path: path.join(OUT, file), ...(file.endsWith(".jpg") ? { type: "jpeg", quality: 90 } : {}) });
  await page.close(); console.log("✓", file);
}
await browser.close();
