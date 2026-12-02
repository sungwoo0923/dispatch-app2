// node scripts/routeLegs.test.mjs — 🧭 경유지 구간별 거리 · 시간(api/route.js legsOf · src/routeLegs.jsx 글자)
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
// api/ 는 package.json 이 commonjs 라(배포 때 Vercel 이 바꿔 읽음) 사본을 .mjs 로 읽는다
const tmp = join(mkdtempSync(join(tmpdir(), "rl-")), "route.mjs");
writeFileSync(tmp, readFileSync(new URL("../api/route.js", import.meta.url), "utf8"));
const { legsOf } = await import(tmp);

const P = (pointType) => ({ geometry: { type: "Point" }, properties: { pointType } });
const L = (distance, time) => ({ geometry: { type: "LineString" }, properties: { distance, time } });

// 출발 → B1 → B2 → 도착
const f = [P("S"), L(30000, 1800), P("N"), L(12345, 600), P("B1"), L(50000, 3000), P("B2"), L(8000, 900), L(2000, 300), P("E")];
assert.deepEqual(legsOf(f, 2), [{ km: 42.3, min: 40 }, { km: 50, min: 50 }, { km: 10, min: 20 }]);
// 경유지 수가 안 맞으면 null
assert.equal(legsOf(f, 1), null);
assert.equal(legsOf(f, 0), null);
assert.equal(legsOf(null, 2), null);
// PP 표기도
assert.deepEqual(legsOf([P("S"), L(1000, 60), P("PP1"), L(2000, 120), P("E")], 1), [{ km: 1, min: 1 }, { km: 2, min: 2 }]);

// pointType 없이 — 경유지 좌표에 가까운 선 끝에서 나눈다
{
  const Lc = (distance, time, coords) => ({ geometry: { type: "LineString", coordinates: coords }, properties: { distance, time } });
  const g = [P("S"), Lc(1000, 60, [[127, 37], [127.01, 37]]), Lc(2000, 120, [[127.01, 37], [127.1, 37]]), P("N"), Lc(3000, 180, [[127.1, 37], [127.2, 37]]), Lc(500, 30, [[127.2, 37], [127.3, 37]]), P("E")];
  assert.deepEqual(legsOf(g, 1, [{ lon: 127.1003, lat: 37.0002 }]), [{ km: 3, min: 3 }, { km: 3.5, min: 4 }]);
  assert.equal(legsOf(g, 1, [{ lon: 128, lat: 36 }]), null, "멀리 떨어지면 안 나눔");
}
// 글자(jsx 는 node 에서 못 읽으므로 같은 식을 확인)
const legMinText = (m) => { const n = Math.max(0, Math.round(Number(m) || 0)); if (n < 60) return `${n}분`; return `${Math.floor(n / 60)}시간${n % 60 ? ` ${n % 60}분` : ""}`; };
assert.equal(legMinText(40), "40분"); assert.equal(legMinText(60), "1시간"); assert.equal(legMinText(130), "2시간 10분");
console.log("routeLegs: 모두 통과");
