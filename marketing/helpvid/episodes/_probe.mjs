const tagPlateCell = { do: "tag", id: "pc", fn: new Function(`return (d) => { const th = [...d.querySelectorAll("thead th")]; const pi = th.findIndex((t) => t.innerText.trim().startsWith("차량번호")); const si = th.findIndex((t) => t.innerText.trim().startsWith("배차상태")); const rows = [...d.querySelectorAll("tbody tr")].filter((r) => (r.children[si]?.innerText || "").includes("배차중")); const r = rows[2]; return r ? r.children[pi] : null; }`)() };
export default {
  start: async (pg, { wait }) => { await pg.keyboard.press("F2"); await wait(5000); },
  segs: [{ id: "p1", steps: [
    tagPlateCell,
    { do: "click", id: "c", sel: "[data-hv=pc]", wait: 900 },
    { do: "run", fn: async (pg, { wait }) => { console.log("\nfocus:", await pg.evaluate(() => document.activeElement?.tagName + " " + document.activeElement?.value)); await pg.keyboard.type("서울87바5521", { delay: 80 }); await wait(600); await pg.keyboard.press("Enter"); await wait(2500); } },
    { do: "shot", id: "after" },
  ] }],
};
