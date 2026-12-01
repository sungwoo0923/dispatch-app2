// ======================= marketing/helpvid/episodes/ep02.mjs =======================
// 🎬 EP02 오더등록 완전정복 — 2026-11-30 새 화면(카드형 · 실시간 경로 지도 · 운행 구분/옵션 · 달력 · 메모 중요도 · 다중등록 · 정기배차)
//  segs[] = { id, ch(장 번호), reuse?(기존 영상 문장 id — 목소리 그대로) | say(새 문장), caps[], steps[] }
//  steps(화면 찍기 — shoot.mjs) : at = 그 문장 길이 중 몇 % 지점(0~1)에 보여 줄지
//   shot · click(sel) · type(sel,text,every) · press(key) · paste(sel,text) · hl(sel|[sel..]|box, at, to) · camsel(sel) · key(k,label) · panel(title, lines|items) · tag(fn) · run(fn) · go(fn)
import { clickText } from "../../../docs/landing-capture/lib.mjs";

const IN = (of, n = 0) => (pg) => pg.locator(`[data-of="${of}"] input, [data-of="${of}"] textarea`).nth(n);
const NEW_PLATE = `서울88사${4000 + Math.floor(Math.random() * 5000)}`; // 찍을 때마다 처음 보는 차량번호(테스트 서버에 남아 있어도 신규 창이 뜨게)
const QUICK = "input[placeholder^='예) 내일 대한']";
const DRV = ["[data-of=ss]", "[data-of=dphone]"]; // 기사 정보 칸 전체
const upTo = (minH) => `(d) => { let e = [...d.querySelectorAll('*')].find((x) => x.childElementCount === 0 && x.textContent.trim() === '%T'); while (e && e.getBoundingClientRect().height < ${minH}) e = e.parentElement; return e; }`;
const tagText = (id, text, minH) => ({ do: "tag", id, fn: new Function(`return ${upTo(minH).replace("%T", text)}`)() });
const pickTime = (of, ap, h) => async (pg, { wait }) => {
  const box = pg.locator(`[data-of="${of}"]`);
  await box.locator("button").filter({ hasText: new RegExp(`^${ap}$`) }).first().click(); await wait(400);
  await box.getByText("시간 선택").first().click(); await wait(700);
  await pg.locator("[role=option], li, button, div").filter({ hasText: new RegExp(`^${h}$`) }).last().click(); await wait(600);
};

export default {
  meta: {
    eyebrow: "EP02 · 오더등록 완전정복",
    title: "오더 입력 시간을<br>절반으로 줄이는 방법",
    sub: "빠른 등록 · 실시간 경로 · 기사 넣기 · 특수운임 · 오더스캔 · 다중등록 · 정기배차",
    chapters: ["빠르게 입력하기", "기사 넣기", "편리한 기능", "여러 건 · 반복 오더"],
    summary: [
      { tag: "Alt+Q", title: "빠른 등록", text: "한 줄로 쓰고 Enter" },
      { tag: "붙여넣기", title: "스마트검색", text: "기사 정보는 형식 상관없이" },
      { tag: "자동", title: "자동 등록", text: "새 기사 · 상하차지 · 경유지" },
      { tag: "Ctrl+V", title: "오더스캔", text: "카톡 오더 그대로 붙여넣기" },
    ],
  },
  chapterSubs: ["빠른 등록 · 실시간 경로", "기사 넣는 세 가지 방법", "상·하차 교체 · 운행 옵션 · 달력 · 메모", "수량 · 다중등록 · 오더스캔 · 정기배차"],
  intro: { reuse: "intro" },
  outro: { reuse: "outro" },
  start: async (pg, { wait }) => {
    await clickText("배차")(pg); await wait(2000);
    await clickText("오더등록")(pg); await wait(3000);
    if (await pg.getByText("메뉴 접기").count()) { await clickText("메뉴 접기")(pg); await wait(3000); }
  },
  segs: [
    // ── 1장 빠르게 입력하기 ──
    { id: "a1", ch: 1, reuse: "a1", caps: ["오더등록 맨 위에 [빠른 등록] 칸이 있어요.", "Alt + Q를 누르면 바로 이 칸으로 커서가 와요."],
      steps: [{ do: "shot", id: "top" }, { do: "camsel", sel: "[data-kp=quick-order]", minW: 1100, at: 0.1 }, { do: "hl", id: "quick", sel: "[data-kp=quick-order]", at: 0.3 }, { do: "key", k: "Alt + Q", label: "빠른 등록", at: 0.55 }] },
    { id: "a2", ch: 1, reuse: "a2", caps: ["날짜 · 상하차지 · 차종 · 톤수 · 화물 · 운임을 한 줄로 쓰고 Enter", "아래 칸이 한 번에 채워져요."],
      steps: [
        { do: "type", id: "quick_type", sel: QUICK, text: "내일 미래전자부품 향남→부산 5톤냉장탑 10파레트 85만", every: 3, wait: 1500, at: 0.1 },
        { do: "press", id: "quick_done", key: "Enter", wait: 6000, at: 0.62 },
        { do: "hl", id: "form", sel: ["[data-of=cli]", "[data-of=ton]", "[data-of=da]"], at: 0.7 },
      ] },
    { id: "a2m", ch: 1, say: "지난번에 보낸 노선이면 거래처랑 주소까지 통째로 불러와요. 주소가 들어가면 오른쪽 지도에 경로가 바로 그려지고요, 거리랑 걸리는 시간, 유류비, 통행료까지 한눈에 보여요.",
      caps: ["지난 노선이면 거래처 · 주소까지 통째로 불러와요.", "오른쪽 실시간 경로 — 거리 · 시간 · 유류비 · 통행료"],
      steps: [
        tagText("map", "LIVE ROUTE", 600), tagText("route_cards", "실제 도로 기준", 230),
        { do: "hl", id: "addr", sel: ["[data-of=pn]", "[data-of=da]"], at: 0.05, to: 0.4 },
        { do: "hl", id: "map", sel: "[data-hv=map]", at: 0.42, to: 0.68 },
        { do: "hl", id: "route_nums", sel: "[data-hv=route_cards]", at: 0.7 },
      ] },
    { id: "a3", ch: 1, say: "이제 빠진 칸만 채우면 돼요. 시간은 오전, 오후를 누르고 시간 선택에서 고르면 되고요. 꼭 넣어야 하는 칸은 거래처, 상차지, 하차지, 이렇게 세 개뿐이에요.",
      caps: ["빠진 칸만 채우면 돼요 — 시간은 오전 · 오후 → 시간 선택", "꼭 넣을 칸은 거래처 · 상차지 · 하차지 세 개뿐"],
      steps: [
        { do: "camsel", sel: "[data-of=dt]", minW: 1100, at: 0.02 },
        { do: "run", fn: pickTime("ptime", "오전", "9시") }, { do: "shot", id: "ptime", at: 0.25 },
        { do: "run", fn: pickTime("dtime", "오후", "3시") }, { do: "shot", id: "dtime", at: 0.42 },
        { do: "cam", box: [0, 0, 1600, 900], at: 0.55 },
        { do: "hl", id: "req", sel: ["[data-of=cli]", "[data-of=dn]"], at: 0.62 },
      ] },
    // ── 2장 기사 넣기 ──
    { id: "b0", ch: 2, reuse: "b0", caps: ["기사님 넣는 방법은 세 가지", "① 차량번호 칸에 바로 입력", "등록된 차량이면 기사명 · 전화번호가 자동으로", "한 차에 기사님이 여럿이면 목록에서 골라요"],
      steps: [
        { do: "camsel", sel: "[data-of=plate]", minW: 1000, at: 0.1 },
        { do: "click", id: "car_focus", sel: IN("plate"), at: 0.3 },
        { do: "type", id: "car_type", sel: IN("plate"), text: "경기91바1186", every: 2, key: "Enter", wait: 1800, at: 0.36 },
        { do: "hl", id: "drv_fields", sel: DRV, at: 0.55 },
      ] },
    { id: "b0n", ch: 2, reuse: "b0n", caps: ["② 처음 보는 차량번호 + Enter → 신규 기사 등록 창", "기사명 · 전화번호 넣고 저장 → 기사관리에 저장 · 오더에 바로"],
      steps: [
        { do: "camsel", sel: "[data-of=plate]", minW: 1000, at: 0 },
        { do: "type", id: "car2", sel: IN("plate"), text: NEW_PLATE, every: 3, wait: 500, at: 0.05 },
        { do: "press", id: "newdrv", key: "Enter", wait: 1500, at: 0.22 },
        { do: "cam", box: [0, 0, 1600, 900], at: 0.22 },
        tagText("nd_dlg", "신규 기사 등록", 380),
        { do: "hl", id: "newdrv_dlg", sel: "[data-hv=nd_dlg]", at: 0.3, to: 0.75 },
        { do: "type", id: "nd_name", sel: "input[placeholder='예: 홍길동']", text: "박성호", every: 1, at: 0.42 },
        { do: "type", id: "nd_tel", sel: "input[placeholder='숫자(하이픈) 입력']", text: "01052184477", every: 3, at: 0.55 },
        { do: "tag", id: "nd_save", fn: (d) => [...d.querySelectorAll("button")].find((b) => b.innerText.trim() === "저장" && b.closest("[data-hv=nd_dlg]")) },
        { do: "click", id: "nd_save", sel: "[data-hv=nd_save]", wait: 1800, at: 0.78 },
        { do: "hl", id: "drv_fields2", sel: DRV, at: 0.85 },
      ] },
    { id: "b1", ch: 2, reuse: "b1", caps: ["③ 스마트검색 칸을 누르고", "기사 정보를 그대로 붙여넣기", "카톡 · 문자에서 복사한 그대로", "형식은 신경 안 써도 돼요"],
      steps: [
        { do: "camsel", sel: "[data-of=ss]", minW: 1000, at: 0.05 },
        { do: "click", id: "sm_focus", sel: IN("ss"), at: 0.2 },
        { do: "hl", id: "smart", sel: "[data-of=ss]", at: 0.25, to: 0.55 },
        { do: "paste", id: "sm_paste", sel: IN("ss"), text: "경기82아7712 이민수 010-4137-2253", wait: 1500, at: 0.55 },
      ] },
    { id: "b2", ch: 2, reuse: "b2", caps: ["Enter를 누르면 차량번호 · 이름 · 전화번호가 알아서 나뉘어 들어가요."],
      steps: [{ do: "press", id: "sm_done", key: "Enter", wait: 1800, at: 0.2 }, { do: "hl", id: "drv_fields3", sel: DRV, at: 0.45 }] },
    { id: "b4", ch: 2, say: "스마트검색은 차량번호나 전화번호 뒤 네 자리만 쳐도 찾아져요. 목록이 뜨면 엔터 한 번이면 맨 위 기사님이 바로 들어가요.",
      caps: ["차량번호 · 전화 뒤 4자리만 쳐도 찾아져요", "Enter 한 번이면 맨 위 기사님이 들어가요"],
      steps: [
        { do: "camsel", sel: "[data-of=ss]", minW: 1000, at: 0 },
        { do: "type", id: "sm4", sel: IN("ss"), text: "1186", every: 1, wait: 1500, at: 0.15 },
        { do: "press", id: "sm4_done", key: "Enter", wait: 1800, at: 0.7 },
        { do: "hl", id: "drv_fields4", sel: DRV, at: 0.78 },
      ] },
    { id: "b3", ch: 2, reuse: "b3", caps: ["처음 보는 기사님은 저장할 때 기사관리에 자동 등록", "다음부터는 검색하면 바로 떠요", "정보가 다르면 물어보고 · 시간 겹치면 중복 배차 막기"],
      steps: [{ do: "panel", title: "기사관리에 없는 기사여도 괜찮아요", lines: ["오더를 저장하면 기사관리에 자동 등록돼요", "다음부터는 이름만 쳐도 검색에 떠요", "같은 차량번호에 정보가 다르면 어떻게 할지 물어봐요", "같은 차가 시간이 겹치면 중복 배차를 막아 줘요"], at: 0 }] },
    // ── 3장 편리한 기능 ──
    { id: "d1", ch: 3, say: "상차지랑 하차지를 거꾸로 넣으셨으면, 두 카드 사이에 있는 상하차 교체 버튼을 누르세요. 주소랑 담당자, 시간까지 통째로 바뀌어요. 버튼 아래에는 거리랑 걸리는 시간, 경로보기도 같이 붙어 있어요.",
      caps: ["상·하차를 거꾸로 넣었다면 가운데 [상·하차 교체]", "주소 · 담당자 · 시간까지 통째로 바뀌어요", "아래에 거리 · 시간 · [경로보기]도 함께"],
      steps: [
        { do: "shot", id: "swap_see" },
        { do: "tag", id: "swapbtn", fn: (d) => [...d.querySelectorAll("button")].find((b) => /교체/.test(b.innerText)) },
        { do: "hl", id: "swap_btn", sel: "[data-hv=swapbtn]", at: 0.12, to: 0.36 },
        { do: "click", id: "swap", sel: "[data-hv=swapbtn]", wait: 2500, at: 0.4 },
        { do: "hl", id: "places", sel: ["[data-of=pn]", "[data-of=dc]"], at: 0.45, to: 0.7 },
        { do: "click", id: "swap_back", sel: "[data-hv=swapbtn]", wait: 2500, at: 0.75 },
      ] },
    { id: "d5", ch: 3, say: "운행 구분에서는 독차, 혼적, 왕복, 긴급을 바로 골라요. 지게차비나 대기료처럼 따로 붙는 돈은 특수운임 버튼으로 넣으면 되고요, 누가 낼지까지 정할 수 있어요. 그 아래에는 이 노선의 기준 운임도 같이 보여 줘요.",
      caps: ["운행 구분 — 독차 · 혼적 · 왕복 · 긴급", "[특수운임] — 지게차비 · 대기료 · 할증 · 통행료 … 누가 낼지까지", "아래에 이 노선의 기준 운임"],
      steps: [
        { do: "camsel", sel: "[data-of=opt]", minW: 1000, at: 0 },
        { do: "click", id: "mix", sel: "[data-of=opt] >> text=혼적", wait: 700, at: 0.12 },
        { do: "click", id: "solo", sel: "[data-of=opt] >> text=독차", wait: 700, at: 0.22 },
        { do: "click", id: "special", sel: "text=특수운임", wait: 1500, at: 0.32 },
        { do: "cam", box: [0, 0, 1600, 900], at: 0.32 },
        { do: "run", fn: async (pg) => { await pg.keyboard.press("Escape"); } },
        { do: "shot", id: "special_close", at: 0.78 },
        { do: "camsel", sel: "[data-of=opt]", minW: 1000, at: 0.78 },
        { do: "hl", id: "fare_guide", sel: "[data-of=opt]", at: 0.82 },
      ] },
    { id: "d6", ch: 3, say: "오른쪽 달력에서 날짜를 누르면 상차일이 바로 바뀌어요. 아래에서 하차일을 고르고 날짜를 누르면 하차일이 바뀌고요, 그날 잡힌 연차나 외근 같은 일정도 같이 보여요.",
      caps: ["오른쪽 달력 — 날짜를 누르면 상차일이 바로", "[하차일]을 고르고 누르면 하차일", "그날 연차 · 외근 일정도 함께 보여요"],
      steps: [
        { do: "camsel", sel: "[data-of=cal]", minW: 900, at: 0 },
{ do: "tag", id: "day4", fn: (d) => [...d.querySelectorAll("[data-of=cal] *")].filter((x) => x.childElementCount === 0 && x.textContent.trim() === "4").map((x) => x.closest("button") || x).find((x) => getComputedStyle(x).opacity !== "0.3") },
        { do: "click", id: "cal_p", sel: "[data-hv=day4]", wait: 1200, at: 0.2 },
        { do: "tag", id: "cal_d", fn: (d) => [...d.querySelectorAll("[data-of=cal] button")].find((b) => /^하차일/.test(b.innerText.trim())) },
        { do: "click", id: "cal_dbtn", sel: "[data-hv=cal_d]", wait: 700, at: 0.45 },
{ do: "tag", id: "day5", fn: (d) => [...d.querySelectorAll("[data-of=cal] *")].filter((x) => x.childElementCount === 0 && x.textContent.trim() === "5").map((x) => x.closest("button") || x).find((x) => getComputedStyle(x).opacity !== "0.3") },
        { do: "click", id: "cal_dd", sel: "[data-hv=day5]", wait: 1200, at: 0.55 },
        { do: "hl", id: "cal", sel: "[data-of=cal]", at: 0.72 },
      ] },
    { id: "d2", ch: 3, say: "메모는 일반, 중요, 긴급 중에 골라요. 중요나 긴급으로 두면 다른 직원 눈에 바로 띄고요. 옆에 있는 전달사항은 기사님께 그대로 전달되는 내용이에요.",
      caps: ["메모는 일반 · 중요 · 긴급 중에 골라요", "중요 · 긴급은 다른 직원 눈에 바로 띄어요", "전달사항은 기사님께 그대로 가요"],
      steps: [
        { do: "camsel", sel: "[data-of=memo]", minW: 1000, at: 0 },
        { do: "type", id: "memo", sel: IN("memo", 0), text: "월말 계산서 일괄 발행", every: 3, at: 0.08 },
        { do: "click", id: "memo_imp", sel: "[data-of=memo] >> text=중요", wait: 800, at: 0.35 },
        { do: "type", id: "note", sel: IN("memo", 1), text: "상차지 2번 게이트 · 도착 30분 전 연락 부탁드려요", every: 4, at: 0.62 },
        { do: "hl", id: "note_box", sel: "[data-of=memo]", at: 0.72 },
      ] },
    { id: "d3", ch: 3, reuse: "d3", caps: ["처음 가는 상하차지 · 경유지도 저장할 때 자동 등록돼요.", "블랙 등급 기사 경고 · 기사 메모 알림도 띄워 줘요."],
      steps: [{ do: "panel", title: "저장할 때 알아서 해 주는 것", lines: ["처음 가는 상·하차지는 거래처관리에 자동 등록", "경유지까지 함께 등록", "블랙 등급 기사를 고르면 경고", "기사 메모가 있으면 메모 알림"], at: 0 }] },
    { id: "d4", ch: 3, reuse: "d4", caps: ["상·하차지주소 옆 📷 → 그 주소의 거리 사진(로드뷰)과 작은 지도", "골목 폭 · 입구를 보고 차가 들어갈 수 있는지 미리 확인해요."],
      steps: [
        { do: "shot", id: "rv_see" },
        { do: "camsel", sel: "[data-of=pa]", minW: 900, at: 0.05 },
        { do: "tag", id: "rv1", fn: (d) => { const lab = [...d.querySelectorAll("[data-of='pa'] *")].find((e) => e.innerText?.trim() === "상차지주소"); return lab?.parentElement?.querySelector("svg"); } },
        { do: "hl", id: "rv_icon", sel: "[data-hv=rv1]", at: 0.1, to: 0.8 },
      ] },
    // ── 4장 여러 건 · 반복 오더 ──
    { id: "e1", ch: 4, reuse: "e1", caps: ["오더를 다 넣고 [저장] → 배차요청장", "오른쪽 위에서 건수를 조절해요."],
      steps: [
        { do: "click", id: "save", sel: "[data-of=save] button", wait: 2500, at: 0.35 },
        tagText("req", "배차요청장", 600),
        { do: "cam", box: [853, 0, 747, 420], at: 0.4 }, // 배차요청장 오른쪽 칸(왼쪽 지도는 이 환경에서 안 그려져서 오른쪽만)
      ] },
    { id: "e2", ch: 4, reuse: "e2", caps: ["+를 누를 때마다 한 건씩 — 최대 10건", "날짜 개별 설정을 켜면 건마다 날짜를 다르게"],
      steps: [
        { do: "tag", id: "plus", fn: (d) => { const q = [...d.querySelectorAll("*")].find((x) => x.childElementCount === 0 && x.textContent.trim() === "수량"); return q ? [...q.parentElement.querySelectorAll("button")].pop() : null; } },
        { do: "cam", box: [853, 0, 747, 420], at: 0 },
        { do: "click", id: "plus1", sel: "[data-hv=plus]", wait: 900, at: 0.15 },
        { do: "click", id: "plus2", sel: "[data-hv=plus]", wait: 1200, at: 0.3 },
        { do: "hl", id: "qty", sel: "[data-hv=plus]", at: 0.35, to: 0.6 },
        { do: "shot", id: "after_plus", at: 0.62 },
      ] },
    { id: "e6", ch: 4, say: "거래처 여러 곳에 비슷한 오더를 한꺼번에 넣을 땐, 위의 다중등록을 눌러요. 거래처마다 건수를 정하고 다음을 누르면 한 번에 등록돼요.",
      caps: ["거래처 여러 곳에 한꺼번에 — [다중등록]", "거래처마다 건수를 정하고 [다음]"],
      steps: [
        { do: "run", fn: async (pg, { wait }) => { const c = pg.getByRole("button", { name: "취소", exact: true }); if (await c.count()) await c.last().click(); await wait(800); await pg.keyboard.press("Escape"); } },
        { do: "shot", id: "top_m" },
        { do: "click", id: "multi", sel: "text=다중등록", wait: 1500, at: 0.25 },
        tagText("multi_dlg", "다중등록", 200),
        { do: "hl", id: "multi_box", sel: "[data-hv=multi_dlg]", at: 0.4 },
      ] },
    { id: "e3", ch: 4, reuse: "e3", caps: ["카톡으로 받은 오더는 [오더스캔]에 붙여넣으세요.", "글 · 캡처 이미지를 읽어서 칸을 채워 줘요.", "화면 빈 곳에서 Ctrl + V만 눌러도 바로 열려요."],
      steps: [
        { do: "run", fn: async (pg) => { await pg.keyboard.press("Escape"); } },
        { do: "shot", id: "top2" },
        { do: "click", id: "scan_open", sel: "text=오더스캔", wait: 1500, at: 0.2 },
        { do: "key", k: "Ctrl + V", label: "오더스캔 바로 열기", at: 0.72 },
      ] },
    { id: "e4", ch: 4, say: "매주 똑같이 나가는 오더는 맨 위 정기배차를 눌러서 정기오더로 등록해 두세요. 지금 입력한 오더를 그대로 등록하고 요일이랑 시간을 정해 두면, 그날 오더가 자동으로 만들어져요.",
      caps: ["매주 같은 오더는 [정기배차] → 정기오더", "지금 입력한 오더를 그대로 등록", "정한 요일 · 시간에 오더가 자동으로"],
      steps: [
        { do: "run", fn: async (pg) => { await pg.keyboard.press("Escape"); } },
        { do: "shot", id: "top3" },
        { do: "click", id: "regular_open", sel: "text=정기배차", wait: 2000, at: 0.2 },
        tagText("reg_dlg", "정기오더", 250),
        { do: "hl", id: "reg_box", sel: "[data-hv=reg_dlg]", at: 0.4 },
      ] },
    { id: "e5", ch: 4, reuse: "e5", caps: ["기사 · 상하차지는 자동 등록되고, 앱을 쓰는 기사님께는 배차 알림이 가요.", "수락 여부는 실시간배차현황에서, 월말 정산은 정산관리에서 이어져요."],
      steps: [{ do: "panel", kind: "links", title: "오더등록", items: [
        { to: "기사관리", text: "처음 보는 기사 자동 등록" }, { to: "거래처관리", text: "새 상·하차지 · 경유지 자동 등록" },
        { to: "기사앱", text: "‘배차오더가 도착했습니다’ 알림" }, { to: "실시간배차현황", text: "수락 · 거절을 바로 확인" }, { to: "정산관리", text: "월말 거래명세서로 이어져요" }], at: 0 }] },
  ],
};
