// ======================= marketing/helpvid/episodes/ep04.mjs =======================
// 🎬 EP04 배차현황 · 미배차 · 인수증 · 월 마감 — 2026-11-30 새 화면(엑셀 관리 · 사진으로 등록 · 지출결의서 · 마감월 지정 · 마감일)
//  대본 형식은 episodes/ep02.mjs 맨 위 설명과 같다
const upTo = (text, minH, minW = 0) => new Function(`return (d) => { let e = [...d.querySelectorAll('*')].find((x) => x.childElementCount <= 1 && x.textContent.trim().startsWith(${JSON.stringify(text)}) && x.getBoundingClientRect().width); while (e && (e.getBoundingClientRect().height < ${minH} || e.getBoundingClientRect().width < ${minW})) e = e.parentElement; return e; }`)();
const tagText = (id, text, minH, minW) => ({ do: "tag", id, fn: upTo(text, minH, minW) });
const vis = (re) => (pg) => pg.getByText(re).filter({ visible: true }).first();
const side = (t) => async (pg, { wait }) => { await vis(new RegExp(`^${t}`))(pg).click(); await wait(4500); };
const esc = { do: "run", fn: async (pg, { wait }) => { await pg.keyboard.press("Escape"); await wait(700); await pg.keyboard.press("Escape"); await wait(700); } };
const checkRows = (n) => ({ do: "run", fn: async (pg, { wait }) => { const c = pg.locator("tbody input[type=checkbox]"); for (let i = 0; i < n; i++) await c.nth(i).check().catch(() => {}); await wait(800); } });

export default {
  meta: {
    eyebrow: "EP04 · 배차현황",
    title: "지난 오더 찾기부터<br>월 마감까지",
    sub: "찾기 · 수정 · 여러 건 처리 · 사진으로 등록 · 미배차 · 고정노선 · 인수증 · 월 마감",
    chapters: ["찾고 고치기", "미배차 · 고정노선", "인수증관리", "월 마감"],
    summary: [
      { tag: "F3", title: "배차현황", text: "찾고 두 번 눌러 수정" },
      { tag: "추천", title: "미배차현황", text: "추천 기사로 바로 배차" },
      { tag: "ZIP", title: "인수증관리", text: "미제출 확인 · 한 번에 받기" },
      { tag: "1차 마감", title: "월 마감", text: "검증하면 정산으로 넘어가요" },
    ],
  },
  chapterSubs: ["F3 · 기간 조회 · 정렬 · 수정 · 여러 건 처리", "추천 기사 · 구글시트 배차표", "미제출 확인 · ZIP으로 한 번에", "마감일 · 검증 완료 → 1차 마감 → 정산"],
  intro: { reuse: "intro" },
  outro: { reuse: "outro" },
  segs: [
    // ── 1장 찾고 고치기 ──
    { id: "s1", ch: 1, reuse: "s1", caps: ["F3을 누르면 배차현황이 열려요. 기간 · 거래처 · 기사로 지난 오더를 찾아요.", "기간은 최대 3개월까지 한 번에 볼 수 있어요."],
      steps: [
        { do: "shot", id: "f3" }, { do: "key", k: "F3", label: "배차현황", at: 0.02, to: 0.3 },
        { do: "run", fn: async (pg, { wait }) => { await pg.keyboard.press("F3"); await wait(5000); } },
        { do: "shot", id: "list", at: 0.12 },
        tagText("filters", "세부검색", 0, 900), { do: "hl", id: "filters_hl", sel: "[data-hv=filters]", at: 0.35 },
      ] },
    { id: "s2", ch: 1, reuse: "s2", caps: ["칸 이름을 누르면 ▲오름 → ▼내림 → 해제 순서로 정렬돼요.", "쪽을 넘길 땐 Shift + ← → 를 쓰면 빨라요."],
      steps: [
        { do: "tag", id: "headv", fn: (d) => [...d.querySelectorAll("th")].find((t) => t.innerText.trim().startsWith("거래처명")) }, { do: "hl", id: "head_v", sel: "[data-hv=headv]", at: 0.05, to: 0.6 },
        { do: "click", id: "sort1", sel: "[data-hv=headv]", wait: 1200, at: 0.15 },
        { do: "click", id: "sort2", sel: "[data-hv=headv]", wait: 1200, at: 0.3 },
        { do: "click", id: "sort3", sel: "[data-hv=headv]", wait: 1200, at: 0.45 },
        { do: "key", k: "Shift + ← →", label: "쪽 넘기기", at: 0.68 },
      ] },
    { id: "s3", ch: 1, reuse: "s3", caps: ["오더 줄을 두 번 누르면 오른쪽에 수정 창이 열려요.", "고치고 저장하면 끝이에요."],
      steps: [
        { do: "run", fn: async (pg, { wait }) => { await pg.locator("tbody tr").first().dblclick({ position: { x: 300, y: 12 } }); await wait(2500); } },
        { do: "shot", id: "edit", at: 0.2 },
        esc,
      ] },
    { id: "s4", ch: 1, reuse: "s4", caps: ["[담당자·차량 조회] → 기간 · 담당자 · 차량번호 · 기사명으로 한 번에 찾아요.", "담당자별 건수와 운임도 함께 보여요."],
      steps: [{ do: "shot", id: "list2" }, { do: "click", id: "lookup", sel: vis(/^담당자·차량 조회/), wait: 2500, at: 0.15 }, esc] },
    { id: "s5", ch: 1, reuse: "s5", caps: ["날짜를 바꾸면 체크가 자동으로 풀려요.", "[업로드링크] → 인수증 링크를 문자로 한 번에 보내요.", "대용량 업로드에 차량번호까지 적으면 배차완료로 들어가요."],
      steps: [{ do: "shot", id: "list3" }, { do: "panel", title: "배차현황에서 알아 두면 좋은 것", lines: ["날짜를 바꾸면 체크가 자동으로 풀려요", "[업로드링크] — 기사들에게 인수증 링크를 문자로 한 번에", "[엑셀 관리] → 대용량 업로드 — 차량번호까지 적으면 배차완료", "오른쪽 클릭 → 기사복사 · 일괄수정·복사 · 최적매칭"], at: 0.05 }] },
    { id: "s5c", ch: 1, say: "여러 오더를 체크하면 위에 버튼이 더 생겨요. 지출결의서를 누르면 기사운임이랑 지게차비가 채워진 지출결의서가 바로 뜨고요, 마감월 지정으로는 이월 오더가 청구될 달을 한 번에 바꿀 수 있어요.",
      caps: ["여러 오더를 체크하면 버튼이 더 생겨요", "[지출결의서] — 기사운임 · 지게차비가 채워진 결의서", "[마감월 지정] — 이월 오더의 청구할 달을 한 번에"],
      steps: [
        checkRows(3), { do: "shot", id: "checked", at: 0.05 },
        tagText("bulkbar", "마감월 지정", 0), { do: "hl", id: "bulk_btns", sel: [vis(/^마감월 지정/), vis(/^지출결의서/)], at: 0.12, to: 0.35 },
        { do: "hl", id: "spend_hl", sel: vis(/^지출결의서/), at: 0.4, to: 0.7 },
        { do: "hl", id: "carry", sel: vis(/^마감월 지정/), at: 0.74 },
      ] },
    { id: "s5d", ch: 1, say: "엑셀 관리 안의 대용량 업로드에는 사진으로 등록도 있어요. 기사님 운행기록이나 다른 프로그램 화면을 찍은 사진을 여러 장 넣으면, 에이아이가 표로 정리해서 한꺼번에 등록해 줘요.",
      caps: ["[엑셀 관리] → [대용량 업로드]", "[사진으로 등록] — 운행기록 · 화면 캡처 사진을 AI가 표로 정리", "확인하고 한꺼번에 등록"],
      steps: [
        { do: "run", fn: async (pg, { wait }) => { await vis(/^선택초기화/)(pg).click().catch(() => {}); await wait(600); } },
        { do: "click", id: "excel", sel: vis(/^엑셀 관리/), wait: 1200, at: 0.05 },
        { do: "click", id: "bulk", sel: vis(/^대용량 업로드/), wait: 2000, at: 0.2 },
        tagText("photo_card", "PHOTO · AI", 250),
        { do: "hl", id: "photo_hl", sel: "[data-hv=photo_card]", at: 0.35 },
        esc,
      ] },
    // ── 2장 미배차 · 고정노선 ──
    { id: "s6", ch: 2, reuse: "s6", caps: ["미배차현황에는 차가 안 잡힌 오더만 모여요.", "[추천 기사] 칸에 같은 구간을 뛰어 본 기사님이 떠요. 고르면 바로 배차완료돼요."],
      setup: side("미배차현황"),
      steps: [{ do: "shot", id: "unassigned" }, tagText("rec", "추천 기사", 0), { do: "hl", id: "rec_col", sel: "[data-hv=rec]", at: 0.4 }] },
    // s7 고정노선현황(구글시트 배차표)은 테스트 서버에 시트가 없어 빈 화면이라 이번 영상에서 뺐다 — 고정노선은 별도 편에서
    // ── 3장 인수증관리 ──
    { id: "s8", ch: 3, reuse: "s8", caps: ["[인수증관리]에서 기사님이 앱으로 올린 인수증 · 전표를 모아 봐요.", "[미제출]을 누르면 인수증이 없는 오더만 남아요."],
      setup: side("인수증관리"),
      steps: [{ do: "shot", id: "receipt" }, { do: "click", id: "rc_miss", sel: vis(/^미제출/), wait: 2000, at: 0.62 }] },
    { id: "s9", ch: 3, reuse: "s9", caps: ["여러 오더를 골라 [ZIP](압축 파일)으로 받으면 오더별 폴더로 묶여 한 번에 받아져요.", "사진 · PDF를 끌어다 놓으면 사무실에서 직접 올릴 수도 있어요."],
      steps: [{ do: "shot", id: "receipt2" }, { do: "hl", id: "rc_zip", sel: vis(/ZIP/), at: 0.2 }] },
    // ── 4장 월 마감 ──
    { id: "s10", ch: 4, reuse: "s10", caps: ["월말에는 [월 마감]에서 내 거래처를 하나씩 확인해요.", "청구운임이 비었거나 배차가 안 끝난 오더는 빨갛게 표시돼요."],
      setup: side("월 마감"),
      steps: [{ do: "shot", id: "close" }, { do: "run", fn: async (pg, { wait }) => { const r = pg.locator("[data-kp*=close] li, aside li").first(); if (await r.count()) await r.click().catch(() => {}); await wait(2000); } }, { do: "shot", id: "close_pick", at: 0.4 }] },
    { id: "s10b", ch: 4, say: "거래처마다 마감일도 정해 둘 수 있어요. 마감일 설정에서 이십오 일로 정하면, 십일월은 시월 이십육 일부터 십일월 이십오 일까지로 잡혀요. 이번 달만 바꿔야 하면 마감날짜 변경을 쓰면 돼요.",
      caps: ["[마감일 설정] — 거래처마다 마감일", "25일 마감 → 11월 = 10/26 ~ 11/25", "이번 달만 바꿀 땐 [마감날짜 변경]"],
      steps: [{ do: "hl", id: "cut_btn", sel: vis(/^마감일 설정/), at: 0.08, to: 0.75 }, { do: "hl", id: "cut_once", sel: vis(/^마감날짜 변경/), at: 0.78 }] },
    { id: "s11", ch: 4, reuse: "s11", caps: ["다 확인했으면 [검증 완료] → [1차 마감]을 눌러요.", "거래처 명세서가 있으면 [업체 명세서 비교]로 맞춰 봐요."],
      steps: [{ do: "hl", id: "close_btn", sel: vis(/^검증 완료/), at: 0.05, to: 0.5 }, { do: "hl", id: "cmp_btn", sel: vis(/업체 명세서 비교/), at: 0.55 }] },
    { id: "s12", ch: 4, reuse: "s12", caps: ["1차 마감하면 경리 정산관리에 '배차마감'으로 넘어가요.", "최종마감된 달은 잠겨요. 고칠 땐 경리팀에 일시해제를 요청해요."],
      steps: [{ do: "panel", kind: "links", title: "배차현황", items: [
        { to: "정산관리", text: "1차 마감 → 경리 화면에 '배차마감' 도착" }, { to: "거래명세서", text: "최종마감되면 그달 오더는 잠겨요" },
        { to: "기사앱", text: "하차 사진 → 인수증관리에 쌓여요" }, { to: "구글시트", text: "고정노선 배차표 30초마다 동기화" }], at: 0 }] },
  ],
};
