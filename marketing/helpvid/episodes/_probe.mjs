const btns = (tag) => ({ do: "run", fn: async (pg) => { console.log("\n" + tag + ":", await pg.evaluate(() => [...document.querySelectorAll("button,[role=button],a")].filter((b) => { const r = b.getBoundingClientRect(); return r.width && r.y > 0 && r.y < 900; }).map((b) => (b.innerText.trim() || b.getAttribute("title") || b.getAttribute("aria-label") || "").replace(/\s+/g, " ").slice(0, 18)).filter(Boolean).join(" | "))); } });
export default {
  segs: [{ id: "p1", steps: [
    { do: "click", id: "name", sel: "text=김도윤 팀장", wait: 1500 }, btns("NAME"),
    { do: "run", fn: async (pg) => { await pg.keyboard.press("Escape"); } },
    { do: "run", fn: async (pg, { wait }) => { await pg.keyboard.press("Control+k"); await wait(1200); } }, { do: "shot", id: "k" },
    { do: "run", fn: async (pg) => { await pg.keyboard.press("Escape"); } },
    btns("PAGE"),
  ] }],
};
