import { clickText, clickHas, seq, sleep } from "../../../docs/landing-capture/lib.mjs";
const unlock = async (pg) => {
  await pg.route("http://127.0.0.1:5001/**", async (r) => {
    const n = r.request().url().split("/").pop(); const until = Date.now() + 1800000;
    const res = n === "payrollPwStatus" ? { staff: true, admin: true, hasPassword: true, usingDefault: false, unlockedUntil: until, lockUntil: 0 } : n === "payrollPwVerify" ? { ok: true, expiresAt: until } : {};
    await r.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, body: JSON.stringify({ result: res }) });
  });
};
const pw = async (pg) => { const i = pg.locator('input[type="password"]'); if (await i.count()) { await i.first().fill("123456"); await i.first().press("Enter"); } };
export default { email: "yoon@hangyeol.demo", steps: [
  { run: seq(unlock, clickText("회계관리"), sleep(3000), pw), shot: "out/d1.png", after: 10000 },
  { run: seq(clickText("회계 장부")), shot: "out/d2.png", after: 6000 },
  { run: seq(clickText("자금관리"), sleep(3000), pw), shot: "out/d3.png", after: 10000 },
  { run: seq(clickText("수입·지출 장부")), shot: "out/d4.png", after: 6000 },
] };
