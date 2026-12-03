// marketing/video/capture/lib.mjs — 숏츠용 실제 화면 캡처(데모 데이터 · 2배 해상도)
// 개발 서버(npx vite --port 5173)를 켜 두고 쓴다. 화면을 꾸미지 않고 실제 프로그램을 띄워 필요한 부분만 통째로 찍는다.
// 이름 바꾸기: 데모 데이터에 실존 회사와 겹칠 수 있는 이름이 있어, 화면에 나오기 전에 가상 이름으로 바꾼다(프로그램 코드는 안 바꿈).
import { createRequire } from "node:module";
import fs from "node:fs"; import path from "node:path";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
export const BASE = process.env.KP_BASE || "http://127.0.0.1:5173";
export const SWAP = [
  ["둘러보기님", "김과장님"], ["한빛로지스 둘러보기", "한빛로지스"],
  ["대성식품", "한결푸드"], ["대성유통", "한결유통"], ["대성로지텍", "한결로지텍"], ["대성운수", "한결운수"],
  ["동원로지스", "새길로지스"], ["동남글로벌로지스", "새길글로벌로지스"], ["오성전자", "누리전자"], ["세진전자", "누리전자"],
  ["엘림디스플레이", "누리디스플레이"], ["현성모터스", "가온모터스"], ["바로마켓", "다온마켓"], ["그린팜", "가람팜"],
  ["샘터물류", "가람물류"], ["애터미", "다온헬스"], ["만세보령", "온새약품"], ["맑은샘음료", "가람음료"], ["새한식품", "온담식품"],
  ["고려해운(KMTC)", "한결해운"], ["고려해운", "한결해운"], ["대한항공", "한결에어"], ["미래전자부품", "누리전자부품"], ["코스모링", "다온케미칼"],
  ["에이제이", "가온상사"],
];
const CLEAN = (swap) => {
  const css = document.createElement("style");
  css.textContent = "[data-kp-hide]{display:none!important} *{caret-color:transparent!important} ::-webkit-scrollbar{width:0!important;height:0!important}";
  document.head.appendChild(css);
  const fix = () => {
    for (const el of document.querySelectorAll("div,span")) {
      if (el.dataset.kpHide !== undefined) continue;
      const t = el.textContent || "";
      if (el.children.length < 4 && (t.includes("승인 전이라 저장되지 않습니다") || t.includes("둘러보기에서는 저장되지"))) {
        let p = el; while (p && getComputedStyle(p).position !== "fixed") p = p.parentElement;
        (p || el).setAttribute("data-kp-hide", "");
      }
    }
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) { if (n.nodeValue === "둘러보기") n.nodeValue = ""; for (const [a, b] of swap) if (n.nodeValue.includes(a)) n.nodeValue = n.nodeValue.replaceAll(a, b); }
    for (const el of document.querySelectorAll("input,textarea")) for (const [a, b] of swap) if (el.value && el.value.includes(a)) el.value = el.value.replaceAll(a, b);
  };
  fix(); new MutationObserver(fix).observe(document.body, { childList: true, subtree: true, characterData: true });
  window.__kpToasts = (on) => { document.querySelectorAll("[data-kp-toast]").forEach((t) => { let p = t; while (p && getComputedStyle(p).position !== "fixed") p = p.parentElement; if (p) p.style.visibility = on ? "visible" : "hidden"; }); };
};
export async function openApp({ w = 1440, h = 900, scale = 2, mobile = false, url = "", at = null } = {}) {
  const browser = await chromium.launch({ executablePath: process.env.KP_CHROME || "/opt/pw-browsers/chromium" });
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale, isMobile: mobile, hasTouch: mobile, timezoneId: "Asia/Seoul", locale: "ko-KR" });
  if (at) await page.clock.setFixedTime(new Date(at)); // 화면에 나오는 시계를 이야기에 맞춘다(예: 월요일 오전 9:00)
  await page.addInitScript(() => { try { sessionStorage.setItem("kpZoomNoticeOff", "1"); } catch {} });
  // 이 작업 환경은 지도 주소 확인 서버에 닿지 않는다 → 실제 서비스처럼 "지도 확인됨"이 나오도록 주소 확인 응답만 흉내 낸다
  await page.route("https://apis.openapi.sk.com/tmap/geo/fullAddrGeo**", (r) => {
    const a = decodeURIComponent((r.request().url().split("fullAddr=")[1] || "")).replace(/\+/g, " ").split(/\s+/);
    const SIDO = { 인천: "인천광역시", 경기: "경기도", 부산: "부산광역시", 서울: "서울특별시", 대구: "대구광역시", 충남: "충청남도", 충북: "충청북도", 경북: "경상북도", 경남: "경상남도", 전남: "전라남도", 전북: "전북특별자치도", 강원: "강원특별자치도", 광주: "광주광역시", 대전: "대전광역시", 울산: "울산광역시", 세종: "세종특별자치시" };
    const c = { city_do: SIDO[a[0]] || a[0], gu_gun: a[1] || "", legalDong: a[2] || "", bunji: a[3] || "1", lat: "37.4", lon: "126.9", matchFlag: "M31" };
    r.fulfill({ contentType: "application/json", body: JSON.stringify({ coordinateInfo: { coordinate: [c] } }) });
  });
  await page.route(/cdn\.jsdelivr\.net|fonts\.googleapis|fonts\.gstatic/, (r) => r.abort());
  await page.addInitScript(`document.addEventListener("DOMContentLoaded", () => (${CLEAN.toString()})(${JSON.stringify(SWAP)}))`);
  await page.goto(`${BASE}${url || "/preview?demo=1&co=" + encodeURIComponent("한빛로지스") + "&plan=pro"}`);
  const ready = () => page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => b.innerText.trim() === "HOME"), null, { timeout: 120000 });
  if (!url) { await ready(); await page.waitForTimeout(3500); await ready(); } // 처음 열 때 "최신 버전으로 업데이트" 새로고침이 한 번 일어난다
  await page.waitForTimeout(1200);

  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1500);
  await page.evaluate(() => window.__kpToasts && window.__kpToasts(false));
  const api = {
    page, browser,
    wait: (ms) => page.waitForTimeout(ms),
    btn: (text) => page.evaluate((t) => { const b = [...document.querySelectorAll("button,a,[role=button]")].find((e) => e.innerText.trim() === t); if (b) b.click(); return !!b; }, text),
    // 버튼이 나타날 때까지 기다렸다 누른다
    async tap(text, timeout = 20000) {
      await page.waitForFunction((t) => [...document.querySelectorAll("button,a,[role=button]")].some((e) => e.innerText.trim() === t), text, { timeout });
      await page.evaluate((t) => [...document.querySelectorAll("button,a,[role=button]")].find((e) => e.innerText.trim() === t).click(), text);
      await page.waitForTimeout(700);
    },
    // 글자로 요소를 찾아, 조건(cond)을 만족할 때까지 부모로 올라가 그 상자를 [data-cap=key] 로 표시
    async pick(key, text, cond = {}) {
      const ok = await page.evaluate(({ key, text, cond }) => {
        const all = [...document.querySelectorAll("body *")].filter((e) => e.children.length < 3 && (e.innerText || "").trim().startsWith(text) && e.offsetParent);
        for (const st of all) {
          let e = st;
          while (e && e !== document.body) {
            const r = e.getBoundingClientRect(); const t = e.innerText || "";
            if ((!cond.minW || r.width >= cond.minW) && (!cond.has || cond.has.every((h) => t.includes(h))) && (!cond.minH || r.height >= cond.minH)) { e.setAttribute("data-cap", key); return true; }
            e = e.parentElement;
          }
        }
        return false;
      }, { key, text, cond });
      if (!ok) throw new Error("못 찾음: " + text);
      return page.locator(`[data-cap="${key}"]`).first();
    },
    buttons: () => page.evaluate(() => [...document.querySelectorAll("button")].map((b) => b.innerText.trim().replace(/\s+/g, " ")).filter(Boolean)),
    // 요소 하나를 통째로(잘리지 않게) 찍고, 그 안 강조할 곳의 위치(요소 기준 비율)를 같이 저장
    async shot(sel, file, marks = {}, pad = 0) {
      await page.evaluate(() => window.__kpToasts && window.__kpToasts(false));
      const el = typeof sel === "string" ? page.locator(sel).first() : sel;
      const box = await el.boundingBox();
      if (pad) {
        await el.scrollIntoViewIfNeeded(); const b2 = await el.boundingBox(); Object.assign(box, b2);
        box.x -= pad; box.y -= pad; box.width += pad * 2; box.height += pad * 2;
        await page.screenshot({ path: file, clip: box, animations: "disabled" });
      } else await el.screenshot({ path: file, animations: "disabled" });
      const out = { w: box.width, h: box.height, marks: {} };
      for (const [k, s] of Object.entries(marks)) {
        const m = typeof s === "string" ? page.locator(s).first() : s; const b = await m.boundingBox().catch(() => null);
        if (b) out.marks[k] = { x: (b.x - box.x) / box.width, y: (b.y - box.y) / box.height, w: b.width / box.width, h: b.height / box.height };
      }
      fs.writeFileSync(file.replace(/\.png$/, ".json"), JSON.stringify(out, null, 1));
      console.log("📸", path.basename(file), Math.round(box.width) + "×" + Math.round(box.height), Object.keys(out.marks).join(","));
      return out;
    },
  };
  return api;
}
