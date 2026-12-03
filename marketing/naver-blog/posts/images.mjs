// 사용: node marketing/naver-blog/posts/images.mjs [글폴더이름 ...]   (없으면 전부)
// 각 글의 사진을 만든다 — 표지 · 정리 카드(블로그 카드 틀), 휴대폰 표지(src/scenes.html#cardp), 빨간 네모 화면 캡처(shot.html), 글 아래 배너(복사)
import { createRequire } from "node:module";
import fs from "node:fs"; import path from "node:path"; import url from "node:url";
const { chromium } = createRequire(import.meta.url)("playwright");
const HERE = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../../..");
const href = (p) => url.pathToFileURL(path.join(ROOT, p)).href;
const IMG = (f) => href(f.includes("/") ? f : "landing-site/img/" + f);
const S = (src, x, y, w, h, boxes = [], o = {}) => ({ t: "shot", src, x, y, w, h, boxes, ...o });
const B = (x, y, w, h, label, o = {}) => ({ x, y, w, h, label, ...o });
const CARD = (c) => ({ t: "card", c });
const END = { t: "copy", from: "marketing/naver-blog/05-post-end-banner.png" };

// 글 폴더 → 주소(slug) · 사진은 public/blog-img/<주소>/ 에 만든다(관리자센터 · 네이버 복사 · 홈페이지 블로그가 같이 쓴다)
export const SLUGS = { "00-intro": "logisweb-intro", "01-gps-control": "gps-call-zero", "02-month-end-settle": "settle-no-excel", "03-fare-lookup": "fare-lookup-history", "04-driver-app": "driver-app-guide", "05-approval": "e-approval-mobile", "06-excel-vs-tms": "excel-dispatch-switch" };
export const POSTS = {
  "00-intro": [
    CARD({ kind: "cover", cat: "로지스웹 소개", title: "배차팀장이 직접 만든\n**배차프로그램**", sub: "배차부터 정산까지, 운송사 업무를 한 화면에서", img: "real-home.jpg", label: "LogisWeb · 홈 대시보드", crop: "30% 0%" }),
    S("real-home.jpg", 0, 80, 2000, 1120, [B(340, 300, 1590, 190, "출근하면 오늘 상황이 첫 화면에", { at: "bottom", dx: 200 })]),
    S("real-dispatch.jpg", 0, 0, 2000, 700, [B(481, 257, 108, 36, "카톡 오더는 여기에 붙여넣기", { at: "bottom" }), B(593, 257, 98, 36, "운임조회", { at: "top" })]),
    S("real-board.jpg", 0, 80, 2000, 1120, [B(66, 236, 760, 52, "여럿이 같이 봐도 실시간으로", { at: "bottom" })]),
    S("real-livemap.jpg", 0, 0, 2000, 1200, [B(1060, 120, 900, 1060, "기사님 위치가 지도에", { at: "top", dx: 300 })]),
    { t: "cardp", c: { cat: "기사앱", title: "기사님은 **앱 하나**로", sub: "오더 · 길안내 · 인수증 사진 · 운행기록", p1: href("marketing/naver-blog/posts/_src/driver-order.jpg") + "@50% 0%", p2: href("marketing/naver-blog/posts/_src/driver-home.jpg") + "@50% 0%" } },
    CARD({ kind: "points", cat: "한눈에 정리", title: "로지스웹으로 **이렇게**", points: [["오더 등록 · 배차", "카톡 붙여넣기 · 운임조회 · 실시간 현황"], ["관제 · 기사앱", "위치 · 상하차 자동 · 인수증 사진"], ["정산 · 매출", "청구 · 기사 지급 · 매출 대시보드"], ["전자결재 · 사내 업무", "결재 · 연차 · 메신저 · 게시판"]] }),
    END,
  ],
  "01-gps-control": [
    CARD({ kind: "cover", cat: "지입차 관제", title: "\"기사님 어디세요?\"\n이제 **지도 한 번**으로", img: "real-livemap.jpg", label: "LogisWeb · 지입차 실시간 위치", crop: "55% 20%" }),
    S("real-control.jpg", 0, 80, 2000, 1120, [B(1000, 610, 930, 580, "기사님 위치가 지도에 그대로", { dx: 420 }), B(350, 500, 1180, 50, "상태가 알아서 바뀌어요", { at: "top" })]),
    S("real-livemap.jpg", 0, 0, 1050, 1200, [B(30, 325, 470, 190, "누르면 오더 · 속도 · 갱신 시각", { at: "bottom" })], { out: 1200 }),
    S("m-control.jpg", 0, 0, 780, 1328, [], { out: 900 }),
    S("m-driver-order.jpg", 0, 400, 780, 928, [B(40, 1095, 700, 110, "인수증 사진은 여기서", { at: "top" })], { out: 900, fs: 30 }),
    END,
  ],
  "02-month-end-settle": [
    CARD({ kind: "cover", cat: "월말 정산", title: "월말 정산,\n**엑셀 취합 없이**", img: "real-settle.jpg", label: "LogisWeb · 정산관리", crop: "0% 12%" }),
    S("real-settle.jpg", 0, 80, 2000, 800, [B(370, 400, 1550, 260, "기사님별 금액이 자동 계산", { at: "top", dx: 600 }), B(1504, 768, 258, 56, "한 번에 발송", { at: "bottom" })]),
    S("real-revenue.jpg", 0, 80, 2000, 1120, [B(340, 388, 1590, 154, "이번 달 매출 · 수익 · 월말 예상", { at: "bottom", dx: 300 })]),
    CARD({ kind: "points", cat: "정산 흐름 정리", title: "정산은 **이렇게** 이어져요", points: [["거래처 청구", "거래명세서 PDF · 엑셀 · 메일"], ["기사 지급", "지입 기사 지급명세서 일괄 계산 · 기사앱 발송"], ["대량이체 파일", "은행에 올릴 파일을 바로"], ["월 마감 점검", "빠진 건 없는지 마감 전에 확인"]] }),
    END,
  ],
  "03-fare-lookup": [
    CARD({ kind: "cover", cat: "운임 조회", title: "\"이 구간 얼마 받아요?\"\n**지난 운임**이 답해요", img: "real-fare.jpg", label: "LogisWeb · 운임조회", crop: "50% 30%" }),
    S("real-fare.jpg", 0, 80, 2000, 1120, [B(474, 306, 1472, 104, "최저 · 평균 · 최고 운임이 한 줄에", { at: "bottom", dx: 300 }), B(1630, 172, 280, 66, "자사 / 전국 운임", { at: "bottom" }), B(56, 330, 380, 420, "거래처 · 상하차지로 검색", { at: "bottom" })]),
    S("real-dispatch.jpg", 0, 0, 2000, 700, [B(593, 257, 98, 36, "오더 쓰다가 바로 [운임조회]", { at: "bottom" }), B(800, 18, 48, 40, "위 메뉴 [운임]", { at: "bottom", dx: -40 })]),
    END,
  ],
  "04-driver-app": [
    { t: "cardp", c: { cat: "기사앱", title: "기사님 휴대폰에\n**앱 하나만** 깔면", sub: "오더 · 길안내 · 인수증 사진 · 운행기록", p1: href("marketing/naver-blog/posts/_src/driver-order.jpg") + "@50% 0%", p2: href("marketing/naver-blog/posts/_src/driver-home.jpg") + "@50% 0%" } },
    S("public/guide/driver-install-android.jpg", 0, 0, 1080, 1420, [], { out: 1080 }),
    S("public/guide/driver-install-iphone.jpg", 0, 0, 1080, 1500, [], { out: 1080 }),
    S("m-driver.jpg", 0, 300, 780, 1028, [B(30, 440, 720, 150, "회사에 낼 서류도 앱으로", { at: "top" })], { out: 900, fs: 30 }),
    S("m-driver-order.jpg", 0, 400, 780, 928, [B(640, 540, 110, 50, "길안내", { at: "top" }), B(40, 1095, 700, 110, "상차 · 하차 사진", { at: "top" })], { out: 900, fs: 30 }),
    END,
  ],
  "05-approval": [
    CARD({ kind: "cover", cat: "전자결재", title: "결재판 들고\n**사무실 돌지 마세요**", img: "real-approval.jpg", label: "LogisWeb · 결재함", crop: "50% 100%" }),
    S("real-approval.jpg", 1000, 80, 1000, 1120, [B(1550, 700, 400, 250, "의견 쓰고 승인 · 반려", { at: "top" })], { out: 1200 }),
    S("m-approval.jpg", 0, 0, 780, 1328, [B(20, 292, 740, 205, "휴대폰으로 바로 결재", { at: "top" })], { out: 900, fs: 30 }),
    CARD({ kind: "points", cat: "전자결재 정리", title: "운송사에 맞춘 **결재**", points: [["운송 실무 양식 31종", "운임 변경 · 유류비 · 사고 · 연차 등"], ["결재선 · 전자 도장", "기안 → 팀장 → 대표, 순서대로"], ["휴대폰 알림으로 승인", "밖에 있어도 바로 결재"], ["연차는 자동 차감", "승인되면 남은 연차가 알아서"]] }),
    END,
  ],
  "06-excel-vs-tms": [
    CARD({ kind: "vs", cat: "엑셀 배차 vs 배차프로그램", title: "엑셀로 버티는 중이라면\n**이것만** 비교해 보세요", aTitle: "엑셀 · 카톡", a: ["파일 하나에 한 명씩", "합계는 월말에 따로", "누가 고쳤는지 모름", "기사 위치는 전화로"], bTitle: "LogisWeb", b: ["여럿이 같이 실시간", "운임 합계 바로바로", "변경 이력 남음", "지도에서 바로 확인"] }),
    S("real-board.jpg", 0, 80, 2000, 1120, [B(66, 236, 760, 52, "총 건수 · 청구 · 기사 · 수수료 합계", { at: "bottom" })]),
    S("real-home.jpg", 0, 80, 2000, 1120, [B(340, 300, 1590, 190, "오늘 접수 · 매출 · 수익이 첫 화면에", { at: "bottom", dx: 200 })]),
    END,
  ],
};

if (process.argv[1] === url.fileURLToPath(import.meta.url)) {
  const only = process.argv.slice(2);
  const browser = await chromium.launch(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {});
  for (const [dir, list] of Object.entries(POSTS)) {
    if (only.length && !only.includes(dir)) continue;
    const out = path.join(ROOT, "public/blog-img", SLUGS[dir]); fs.mkdirSync(out, { recursive: true });
    for (let i = 0; i < list.length; i++) {
      const j = list[i]; const n = String(i + 1).padStart(2, "0");
      if (j.t === "copy") { fs.copyFileSync(path.join(ROOT, j.from), path.join(out, `${n}.png`)); continue; }
      const file = path.join(out, `${n}.jpg`);
      const page = await browser.newPage({ viewport: { width: 1080, height: 1080 } });
      if (j.t === "card" && j.c.kind === "cover") { await page.setViewportSize({ width: 1400, height: 1200 }); await page.goto(href("marketing/naver-blog/src/scenes.html") + "#" + encodeURIComponent("card|" + JSON.stringify(j.c))); await page.evaluate(() => window.__ready); await page.waitForTimeout(400); await (await page.$(".scene.on")).screenshot({ path: file, type: "jpeg", quality: 90 }); }
      else if (j.t === "card") { await page.goto(href("marketing/blog/templates/card.html") + "#" + encodeURIComponent(JSON.stringify(j.c))); await page.evaluate(() => window.__done); await page.waitForTimeout(300); await page.screenshot({ path: file, type: "jpeg", quality: 90 }); }
      else if (j.t === "cardp") { await page.setViewportSize({ width: 1400, height: 1200 }); await page.goto(href("marketing/naver-blog/src/scenes.html") + "#" + encodeURIComponent("cardp|" + JSON.stringify(j.c))); await page.evaluate(() => window.__ready); await page.waitForTimeout(400); await (await page.$(".scene.on")).screenshot({ path: file, type: "jpeg", quality: 90 }); }
      else { const spec = { ...j, src: IMG(j.src) }; await page.setViewportSize({ width: spec.out || 1600, height: 1000 }); await page.goto(href("marketing/naver-blog/posts/shot.html") + "#" + encodeURIComponent(JSON.stringify(spec))); await page.evaluate(() => window.__done); await page.waitForTimeout(200); await (await page.$("#v")).screenshot({ path: file, type: "jpeg", quality: 90 }); }
      await page.close();
    }
    console.log("✓", dir, list.length, "장");
  }
  await browser.close();
}
