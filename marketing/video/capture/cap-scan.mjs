// 오더스캔 화면 캡처 → marketing/video/shots/scan/*.png (+ 강조 위치 .json)
import fs from "node:fs"; import path from "node:path"; import url from "node:url";
import { openApp } from "./lib.mjs";
const OUT = path.join(path.dirname(url.fileURLToPath(import.meta.url)), "../shots/scan"); fs.mkdirSync(OUT, { recursive: true });
export const ORDER = `[오더요청] 한결푸드 물류팀
12/4(목) 오전 8시 상차
상차지: 한결푸드 1공장 인천 서구 오류동 1546
상차담당: 정과장 010-2281-4410
상차방법: 지게차
하차지: 평택 포승 물류센터 경기 평택시 포승읍 평택항로 268
하차담당: 김주임 010-5512-3307
하차방법: 지게차
당일 오후 2시까지 도착
11톤 윙바디 1대 / 냉동만두 14파레트
운임 62만원 계산서`;
const A = await openApp({ w: 1200, h: 1000, scale: 2 });
const P = A.page;
await A.tap("오더등록"); await A.wait(1200);
await A.tap("오더스캔"); await P.waitForSelector("textarea[data-os-input]"); await A.wait(900);
const modal = P.locator('div[class*="max-w-[1180px]"]').last();
const LEFT = 'div[class*="rounded-[22px]"]:has(span:text-is("TEXT"))', RIGHT = 'div[class*="rounded-[22px]"]:has(span:text-is("RESULT"))';
await A.shot(modal, `${OUT}/01-empty.png`, { drop: "text=Ctrl + V 로 붙여넣기", box: "textarea[data-os-input]" });
const ta = P.locator("textarea[data-os-input]");
await ta.click(); await ta.fill(ORDER); await A.wait(500);
await A.shot(modal, `${OUT}/02-typed.png`, { box: "textarea[data-os-input]", go: "button:text-is('스캔하기')" });
await A.tap("스캔하기");
await P.waitForFunction(() => !document.querySelector("[data-testid=os-refining]"), null, { timeout: 20000 }).catch(() => console.log("정리 중 표시가 안 사라짐"));
await P.waitForFunction(() => !document.body.innerText.includes("스캔 중"), null, { timeout: 40000 }).catch(() => console.log("스캔 중 표시가 안 사라짐"));
await A.wait(1500);
await A.shot(modal, `${OUT}/03-result.png`, { left: LEFT, right: RIGHT, count: `${RIGHT} span:text-matches("^✓ \\d+$")` });
await A.shot(LEFT, `${OUT}/04-left.png`);
for (const [k, en] of [["05-pickup", "PICKUP"], ["06-drop", "DROP"], ["07-freight", "FREIGHT"]]) {
  const g = P.locator(`div:has(> div > span:text-is('${en}'))`).last();
  await g.scrollIntoViewIfNeeded(); await A.wait(300);
  await A.shot(g, `${OUT}/${k}.png`, {}, 14);
}
console.log((await P.evaluate(() => document.body.innerText.match(/확인할 점[\s\S]{0,200}/)?.[0] || "확인할 점 없음")));
await A.browser.close();
