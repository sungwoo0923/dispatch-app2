#!/usr/bin/env python3
"""배경음악 늘이기 — score.mp3(Lyria 원곡 125초)의 본론 BARS 마디를 박자 경계에서 한 번 더 이어 붙여 score-long.mp3
 · 12마디 = 27.435초(105BPM, 온셋 곡선 자기상관으로 잰 값) → 1마디 2.28625초
 · 이어 붙이는 곳은 박자 직전(원곡 54.28초), 30ms 크로스페이드
 · 늘어난 길이는 score-long.json 에 적어 두고 tools/ending.py 가 마지막 화음 위치를 맞춰요
사용: python3 marketing/film/tools/extend.py [마디 수=8]"""
import os, sys, json, subprocess, numpy as np

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SR = 48000; BAR = 27.435 / 12; A = 54.28
BARS = int(sys.argv[1]) if len(sys.argv) > 1 else 8
L = BARS * BAR; B = A + L
b = subprocess.run(["ffmpeg", "-v", "error", "-i", os.path.join(HERE, "audio", "score.mp3"), "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
x = np.frombuffer(b, np.float32).reshape(-1, 2)
i, j = int(A * SR), int(B * SR); f = int(0.03 * SR)
w = np.sin(np.linspace(0, np.pi / 2, f))[:, None] ** 2
out = np.vstack([x[:j - f], x[j - f:j] * (1 - w) + x[i:i + f] * w, x[i + f:]])
subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-c:a", "libmp3lame", "-b:a", "256k", os.path.join(HERE, "audio", "score-long.mp3")],
               input=out.astype(np.float32).tobytes(), check=True)
json.dump({"bars": BARS, "insert_at": round(B, 3), "added": round(L, 3), "source": "score.mp3", "loop_from": A}, open(os.path.join(HERE, "audio", "score-long.json"), "w"), indent=1)
print(f"{BARS}마디({L:.3f}초)를 {B:.3f}초에 이어 붙임 → {len(out)/SR:.2f}초")
