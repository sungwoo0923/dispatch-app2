#!/usr/bin/env python3
"""배경음악 늘이기 — score.mp3(Lyria 원곡 125초)를 영상 길이에 맞춰 늘려 score-long.mp3
원곡 지점(초): 19.45 로고 히트 · 37.45 리듬 시작 · 약 102 클라이맥스 · 115.045 마지막 화음
 · 박자: 105BPM, 1마디 = 27.435/12 초, 격자 기준점 A0 = 54.28(박자 직전)
 · audio/score-plan.json 이 있으면 그 계획대로(tools/timeline_v3.py 가 만들어요):
     {"intro": 인트로에 더할 초(박자 없는 피아노 도입부 — 0.4초 크로스페이드),
      "body": [[시작 마디(A0 기준), 마디 수], ...]  — 리듬 구간에서 A0+12마디 지점에 차례로 이어 붙임,
      "climax_bars": 클라이맥스(원곡 102.286초부터)에 더할 마디 수}
 · 없으면 예전처럼 본론 BARS(기본 8)마디 한 번
늘어난 길이는 score-long.json 에 적어요(tools/ending.py 가 마지막 화음 위치를 따라가요).
사용: python3 marketing/film/tools/extend.py [마디 수]"""
import os, sys, json, subprocess, numpy as np

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SR = 48000; BAR = 27.435 / 12; A0 = 54.28
b = subprocess.run(["ffmpeg", "-v", "error", "-i", os.path.join(HERE, "audio", "score.mp3"), "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
x = np.frombuffer(b, np.float32).reshape(-1, 2).astype(np.float64)
S = lambda t: int(round(t * SR))
planF = os.path.join(HERE, "audio", "score-plan.json")
plan = json.load(open(planF)) if os.path.exists(planF) else {"intro": 0, "body": [[0, int(sys.argv[1]) if len(sys.argv) > 1 else 8]], "climax_bars": 0}

def join(parts, fade):
    """parts 를 차례로 이어 붙임 — 이음새마다 fade 초 크로스페이드(같은 길이만큼 겹침)"""
    f = S(fade); out = parts[0]
    for p in parts[1:]:
        w = np.sin(np.linspace(0, np.pi / 2, f))[:, None] ** 2
        out = np.vstack([out[:-f], out[-f:] * (1 - w) + p[:f] * w, p[f:]])
    return out

added = 0.0
# 1) 인트로: 2.0초부터 intro 초 구간을 한 번 더(박자 없는 피아노 · 0.4초 크로스페이드)
I1 = float(plan.get("intro", 0))
if I1 > 0:
    a, c = 2.0, 2.0 + I1
    x = join([x[:S(c) + S(0.4)], x[S(a):]], 0.4); added += I1
# 2) 본론: A0+12마디 지점(지금 시각으로 + added)에 마디 구간들을 차례로
P = A0 + 12 * BAR + added
segs = [x[S(A0 + s * BAR + added):S(A0 + (s + n) * BAR + added) + S(0.03)] for s, n in plan.get("body", [])]
if segs:
    body_bars = sum(n for _, n in plan["body"])
    x = join([x[:S(P) + S(0.03)], *segs, x[S(P):]], 0.03); added += body_bars * BAR
# 3) 클라이맥스: 원곡 102.286초(= A0 + 21마디)부터 climax_bars 마디를 한 번 더
CB = int(plan.get("climax_bars", 0))
if CB:
    ca = A0 + 21 * BAR + added; cb = ca + CB * BAR
    x = join([x[:S(cb) + S(0.03)], x[S(ca):]], 0.03); added += CB * BAR
subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-c:a", "libmp3lame", "-b:a", "256k", os.path.join(HERE, "audio", "score-long.mp3")],
               input=x.astype(np.float32).tobytes(), check=True)
info = {"plan": plan, "intro_added": round(I1, 3), "added": round(added, 3), "source": "score.mp3", "bar": BAR, "A0": A0}
json.dump(info, open(os.path.join(HERE, "audio", "score-long.json"), "w"), indent=1)
print(f"늘린 길이 {added:.2f}초(인트로 {I1:.2f}) → {len(x)/SR:.2f}초")
