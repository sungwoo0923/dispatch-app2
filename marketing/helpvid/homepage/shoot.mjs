// ======================= marketing/helpvid/homepage/shoot.mjs =======================
// 🎬 2026-12-05 홈페이지 편집기 사용법 영상 — 장면 찍기(테스트 서버의 편집기를 직접 눌러 가며 1920×1080 화면을 찍는다)
//  준비(가상 테스트 서버 — 실제 데이터 안 건드림)
//   1) Firestore 에뮬레이터(demo-kpflow · 8080)  2) cd landing-site && python3 -m http.server 5500
//   3) VITE_USE_EMULATOR=1 npx vite --port 5362 --host 127.0.0.1   (he-harness.html = 편집기만 띄우는 화면)
//  실행: node marketing/helpvid/homepage/shoot.mjs   → out/scenes.json + out/sNN.png
//  다음: node marketing/helpvid/homepage/build.mjs  (자막 · 표시를 얹어 mp4)
import { createRequire } from "node:module";
import fs from "node:fs"; import path from "node:path"; import url from "node:url";
const require = createRequire(import.meta.url);
const { chromium } = require("playwright");
const HERE = path.dirname(url.fileURLToPath(import.meta.url));
const OUT = path.join(HERE, "out"); fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env.HE_URL || "http://127.0.0.1:5362/he-harness.html";

await fetch("http://127.0.0.1:8080/emulator/v1/projects/demo-kpflow/databases/(default)/documents", { method: "DELETE" }).catch(() => {});
const b = await chromium.launch({ executablePath: process.env.PW_CHROME || (fs.existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined) });
const p = await b.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
await p.route("**/homepageAi", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ result: { text: "배차부터 정산까지, 한 화면에서 끝내세요" } }) }));
await p.goto(BASE); await p.waitForTimeout(8000);
const fr = () => p.frames().find((f) => /kpedit=1/.test(f.url()));
const F = (fn, a) => fr().evaluate(fn, a);
const SP = p.locator('[data-testid="style-panel"]');
const send = (m) => p.evaluate((m) => document.querySelector("iframe").contentWindow.postMessage({ t: "kp:cmd", ...m }, "*"), m).then(() => p.waitForTimeout(600));
const inF = (sel) => fr().locator(sel).first();
const panelTop = () => p.evaluate(() => document.querySelectorAll('[data-testid="style-panel"], [data-testid="style-panel"] *').forEach((e) => { if (e.scrollTop) e.scrollTop = 0; })).then(() => p.waitForTimeout(200));
const box = async (loc, pad = 6) => { const r = await loc.boundingBox(); return r && { x: r.x - pad, y: r.y - pad, w: r.width + pad * 2, h: r.height + pad * 2 }; };

const scenes = [];
let n = 0;
// 장면 하나 — marks: [{ loc, label }] 분홍 상자 + 번호(①②…) · cursor: 마우스 그림 위치(상자 가운데)
async function shot(title, lines, marks = [], opt = {}) {
  await p.waitForTimeout(opt.wait || 500);
  const rects = [];
  for (const m of marks) { const r = m.rect || (await box(m.loc, m.pad)); if (r) rects.push({ ...r, label: m.label || "" }); }
  const f = `s${String(++n).padStart(2, "0")}.png`;
  await p.screenshot({ path: path.join(OUT, f) });
  scenes.push({ f, title, lines, rects, cursor: opt.cursor ?? (rects.length ? rects.length - 1 : -1), path: opt.path || "" });
  console.log("찍음", f, title);
}

// 1) 첫 화면 — 세 부분
await shot("편집기 화면 한눈에 보기", ["왼쪽은 무엇을 할지 고르는 곳,", "가운데는 실제 홈페이지, 오른쪽은 고른 것을 꾸미는 곳이에요."], [
  { loc: p.locator("aside").first(), label: "① 메뉴 · 레이어 · 추가 · AI · 사이트", pad: 0 },
  { loc: p.locator("iframe"), label: "② 홈페이지(누르면 골라져요)", pad: 0 },
  { loc: SP, label: "③ 꾸미기", pad: 0 },
], { cursor: -1, path: "관리자센터 › 브랜드 · 화면 › 홈페이지" });

// 2) 보는 화면
await p.click('[data-chip="logisweb"]'); await p.waitForTimeout(900);
await shot("보는 화면 바꾸기", ["위쪽 칩을 누르면 그 메뉴 화면만 보여요.", "[방문자처럼]을 누르면 손님이 보는 그대로 볼 수 있어요."], [{ loc: p.locator('[data-testid="menu-strip"]'), label: "메뉴별 화면" }]);

// 3) 고르기
const h1 = await F(() => { const el = [...document.querySelectorAll("section h1[data-k], section h2[data-k]")].find((x) => x.getBoundingClientRect().height > 0 && x.getBoundingClientRect().top > 60 && x.getBoundingClientRect().top < 700); return el.dataset.k; });
await inF(`[data-k="${h1}"]`).click({ force: true }); await p.waitForTimeout(700);
await shot("고르기", ["홈페이지에서 바꾸고 싶은 곳을 한 번 누르세요.", "파란 테두리와 함께 바로 쓰는 버튼줄이 떠요."], [{ loc: inF('#kp-edit-ui [data-r="bar"]'), label: "바로 쓰는 버튼줄" }, { loc: inF(`[data-k="${h1}"]`), label: "고른 곳" }]);

// 4) 글 고치기
await inF(`[data-k="${h1}"]`).dblclick({ force: true }); await p.waitForTimeout(400);
await p.keyboard.type("운송 업무를 하나로, 로지스웹"); await p.waitForTimeout(400);
await shot("글 고치기", ["두 번 누르면 바로 글을 고칠 수 있어요.", "일부만 골라 굵게 · 색 · 크기를 바꾸고, 바깥을 누르면 저장돼요."], [{ loc: inF('#kp-edit-ui [data-r="fmt"]'), label: "글 꾸미기" }, { loc: inF(`[data-k="${h1}"]`), label: "글 입력 중" }]);
await p.mouse.click(1900, 30); await p.waitForTimeout(600);

// 5) 오른쪽 꾸미기
const pk = await F(() => { const el = [...document.querySelectorAll("section p[data-k]")].find((x) => x.getBoundingClientRect().height > 0 && x.getBoundingClientRect().top > 200 && x.getBoundingClientRect().top < 800 && x.textContent.trim().length > 15); return el.dataset.k; });
await inF(`[data-k="${pk}"]`).click({ force: true }); await p.waitForTimeout(600);
await SP.locator("button", { hasText: /^큰 제목$/ }).last().click().catch(() => {}); await p.waitForTimeout(500);
const fontBox = SP.locator("text=글씨체").first();
await shot("글씨체 · 크기 · 색", ["오른쪽 [글자]에서 글씨체와 크기를 고르면 바로 바뀌어요.", "색 · 정렬 · 줄 간격도 여기서 바꿔요."], [{ loc: fontBox, label: "글씨체 · 크기" }, { loc: inF(`[data-k="${pk}"]`), label: "바로 바뀜" }]);
await p.keyboard.press("Control+z").catch(() => {});
await p.locator('[data-testid="menu-strip"]').click({ position: { x: 5, y: 5 } }); await p.keyboard.press("Control+z"); await p.waitForTimeout(500);

// 6) 요소 넣기
await p.click('[data-tab="add"]'); await p.waitForTimeout(400);
await inF(`[data-k="${pk}"]`).click({ force: true }); await p.waitForTimeout(500);
await p.locator('[data-add="button"]').first().click(); await p.waitForTimeout(1500);
const added = await F(() => { const s = [...document.querySelectorAll('[data-k^="n"]')].pop(); return s && s.dataset.k; });
await shot("요소 넣기", ["왼쪽 [추가]에서 제목 · 문장 · 사진 · 버튼 등을 누르면 바로 생겨요.", "고른 곳 바로 뒤에, 아무것도 안 골랐으면 지금 보이는 칸 끝에 들어가요."], [{ loc: p.locator('[data-add="button"]').first(), label: "버튼 넣기" }, { loc: inF(`[data-k="${added}"]`), label: "새로 생긴 버튼" }]);

// 7) 섹션 넣기
await p.locator('[data-add="section-cards"]').first().scrollIntoViewIfNeeded();
await p.locator('[data-add="section-cards"]').first().click(); await p.waitForTimeout(1800);
const sec = await F(() => { const s = [...document.querySelectorAll('body > [data-k^="n"]')].pop(); return s && s.dataset.k; });
await shot("섹션(칸) 넣기", ["섹션 틀을 누르면 제목 · 카드가 갖춰진 새 칸이 생겨요.", "글은 두 번 눌러 고치고, 필요 없는 카드는 지우면 돼요."], [{ loc: p.locator('[data-add="section-cards"]').first(), label: "카드 3개 틀" }, { loc: inF(`[data-k="${sec}"]`), label: "새 섹션", pad: 0 }]);

// 8) 복제 · 숨기기 · 삭제
await inF(`[data-k="${added}"]`).click({ force: true }); await p.waitForTimeout(600);
await panelTop();
const iconRow = SP.locator("button", { hasText: /^복제$/ }).first().locator("xpath=..");
await shot("복제 · 숨기기 · 삭제", ["오른쪽 위 버튼으로 복제 · 숨기기 · 삭제를 해요.", "잘못 지워도 Ctrl+Z(되돌리기)로 바로 살릴 수 있어요."], [{ loc: iconRow, label: "복제 · 숨기기 · 삭제" }]);

// 9) 오른쪽 마우스 메뉴
await inF(`[data-k="${pk}"]`).click({ button: "right", force: true }); await p.waitForTimeout(500);
await shot("오른쪽 마우스 메뉴", ["오른쪽 마우스를 누르면 누른 것에 맞는 메뉴가 떠요.", "글은 글 고치기 · AI, 사진은 사진 바꾸기, 상자는 배경 없애기가 나와요."], [{ loc: inF('#kp-edit-ui [data-r="ctx"]'), label: "상황별 메뉴" }]);
await p.keyboard.press("Escape"); await inF("body").press("Escape").catch(() => {});

// 10) 자리 옮기기 — 분홍 손잡이 · 검은 점(살짝 옮기기)
await inF(`[data-k="${pk}"]`).click({ force: true }); await p.waitForTimeout(600);
await shot("자리 옮기기", ["분홍 [끌어서 자리 옮기기]를 잡고 원하는 곳에 놓으면 옮겨져요.", "다른 요소 가운데에 놓으면 두 자리가 서로 바뀌어요. 검은 점은 살짝만 옮길 때 써요."], [{ loc: inF('#kp-edit-ui [data-h="move"]'), label: "살짝 옮기기", pad: 4 }, { loc: inF('#kp-edit-ui [data-h="order"]'), label: "잡고 끌기" }]);

// 11) 배경 없애기 · 상자만 없애기
await send({ cmd: "select", key: "e64", scroll: true }); await p.waitForTimeout(400); await panelTop();
await shot("배경 없애기 · 상자만 없애기", ["[배경 없애기]는 색 · 테두리만 지우고 글은 남겨요.", "[상자만 없애기]는 겉 상자만 빼고 안의 내용을 그 자리에 남겨요."], [
  { loc: SP.locator("button", { hasText: "배경 없애기" }).first(), label: "배경만" },
  { loc: SP.locator("button", { hasText: "상자만 없애기" }).first(), label: "상자만" },
  { loc: inF('[data-k="e64"]'), label: "고른 카드" },
]);

// 12) 여러 개 고르기
await send({ cmd: "select", key: "e57" }); await send({ cmd: "select", key: "e61", add: true }); await send({ cmd: "select", key: "e68", add: true });
await shot("여러 개 함께 고르기", ["Shift를 누른 채 누르면 여러 개를 함께 골라요.", "한 묶음으로 묶거나 줄 · 간격을 똑같이 맞출 수 있어요."], [{ loc: inF('#kp-edit-ui [data-r="bar"]'), label: "묶기 · 줄 맞추기" }, { loc: SP.locator("text=3개 골랐어요").first().locator("xpath=.."), label: "함께 바꾸기" }]);
await send({ cmd: "select", key: "e57" });

// 13) 메뉴 · 속메뉴
await p.click('[data-tab="menu"]'); await p.waitForTimeout(600);
await shot("메뉴 · 속메뉴 만들기", ["[메뉴] 탭에서 메뉴 이름을 바로 고치고 순서를 끌어서 바꿔요.", "[+ 속메뉴 만들기]를 누르면 틀을 골라 새 화면이 만들어져요."], [{ loc: p.locator('[data-menu-card="logisweb"]'), label: "메뉴 카드", pad: 2 }, { loc: p.locator("button", { hasText: "상단 메뉴 만들기" }).first(), label: "새 상단 메뉴" }]);

// 14) 레이어
await p.click('[data-tab="layer"]'); await p.waitForTimeout(800);
await shot("레이어 — 전체 구조", ["[레이어]는 홈페이지를 목록으로 보여 줘요.", "작아서 누르기 힘든 것도 여기서 고르고, 끌어서 순서를 바꿔요."], [{ loc: p.locator("aside").first(), label: "구조 목록", pad: 0 }]);

// 15) AI
await p.click('[data-tab="ai"]'); await p.waitForTimeout(800);
await shot("AI 기능", ["[AI] 탭에서 문구 쓰기 · 다듬기 · 번역, 섹션 만들기를 맡길 수 있어요.", "검색 설정 · 색 조합 추천 · 홈페이지 점검도 있어요."], [{ loc: p.locator("aside").first(), label: "AI 도우미", pad: 0 }]);

// 16) 기기별 보기
await p.click('button[title="모바일"]'); await p.waitForTimeout(1500);
await shot("PC · 태블릿 · 모바일", ["위쪽에서 기기를 바꾸면 그 화면 크기로 보여요.", "모바일에서 바꾼 크기 · 위치는 모바일에만 적용돼요."], [{ loc: p.locator('button[title="모바일"]').locator("xpath=.."), label: "기기 바꾸기" }, { loc: p.locator("iframe"), label: "모바일 화면", pad: 0 }]);
await p.click('button[title="PC"]'); await p.waitForTimeout(1200);

// 17) 저장 · 게시
await shot("되돌리기 · 저장 · 게시하기", ["바꾼 내용은 자동으로 임시 저장돼요. 손님에게는 아직 안 보여요.", "다 고쳤으면 [게시하기]를 눌러야 실제 홈페이지에 반영돼요."], [
  { loc: p.locator("button", { hasText: "되돌리기" }).first(), label: "되돌리기" },
  { loc: p.locator("text=저장").first(), label: "임시 저장" },
  { loc: p.locator("button", { hasText: "게시하기" }).first(), label: "게시하기" },
], { cursor: 2 });

fs.writeFileSync(path.join(OUT, "scenes.json"), JSON.stringify(scenes, null, 1));
console.log("장면", scenes.length);
await b.close();
