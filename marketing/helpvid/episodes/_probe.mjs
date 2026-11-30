import { execSync } from "node:child_process";
const dump = (tag) => ({ do: "run", fn: async (pg) => { console.log("\n" + tag, await pg.evaluate(() => { const t = document.body.innerText; const i = t.indexOf("거절"); return JSON.stringify({ rej: i >= 0 ? t.slice(Math.max(0, i - 40), i + 40) : null, btns: [...document.querySelectorAll("button")].filter((b) => b.getBoundingClientRect().width && /확인|빠른|보기|닫기/.test(b.innerText)).map((b) => b.innerText.trim()) }); })); } });
const tagPC = { do: "tag", id: "pc", fn: new Function(`return (d) => { const th = [...d.querySelectorAll("thead th")]; const pi = th.findIndex((t) => t.innerText.trim().startsWith("차량번호")); const si = th.findIndex((t) => t.innerText.trim().startsWith("배차상태")); const rows = [...d.querySelectorAll("tbody tr")].filter((r) => (r.children[si]?.innerText || "").includes("배차중")); return rows[1] ? rows[1].children[pi] : null; }`)() };
export default {
  start: async (pg, { wait }) => { execSync("node moving.mjs", { cwd: "/home/user/dispatch-app2/docs/landing-capture", stdio: "ignore" }); await pg.keyboard.press("F2"); await wait(5000); },
  segs: [{ id: "p1", steps: [
    { do: "run", fn: async (pg, { wait }) => { execSync("node marketing/helpvid/seed/ack.mjs reject"); await wait(5000); } }, dump("REJ"), { do: "run", fn: async (pg) => { console.log("\nTOAST:", await pg.evaluate(() => { const b = [...document.querySelectorAll("button")].filter((x) => x.innerText.trim() === "보기").pop(); let e = b; for (let i = 0; i < 4 && e; i++) e = e.parentElement; return e ? JSON.stringify([e.innerText.slice(0, 120), e.getBoundingClientRect().height]) : "none"; })); console.log("ROLE:", await pg.getByRole("button", { name: "확인 (배차완료)" }).count()); } },
    { do: "run", fn: async (pg) => { await pg.keyboard.press("Escape"); } },
    tagPC, { do: "click", id: "c", sel: "[data-hv=pc]", wait: 900 },
    { do: "run", fn: async (pg, { wait }) => { await pg.keyboard.type("경기90사4127", { delay: 60 }); await wait(400); await pg.keyboard.press("Enter"); await wait(3000); } }, dump("PLATE"), { do: "run", fn: async (pg) => { const l = pg.getByRole("button", { name: "확인 (배차완료)" }); console.log("\nROLE2:", await l.count(), await l.first().isVisible().catch(() => "x"), "| text:", await pg.getByText(/확인 \(배차완료\)/).count()); } },
    { do: "shot", id: "after" },
  ] }],
};
