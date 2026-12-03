// 운영 대시보드(HOME) · 실시간배차현황 캡처 → marketing/video/shots/ops/*.png
import fs from "node:fs"; import path from "node:path"; import url from "node:url";
import { openApp } from "./lib.mjs";
const OUT = path.join(path.dirname(url.fileURLToPath(import.meta.url)), "../shots/ops"); fs.mkdirSync(OUT, { recursive: true });
const A = await openApp({ w: 820, h: 1600, scale: 2.5, at: "2026-12-07T09:00:42+09:00" });
const P = A.page;
await A.tap("메뉴 접기").catch(() => {}); await A.wait(1200);
// 데모 데이터라 전일 대비 % 가 비현실적으로 커서(예: 8900%) 영상에서는 그 줄만 숨긴다
await P.addStyleTag({ content: "[data-hide-delta]{visibility:hidden!important}" });
await P.evaluate(() => { for (const e of document.querySelectorAll("div,span")) { const t = (e.innerText || "").trim(); if (e.children.length < 4 && /^▲?\s*[\d,.]+%\s*(어제|전월)/.test(t)) e.setAttribute("data-hide-delta", ""); } });
await A.shot(await A.pick("head", "김과장님 반갑습니다", { has: ["출근하기", "KST"] }), `${OUT}/01-head.png`, {}, 9);
await A.shot(await A.pick("todo", "업무 현황", { has: ["미배차", "운임 미입력"] }), `${OUT}/02-todo.png`, {}, 9);
await A.shot(await A.pick("kpi", "오늘 접수", { has: ["오늘 매출", "올해 매출"] }), `${OUT}/03-kpi.png`, {}, 9);
await A.shot(await A.pick("weather", "운행 지역 날씨", { has: ["김해", "대전"], minW: 500 }), `${OUT}/04-weather.png`, {}, 9);
await A.tap("실시간배차현황"); await A.wait(2500);
await A.shot(await A.pick("sum", "총", { has: ["청구", "기사", "수수료"], minW: 400 }), `${OUT}/05-board-sum.png`, {}, 9);
await P.evaluate(() => window.__kpToasts && window.__kpToasts(true)); await A.wait(400);
const toasts = P.locator("[data-kp-toast]");
const n = await toasts.count(); console.log("알림", n);
for (let i = 0; i < Math.min(n, 3); i++) { await P.evaluate(() => window.__kpToasts(true)); await toasts.nth(i).screenshot({ path: `${OUT}/06-toast-${i + 1}.png` }); }
await A.browser.close();
