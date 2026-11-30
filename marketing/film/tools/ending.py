#!/usr/bin/env python3
"""엔딩 다듬기 — score-long.mp3 → score-final.mp3 (무료 · 직접 합성)
 · 마지막 화음(음악 142.5초)의 울림을 Paulstretch 로 늘려 엔드 카드 동안 길고 웅장하게 남겨요(원래는 1초 만에 사라짐)
 · 로고 순간: 1.4초 상승음(샤이머) → 묵직한 저음 임팩트 + 은은한 빛 소리
 · 끝: 마지막 반짝임(작은 벨) 뒤 4초에 걸쳐 천천히 사라져요
사용: python3 marketing/film/tools/ending.py"""
import os, subprocess, numpy as np

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SR = 48000
import json as _j
ADD = _j.load(open(os.path.join(HERE, "audio", "score-long.json")))["added"]  # tools/extend.py 가 늘린 길이
HIT = 115.045 + ADD   # 마지막 화음(원곡 115.045초 + 늘린 길이)
FREEZE = (HIT + 0.14, HIT + 0.94)  # 늘일 구간(화음이 울리는 부분)
TAIL = 11.5           # 늘린 울림 길이(초)
CHIME = HIT + 7.0     # 마지막 반짝임(엔드 카드 로고 빛)

def load(f):
    b = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(b, np.float32).reshape(-1, 2).astype(np.float64)

def paulstretch(x, factor, win=0.42):
    """x(모노) 를 factor 배로 늘린다 — 위상만 섞어 음색은 그대로, 시간만 길게"""
    n = int(win * SR) // 2 * 2; half = n // 2
    w = np.power(1 - np.power(np.linspace(-1, 1, n), 2), 1.25)
    x = np.concatenate([x, np.zeros(n)])
    out = np.zeros(int(len(x) * factor) + n)
    step_in = half / factor; pos = 0.0; o = 0
    rng = np.random.default_rng(7)
    while int(pos) + n < len(x) and o + n < len(out):
        seg = x[int(pos):int(pos) + n] * w
        sp = np.abs(np.fft.rfft(seg))
        ph = rng.uniform(0, 2 * np.pi, len(sp))
        y = np.fft.irfft(sp * np.exp(1j * ph), n) * w
        out[o:o + n] += y
        pos += step_in; o += half
    return out[:o]

x = load(os.path.join(HERE, "audio", "score-long.mp3"))
a, b = int(FREEZE[0] * SR), int(FREEZE[1] * SR)
seg = x[a:b]
factor = TAIL / (FREEZE[1] - FREEZE[0])
st = np.stack([paulstretch(seg[:, c], factor) for c in range(2)], 1)
# 늘린 울림: 크기를 원래 화음 울림에 맞추고, 앞은 빨리 · 뒤는 천천히
ref = np.sqrt(np.mean(seg ** 2)); st *= ref / (np.sqrt(np.mean(st[: SR * 2] ** 2)) + 1e-9) * 0.9
L = len(st); t = np.arange(L) / SR
env = np.minimum(1, t / 0.35) * np.where(t < TAIL - 4.5, 1.0, np.cos(np.clip((t - (TAIL - 4.5)) / 4.5, 0, 1) * np.pi / 2) ** 2)
st *= env[:, None]
# 저역은 살짝 줄이고 공기감은 유지(먹먹하지 않게)
# 원곡 앞부분 + (화음 직후부터) 원곡 울림과 늘린 울림을 겹치기
start = a
head = x[:start].copy()
orig_tail = x[start:start + L] if start + L <= len(x) else np.vstack([x[start:], np.zeros((start + L - len(x), 2))])
fade = np.linspace(1, 0, int(1.2 * SR)); of = np.ones(L); of[: len(fade)] = fade; of[len(fade):] = 0
mix_tail = orig_tail * of[:, None] + st
y = np.vstack([head, mix_tail])
N = len(y); T = np.arange(N) / SR

def add(sig, at, gain=1.0, pan=0.0):
    s = int(at * SR); e = min(N, s + len(sig))
    if s >= N or e <= s: return
    l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    y[s:e, 0] += sig[: e - s] * gain * l; y[s:e, 1] += sig[: e - s] * gain * r

rng = np.random.default_rng(3)
# 1) 상승음(샤이머): 높은 쪽으로 열리는 공기 소리 1.4초
d = 1.4; n = int(d * SR); tt = np.arange(n) / SR
noise = rng.standard_normal(n)
sh = np.zeros(n)
for f0 in (2800, 4200, 6300, 8400):
    f = f0 * (0.55 + 0.45 * tt / d)
    sh += np.sin(2 * np.pi * np.cumsum(f) / SR) * 0.15
sh += np.convolve(noise, np.ones(24) / 24, "same") * 0.6 - np.convolve(noise, np.ones(4) / 4, "same") * 0.0
sh *= (tt / d) ** 2.2
add(sh, HIT - d, 0.022, -0.2); add(sh[::-1][::-1], HIT - d, 0.022, 0.2)
# 2) 저음 임팩트: 52Hz → 34Hz 로 내려가는 묵직한 한 방 + 짧은 공기
n = int(3.2 * SR); tt = np.arange(n) / SR
f = 34 + 22 * np.exp(-tt * 5)
boom = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-tt * 1.35)
boom += np.convolve(rng.standard_normal(n), np.ones(60) / 60, "same") * np.exp(-tt * 9) * 0.5
add(boom, HIT - 0.01, 0.16)
# 3) 마지막 반짝임: 맑은 벨 하나(D장조 으뜸음 위 옥타브들)
n = int(4.5 * SR); tt = np.arange(n) / SR
bell = sum(np.sin(2 * np.pi * fr * tt) * g * np.exp(-tt * dk) for fr, g, dk in [(1174.66, 1, 1.1), (2349.3, .45, 1.8), (3524, .2, 2.6), (1761.9, .25, 1.5)])
bell *= np.minimum(1, tt / 0.004)
add(bell, CHIME, 0.018, 0.25)

y *= 0.98 / max(1.0, np.max(np.abs(y)))
out = os.path.join(HERE, "audio", "score-final.mp3")
subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-c:a", "libmp3lame", "-b:a", "256k", out],
               input=y.astype(np.float32).tobytes(), check=True)
print("ok", out, round(N / SR, 2), "초")
