// 운임조회(전국 시세) 캡처 → marketing/video/shots/fare/*.png
// 평택 → 김해 · 11톤 독차. 주소 검색(TMAP)은 막고 프로그램 안 시군구 목록으로만 찾는다.
import fs from "node:fs"; import path from "node:path"; import url from "node:url";
import { openApp } from "./lib.mjs";
const OUT = path.join(path.dirname(url.fileURLToPath(import.meta.url)), "../shots/fare"); fs.mkdirSync(OUT, { recursive: true });
const A = await openApp({ w: 1400, h: 1560, scale: 2, at: "2026-12-07T10:02:00+09:00" });
const P = A.page;
await P.route(/apis\.openapi\.sk\.com\/tmap\/(searchAddress|pois)/, (r) => r.fulfill({ status: 200, contentType: "application/json", body: "{}" }));
await A.tap("메뉴 접기").catch(() => {}); await A.wait(800);
await A.tap("운임조회"); await A.wait(2500);
// 오른쪽 아래 떠 있는 버튼(메신저 · 계산기 · AI)이 지도 위에 겹쳐서 숨긴다
await P.evaluate(() => { for (const e of document.querySelectorAll("body *")) { const cs = getComputedStyle(e); if (cs.position === "fixed") { const r = e.getBoundingClientRect(); if (r.left > innerWidth - 120 && r.top > 300) e.style.visibility = "hidden"; } } });
const ins = () => P.locator('input[placeholder*="지역명"]');
// 비어 있는 화면(지도 전체)
await A.shot(await A.pick("map0", "ROUTE MAP", { has: ["출발", "도착"], minW: 600 }), `${OUT}/00-map-empty.png`, {}, 0);
await ins().nth(0).click(); await ins().nth(0).type("평택", { delay: 90 }); await A.wait(1400);
await A.shot(await A.pick("route0", "상·하차지", { has: ["상차", "하차", "경유지"] }), `${OUT}/01-typing.png`, {}, 0);
await P.keyboard.press("ArrowDown"); await P.keyboard.press("Enter"); await A.wait(1000);
await ins().last().click(); await ins().last().type("김해", { delay: 90 }); await A.wait(1400);
await P.keyboard.press("ArrowDown"); await P.keyboard.press("Enter"); await A.wait(1000);
await A.tap("11톤"); await A.wait(2500);
await P.evaluate(() => document.querySelectorAll("[data-cap]").forEach((e) => e.removeAttribute("data-cap")));
await A.shot(await A.pick("route", "상·하차지", { has: ["상차", "하차", "경유지"] }), `${OUT}/02-route.png`, {}, 10);
const veh = await A.pick("veh", "차량 선택", { has: ["오토바이", "로베드"] });
await A.shot(veh, `${OUT}/03-vehicle.png`, { ton: P.locator("button", { hasText: /^11톤$/ }).first() }, 10);
await A.shot(await A.pick("opt", "추가 옵션", { has: ["왕복 운행", "리프트"] }), `${OUT}/04-options.png`, {}, 10);
const res = await A.pick("res", "예상 평균 운임", { has: ["다시 조회", "연료비"] });
await A.shot(res, `${OUT}/05-result.png`, { avg: await A.pick("avg", "예상 평균 운임", { has: ["VAT"] }), copy: P.locator("button", { hasText: /^복사$/ }).first() }, 0);
await A.shot(await A.pick("map", "ROUTE MAP", { has: ["출발", "도착"], minW: 600 }), `${OUT}/06-map.png`, {}, 0);
await P.screenshot({ path: "/tmp/claude-0/-home-user-dispatch-app2/df4d0269-8263-5766-8d45-2b4e56c3409b/scratchpad/fare-full.png" });
await A.browser.close();
