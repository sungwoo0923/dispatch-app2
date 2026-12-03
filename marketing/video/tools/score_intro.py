#!/usr/bin/env python3
"""소개형 숏츠 배경음악 — 글로벌 기업 홍보 톤(시네마틱 코퍼릿), 저작권 걱정 없는 직접 합성
python3 marketing/video/tools/score_intro.py out.wav [길이초=33.5]

90 BPM · 한 마디 2.667초 · Am – F – C – G
  0~2마디(0 ~ 5.33초)    오프닝: 패드가 천천히 차오르고 피아노 동기 + 상승음(라이저)
  2마디(5.33초)          서브 붐 + 8분 음표 펄스 베이스 · 부드러운 킥 시작 (01 장)
  4 · 6마디(10.67 · 16초)  장 전환마다 붐 + 위쪽 아르페지오가 한 겹씩 더해짐
  8마디(21.33초)         브레이크: 드럼이 빠지고 패드 + 피아노만 (한 문장 장면)
  9마디 후반             라이저
  10마디(26.67초)        로고 — 큰 화음 한 번 + 붐, 잔향으로 끝까지 이어짐
장면 HTML(scenes/intro-tracking.html)의 장 전환 시각과 같은 박자표를 쓴다.
"""
import sys, wave
import numpy as np
from scipy import signal as ss

OUT = sys.argv[1] if len(sys.argv) > 1 else "intro.wav"
DUR = float(sys.argv[2]) if len(sys.argv) > 2 else 33.5
SR = 48000
BPM = 90; BEAT = 60 / BPM; BAR = BEAT * 4
N = int(DUR * SR)
L = np.zeros(N); R = np.zeros(N)
rng = np.random.default_rng(11)


def hz(m): return 440.0 * 2 ** ((m - 69) / 12)
def lp(x, fc, o=2): b, a = ss.butter(o, min(fc, SR / 2 - 100) / (SR / 2), "low"); return ss.lfilter(b, a, x)
def hp(x, fc, o=2): b, a = ss.butter(o, fc / (SR / 2), "high"); return ss.lfilter(b, a, x)


def add(x, at, gain=1.0, pan=0.0):
    i = int(at * SR)
    if i >= N: return
    x = x[: N - i] * gain
    L[i:i + len(x)] += x * np.cos((pan + 1) * np.pi / 4) * 1.41
    R[i:i + len(x)] += x * np.sin((pan + 1) * np.pi / 4) * 1.41


def env(n, a, r):
    e = np.ones(n); A = max(1, int(a * SR)); Rr = max(1, int(r * SR))
    e[:A] = np.linspace(0, 1, A) ** 1.5; e[-Rr:] *= np.linspace(1, 0, Rr) ** 2
    return e


def saw(f, n, det=0.0):
    t = np.arange(n) / SR; y = np.zeros(n)
    for k in range(1, int(12000 / f) + 1): y += np.sin(2 * np.pi * k * f * (1 + det) * t + k * 0.7) / k
    return y


# 화음(패드 음 · 베이스 루트) — Am · F · C · G
CH = {"Am": ([57, 60, 64, 71], 33), "F": ([53, 57, 60, 64], 29), "C": ([55, 60, 64, 67], 36), "G": ([55, 59, 62, 69], 31)}
PROG = ["Am", "F", "C", "G"]


def pad(ms, dur, cutoff=1800, a=1.2, r=1.6):
    n = int((dur + r) * SR); y = np.zeros(n)
    for m in ms:
        for d in (-0.004, 0.0, 0.0045): y += saw(hz(m), n, d)
    y = lp(y, cutoff, 2) / (len(ms) * 3) * 0.55
    return y * env(n, a, r)


def piano(m, dur=1.6, vel=1.0):
    n = int((dur + 1.5) * SR); t = np.arange(n) / SR; f = hz(m); y = np.zeros(n)
    for k, (a, d) in enumerate([(1, 1.6), (0.5, 2.4), (0.25, 3.2), (0.12, 4.5), (0.05, 6)]):
        y += a * np.sin(2 * np.pi * f * (k + 1) * (1 + 0.0003 * k * k) * t) * np.exp(-t * d * (1 + f / 2500))
    y += 0.03 * rng.standard_normal(n) * np.exp(-t * 80)
    return y * vel * 0.22


def pluck_bass(m, dur):
    n = int(dur * SR); t = np.arange(n) / SR; f = hz(m)
    y = saw(f, n) * 0.5 + np.sin(2 * np.pi * f * t)
    cut = 300 + 1400 * np.exp(-t * 14)  # 필터 엔벨로프(뚜둑 하는 펄스)
    out = np.zeros(n); b, a = ss.butter(2, 900 / (SR / 2), "low"); z = ss.lfilter_zi(b, a) * 0
    seg = 512
    for s in range(0, n, seg):
        b, a = ss.butter(2, cut[s] / (SR / 2), "low"); out[s:s + seg], z = ss.lfilter(b, a, y[s:s + seg], zi=z)
    return out * env(n, 0.004, 0.06) * 0.32


def kick(v=1.0):
    n = int(0.5 * SR); t = np.arange(n) / SR
    ph = 2 * np.pi * np.cumsum(46 + 110 * np.exp(-t * 34)) / SR
    return np.sin(ph) * np.exp(-t * 7) * v * 0.75


def tick(v=1.0):
    n = int(0.06 * SR); t = np.arange(n) / SR
    return hp(rng.standard_normal(n), 7000) * np.exp(-t * 90) * 0.05 * v


def boom(v=1.0):
    n = int(4.5 * SR); t = np.arange(n) / SR
    ph = 2 * np.pi * np.cumsum(30 + 55 * np.exp(-t * 5)) / SR
    body = np.sin(ph) * np.exp(-t * 1.1)
    air = lp(rng.standard_normal(n), 900) * np.exp(-t * 3.5) * 0.25
    return (body + air) * v * 0.8


def riser(dur, v=1.0):
    """잡음을 낮은 대역 → 높은 대역으로 차례로 열어 올라가는 소리"""
    n = int(dur * SR); k = np.arange(n) / n; nz = rng.standard_normal(n); out = np.zeros(n)
    bands = [300, 500, 800, 1300, 2100, 3400, 5500, 8000]
    for i, fc in enumerate(bands):
        b_, a_ = ss.butter(2, [fc / (SR / 2), min(0.98, fc * 1.7 / (SR / 2))], "band")
        w = np.clip(1 - np.abs(k * (len(bands) - 1) - i), 0, 1)
        out += ss.lfilter(b_, a_, nz) * w
    return out * (k ** 2) * v * 0.6


def whoosh(dur=0.9, v=1.0):
    n = int(dur * SR); t = np.arange(n) / SR
    e = np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 2
    return lp(hp(rng.standard_normal(n), 400), 3500) * e * v * 0.12


# ── 편곡
bar_t = lambda b: b * BAR
for b in range(12):
    name = PROG[b % 4]; ms, root = CH[name]; t0 = bar_t(b)
    # 패드: 오프닝은 어둡게 시작해 서서히 열림, 브레이크(8 · 9마디)는 부드럽게
    cutoff = {0: 700, 1: 1100}.get(b, 2400 if b < 8 else 1500)
    if b < 10: add(pad(ms, BAR, cutoff, a=(1.6 if b == 0 else 0.25)), t0, 0.9 if b >= 2 else 1.1)
    # 피아노 동기(높은 음 3개, 한 마디에 한 번 · 오프닝과 브레이크에서 또렷하게)
    mot = [ms[-1] + 12, ms[-2] + 12, ms[1] + 12]
    if b < 10:
        for k, m in enumerate(mot): add(piano(m, 1.4, 0.9 if b in (0, 1, 8, 9) else 0.55), t0 + k * BEAT * 1.0 + BEAT * 0.5 * (k == 2), 1, (-0.3, 0.3, 0)[k])
    # 리듬: 2 ~ 7마디
    if 2 <= b < 8:
        for k in range(8): add(pluck_bass(root + (12 if k % 2 else 0), BEAT * 0.48), t0 + k * BEAT / 2, 0.9)
        for k in (0, 2): add(kick(0.85), t0 + k * BEAT)
        for k in range(16): add(tick(0.6 + 0.4 * (k % 4 == 2)), t0 + k * BEAT / 4, 1, 0.35 if k % 2 else -0.35)
    # 위쪽 아르페지오: 4마디부터(16분 음표 · 은은하게)
    if 4 <= b < 8:
        arp = [ms[0] + 12, ms[1] + 12, ms[2] + 12, ms[3] + 12]
        for k in range(16):
            m = arp[k % 4] + (12 if b >= 6 and k % 8 >= 4 else 0)
            n = int(0.35 * SR); tt = np.arange(n) / SR
            add(lp(saw(hz(m), n), 3200) * np.exp(-tt * 12) * 0.05, t0 + k * BEAT / 4, 1, 0.5 if k % 2 else -0.5)

# 장 전환마다 붐 · 휙
for t in (5.333, 10.667, 16.0, 21.333):
    add(boom(1.0 if t < 6 else 0.7), t, 1)
    add(whoosh(0.8, 0.9), t - 0.55, 1, 0.2)
add(riser(5.0, 0.8), 5.333 - 5.0)
add(riser(2.6, 0.9), 26.667 - 2.6)
# 로고: 큰 화음 + 붐 + 피아노 옥타브, 길게
final = [48, 55, 60, 64, 67, 72, 76]
add(pad(final, 4.5, 2600, a=0.02, r=2.5), 26.667, 1.3)
for m, d in zip([48, 60, 64, 67, 72, 76], [0, 0.02, 0.04, 0.06, 0.08, 0.1]): add(piano(m, 4.0, 0.9), 26.667 + d, 1)
add(boom(1.1), 26.667, 1)
_t = np.arange(int(5 * SR)) / SR
add(np.sin(2 * np.pi * hz(36) * _t) * np.exp(-_t * 0.9) * env(len(_t), 0.01, 1.5) * 0.35, 26.667, 1)  # 낮게 길게 울리는 베이스

# ── 잔향 · 마무리
def reverb(x, sec=2.8, mix=0.28, seed=1):
    n = int(sec * SR); ir = np.random.default_rng(seed).standard_normal(n) * np.exp(-np.arange(n) / SR * (6.9 / sec))
    ir = lp(ir, 6000); ir /= np.sqrt((ir ** 2).sum())
    return x + ss.fftconvolve(x, ir)[: len(x)] * mix


L2 = reverb(L, seed=1); R2 = reverb(R, seed=2)
st = np.stack([L2, R2], 1)
fade = np.ones(N); fn = int(1.5 * SR); fade[-fn:] = np.linspace(1, 0, fn) ** 2; st *= fade[:, None]
st /= np.abs(st).max() / 0.85
st = np.tanh(st * 1.2) / np.tanh(1.2)
with wave.open(OUT, "wb") as w:
    w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((st * 32767).astype("<i2").tobytes())
print(f"{OUT} · {DUR:.1f}초")
