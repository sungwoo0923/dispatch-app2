#!/usr/bin/env python3
"""3판 시간표 + 음악 계획 — 녹음 길이(audio/paced/durations.json)로
  timeline-brand-v3.json(장면 큐)과 audio/score-plan.json(tools/extend.py 가 읽는 음악 늘이기 계획)을 만들어요.
기준점(음악이 화면을 이끄는 순간):
  · 로고 히트 = 원곡 19.45초  → "흩어진 데이터" 문장이 끝나고 1.4초 뒤
  · 리듬 시작 = 원곡 37.45초  → 철학 문장("우리는 기능을 나열하지 않습니다") 시작
  · 클라이맥스 = 원곡 102.29초 → 마무리 선언(운송 시장은 지금…) 장면 시작
  · 마지막 화음 = 원곡 115.045초 → 엔드 카드 로고
영상 시각 = 음악 시각 − 1.2(첫 1.2초는 무음이라 건너뜀)"""
import os, sys, json, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

# 구절 큐(2026-11-30): 화면 글자를 내레이션 구절에 맞춰요 — v01b · v01c(차량 · 정산), v22b(둘째 문장), v19b(전환 '후')
from cues import phrase
def sub_cues(T):
    T["v01b"] = round(T["v01"] + phrase("01", "오더."), 2); T["v01c"] = round(T["v01"] + phrase("01", "차량."), 2)
    T["v22b"] = round(T["v22"] + phrase("22", "있습니다."), 2); T["v19b"] = round(T["v19"] + phrase("19", "작업에서,"), 2)

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = json.load(open(os.path.join(HERE, "audio", "paced", "durations.json")))
BAR = 27.435 / 12; OFF = 1.2
HIT, LIFT, CLIMAX, FINAL = 19.45, 37.45, 54.28 + 21 * BAR, 115.045
CARD = 1.65    # 장 전환 카드 뒤 내레이션까지
GAP = 1.25     # 문장 사이 숨
T = {}
t = 1.6
def v(i, at):
    T["v" + i] = round(at, 2); return at + D[i]
# ── 프롤로그 ──
t = v("01", 1.6)
T["s2"] = round(t + GAP - 0.4, 2); t = v("02", t + GAP)
T["s22"] = round(t + GAP - 0.4, 2); t = v("22", t + GAP)
hit = t + 1.4
I1 = max(0.0, hit - (HIT - OFF))                      # 인트로에 더할 초
hit = HIT - OFF + I1
T["s3"] = round(hit, 2); t = v("03", hit + 1.35)
T["s4"] = round(t + GAP - 0.4, 2); t = v("04", t + GAP)
lift = LIFT - OFF + I1
if t + 0.9 > lift: raise SystemExit(f"리듬 시작({lift:.2f}) 전에 플랫폼 문장이 끝나지 않아요({t:.2f})")
T["s23"] = round(lift - 0.45, 2); t = v("23", lift)
# ── 장(카드 포함) ──
chapters = [("05", "5"), ("14", "14"), ("06", "6"), ("07", "7"), ("08", "8"), ("09", "9"), ("16", "16"), ("17", None),
            ("10", "10"), ("15", "15"), ("11", "11"), ("18", "18"), ("12", "12")]
def lay(gap_scale):
    T2 = {}; tt = t
    for i, s in chapters:
        if s and s != "12":
            T2["s" + s] = round(tt + 0.55 * gap_scale, 2); at = T2["s" + s] + CARD
        elif s == "12":
            T2["s12"] = round(tt + GAP * gap_scale - 0.4, 2); at = tt + GAP * gap_scale
        else:
            at = tt + 1.0 * gap_scale
        T2["v" + i] = round(at, 2); tt = at + D[i]
    return T2, tt
T2, end12 = lay(1.0)
climax = CLIMAX - OFF + I1                             # 본론을 늘리기 전 클라이맥스 영상 시각
need = end12 + 1.6 - climax                            # 클라이맥스를 이만큼 뒤로
bars = max(0, math.ceil(need / BAR))
I2 = bars * BAR
# 남는 시간은 장 사이 숨에 고르게 나눠요
slack = (climax + I2) - (end12 + 1.6)
units = sum(0.55 if (s and s != "12") else (GAP if s == "12" else 1.0) for i, s in chapters)  # 숨 단위 합
scale = 1.0 + slack / units
T2, end12 = lay(scale)
T.update(T2)
# ── 마무리 선언(클라이맥스) ──
s19 = climax + I2
T["s19"] = round(s19, 2); t = v("19", s19 + 0.9)
t = v("20", t + 1.5); t = v("21", t + 1.6)
final_needed = t + 1.8
CB = max(0, math.ceil((final_needed - (FINAL - OFF + I1 + I2)) / BAR))
final = FINAL - OFF + I1 + I2 + CB * BAR
T["s13"] = round(final, 2); T["v13"] = round(final + 1.27, 2); T["end"] = round(final + 11.9, 2)
sub_cues(T)
# 본론 마디 계획: A0 기준 시작 마디를 돌려 가며(같은 구간만 반복하지 않게) 최대 12마디씩
starts = [0, -6, 3, -3, 6, -9]; body = []; left = bars; k = 0
while left > 0:
    n = min(12, left); body.append([starts[k % len(starts)], n]); left -= n; k += 1
plan = {"intro": round(I1, 3), "body": body, "climax_bars": CB}
json.dump(plan, open(os.path.join(HERE, "audio", "score-plan.json"), "w"), indent=1)
T["_note"] = (f"3판 시간표(tools/timeline_v3.py). 음악: 인트로 +{I1:.2f}초 · 본론 +{bars}마디 · 클라이맥스 +{CB}마디. "
              f"로고 {hit:.2f} · 리듬 시작 {lift:.2f} · 선언 {s19:.2f} · 마지막 화음 {final:.2f} · 장 사이 숨 배율 {scale:.2f}")
json.dump(dict(sorted(T.items(), key=lambda kv: (kv[0] != "_note", kv[1] if isinstance(kv[1], (int, float)) else 0))),
          open(os.path.join(HERE, "timeline-brand-v3.json"), "w"), ensure_ascii=False, indent=1)
print(T["_note"]); print("영상 길이", T["end"], "초 =", f"{int(T['end']//60)}분 {T['end']%60:.0f}초")
