// 📸 사진으로 등록 — 표 사진 낱말 위치 → 줄 · 칸 다시 맞추기(src/photoTable.js) 검사
//  실제 운행내역서 사진처럼: 살짝 기울고 · Vision 이 세로 칸 단위로 읽어 순서가 섞이고 · 〃 표시 · 예시 줄 · 빈 송장 칸
import { readPhotoTable, dateOf, findHeader, rowsText } from "../src/photoTable.js";

let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL", m); } };
const eq = (a, b, m) => ok(JSON.stringify(a) === JSON.stringify(b), `${m}: ${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);

// 칸 x 위치(사진 2000px 기준) · 줄 높이 57 · 기울기 0.02
const X = { no: 30, date: 140, inv: 290, from: 460, to: 640, kind: 830, qty: 940, wt: 1050, memo: 1800 };
const SL = 0.02;
const W = (t, x, y, c = 0.9) => { const yy = y + SL * x; return { t, b: [x - 30, yy - 16, x + 30, yy + 16], c }; };
const words = [];
// 맨 위
words.push(W("차량번호", 60, 40), W(":", 120, 40), W("3859", 200, 40), W("기사정보", 420, 40), W("운행내역서", 900, 40));
// 머리글(출발지는 "출발" "지" 로 쪼개짐)
words.push(W("NO", X.no, 120), W("운행일자", X.date, 120), W("송장번호", X.inv, 120), W("출발", X.from - 12, 120), W("지", X.from + 20, 120), W("도착지", X.to, 120), W("구분", X.kind, 120), W("수량", X.qty, 120), W("원료", X.wt, 120), W("비고", X.memo, 120));
// 예시 줄
words.push(W("예시", X.no, 175), W("1", X.date, 170), W("68", X.inv, 170), W("수지물류", X.from, 182), W("익산물류", X.to, 182), W("14", X.qty, 182));
const data = [
  ["001", "10/1", "", "밀양", "스낵", "", "14", "", ""],
  ["002", "10/1", "792", "스낵,5공", "강서", "", "9", "", ""],
  ["003", "1o/2", "730", "스낵", "대전", "", "10", "", ""],
  ["004", "10/2", "800", "익2", "청쎈", "", "14", "", ""],
  ["005", "10/3", "32", "〃", "청쎈", "", "14", "", ""],
  ["006", "10/7", "977", "영천", "익2", "원료", "6", "5748KG", ""],
  ["007", "", "85", "XRC", "세종", "", "14", "", "063"],
];
// Vision 처럼 칸 단위 순서로 넣는다(NO 전부 → 날짜 전부 → …)
const keys = ["no", "date", "inv", "from", "to", "kind", "qty", "wt", "memo"];
keys.forEach((k, ki) => data.forEach((r, i) => { if (r[ki]) words.push(W(r[ki], X[k] + (ki === 3 ? 8 : 0), 235 + i * 57 + (i % 2 ? 6 : -5), k === "from" && i === 1 ? 0.45 : 0.92)); }));

const r = readPhotoTable(words, "2026-11-30");
ok(!!r.head, "머리글 찾음");
eq(r.orders.length, 7, "오더 7건(예시 줄 뺌)");
eq(r.orders.map((o) => o.상차지명), ["밀양", "스낵,5공", "스낵", "익2", "익2", "영천", "XRC"], "상차지(〃 → 위 줄)");
eq(r.orders.map((o) => o.하차지명), ["스낵", "강서", "대전", "청쎈", "청쎈", "익2", "세종"], "하차지");
eq(r.orders.map((o) => o.상차일), ["2026-10-01", "2026-10-01", "2026-10-02", "2026-10-02", "2026-10-03", "2026-10-07", "2026-10-07"], "상차일(o→0 · 빈 날짜는 위 줄)");
eq(r.orders.map((o) => o.화물내용), ["14파렛트", "9파렛트", "10파렛트", "14파렛트", "14파렛트", "원료 6", "14파렛트"], "화물");
eq(r.orders[5].중량, "5748kg", "원료 무게 → 중량");
eq(r.orders[1].메모, "송장 792", "송장 → 메모");
eq(r.orders[6].메모, "송장 85 · 063", "송장 + 비고");
ok(r.orders[1]._conf.상차지명 < 0.6, "흐린 글씨는 확신도 낮게");
eq(r.orders[0].거래처명, "", "거래처는 추측하지 않음");

eq(dateOf("10/l", "2026-11-30"), "2026-10-01", "l → 1");
eq(dateOf("12/25", "2026-11-30"), "2025-12-25", "앞으로 올 날짜면 작년");
eq(dateOf("abc", "2026-11-30"), "", "날짜 아님");
ok(findHeader([W("안녕", 10, 10), W("하세요", 90, 10)]) === null, "머리글 없으면 null");
const lt = rowsText([W("A", 10, 10), W("B", 300, 12), W("C", 10, 80)]);
eq(lt, ["A | B", "C"], "머리글 없을 때 줄 글");

console.log(`\n사진 표 맞추기 ${pass + fail}개 — 통과 ${pass} · 실패 ${fail}`);
process.exit(fail ? 1 : 0);
