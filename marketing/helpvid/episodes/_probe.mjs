const go = (t) => ({ do: "run", fn: async (pg, { wait }) => { const l = pg.getByText(t, { exact: true }); const n = await l.count(); for (let i = 0; i < n; i++) { if (await l.nth(i).isVisible()) { await l.nth(i).click(); break; } } await wait(4000); } });
export default {
  start: async (pg, { wait }) => { await pg.locator("header").getByText("지입차관리", { exact: true }).first().click(); await wait(6000); },
  segs: [{ id: "p1", steps: [
    go("이력 조회"),
    { do: "run", fn: async (pg, { wait }) => { await pg.locator("input[placeholder='기사 이름 또는 차량번호 입력']").click(); await pg.keyboard.type("노승철"); await wait(1500); await pg.keyboard.press("Enter"); await wait(1000); await pg.getByText("조회", { exact: true }).last().click(); await wait(8000); } },
    { do: "shot", id: "hist" },
    go("관제현황"),
    { do: "click", id: "drv", sel: "text=노승철", wait: 3000 },
    { do: "run", fn: async (pg, { wait }) => { await pg.getByText("이동 기록 보기", { exact: true }).first().click(); await wait(8000); } },
    { do: "shot", id: "replay" },
  ] }],
};
