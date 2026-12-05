#!/usr/bin/env python3
"""유튜브 1편 예시 '배차왕 김대리의 하루' 배경음악 + 효과음 — 직접 합성(저작권 걱정 없음)
python3 marketing/video/tools/score_yt01.py ../audio/yt-ep01-score.wav [길이초=48]
  0 ~ 3.5 전화벨 · 진동(조용) | 3.5 ~ 20 바쁜 음악 + 타자 · 실수 '삑' · 통화 카운터 딸깍 | 20 점심(드럼 빠짐)
  21.6 카톡 → 다시 바쁨 | 25.5 레코드 긁힘 · 26.7 불은 짬뽕(슬픈 트롬본) | 29.5 되감기 | 32 쾅 → 밝은 음악 | 43.5 마무리 화음
장면: scenes/yt-ep01-sample.html (통화 카운터 시각표 CK 는 장면과 같게)
"""
import os, sys, wave
import numpy as np
from scipy import signal as ss

OUT = sys.argv[1] if len(sys.argv) > 1 else "fun.wav"
DUR = float(sys.argv[2]) if len(sys.argv) > 2 else 48.0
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


def bonk(v=1.0):                               # 실수 '뿅'(낮게 떨어지는 소리)
    t = tt(0.35); return np.sin(2 * np.pi * np.cumsum(420 * np.exp(-t * 6)) / SR) * np.exp(-t * 9) * 0.32 * v
def buzz(d=0.4, v=1.0):                        # 휴대폰 진동
    t = tt(d); return lp(np.sign(np.sin(2 * np.pi * 150 * t)) * (0.6 + 0.4 * np.sin(2 * np.pi * 30 * t)), 900) * env(len(t), 0.01, 0.03) * 0.12 * v
def click(v=1.0):                              # 카운터 딸깍
    t = tt(0.03); return hp(rng.standard_normal(len(t)), 3000) * np.exp(-t * 200) * 0.18 * v
def womp():                                    # 슬픈 트롬본(빠밤빠밤~)
    out = np.zeros(int(3.0 * SR))
    for i, (m, d) in enumerate([(58, .45), (57, .45), (56, .45), (55, 1.4)]):
        n = int(d * SR); t = np.arange(n) / SR; f = hz(m) * (1 + (0.012 * np.sin(2 * np.pi * 5.5 * t) if i == 3 else 0))
        y = lp(np.tanh(sum(np.sin(2 * np.pi * np.cumsum(f * k) / SR) / k for k in range(1, 7)) * 1.4), 1600)
        s = int(i * .5 * SR); out[s:s + n] += y * env(n, 0.04, 0.12) * 0.22
    return out


CH = [([60, 64, 67], 36), ([57, 60, 64], 33), ([53, 57, 60], 29), ([55, 59, 62], 31)]   # C Am F G
CHB = [([62, 65, 69], 38), ([60, 64, 67], 36), ([58, 62, 65], 34), ([60, 64, 67], 36)]   # 되감기 뒤: 한 단계 밝게(D)


def groove(t0, t1, chords, drums=True, busy=False, lead=True):
    b = 0; t = t0
    while t < t1 - 0.01:
        ms, root = chords[b % 4]; L = min(BAR, t1 - t)
        add(M, pad([m + 12 for m in ms], L, 2600), t, 0.8)
        if lead:
            pat = [0, 2, 1, 2, 0, 2, 1, 2]
            for k in range(8):
                at = t + k * BEAT / 2
                if at < t1: add(M, pluck(ms[pat[k]] + 12 + (12 if busy and k in (3, 7) else 0), 0.28, 0.9), at, 1, -0.3 if k % 2 else 0.3)
        if drums:
            for k in range(4):
                at = t + k * BEAT
                if at >= t1: break
                add(M, kick(), at)
                if k in (1, 3): add(M, clap(), at)
                add(M, hat(), at + BEAT / 2, 1, 0.3)
                if busy: add(M, hat(0.6), at + BEAT / 4, 1, -0.3); add(M, hat(0.6), at + 3 * BEAT / 4, 1, -0.3)
            for k in range(8):
                at = t + k * BEAT / 2
                if at < t1: add(M, bass(root + (12 if k % 4 == 3 else 0)), at, 0.9 if k % 2 == 0 else 0.6)
        t += BAR; b += 1


# ── 음악
add(M, pad([57, 60, 64], 3.4, 1200), 0.0, 0.5)                      # 오프닝: 조용한 긴장
groove(3.5, 20.0, CH, drums=True, busy=True)                       # 바쁜 오전
groove(20.0, 21.6, [([65, 69, 72], 41)], drums=False)              # 첫 젓가락(평화)
groove(21.6, 25.45, CH, drums=True, busy=True)                     # 카톡 → 다시 바쁨
add(M, pad([45, 48, 52], 2.6, 900), 26.7, 0.7)                     # 불은 짬뽕
t = tt(2.0); k = t / 2.0                                           # 라이저(30 ~ 32)
r = sum(bp(rng.standard_normal(len(t)), f, f * 1.7) * np.clip(1 - np.abs(k * 5 - i), 0, 1) for i, f in enumerate([400, 800, 1500, 2800, 5000, 8000]))
add(M, r * k ** 2 * 0.5, 30.0)
groove(32.0, 43.5, CHB, drums=True, busy=False)                    # 로지스웹: 밝고 가볍게
fin_t = 43.5; n = int((DUR - fin_t) * SR)
fin = sum(saw(hz(m), n) for m in (50, 62, 66, 69, 74, 78)) / 6
add(M, lp(fin, 3000) * env(n, 0.01, 3.2) * 0.35, fin_t)
for m in (74, 78, 81, 86): add(M, pluck(m, 1.2, 1.2), fin_t + 0.03 * (m - 74) / 4)
add(M, kick(1.3), fin_t); add(M, crash(1.4, 3.0), fin_t); add(M, crash(1.0), 3.5); add(M, crash(1.2), 32.0)

# ── 효과음
for at in (0.2, 0.65, 1.5, 1.95, 2.8): add(X, ring(), at, 0.9, -0.4)
for at in (0.6, 1.3, 2.0, 2.7): add(X, buzz(0.4), at, 1, 0.4)
add(X, whoosh(0.4), 3.4); add(X, ding(1046.5, 1318.5, 0.8), 4.0)
for a, b in ((4.3, 4.7), (4.8, 5.4), (5.5, 6.1), (7.8, 8.3), (8.3, 8.8)):
    x = a
    while x < b: add(X, key(0.7), x, 1, float(rng.uniform(-.3, .3))); x += 0.075 + float(rng.uniform(0, .03))
add(X, bonk(), 6.25); add(X, bonk(1.2), 8.65)
add(X, whoosh(0.45), 9.7); add(X, pop(600, 1.0), 10.3); add(X, bonk(0.9), 10.6); add(X, ding(1318.5, 1760.0, 1.0), 11.2)
add(X, whoosh(0.45), 12.95)
for i, at in enumerate([13.5, 14.1, 14.7, 15.1, 15.6, 16.1, 16.6, 17.0, 17.4]): add(X, pop(760 + 60 * (i % 4), 0.9), at, 1, (-0.4, 0, 0.4)[i // 3])
add(X, slam(), 18.2)
add(X, whoosh(0.45), 19.95); add(X, chime(), 20.6)
add(X, ding(1318.5, 1760.0, 1.2), 21.6); add(X, whoosh(0.4), 22.6); add(X, bonk(), 24.45)
add(X, scratch(), 25.45); add(X, pop(320, 1.4), 25.55)
add(X, whoosh(0.5), 26.65); add(X, womp(), 27.2)
add(X, rewind(), 29.45); add(X, pop(500, 1.2), 29.9)
add(X, slam(), 32.0)
add(X, key(1.4), 33.5); add(X, key(1.4), 33.75); add(X, slam(), 35.0)
add(X, pop(1100, 1.0), 36.0); add(X, pop(1250, 1.0), 36.6)
for i, at in enumerate([36.1, 36.7, 37.3]): add(X, ding(1568.0 + 120 * i, 2093.0, 0.7), at)
add(X, whoosh(0.45), 39.45); add(X, chime(), 40.1); add(X, whoosh(0.45), 43.45)
# 통화 카운터: 숫자가 바뀔 때마다 딸깍(장면의 CK 와 같은 표)
CK = [[0, 1], [4.0, 1], [12.6, 9], [13.4, 9], [19.6, 27], [21.6, 27], [28.8, 35], [29.6, 35], [31.4, 1], [39.5, 1], [41.5, 6]]
def cval(t):
    for i in range(1, len(CK)):
        if t <= CK[i][0]:
            (a, va), (b, vb) = CK[i - 1], CK[i]; return round(va + (vb - va) * (t - a) / (b - a))
    return 6
prev = 1
for f in range(int(43.4 * 30)):
    v = cval(f / 30)
    if v != prev and not (29.6 < f / 30 < 31.4): add(X, click(0.9), f / 30, 1, 0.6)
    prev = v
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
