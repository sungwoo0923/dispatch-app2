// 🎙 2026-12-03 AI비서 로지 — 호출어 · 짧은 대답 · 읽을 글 · 용어 사전 · 음성 다듬기 테스트
//  실행: node scripts/logiVoice.test.mjs
import { findWake, yesNoOf, spokenOf, glossaryHint, tidySpeech } from "../src/logiVoice.js";

let pass = 0, fail = 0;
const eq = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++; if (!ok) console.log(`FAIL ${name} :: got ${JSON.stringify(got)} want ${JSON.stringify(want)}`); };

// ── 호출어 ──
for (const t of ["로지야", "로지 야", "로지야!", "로지아", "노지야", "로찌야", "로지여", "헤이 로지", "로지", "로지야 ", "어 로지야", "로지씨", "logi야"]) eq(`호출 "${t}"`, findWake(t).hit, true);
for (const t of ["", "로지스웹 열어", "로지스틱스 회사", "노지 재배", "로지아파트 앞", "오늘 미배차 몇 건이야", "도지사 선거", "로즈마리 화분", "브로지야", "알로지야"]) eq(`호출 아님 "${t}"`, findWake(t).hit, false);
eq("이어 말한 내용", findWake("로지야 내일 에이제이 미배차 몇 건이야").rest, "내일 에이제이 미배차 몇 건이야");
eq("붙여 말한 내용", findWake("로지야내일 미배차").rest, "내일 미배차");
eq("쉼표 뒤 내용", findWake("로지야, 이번 달 매출 얼마야?").rest, "이번 달 매출 얼마야?");
eq("호출만", findWake("로지야").rest, "");
eq("말 중간 호출", findWake("음 로지야 오늘 배차 현황").rest, "오늘 배차 현황");

// ── 짧은 대답 ──
for (const t of ["네", "네.", "예", "응", "그래", "배차해", "배차해 줘", "적용", "적용해", "좋아요", "오케이", "넣어줘", "등록해", "그렇게 해", "맞아"]) eq(`예 "${t}"`, yesNoOf(t), "yes");
for (const t of ["아니", "아니요", "아뇨", "취소", "취소해", "하지 마", "됐어", "잠깐만", "다시", "배차하지 마"]) eq(`아니오 "${t}"`, yesNoOf(t), "no");
for (const t of ["", "내일 평택 오더 운임 얼마야", "2번", "박주현 기사 말고 다른 기사로 넣어줘 내일꺼"]) eq(`판단 안 함 "${t}"`, yesNoOf(t), "");

// ── 읽을 글 ──
eq("굵게 · 목록", spokenOf("내일 **AJ네트웍스** 미배차는 **3건**이에요.\n- 평택초저온 → 이천"), "내일 AJ네트웍스 미배차는 3건이에요. 평택초저온에서 이천.");
eq("번호 목록", spokenOf("두 분이 있어요.\n1. 박주현 경기81바1037\n2. 박주현 서울12가3456\n몇 번으로 할까요?"), "두 분이 있어요. 1번, 박주현 경기81바1037. 2번, 박주현 서울12가3456. 몇 번으로 할까요?");
eq("표는 화면으로", spokenOf("거래처별이에요.\n| 거래처 | 매출 |\n|---|---|\n| A | 1원 |\n합계 1원이에요."), "거래처별이에요. 자세한 내용은 화면에 표로 보여 드렸어요. 합계 1원이에요.");
eq("날짜", spokenOf("12/4 상차예요"), "12월 4일 상차예요.");
const long = spokenOf(`${"이번 달 매출은 많이 늘었어요. ".repeat(20)}`);
eq("길면 앞부분만", long.endsWith("나머지는 화면에서 확인해 주세요.") && long.length < 320, true);

// ── 용어 사전 ──
const G = [{ from: "에이제이", to: "AJ네트웍스" }, { from: "평택초저온", to: "평택초저온물류센터" }, { from: "삼진", to: "삼진식품" }];
eq("용어 사전 — 나온 것만", glossaryHint("내일 평택 초저온에서 에이제이 11톤", G), "[용어 사전 에이제이=AJ네트웍스, 평택초저온=평택초저온물류센터]");
eq("용어 사전 — 없음", glossaryHint("이번 달 매출", G), "");

// ── 음성 다듬기 ──
eq("십일 톤", tidySpeech("에이제이 십일 톤 당착"), "에이제이 11톤 당착");
eq("5 톤", tidySpeech("5 톤 윙바디"), "5톤 윙바디");
eq("이 쩜 오 → 숫자만", tidySpeech("2 쩜 5톤"), "2.5톤");
eq("로지야 떼기", tidySpeech("로지야 내일 미배차 몇 건이야"), "내일 미배차 몇 건이야");
eq("일반 문장 그대로", tidySpeech("이번 달 총매출 얼마야"), "이번 달 총매출 얼마야");

console.log(`\nlogiVoice: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
