// ======================= marketing/helpvid/episodes/ep03.mjs =======================
// 🎬 EP03 실시간배차현황 — 2026-11-30 새 화면(관제센터 · 추천 기사 [숫자 ▾] · 엑셀 관리)
//  찍기 전: docs/landing-capture 시드(오늘 오더 demo-live0~7 = moving.mjs) — 수락 · 거절 알림은 seed/ack.mjs 로 흉내 낸다
//  대본 형식은 episodes/ep02.mjs 맨 위 설명과 같다
import { execSync } from "node:child_process";
import path from "node:path"; import url from "node:url";
const HERE = path.dirname(url.fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../../..");
const upTo = (text, minH, minW = 0) => new Function(`return (d) => { let e = [...d.querySelectorAll('*')].find((x) => x.childElementCount <= 1 && x.textContent.trim().startsWith(${JSON.stringify(text)}) && x.getBoundingClientRect().width); while (e && (e.getBoundingClientRect().height < ${minH} || e.getBoundingClientRect().width < ${minW})) e = e.parentElement; return e; }`)();
const tagText = (id, text, minH, minW) => ({ do: "tag", id, fn: upTo(text, minH, minW) });
const vis = (re) => (pg) => pg.getByText(re).filter({ visible: true }).first();
const esc = { do: "run", fn: async (pg, { wait }) => { await pg.keyboard.press("Escape"); await wait(700); await pg.keyboard.press("Escape"); await wait(700); } };
const ack = (k) => ({ do: "run", fn: async (pg, { wait }) => { execSync(`node ${path.join(HERE, "../seed/ack.mjs")} ${k}`, { stdio: "ignore" }); await wait(4000); } });
// 배차중 줄의 차량번호 칸에 이름표(plate_cell) — 열 순서는 머리글에서 찾는다
const tagPlateCell = (id, nth = 0) => ({ do: "tag", id, fn: new Function(`return (d) => { const th = [...d.querySelectorAll("thead th")]; const pi = th.findIndex((t) => t.innerText.trim().startsWith("차량번호")); const si = th.findIndex((t) => t.innerText.trim().startsWith("배차상태")); const rows = [...d.querySelectorAll("tbody tr")].filter((r) => (r.children[si]?.innerText || "").includes("배차중")); const r = rows[${nth}]; return r ? r.children[pi] : null; }`)() });
// 창이 뜰 때까지 기다리기(최대 10초)
const waitFor = (re) => ({ do: "run", fn: async (pg, { wait }) => { await pg.getByText(re).first().waitFor({ state: "visible", timeout: 10000 }).catch(() => {}); await wait(500); } });
// 알림(토스트) 상자 — 그 글자가 들어 있는 가장 작은 상자(높이 60 이상)
const tagToast = (id, word) => ({ do: "tag", id, fn: new Function(`return (d) => [...d.querySelectorAll("div")].filter((e) => (e.innerText || "").includes(${JSON.stringify(word)}) && e.getBoundingClientRect().height >= 60 && e.getBoundingClientRect().width < 600).sort((a, b) => a.getBoundingClientRect().width * a.getBoundingClientRect().height - b.getBoundingClientRect().width * b.getBoundingClientRect().height)[0]`)() });
const checkRows = (n) => ({ do: "run", fn: async (pg, { wait }) => { const c = pg.locator("tbody input[type=checkbox]"); for (let i = 0; i < n; i++) await c.nth(i).check().catch(() => {}); await wait(800); } });
const uncheck = { do: "run", fn: async (pg, { wait }) => { await vis(/^선택초기화/)(pg).click().catch(() => {}); await wait(700); } };

export default {
  meta: {
    eyebrow: "EP03 · 실시간배차현황",
    title: "오늘 배차를<br>한 화면에서 끝내기",
    sub: "수락 · 거절 알림 · 관제센터 · 표에서 바로 배차 · 추천 기사 · 일괄수정 · 기사복사",
    chapters: ["화면 보기", "수락 · 거절 알림", "표에서 바로 배차", "여러 건 한 번에"],
    summary: [
      { tag: "F2", title: "실시간배차현황", text: "어제 · 당일 · 내일 오더" },
      { tag: "알림", title: "수락 · 거절", text: "거절하면 자동으로 배차중" },
      { tag: "Enter", title: "표에서 바로 배차", text: "차량번호 넣고 Enter" },
      { tag: "우클릭", title: "일괄수정·복사", text: "여러 건을 한 번에" },
    ],
  },
  chapterSubs: ["F2 · 어제 · 당일 · 내일 · 관제센터", "기사앱에서 누르면 바로 와요", "차량번호 넣고 Enter · 추천 기사", "오른쪽 클릭 · 일괄수정 · 기사복사"],
  intro: { reuse: "intro" },
  outro: { reuse: "outro" },
  start: async () => { execSync("node moving.mjs", { cwd: path.join(ROOT, "docs/landing-capture"), stdio: "ignore" }); },
  segs: [
    // ── 1장 화면 보기 ──
    { id: "s1", ch: 1, reuse: "s1", caps: ["F2를 누르면 실시간배차현황이 열려요.", "[어제 · 당일 · 내일]로 날짜를 바꿔 봐요."],
      steps: [
        { do: "shot", id: "home" }, { do: "key", k: "F2", label: "실시간배차현황", at: 0.02, to: 0.35 },
        { do: "run", fn: async (pg, { wait }) => { await pg.keyboard.press("F2"); await wait(5000); } },
        { do: "shot", id: "live", at: 0.12 },
        { do: "hl", id: "tabs", sel: [vis(/^어제$/), vis(/^내일$/)], at: 0.5 },
      ] },
    { id: "s2", ch: 1, reuse: "s2", caps: ["표에는 오더가 실시간으로 올라와요.", "다른 직원이 등록 · 수정한 것도 새로고침 없이 바로 보여요."],
      steps: [{ do: "hl", id: "table_v", sel: "table >> nth=0", at: 0.1 }] },
    { id: "s2b", ch: 1, say: "표 위의 관제센터를 누르면, 늦을 것 같은 차나 문제가 있는 차를 지도에서 바로 볼 수 있어요.",
      caps: ["[관제센터] → 늦을 것 같은 차 · 문제 있는 차를 지도에서 바로"],
      steps: [{ do: "hl", id: "ctl_btn", sel: vis(/^관제센터/), at: 0.05, to: 0.3 }, { do: "click", id: "ctl", sel: vis(/^관제센터/), wait: 3500, at: 0.32 }, esc] },
    // ── 2장 수락 · 거절 알림 ──
    { id: "s3", ch: 2, reuse: "s3", caps: ["기사님이 앱에서 수락하면 오른쪽 아래에 알림이 떠요.", "[보기]를 누르면 그 오더 줄로 바로 가요."],
      steps: [ack("accept"), { do: "shot", id: "toast_a", at: 0.3 }, { do: "hl", id: "toast_acc", sel: [vis(/수락했습니다/), (pg) => pg.getByRole("button", { name: "보기", exact: true }).last()], at: 0.35 }] },
    { id: "s4", ch: 2, reuse: "s4", caps: ["거절하면 사유까지 함께 와요.", "차량 정보는 자동으로 비워지고 배차중으로 돌아가요. 바로 다른 차를 넣으면 돼요."],
      steps: [ack("reject"), { do: "shot", id: "toast_r", at: 0.1 }, waitFor(/거절했습니다/), tagToast("tr", "거절했습니다"), { do: "hl", id: "toast_rej", sel: "[data-hv=tr]", at: 0.15 }] },
    { id: "s5", ch: 2, reuse: "s5", caps: ["알림은 내가 등록 · 배차한 오더만 와요. 관리자는 전체 알림을 켤 수 있어요.", "[상차 2시간 이내 미배차] → 표 위에 따로 모이고, 누르면 펼쳐져요.", "상차 30분 전까지 미배차면 소리로 알려 줘요."],
      steps: [{ do: "panel", title: "알림, 이것만 알아 두세요", lines: ["내가 등록 · 배차한 오더 알림만 와요", "관리자는 '모든 담당자 오더' 알림을 켤 수 있어요", "표 위 [상차 2시간 이내 미배차] → 눌러서 목록 보기", "상차 30분 전까지 미배차면 소리로 알려 줘요"], at: 0 }] },
    // ── 3장 표에서 바로 배차 ──
    { id: "s6", ch: 3, reuse: "s6", caps: ["오더를 열지 않고 표에서 바로 배차할 수 있어요.", "차량번호 칸에 넣고 Enter → 배차, 지우고 Enter → 취소예요."],
      steps: [
        esc, { do: "shot", id: "clean" },
        tagPlateCell("pc"),
        { do: "camsel", sel: "[data-hv=pc]", minW: 1000, at: 0.15 },
        { do: "click", id: "cell_focus", sel: "[data-hv=pc]", wait: 900, at: 0.3 },
        { do: "type", id: "cell_type", sel: "[data-hv=pc]", click: false, keys: true, text: "경기90사4127", every: 99, key: "Enter", wait: 2500, at: 0.4 },
        waitFor(/^확인 \(배차완료\)/),
        { do: "hl", id: "drv_ok", sel: vis(/^확인 \(배차완료\)/), optional: true, at: 0.55, to: 0.68 },
        { do: "click", id: "assign_ok", sel: vis(/^확인 \(배차완료\)/), optional: true, wait: 2000, at: 0.7 },
        { do: "hl", id: "cell", sel: "[data-hv=pc]", at: 0.76 },
      ] },
    { id: "s6b", ch: 3, say: "차량번호 칸 옆에 있는 숫자 버튼을 누르면 추천 기사 목록이 떠요. 같은 구간을 뛰어 본 기사님이 위에 오니까, 골라만 주면 돼요.",
      caps: ["차량번호 칸의 [숫자 ▾] → 추천 기사", "같은 구간을 뛰어 본 기사님이 위에 — 골라만 주면 돼요"],
      steps: [
        tagPlateCell("pc2"),
        { do: "tag", id: "rec_btn", fn: (d) => { const c = d.querySelector("[data-hv=pc2]"); return c ? [...c.querySelectorAll("button")].find((b) => /\d/.test(b.innerText)) : null; } },
        { do: "camsel", sel: "[data-hv=pc2]", minW: 1000, at: 0 },
        { do: "hl", id: "rec_btn_hl", sel: "[data-hv=rec_btn]", at: 0.1, to: 0.35 },
        { do: "click", id: "rec_open", sel: "[data-hv=rec_btn]", wait: 2000, at: 0.38 },
        esc,
      ] },
    { id: "s7", ch: 3, reuse: "s7", caps: ["처음 보는 차량번호면 확인 창이 떠요.", "[빠른 기사 등록]을 누르면 기사관리에 바로 저장돼요."],
      steps: [
        tagPlateCell("pc3"),
        { do: "click", id: "cell3", sel: "[data-hv=pc3]", wait: 900, at: 0.02 },
        { do: "type", id: "newplate", sel: "[data-hv=pc3]", click: false, keys: true, text: `서울87바${4000 + Math.floor(Math.random() * 5000)}`, every: 99, key: "Enter", wait: 2500, at: 0.05 },
        waitFor(/빠른 기사 등록/),
        { do: "hl", id: "newdrv_btn", sel: vis(/빠른 기사 등록/), optional: true, at: 0.4 },
        esc,
      ] },
    { id: "s8", ch: 3, reuse: "s8", caps: ["앱 쓰는 지입 기사님께 배정하면 '승인대기' + 앱 알림이 가요.", "수락 → 배차완료, 거절 → 배차중", "차량번호를 지우면 취소 알림도 가요."],
      steps: [{ do: "shot", id: "clean2" }, { do: "panel", title: "지입 · 직영 · 임대 기사님(기사앱)", lines: ["배정하면 '승인대기' + 기사앱 알림", "수락하면 배차완료, 거절하면 다시 배차중", "차량번호를 지우면 '배차가 취소되었습니다' 알림"], at: 0 }] },
    { id: "s8b", ch: 3, reuse: "s8b", caps: ["모든 기사님이 앱을 쓰진 않아요", "지입 · 직영 · 임대는 기사앱, 용차는 외부 화물 콜", "콜 잡은 차량번호만 표에 넣고 Enter", "처음 보는 차는 빠른 기사 등록 한 번 → 다음부턴 번호만"],
      steps: [{ do: "panel", title: "용차는 이렇게 정리해요", lines: ["용차 기사님은 기사앱을 쓰지 않아요", "외부 화물 콜에서 잡은 차 → 차량번호만 표에 넣고 Enter", "처음 보는 차는 빠른 기사 등록으로 한 번만 저장", "다음부터는 번호만 쳐도 기사 정보 · 정산까지 이어져요"], at: 0 }] },
    // ── 4장 여러 건 한 번에 ──
    { id: "s9", ch: 4, reuse: "s9", caps: ["오더 줄에서 마우스 오른쪽 버튼", "메뉴가 떠요", "맨 위 [기사복사] → 거래처에 보낼 문구로 복사", "수정 · 운임조회 · 문자까지 · 열린 채 Delete = 삭제"],
      steps: [
        { do: "shot", id: "pre_ctx" },
        { do: "run", fn: async (pg, { wait }) => { await pg.locator("tbody tr").nth(1).click({ button: "right", position: { x: 420, y: 12 } }); await wait(1200); } },
        { do: "shot", id: "ctx", at: 0.15 },
        tagText("ctxm", "기사복사", 220), { do: "hl", id: "ctx_menu", sel: "[data-hv=ctxm]", at: 0.25, to: 0.45 },
        { do: "hl", id: "ctx_copy", sel: (pg) => pg.locator("[data-hv=ctxm]").getByText(/^기사복사/).first(), at: 0.48 },
      ] },
    { id: "s10", ch: 4, reuse: "s10", caps: ["[일괄수정·복사] → 여러 오더의 같은 칸을 한 번에 고쳐요.", "[일괄복사] 탭 → 날짜만 바꿔 같은 오더를 한꺼번에 만들어요."],
      steps: [
        { do: "click", id: "bulk", sel: (pg) => pg.locator("[data-hv=ctxm]").getByText(/일괄수정/).first(), wait: 2500, at: 0.05 },
        { do: "click", id: "bulk_copy", sel: vis(/^일괄복사/), wait: 2000, at: 0.55 },
        esc,
      ] },
    { id: "s11", ch: 4, reuse: "s11", caps: ["기사 정보를 보낼 땐 [기사복사] → 문구 형식을 골라요.", "[계좌 이미지] · [사업자등록증]은 그림으로 복사돼 카톡에 바로 붙어요."],
      steps: [
        uncheck, { do: "shot", id: "clean3" },
        { do: "run", fn: async (pg, { wait }) => { const rows = pg.locator("tbody tr"); const n = await rows.count(); for (let i = 0; i < n; i++) { const t = await rows.nth(i).innerText(); if (/배차완료/.test(t)) { await rows.nth(i).locator("input[type=checkbox]").check(); break; } } await wait(800); } },
        { do: "shot", id: "checked", at: 0.08 },
        { do: "click", id: "copy_open", sel: vis(/^기사복사/), wait: 2500, at: 0.18 },
        { do: "hl", id: "copy_img", sel: [vis(/계좌 이미지/), vis(/사업자등록증/)], at: 0.6 },
        esc,
      ] },
    { id: "s11b", ch: 4, reuse: "s11b", caps: ["여러 건 체크 → [기사복사] → 간단 목록으로 복사", "'전달완료로 변경할까요?' → [변경]이면 미전달 건이 한 번에 전달완료"],
      steps: [
        uncheck,
        { do: "run", fn: async (pg, { wait }) => { const rows = pg.locator("tbody tr"); const n = await rows.count(); let k = 0; for (let i = 0; i < n && k < 3; i++) { const t = await rows.nth(i).innerText(); if (/배차완료/.test(t)) { await rows.nth(i).locator("input[type=checkbox]").check(); k++; } } await wait(800); } },
        { do: "shot", id: "checked3" },
        { do: "click", id: "multi", sel: vis(/^기사복사/), wait: 2500, at: 0.2 },
        { do: "shot", id: "deliv", at: 0.55 },
        esc, uncheck,
      ] },
    { id: "s12", ch: 4, reuse: "s12", caps: ["기사앱과 실시간으로 연결돼 있어요. 새 차량은 기사관리에 바로 등록돼요.", "지난 오더 · 월 마감은 F3 배차현황에서 이어서 봐요."],
      steps: [{ do: "panel", kind: "links", title: "실시간배차현황", items: [
        { to: "기사앱", text: "수락 · 거절이 실시간으로" }, { to: "기사관리", text: "새 차량번호 바로 등록" },
        { to: "오더등록", text: "F1에서 등록한 오더가 바로 보여요" }, { to: "배차현황", text: "F3 · 지난 오더 · 월 마감" }], at: 0 }] },
  ],
};
