#!/usr/bin/env python3
"""짧은 판(60초 · 15초) 시간표 + 배경음악 — 대표 영상(brand-v3.html) 장면을 그대로 쓰고 순서 · 길이만 바꿔요.
  → timeline-brand-v3-cut60.json · timeline-brand-v3-cut15.json · audio/score-cut60.mp3 · audio/score-cut15.mp3
렌더: node marketing/film/render.mjs --cut cut60   (세로판은 tools/vertical.mjs)
원리
 · 쓰지 않는 장면은 다음 장면과 같은 큐로 겹쳐 두면(들어옴 = 나감) 화면에 나오지 않아요
 · _noch: 장 전환 카드 없이 장 안 요소를 _chshift 초 앞당겨, 장면이 바로 보이는 빠른 몽타주
 · 음악은 Lyria 원곡(score.mp3)에서 마디 경계로 잘라 이어요 — 로고 히트 · 리듬 · 클라이맥스 · 마지막 화음을 그대로 살려요
   영상 시각 = 음악 파일 시각 − 1.2(대표 영상과 같은 규칙)"""
import os, sys, json, subprocess, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

# 구절 큐(2026-11-30): 화면 글자를 내레이션 구절에 맞춰요 — v01b · v01c(차량 · 정산), v22b(둘째 문장), v19b(전환 '후')
from cues import phrase
def sub_cues(T):
    T["v01b"] = round(T["v01"] + phrase("01", "오더."), 2); T["v01c"] = round(T["v01"] + phrase("01", "차량."), 2)
    T["v22b"] = round(T["v22"] + phrase("22", "있습니다."), 2); T["v19b"] = round(T["v19"] + phrase("19", "작업에서,"), 2)
    if "v17" in T: T["v17b"] = round(T["v17"] + phrase("17", "발송되고,"), 2)   # 2026-12-01 휴폐업 조회 칸

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
D = json.load(open(os.path.join(HERE, "audio", "paced", "durations.json")))
BAR = 27.435 / 12; A0 = 54.28; HIT, LIFT, CLIMAX, FINAL = 19.45, 37.45, A0 + 21 * BAR, 115.045; OFF = 1.2
SR = 48000; S = lambda t: int(round(t * SR))
ALL_S = ["s1", "s2", "s22", "s3", "s4", "s23", "s5", "s14", "s6", "s7", "s8", "s9", "s16", "s10", "s15", "s11", "s12", "s19", "s23", "s13"]
ALL_V = ["01", "02", "22", "03", "04", "23", "05", "14", "06", "07", "08", "09", "16", "17", "10", "15", "11", "12", "19", "21", "23", "13"]
VSEC = {"05": "s5", "14": "s14", "06": "s6", "07": "s7", "08": "s8", "09": "s9", "16": "s16", "17": "s16", "10": "s10", "15": "s15", "11": "s11", "12": "s12", "23": "s23"}
src = None

def load():
    global src
    if src is None:
        b = subprocess.run(["ffmpeg", "-v", "error", "-i", os.path.join(HERE, "audio", "score.mp3"), "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
        src = np.frombuffer(b, np.float32).reshape(-1, 2).astype(np.float64)
    return src

def music(name, segs, fade_in=0.0):
    """segs: [(원곡 시작, 원곡 끝, 다음과 겹칠 초)] — 겹칠 초만큼 끝을 늘려 크로스페이드"""
    x = load(); out = None
    for a, b, f in segs:
        p = x[S(a):S(b + f)].copy()
        if out is None: out = p
        else:
            k = S(prev_f); w = np.sin(np.linspace(0, np.pi / 2, k))[:, None] ** 2
            out = np.vstack([out[:-k], out[-k:] * (1 - w) + p[:k] * w, p[k:]])
        prev_f = f
    if fade_in: k = S(fade_in); out[:k] *= np.linspace(0, 1, k)[:, None]
    f = os.path.join(HERE, "audio", name)
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-c:a", "libmp3lame", "-b:a", "256k", f], input=out.astype(np.float32).tobytes(), check=True)
    return len(out) / SR

def build(name, T, lines, mfile, shift, note):
    T["s23"] = T["s13"]   # 포부 장면(대표 영상 끝)은 짧은 판에서 안 보여요(들어옴 = 나감)
    for k in ALL_S: assert k in T, (name, k)
    for i in ALL_V:  # 쓰지 않는 줄: 장면 글자만 나오게 장면 시작 근처로
        T.setdefault("v" + i, round(T[VSEC.get(i, "s1")] + 0.2, 2))
    sub_cues(T)
    T.update({"_lines": lines, "_music": mfile, "_noch": True, "_chshift": shift, "_note": note})
    json.dump(T, open(os.path.join(HERE, f"timeline-brand-v3-{name}.json"), "w"), ensure_ascii=False, indent=1)
    print(name, note)

# ── 60초 판: 하루 → 문제 → 로고 → 기능 몽타주(통합 TMS 문장) → 전환 선언 → 필수 → 엔드 카드 ──
T = {"s1": 0.0}
T["v01"] = 1.2; t = T["v01"] + D["01"]
T["s2"] = T["s22"] = round(t + 0.65, 2); T["v22"] = round(T["s22"] + 0.4, 2); t = T["v22"] + D["22"]
I1 = round(max(0.0, t + 1.4 - (HIT - OFF)), 2)   # 문제 문장이 길면 피아노 도입부를 그만큼 늘려요(대표 영상과 같은 방법)
hit = HIT - OFF + I1
T["s3"] = round(hit, 2); T["v03"] = round(hit + 1.35, 2); t = T["v03"] + D["03"]
mont = round(hit + 5.95, 2)                   # 히트 뒤 6초(원곡 25.4초)에서 리듬 시작(37.45)으로 넘어가는 자리
assert t + 0.3 < mont
T["v04"] = round(mont + 0.45, 2)
# 2026-11-30 홈택스 장면에도 해설 — 통합 TMS 문장이 끝나면 세금계산서 문장(16)을 홈택스 장면에서
tax = round(T["v04"] + D["04"] + 0.35, 2); v16 = round(tax + 0.3, 2)
k = 0
while mont + (A0 - BAR + k * BAR - LIFT) < v16 + D["16"] + 0.9: k += 1
cut = A0 - BAR + k * BAR                      # 리듬 구간을 끊는 마디 경계(마디 단위로 늘려 문장이 들어가게)
climax = mont + (cut - LIFT)                  # = 클라이맥스 영상 시각
T["s4"] = T["s5"] = mont
order = ["s5", "s14", "s6", "s9"]; step = (tax - mont) / len(order)
for i, k in enumerate(order): T[k] = round(mont + i * step, 2)
T["s16"] = tax
T["s7"] = T["s8"] = T["s9"]
for k in ["s10", "s15", "s11", "s12"]: T[k] = round(climax, 2)
for k in order: pass
T["v05"], T["v14"], T["v06"], T["v09"] = [round(T[k] - 0.3, 2) for k in ["s5", "s14", "s6", "s9"]]
T["v16"] = v16; T["v17"] = round(v16 + 4.0, 2)
T["s19"] = round(climax, 2); T["v19"] = round(climax + 0.85, 2); t = T["v19"] + D["19"]
T["v21"] = round(t + 1.2, 2); t = T["v21"] + D["21"]
CB = 0
while climax + CB * BAR + (FINAL - CLIMAX) < t + 0.9: CB += 1   # 선언이 길면 클라이맥스를 마디 단위로 늘려요
final = climax + CB * BAR + (FINAL - CLIMAX)
assert t + 0.8 < final, f"필수 문장이 마지막 화음 전에 안 끝나요 {t:.2f} > {final:.2f}"
T["s13"] = round(final, 2); T["v13"] = round(final + 1.27, 2); T["end"] = round(final + 9.8, 2)
L = music("score-cut60.mp3", ([(0, 2.0 + I1, 0.4), (2.0, mont + OFF - I1, 0.5)] if I1 else [(0, mont + OFF, 0.5)]) + [(LIFT, cut, 0.03)] + ([(CLIMAX, CLIMAX + CB * BAR, 0.03)] if CB else []) + [(CLIMAX, 125.0, 0)])
build("cut60", T, ["01", "22", "03", "04", "16", "19", "21", "13"], "score-cut60.mp3", 1.9,
      f"60초 판(tools/timeline_cuts.py) · 로고 {hit:.2f} · 몽타주 {mont:.2f}~{tax:.2f}(장면당 {step:.2f}초) · 홈택스 {tax:.2f}~{climax:.2f} · 선언 {climax:.2f} · 마지막 화음 {final:.2f} · 끝 {T['end']} · 음악 {L - OFF:.1f}초")

# ── 15초 판: 빠른 몽타주 → "선택이 아닌, 필수." → 엔드 카드 ──
T = {k: -6.0 for k in ["s1", "s2", "s22", "s3"]}
start = CLIMAX + BAR                          # 원곡 104.57초 = 영상 0초
final = FINAL - start
T["s4"] = T["s5"] = 0.0
T["s5"] = 0.0; order = ["s14", "s6", "s9", "s16"]; man = 5.2; step = man / len(order)
for i, k in enumerate(order): T[k] = round(i * step, 2)
T["s7"] = T["s8"] = T["s9"]
for k in ["s10", "s15", "s11", "s12"]: T[k] = man
T["v14"], T["v06"], T["v09"], T["v16"], T["v17"] = [round(T[k] - 0.6, 2) for k in ["s14", "s6", "s9", "s16", "s16"]]
T["s19"] = man; T["v21"] = round(man + 0.35, 2); T["v19"] = T["v21"]; t = T["v21"] + D["21"]
assert t + 0.2 < final, f"필수 문장이 마지막 화음 전에 안 끝나요 {t:.2f} > {final:.2f}"
T["s13"] = round(final, 2); T["v13"] = round(final + 0.45, 2); T["cta"] = round(final + 1.3, 2); T["end"] = round(final + 0.45 + D["13"] + 1.6, 2)
L = music("score-cut15.mp3", [(start - OFF, 125.0, 0)], fade_in=0.25)
build("cut15", T, ["21", "13"], "score-cut15.mp3", 2.4,
      f"15초 판(tools/timeline_cuts.py) · 몽타주 0~{man}(장면당 {step:.2f}초) · 필수 {T['v21']} · 마지막 화음 {final:.2f} · 끝 {T['end']}")

# ── 숏츠(2026-11-30, 1분 미만 · 팩트만): 문제 장면 훅 → 로고 히트 → 기능 8개(한 장면 한 문장) → 엔드 카드 ──
#   세로 렌더: node render.mjs --cut shorts --nocap && node tools/vertical.mjs shorts → out/logisweb-shorts.mp4
if all(k in D for k in ["f0", "f1", "f8"]):
    from cues import phrase as _ph
    T = {k: -6.0 for k in ["s1", "s2"]}
    T["s22"] = 0.0; T["v22"] = round(0.25 - _ph("22", "있습니다."), 2)    # 카드가 바로 나오게(v22b ≈ 0.25)
    T["vf0"] = 0.35; t = T["vf0"] + D["f0"]
    hit = round(t + 0.55, 2); T["s3"] = hit
    FEAT = [("f1", "s5", "AI 오더 인식"), ("f2", "s14", "AI 음성 오더 접수"), ("f3", "s6", "실시간 배차 보드"), ("f4", "s8", "실시간 차량 관제"),
            ("f5", "s9", "배차 → 정산 · 기사 지급"), ("f6", "s16", "홈택스 세금계산서"), ("f7", "s10", "매출 · 회계 · 자금"), ("f8", "s11", "PC · 모바일 · 기사 앱")]
    t = hit + 1.7; facts = [{"t0": 0.0, "t1": hit, "n": "", "title": "운송사 업무,<br>아직도 카톡 · 엑셀?", "red": True}]
    for i, (v, sc, title) in enumerate(FEAT):
        T[sc] = round(t, 2); T["v" + v] = round(t + 0.25, 2); e = T["v" + v] + D[v] + 0.45
        facts.append({"t0": T[sc], "t1": round(e, 2), "n": f"{i + 1:02d} / {len(FEAT):02d}", "title": title}); t = e
    mont = hit + 5.95
    k = 0
    while mont + (A0 - BAR + k * BAR - LIFT) + (FINAL - CLIMAX) < t + 0.3: k += 1
    cut = A0 - BAR + k * BAR; climax = mont + (cut - LIFT); final = climax + (FINAL - CLIMAX)
    facts[-1]["t1"] = round(final, 2)
    T["s4"] = T["s5"]; T["s7"] = T["s8"]; T["s15"] = T["s11"]
    for kk in ["s12", "s19", "s13"]: T[kk] = round(final, 2)
    T["v13"] = round(final + 0.45, 2); T["cta"] = round(final + 1.3, 2); T["end"] = round(final + 0.45 + D["13"] + 2.0, 2)
    facts.append({"t0": T["s13"], "t1": T["end"] + 1, "n": "", "title": "운송시스템의<br>새로운 기준, 로지스웹"})
    T["_facts"] = facts
    L = music("score-shorts.mp3", [(HIT - hit - OFF, HIT + 5.95, 0.5), (LIFT, cut, 0.03), (CLIMAX, 125.0, 0)], fade_in=0.3)
    build("shorts", T, ["f0", "f1", "f2", "f3", "f4", "f5", "f6", "f7", "f8", "13"], "score-shorts.mp3", 2.4,
          f"숏츠(tools/timeline_cuts.py) · 로고 {hit:.2f} · 기능 {hit + 1.7:.2f}~{t:.2f} · 마지막 화음 {final:.2f} · 끝 {T['end']}")
