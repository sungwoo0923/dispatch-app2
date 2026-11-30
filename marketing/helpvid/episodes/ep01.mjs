// ======================= marketing/helpvid/episodes/ep01.mjs =======================
// 🎬 EP01 로지스웹 시작하기 — 2026-11-30 새 화면(업무 현황 줄 · 날씨 · 오른쪽 위 이름 칸 안 도움말 센터 · 화면 설정 · NEW 표시 · 새 로고)
//  대본 형식은 episodes/ep02.mjs 맨 위 설명과 같다
const upTo = (text, minH, minW = 0) => new Function(`return (d) => { let e = [...d.querySelectorAll('*')].find((x) => x.childElementCount <= 1 && x.textContent.trim().startsWith(${JSON.stringify(text)}) && x.getBoundingClientRect().width); while (e && (e.getBoundingClientRect().height < ${minH} || e.getBoundingClientRect().width < ${minW})) e = e.parentElement; return e; }`)();
const tagText = (id, text, minH, minW) => ({ do: "tag", id, fn: upTo(text, minH, minW) });
const NAME = "text=김도윤 팀장";
const esc = { do: "run", fn: async (pg, { wait }) => { await pg.keyboard.press("Escape"); await wait(600); await pg.keyboard.press("Escape"); await wait(600); } };
const wheel = (dy) => ({ do: "run", fn: async (pg, { wait }) => { await pg.mouse.move(800, 600); await pg.mouse.wheel(0, dy); await wait(900); } });

export default {
  meta: {
    eyebrow: "EP01 · 로지스웹 시작하기",
    title: "처음 들어왔다면<br>이것부터 보세요",
    sub: "홈 화면 · 업무 현황 · 메뉴 찾기 · 자주 쓰는 메뉴 · 도움말 · AI 비서 · 자동 출근",
    chapters: ["홈 화면", "메뉴 빨리 찾기", "도움받기 · 출퇴근"],
    summary: [
      { tag: "Ctrl+K", title: "메뉴 검색", text: "초성만 쳐도 찾아요" },
      { tag: "★", title: "자주 쓰는 메뉴", text: "다른 PC에서도 그대로" },
      { tag: "?", title: "도움말 센터", text: "오른쪽 위 이름 → 도움말 센터" },
      { tag: "자동", title: "출근", text: "프로그램만 켜면 출근" },
    ],
  },
  chapterSubs: ["오늘 상황을 한눈에", "Ctrl+K · 자주 쓰는 메뉴 · 단축키 · NEW", "도움말 · AI 비서 · 화면 · 출퇴근"],
  intro: { reuse: "intro" },
  outro: { reuse: "outro" },
  segs: [
    // ── 1장 홈 화면 ──
    { id: "s1", ch: 1, reuse: "s1", caps: ["로그인하면 홈 화면이 보여요.", "오늘 접수 · 매출 · 수익, 이번 달 · 올해 매출이 맨 위 카드에 있어요."],
      steps: [{ do: "shot", id: "home" }, tagText("kpi", "오늘 접수", 0, 700), { do: "hl", id: "kpi_hl", sel: "[data-hv=kpi]", at: 0.3 }] },
    { id: "s1b", ch: 1, say: "그 위 업무 현황 줄에서는 미배차랑 오늘 상차, 내일 상차, 운임 미입력 건수를 바로 볼 수 있고요, 누르면 그 화면으로 바로 넘어가요. 그 아래에는 오늘 운행 지역 날씨도 나와요.",
      caps: ["[업무 현황] — 미배차 · 오늘 상차 · 내일 상차 · 운임 미입력", "누르면 그 화면으로 바로 가요", "아래에 운행 지역 날씨"],
      steps: [
        tagText("todo", "업무 현황", 0, 700), { do: "hl", id: "todo_hl", sel: "[data-hv=todo]", at: 0.05, to: 0.66 },
        tagText("weather", "운행 지역 날씨", 150), { do: "hl", id: "weather_hl", sel: "[data-hv=weather]", at: 0.72 },
      ] },
    { id: "s2", ch: 1, reuse: "s2", caps: ["아래로 내리면 매출 추이 · 매익률 · 담당자별 순위 · 상위 거래처가 이어져요.", "왼쪽에는 공지사항 · 게시판 · 결재함이 있어요."],
      steps: [
        wheel(330), { do: "shot", id: "hs_0", at: 0.04 }, wheel(330), { do: "shot", id: "hs_1", at: 0.12 }, wheel(330), { do: "shot", id: "hs_2", at: 0.22 },
        wheel(330), { do: "shot", id: "hs_3", at: 0.34 }, wheel(330), { do: "shot", id: "hs_4", at: 0.48 },
        wheel(-1650), { do: "shot", id: "hs_top", at: 0.7 },
        tagText("leftnav", "사내 게시판", 300), { do: "hl", id: "left_hl", sel: "[data-hv=leftnav]", at: 0.74 },
      ] },
    // ── 2장 메뉴 빨리 찾기 ──
    { id: "s3", ch: 2, reuse: "s3", caps: ["메뉴가 어디 있는지 모를 땐 Ctrl + K", "이름을 치면 바로 가요. 초성만 쳐도 돼요. (ㅂㅊㅎㅎ → 배차현황)"],
      steps: [
        { do: "key", k: "Ctrl + K", label: "메뉴 검색", at: 0.18, to: 0.95 },
        { do: "run", fn: async (pg, { wait }) => { await pg.keyboard.press("Control+k"); await wait(1200); } },
        { do: "shot", id: "k", at: 0.28 },
        { do: "type", id: "kt", sel: (pg) => pg.locator("input:focus"), text: "ㅂㅊㅎㅎ", every: 1, wait: 1200, at: 0.55 },
        esc,
      ] },
    { id: "s4", ch: 2, reuse: "s4", caps: ["자주 쓰는 화면은 [+ 지금 메뉴]로 즐겨찾기에 넣어요. 다른 PC에서도 그대로예요.", "F1 오더등록 · F2 실시간배차현황 · F3 배차현황"],
      steps: [
        { do: "shot", id: "fav0" },
        { do: "hl", id: "fav_hl", sel: (pg) => pg.getByText(/^\+ 지금 메뉴/).first(), at: 0.12, to: 0.42 },
        { do: "click", id: "fav", sel: (pg) => pg.getByText(/^\+ 지금 메뉴/).first(), wait: 1500, at: 0.3 },
        { do: "key", k: "F1", label: "오더등록", at: 0.55 }, { do: "key", k: "F2", label: "실시간배차현황", at: 0.66 }, { do: "key", k: "F3", label: "배차현황", at: 0.78 },
      ] },
    { id: "s4b", ch: 2, say: "새로 생긴 메뉴 옆에는 파란 뉴 표시가 붙어요. 한 번 열어 보면 사라지니까, 무엇이 새로 생겼는지 바로 알 수 있어요.",
      caps: ["새로 생긴 메뉴 옆에는 파란 [NEW]", "한 번 열어 보면 사라져요"],
      steps: [tagText("newmenu", "안전교육", 30), { do: "hl", id: "new_hl", sel: "[data-hv=newmenu]", at: 0.1 }] },
    // ── 3장 도움받기 · 출퇴근 ──
    { id: "s5", ch: 3, say: "쓰다가 모르는 게 생기면, 오른쪽 위 내 이름을 누르고 도움말 센터를 열어 보세요. 메뉴마다 사용법이 정리돼 있고, 업무 매뉴얼도 볼 수 있어요. 영상으로 배우기에 들어가면 지금 보시는 영상을 메뉴별로 언제든 다시 볼 수 있어요.",
      caps: ["오른쪽 위 내 이름 → [도움말 센터]", "메뉴마다 사용법 · 업무 매뉴얼", "[영상으로 배우기] → 교육 영상을 메뉴별로 다시 봐요."],
      steps: [
        { do: "click", id: "name", sel: NAME, wait: 1200, at: 0.08 },
        { do: "hl", id: "help_item", sel: (pg) => pg.getByText(/^도움말 센터/).first(), at: 0.16, to: 0.32 },
        { do: "run", fn: async (pg) => { await pg.getByText(/^도움말 센터/).first().click(); } , wait: 2500 },
        // '바뀐 점' 표시는 영상을 새로 만들면서 없애므로 이 사진에서는 숨긴다
        { do: "run", fn: async (pg) => { await pg.evaluate(() => { for (const e of document.querySelectorAll("*")) { if (e.childElementCount === 0 && /^바뀐 점/.test(e.textContent.trim())) { const b = e.closest("span,div,button") || e; b.style.visibility = "hidden"; } } }); } },
        { do: "shot", id: "help", at: 0.34 },
        { do: "hl", id: "help_vid_btn", sel: (pg) => pg.getByText(/영상으로 배우기/).first(), at: 0.68 },
        esc,
      ] },
    { id: "s6", ch: 3, reuse: "s6", caps: ["오른쪽 아래 [AI 비서]에 카톡 오더 캡처 · 글을 붙여넣으면 등록 카드가 떠요.", "카톡 대화 내보내기 파일도 돼요. [등록]을 누르기 전엔 저장되지 않아요."],
      steps: [
        { do: "shot", id: "ai_pre" },
        { do: "hl", id: "ai_btn", sel: "[title='AI 비서'], [aria-label='AI 비서']", at: 0.08, to: 0.2 },
        { do: "click", id: "ai", sel: "[title='AI 비서'], [aria-label='AI 비서']", wait: 2000, at: 0.22 },
        { do: "panel", title: "오른쪽 아래 ✨ AI 비서", lines: ["카톡 오더 캡처나 글을 붙여넣으면 오더 등록 카드", "카카오톡 대화 내보내기(.txt) 파일을 끌어다 놓기", "[등록]을 눌러야 저장 · [되돌리기]도 돼요", "\"이번 달 미배차 몇 건?\"처럼 물어봐도 돼요"], pos: "left", at: 0.4 },
        esc,
      ] },
    { id: "s7", ch: 3, say: "글씨가 너무 작거나 표가 화면 밖으로 넘친다 싶으면, 오른쪽 위 내 이름을 눌러서 화면 설정을 열어 보세요. 표 글씨 크기랑 화면 맞춤을 바꿀 수 있어요. 한번 맞춰 두면 계정마다 기억해요.",
      caps: ["글씨가 작거나 표가 넘치면 내 이름 → [화면 설정]", "표 글씨 크기 · 화면 맞춤", "계정마다 기억돼요."],
      steps: [
        { do: "click", id: "name2", sel: NAME, wait: 1200, at: 0.1 },
        { do: "hl", id: "fit_item", sel: (pg) => pg.getByText(/^화면 설정/).first(), at: 0.18, to: 0.36 },
        { do: "click", id: "fit", sel: (pg) => pg.getByText(/^화면 설정/).first(), wait: 2000, at: 0.38 },
        esc,
      ] },
    { id: "s8", ch: 3, reuse: "s8", caps: ["출근 시간 3시간 전 ~ 퇴근 시간 사이에 프로그램을 켜면 자동 출근이에요.", "연차일은 휴가로 기록되고, 퇴근 10분 전에 알림이 와요.", "잘못 누른 퇴근은 되돌리기로 취소해요."],
      steps: [
        { do: "shot", id: "att" },
        { do: "hl", id: "att_btn", sel: (pg) => pg.getByText(/^(출근하기|퇴근하기)$/).first(), at: 0.08, to: 0.3 },
        { do: "panel", title: "출퇴근은 자동이에요", lines: ["PC: 출근 3시간 전 ~ 퇴근 시간 사이에 프로그램을 켜면 출근", "승인된 연차일은 휴가로 기록", "정해진 시간 전에 퇴근하면 '조퇴예요' 확인", "퇴근 10분 전 알림 · 잘못 누른 퇴근은 되돌리기"], at: 0.32 },
      ] },
  ],
};
