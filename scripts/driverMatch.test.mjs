// 🚚 기사 맞추기(src/driverMatch.js) — 뒷번호 + 이름으로 기사관리의 기사 찾기
import { matchDriver, findDriverInText } from "../src/driverMatch.js";
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) pass++; else { fail++; console.log("FAIL", m); } };
const D = [
  { 차량번호: "99아9999", 이름: "안태명", 전화번호: "010-1212-5151" },
  { 차량번호: "88바9999", 이름: "김철수", 전화번호: "010-1111-2222" },
  { 차량번호: "경기12가3859", 이름: "안영상", 전화번호: "010-3333-4444" },
  { 차량번호: "서울34나1234", 이름: "박민수", 전화번호: "" },
];
ok(matchDriver({ car: "9999", name: "안태명" }, D)?.이름 === "안태명", "뒷번호 + 이름");
ok(matchDriver({ car: "9999", name: "안 태명" }, D)?.이름 === "안태명", "이름 띄어쓰기");
ok(matchDriver({ car: "9999" }, D) === null, "뒷번호만 · 두 명이면 못 고름");
ok(matchDriver({ car: "3859" }, D)?.이름 === "안영상", "뒷번호만 · 한 명이면");
ok(matchDriver({ car: "3859", name: "홍길동" }, D) === null, "이름이 다르면 아님");
ok(matchDriver({ car: "99아9999" }, D)?.이름 === "안태명", "전체 번호");
ok(matchDriver({ car: "99아 9999", name: "안태명" }, D)?.전화번호 === "010-1212-5151", "전체 번호 띄어쓰기");
ok(matchDriver({ name: "박민수" }, D)?.차량번호 === "서울34나1234", "이름만 · 한 명");
ok(matchDriver({}, D) === null, "빈 값");
ok(findDriverInText("내일 평택 → 이천 5톤\n9999 안태명 기사님", D)?.차량번호 === "99아9999", "글에서 뒷번호 + 이름");
ok(findDriverInText("차량 9999 배차 부탁", D) === null, "이름 없으면 글에서는 안 고름");
ok(findDriverInText("안태명 기사 19999", D) === null, "다른 숫자 속 9999 는 아님");
ok(findDriverInText("99아9999 안태명", D)?.이름 === "안태명", "전체 번호 + 이름");
console.log(`\n기사 맞추기 ${pass + fail}개 — 통과 ${pass} · 실패 ${fail}`);
process.exit(fail ? 1 : 0);
