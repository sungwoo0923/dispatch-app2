const btns = (tag) => ({ do: "run", fn: async (pg) => { console.log("\n" + tag + ":", await pg.evaluate(() => [...document.querySelectorAll("button,[role=button],a")].filter((b) => { const r = b.getBoundingClientRect(); return r.width && r.y > 60 && r.y < 900; }).map((b) => (b.innerText.trim() || b.getAttribute("title") || "").replace(/\s+/g, " ").slice(0, 16)).filter(Boolean).join(" | "))); } });
export default {
  start: async (pg, { wait }) => { await pg.keyboard.press("F3"); await wait(5000); },
  segs: [{ id: "p1", steps: [
    { do: "shot", id: "list" }, btns("LIST"),
    { do: "run", fn: async (pg, { wait }) => { const c = pg.locator("tbody input[type=checkbox]"); for (let i = 0; i < 3; i++) await c.nth(i).check().catch(() => {}); await wait(800); } },
    { do: "shot", id: "checked" }, btns("CHECKED"),
  ] }],
};
