// 🎙 2026-12-03 AI비서 로지 — 호출어 · 짧은 대답 · 읽을 글 · 용어 사전 · 음성 다듬기 테스트
//  실행: node scripts/logiVoice.test.mjs
import { findWake, yesNoOf, spokenOf, glossaryHint, tidySpeech, sentenceKind, punctuate, sendDelay } from "../src/logiVoice.js";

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

// ── 말이 끝났는지 · 말투 ──
for (const t of ["이거 얼마야", "이번 달 총매출 얼마야", "내일 에이제이 미배차 몇 건이야", "박주현 기사 지금 어디야", "내일 미배차 있어", "배차 다 됐어", "상차 몇 시예요", "이 오더 누가 넣었어", "운임 얼마 받을까", "기사님 도착했나", "AJ 미수금 얼마예요", "평택에서 이천 보통 얼마 받아"]) eq(`묻기 "${t}"`, sentenceKind(t), "ask");
for (const t of ["박주현 기사 넣어줘", "저장해줘", "배차해 줘", "이렇게 수정해줘", "등록해", "상차시간 오후 2시로 바꿔", "내일 AJ 운임 만 원 올려", "오늘 배차 현황 알려줘", "신규 기사 등록해 주세요", "그 오더 삭제", "배차 진행"]) eq(`시키기 "${t}"`, sentenceKind(t), "order");
for (const t of ["대박", "우와 최고", "잘했어", "고마워"]) eq(`감탄 "${t}"`, sentenceKind(t), "wow");
for (const t of ["내일 평택초저온에서", "에이제이 11톤 당착 오더에", "박주현 기사 넣고", "상차는 오전 9시고", "그리고", "내일 오더 중에", "음"]) eq(`이어짐 "${t}"`, sentenceKind(t), "more");
eq("물음표", punctuate("이거 얼마야"), "이거 얼마야?");
eq("느낌표", punctuate("대박"), "대박!");
eq("시키기는 그대로", punctuate("박주현 기사 넣어줘"), "박주현 기사 넣어줘");
eq("이미 있으면 그대로", punctuate("얼마야?"), "얼마야?");
eq("빨리 보내기", sendDelay("이거 얼마야") < 2000 && sendDelay("배차해줘") < 2000, true);
eq("이어지면 오래 기다리기", sendDelay("내일 평택초저온에서") >= 6000, true);
eq("모르면 중간", sendDelay("내일 에이제이 11톤 오더") > 2000 && sendDelay("내일 에이제이 11톤 오더") < 4000, true);
eq("빈 말", sendDelay(""), Infinity);

console.log(`\nlogiVoice: ${pass} passed, ${fail} failed`);
if (fail) process.exit(1);
