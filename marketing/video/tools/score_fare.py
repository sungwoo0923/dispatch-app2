#!/usr/bin/env python3
"""유쾌형 숏츠 03 '운임 물어볼 때' 효과음(+ 단독 실행 시 배경음악) — 직접 합성
python3 marketing/video/tools/score_fare.py out.wav [길이초=25]   (SFX_ONLY=1 이면 효과음만)
  0 ~ 2.2초 전화벨 · 2.45 / 3.3초 말풍선 · 4.8 ~ 6.4초 전화 돌리기 · 4.8 ~ 7.9초 시계 똑딱
  7.98초 레코드 긁는 소리(음악 멈춤) · 8.15초 카톡 · 10초 되감기 · 12초 쾅 · 13.6 / 15.6초 강조 · 18.6 ~ 19.2초 말풍선
장면: scenes/fun-fare.html
"""
import os, sys, wave
import numpy as np
from scipy import signal as ss

OUT = sys.argv[1] if len(sys.argv) > 1 else "fun.wav"
DUR = float(sys.argv[2]) if len(sys.argv) > 2 else 25.0
SR = 48000; BPM = 120; BEAT = 0.5; BAR = 2.0
N = int(DUR * SR)
M = np.zeros((N, 2))   # 음악
X = np.zeros((N, 2))   # 효과음
rng = np.random.default_rng(5)


def hz(m): return 440.0 * 2 ** ((m - 69) / 12)
def lp(x, fc, o=2): b, a = ss.butter(o, fc / (SR / 2), "low"); return ss.lfilter(b, a, x)
def hp(x, fc, o=2): b, a = ss.butter(o, fc / (SR / 2), "high"); return ss.lfilter(b, a, x)
def bp(x, f1, f2, o=2): b, a = ss.butter(o, [f1 / (SR / 2), f2 / (SR / 2)], "band"); return ss.lfilter(b, a, x)
def tt(sec): return np.arange(int(sec * SR)) / SR


def add(buf, x, at, g=1.0, pan=0.0):
    i = int(at * SR)
    if i >= N or i < 0: return
    x = x[: N - i] * g
    buf[i:i + len(x), 0] += x * np.cos((pan + 1) * np.pi / 4) * 1.41
    buf[i:i + len(x), 1] += x * np.sin((pan + 1) * np.pi / 4) * 1.41


def env(n, a, r):
    e = np.ones(n); A = max(1, int(a * SR)); R = max(1, int(r * SR)); e[:A] = np.linspace(0, 1, A); e[-R:] *= np.linspace(1, 0, R); return e


def saw(f, n):
    t = np.arange(n) / SR; y = np.zeros(n)
    for k in range(1, int(9000 / f) + 1): y += np.sin(2 * np.pi * k * f * t + k) / k
    return y


def pluck(m, dur=0.35, v=1.0):
    t = tt(dur + 0.3); f = hz(m)
    y = sum(np.sin(2 * np.pi * f * k * t) * np.exp(-t * (6 + 5 * k)) / k for k in range(1, 6))
    return y * v * 0.18


def pad(ms, dur, cut=2200):
    n = int((dur + 0.3) * SR)
    y = sum(saw(hz(m) * (1 + d), n) for m in ms for d in (-0.003, 0.003)) / (len(ms) * 2)
    return lp(y, cut) * env(n, 0.15, 0.3) * 0.16


def kick(v=1.0):
    t = tt(0.32); return np.sin(2 * np.pi * np.cumsum(48 + 100 * np.exp(-t * 30)) / SR) * np.exp(-t * 9) * 0.5 * v
def clap(v=1.0):
    t = tt(0.22); y = sum(rng.standard_normal(len(t)) * np.exp(-np.maximum(0, t - d) * 45) * (t >= d) for d in (0, 0.01, 0.02))
    return bp(y, 900, 5000) * 0.25 * v
def hat(v=1.0):
    t = tt(0.05); return hp(rng.standard_normal(len(t)), 7500) * np.exp(-t * 90) * 0.07 * v
def crash(v=1.0, ln=1.8):
    t = tt(ln); return hp(rng.standard_normal(len(t)), 4500) * np.exp(-t * 2.2) * 0.13 * v
def bass(m, dur=0.22, v=1.0):
    t = tt(dur); f = hz(m); return np.tanh((np.sin(2 * np.pi * f * t) + 0.3 * np.sin(4 * np.pi * f * t)) * 1.5) * env(len(t), 0.004, 0.05) * 0.26 * v


CH = [([60, 64, 67], 36), ([57, 60, 64], 33), ([53, 57, 60], 29), ([55, 59, 62], 31)]  # C Am F G

# ── 음악
for b in range(11):
    t0 = b * BAR
    ms, root = CH[b % 4]
    full = b >= 4
    add(M, pad([m + 12 for m in ms], BAR, 1800 if b == 0 else 2600), t0, 0.9 if b else 0.6)
    pat = [0, 2, 1, 2, 0, 2, 1, 2]
    if b < 10:
        for k in range(8): add(M, pluck(ms[pat[k]] + 12 + (12 if full and k == 4 else 0), 0.3, 0.9), t0 + k * BEAT / 2, 1, -0.3 if k % 2 else 0.3)
    if 1 <= b < 10 and b != 3:   # 6 ~ 8초(HOME 한 번)는 드럼을 빼서 숨 고르기
        for k in range(4):
            add(M, kick(), t0 + k * BEAT)
            if k in (1, 3): add(M, clap(), t0 + k * BEAT)
            add(M, hat(), t0 + k * BEAT + BEAT / 2, 1, 0.3)
            if full: add(M, hat(0.6), t0 + k * BEAT + BEAT / 4, 1, -0.3); add(M, hat(0.6), t0 + k * BEAT + 3 * BEAT / 4, 1, -0.3)
        for k in range(8): add(M, bass(root + (12 if k % 4 == 3 else 0)), t0 + k * BEAT / 2, 0.9 if k % 2 == 0 else 0.6)
# 마무리(22초): C 큰 화음 + 크래시, 길게
fin_t = 21.0
n = int((DUR - fin_t) * SR)
fin = sum(saw(hz(m), n) for m in (48, 60, 64, 67, 72, 76)) / 6
add(M, lp(fin, 3000) * env(n, 0.01, 3.2) * 0.35, fin_t)
for m in (72, 76, 79, 84): add(M, pluck(m, 1.2, 1.2), fin_t + 0.03 * (m - 72) / 4)
add(M, kick(1.3), fin_t); add(M, crash(1.4, 3.0), fin_t)
add(M, crash(1.0), 2.0); add(M, crash(1.2), 8.0)

# 라이저(8.6 ~ 10초): 복사·붙여넣기 끝에서 긴장감
t = tt(1.4); k = t / 1.4
r = sum(bp(rng.standard_normal(len(t)), f, f * 1.7) * np.clip(1 - np.abs(k * 5 - i), 0, 1) for i, f in enumerate([400, 800, 1500, 2800, 5000, 8000]))
add(M, r * k ** 2 * 0.5, 6.6)

# ── 효과음
def ding(f1=1318.5, f2=1760.0, v=1.0):       # 메신저 알림: 짧은 두 음
    a = tt(0.09); b = tt(0.35)
    s1 = np.sin(2 * np.pi * f1 * a) * np.exp(-a * 20); s2 = np.sin(2 * np.pi * f2 * b) * np.exp(-b * 9)
    return np.concatenate([s1, s2 + 0.3 * np.sin(4 * np.pi * f2 * b) * np.exp(-b * 14)]) * 0.22 * v
def key(v=1.0):                                # 키보드 '탁'
    t = tt(0.07); return (bp(rng.standard_normal(len(t)), 1800, 6000) * np.exp(-t * 110) + np.sin(2 * np.pi * 180 * t) * np.exp(-t * 80) * 0.4) * 0.35 * v
def scratch():                                 # 레코드 긁는 소리
    t = tt(0.55); f = 900 + 1400 * np.sin(np.pi * t / 0.55 * 1.5) ** 2
    y = bp(rng.standard_normal(len(t)), 600, 3500) * (0.5 + 0.5 * np.sin(2 * np.pi * np.cumsum(f / 60) / SR))
    return y * env(len(t), 0.01, 0.15) * 0.5
def slam():                                    # Ctrl+V 쾅
    t = tt(0.9); body = np.sin(2 * np.pi * np.cumsum(40 + 120 * np.exp(-t * 18)) / SR) * np.exp(-t * 4)
    return (body + lp(rng.standard_normal(len(t)), 2500) * np.exp(-t * 14) * 0.6) * 0.45
def pop(f=900, v=1.0):
    t = tt(0.12); return np.sin(2 * np.pi * np.cumsum(f * (1 + 1.5 * np.exp(-t * 40))) / SR) * np.exp(-t * 35) * 0.25 * v
def whoosh(d=0.5, v=1.0):
    t = tt(d); e = np.sin(np.pi * t / d) ** 2; return lp(hp(rng.standard_normal(len(t)), 500), 4000) * e * 0.18 * v
def chime():
    out = np.zeros(int(1.6 * SR))
    for i, m in enumerate((84, 88, 91, 96)):
        t = tt(1.6 - i * 0.07); s = np.sin(2 * np.pi * hz(m) * t) * np.exp(-t * 3.5) * 0.12
        out[int(i * 0.07 * SR):int(i * 0.07 * SR) + len(s)] += s
    return out

def ring():                                    # 전화벨(따르릉)
    t = tt(0.4); y = (np.sin(2 * np.pi * 1300 * t) + np.sin(2 * np.pi * 1650 * t)) * (0.5 + 0.5 * np.sign(np.sin(2 * np.pi * 22 * t)))
    return y * env(len(t), 0.005, 0.03) * 0.09
def rewind():                                  # 되감기: 위로 빨라지는 지지직
    t = tt(0.9); f = 300 + 2600 * (t / 0.9) ** 2
    return bp(rng.standard_normal(len(t)), 500, 5000) * (0.5 + 0.5 * np.sign(np.sin(2 * np.pi * np.cumsum(f / 12) / SR))) * env(len(t), 0.02, 0.1) * 0.25
for at in (0.15, 0.6, 1.35, 1.8): add(X, ring(), at)
add(X, ding(1318.5, 1760.0, 1.0), 2.45); add(X, pop(700, 1.1), 3.3)
add(X, whoosh(0.4), 4.38)
for i, at in enumerate([4.8, 5.6, 6.4]): add(X, pop(800 + 120 * i, 1.0), at, 1, (-0.3, 0.3, -0.2)[i])
for k in range(31): add(X, key(0.35), 4.8 + k * 0.1)     # 시계 숫자 넘어가는 소리
add(X, scratch(), 7.98)
add(X, ding(1318.5, 1760.0, 1.2), 8.15); add(X, pop(320, 1.6), 8.7)
add(X, rewind(), 9.95); add(X, pop(500, 1.2), 10.3)
add(X, slam(), 12.0)
for i in range(4): add(X, key(0.8), 12.35 + i * 0.09)   # '평택' 치는 소리
add(X, pop(1100, 1.0), 13.6); add(X, whoosh(0.4), 14.45); add(X, ding(1568.0, 2093.0, 1.0), 15.6)
for i, at in enumerate([16.2, 16.5, 16.8]): add(X, pop(1000 + 150 * i, 0.9), at)
add(X, whoosh(0.45), 18.4); add(X, pop(700, 1.0), 18.6); add(X, ding(1318.5, 1760.0, 1.0), 19.2); add(X, chime(), 19.7)
add(X, whoosh(0.45), 20.6)

# ── 섞기 · 잔향 · 마무리
def verb(x, sec=1.4, mix=0.12, seed=1):
    n = int(sec * SR); ir = np.random.default_rng(seed).standard_normal(n) * np.exp(-np.arange(n) / SR * (6.9 / sec)); ir /= np.sqrt((ir ** 2).sum())
    return x + ss.fftconvolve(x, ir)[: len(x)] * mix
for c in (0, 1):
    M[:, c] = verb(M[:, c], seed=c + 1); X[:, c] = verb(X[:, c], 0.8, 0.08, seed=c + 3)
# 🎬 2026-12-05 장면 영상 고치기 — STEMS=폴더 면 음악 · 효과음을 따로 저장(둘을 더하면 원래 소리와 같은 크기 비율)
if os.environ.get("STEMS"):
    _full = M * 0.75 + X; _g = 0.88 / max(1e-9, np.abs(_full).max())
    _fade = np.ones(N); _fn = int(1.2 * SR); _fade[-_fn:] = np.linspace(1, 0, _fn) ** 2
    for _nm, _part in (("music", M * 0.75), ("sfx", X)):
        _y = np.clip(_part * _fade[:, None] * _g, -1, 1)
        with wave.open(os.path.join(os.environ["STEMS"], _nm + ".wav"), "wb") as w:
            w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((_y * 32767).astype("<i2").tobytes())
    print("stems →", os.environ["STEMS"]); sys.exit(0)
mix = M * (0 if os.environ.get("SFX_ONLY") else 0.75) + X * 1.0   # SFX_ONLY=1: 효과음만(받은 음악과 섞을 때)
mix[:, 0] = hp(mix[:, 0], 30); mix[:, 1] = hp(mix[:, 1], 30)
fade = np.ones(N); fn = int(1.2 * SR); fade[-fn:] = np.linspace(1, 0, fn) ** 2; mix *= fade[:, None]
mix /= np.abs(mix).max() / 0.88
mix = np.tanh(mix * 1.15) / np.tanh(1.15)
with wave.open(OUT, "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((mix * 32767).astype("<i2").tobytes())
print(f"{OUT} · {DUR:.1f}초")
