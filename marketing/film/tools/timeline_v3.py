#!/usr/bin/env python3
"""3판 시간표 + 음악 계획 — 녹음 길이(audio/paced/durations.json)로
  timeline-brand-v3.json(장면 큐)과 audio/score-plan.json(tools/extend.py 가 읽는 음악 늘이기 계획)을 만들어요.
기준점(음악이 화면을 이끄는 순간):
  · 로고 히트 = 원곡 19.45초  → "흩어진 데이터" 문장이 끝나고 1.4초 뒤
  · 리듬 시작 = 원곡 37.45초  → 1장(오더 인식) 카드
  · 클라이맥스 = 원곡 102.29초 → 마무리(운송 시장은 지금… → 필수 → 포부 문장) 장면 시작
  · 마지막 화음 = 원곡 115.045초 → 엔드 카드 로고
영상 시각 = 음악 시각 − 1.2(첫 1.2초는 무음이라 건너뜀)"""
import os, sys, json, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

# 구절 큐(2026-11-30): 화면 글자를 내레이션 구절에 맞춰요 — v01b · v01c(차량 · 정산), v22b(둘째 문장), v19b(전환 '후')
from cues import phrase
def sub_cues(T):
    T["v01b"] = round(T["v01"] + phrase("01", "오더."), 2); T["v01c"] = round(T["v01"] + phrase("01", "차량."), 2)
    T["v22b"] = round(T["v22"] + phrase("22", "있습니다."), 2); T["v19b"] = round(T["v19"] + phrase("19", "작업에서,"), 2)
    if "v17" in T: T["v17b"] = round(T["v17"] + phrase("17", "발송되고,"), 2)   # 2026-12-01 휴폐업 조회 칸

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = json.load(open(os.path.join(HERE, "audio", "paced", "durations.json")))
BAR = 27.435 / 12; OFF = 1.2
HIT, LIFT, CLIMAX, FINAL = 19.45, 37.45, 54.28 + 21 * BAR, 115.045
# 2026-11-30 '장면 전환 · 음성이 너무 빨리 지나간다' — 여러 사람에게 보여 주는 영상이라 숨을 넉넉히
CARD = 2.15    # 장 전환 카드(1.75초) 뒤 화면이 자리 잡고 나서 내레이션
GAP = 1.75     # 문장 사이 숨
HOLD = 1.5     # 장 내레이션이 끝난 뒤 화면을 더 보여 주는 시간(다음 장 카드까지)
T = {}
def v(i, at):
    T["v" + i] = round(at, 2); return at + D[i]
# ── 프롤로그 ──
t = v("01", 1.8)
T["s2"] = round(t + GAP - 0.4, 2); t = v("02", t + GAP)
T["s22"] = round(t + GAP - 0.4, 2); t = v("22", t + GAP)
hit = t + 1.8
I1 = max(0.0, hit - (HIT - OFF))                      # 인트로에 더할 초
hit = HIT - OFF + I1
T["s3"] = round(hit, 2); t = v("03", hit + 1.6)        # 로고가 자리 잡은 뒤 슬로건
T["s4"] = round(t + GAP + 0.2, 2); t = v("04", t + GAP + 0.6)
lift = LIFT - OFF + I1
# 리듬 시작 = 1장 카드(늦어도 플랫폼 문장이 끝나고 HOLD 뒤)
t0 = max(lift - 0.45, t + HOLD)
# ── 장(카드 포함) ──
chapters = [("05", "5"), ("14", "14"), ("06", "6"), ("07", "7"), ("08", "8"), ("09", "9"), ("16", "16"), ("17", None),
            ("10", "10"), ("15", "15"), ("11", "11"), ("12", "12")]
def lay(gap_scale):
    T2 = {}; tt = t0; first = True
    for i, s in chapters:
        if s and s != "12":
            T2["s" + s] = round(tt if first else tt + HOLD * gap_scale, 2); at = T2["s" + s] + CARD; first = False
        elif s == "12":
            T2["s12"] = round(tt + (HOLD + 0.3) * gap_scale, 2); at = T2["s12"] + 0.5
        else:
            at = tt + GAP * gap_scale
        T2["v" + i] = round(at, 2); tt = at + D[i]
    return T2, tt
T2, end12 = lay(1.0)
climax = CLIMAX - OFF + I1                             # 본론을 늘리기 전 클라이맥스 영상 시각
need = end12 + 2.2 - climax                            # 클라이맥스를 이만큼 뒤로
bars = max(0, math.ceil(need / BAR))
I2 = bars * BAR
# 남는 시간은 장 사이 숨에 고르게 나눠요
slack = (climax + I2) - (end12 + 2.2)
units = sum(0 if (s and s != "12" and i == "05") else HOLD if (s and s != "12") else (HOLD + 0.3 if s == "12" else GAP) for i, s in chapters)
scale = 1.0 + slack / units
T2, end12 = lay(scale)
T.update(T2)
# ── 마무리: 시장의 변화 → 선택이 아닌 필수 → 포부(우리는 기능이 아니라, 흐름을 설계합니다) → 로고 ──
s19 = climax + I2
T["s19"] = round(s19, 2); t = v("19", s19 + 1.0)
t = v("21", t + 2.0)
T["s23"] = round(t + 2.4, 2); t = v("23", T["s23"] + 1.3)
final_needed = t + 3.2
CB = max(0, math.ceil((final_needed - (FINAL - OFF + I1 + I2)) / BAR))
final = FINAL - OFF + I1 + I2 + CB * BAR
T["s13"] = round(final, 2); T["v13"] = round(final + 1.6, 2); T["end"] = round(final + 12.4, 2)
sub_cues(T)
# 본론 마디 계획: A0 기준 시작 마디를 돌려 가며(같은 구간만 반복하지 않게) 최대 12마디씩
starts = [0, -6, 3, -3, 6, -9]; body = []; left = bars; k = 0
while left > 0:
    n = min(12, left); body.append([starts[k % len(starts)], n]); left -= n; k += 1
plan = {"intro": round(I1, 3), "body": body, "climax_bars": CB}
json.dump(plan, open(os.path.join(HERE, "audio", "score-plan.json"), "w"), indent=1)
T["_note"] = (f"3판 시간표(tools/timeline_v3.py). 음악: 인트로 +{I1:.2f}초 · 본론 +{bars}마디 · 클라이맥스 +{CB}마디. "
              f"로고 {hit:.2f} · 리듬 시작 {lift:.2f}(1장 {t0:.2f}) · 선언 {s19:.2f} · 마지막 화음 {final:.2f} · 장 사이 숨 배율 {scale:.2f}")
json.dump(dict(sorted(T.items(), key=lambda kv: (kv[0] != "_note", kv[1] if isinstance(kv[1], (int, float)) else 0))),
          open(os.path.join(HERE, "timeline-brand-v3.json"), "w"), ensure_ascii=False, indent=1)
print(T["_note"]); print("영상 길이", T["end"], "초 =", f"{int(T['end']//60)}분 {T['end']%60:.0f}초")
