#!/usr/bin/env python3
"""배경음악 음량 자동화(방송식 덕킹) — render.mjs 가 불러요.
python3 duck.py <음악> <시작초> <길이초> <내레이션 wav> <말 구간 json> <출력 wav>
 · 말하는 동안: 음악을 목소리보다 GAP dB 아래로(곡이 조용한 곳은 그대로)
 · 말이 없을 때: 음악 자연 크기, 다만 FREE dB 를 넘지 않게
 · 말 시작 PRE 초 전에 미리 내려가고, 끝난 뒤 POST 초 뒤부터 천천히 올라와요(짧은 쉼에선 살짝만)"""
import sys, json, subprocess, numpy as np

src, off, D, vo_wav, spans_json, out = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), sys.argv[4], sys.argv[5], sys.argv[6]
spans = json.loads(spans_json)           # [[t0, t1], ...]
SR = 48000; GAP = 12.0; FREE = -20.0; PRE = 0.2; POST = 0.25; SMOOTH = 0.3
raw = subprocess.run(["ffmpeg", "-v", "error", "-ss", str(off), "-t", str(D), "-i", src, "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"],
                     capture_output=True, check=True).stdout
x = np.frombuffer(raw, np.float32).reshape(-1, 2).copy()
n = int(D * SR)
if len(x) < n: x = np.vstack([x, np.zeros((n - len(x), 2), np.float32)])
x = x[:n]
vraw = subprocess.run(["ffmpeg", "-v", "error", "-i", vo_wav, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
v = np.frombuffer(vraw, np.float32)
def vlevel(t0, t1):
    seg = v[int(t0 * SR):int(t1 * SR)]; seg = seg[np.abs(seg) > 1e-4]   # 말소리만
    return 10 * np.log10(np.mean(seg ** 2) + 1e-12)
spans = [[a, b, vlevel(a, b)] for a, b in spans]
# 곡의 순간 크기(0.4초 창, 10ms 간격)
hop = SR // 100; win = int(0.4 * SR)
mono = x.mean(1).astype(np.float64); cs = np.concatenate([[0], np.cumsum(mono ** 2)])
c = np.arange(0, n, hop); lo = np.clip(c - win // 2, 0, n); hi = np.clip(c + win // 2, 0, n)
pw = (cs[hi] - cs[lo]) / np.maximum(1, hi - lo)
lvl = 10 * np.log10(pw + 1e-12)
t = np.arange(len(lvl)) * hop / SR
target = np.full_like(lvl, FREE)
for t0, t1, vdb in spans:
    m = (t >= t0 - PRE) & (t <= t1 + POST)
    target[m] = np.minimum(target[m], vdb - GAP)
gain = np.minimum(0.0, target - lvl)                       # 올리지는 않고 내리기만
# 미리 내려가기: 낮은 값을 앞쪽으로 PRE 만큼 퍼뜨림(최소값 필터) → 부드럽게
k = int(PRE * 100)
gmin = np.array([gain[i:i + k + 1].min() for i in range(len(gain))])
ks = int(SMOOTH * 100); ker = np.hanning(ks * 2 + 1); ker /= ker.sum()
g = np.convolve(np.pad(gmin, ks, mode="edge"), ker, "valid")
g = np.minimum(g, gmin + 1.5)                               # 말하는 동안 다시 튀어오르지 않게
G = np.interp(np.arange(n) / SR, t, 10 ** (g / 20)).astype(np.float32)
y = x * G[:, None]
subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-", "-c:a", "pcm_s24le", out], input=y.tobytes(), check=True)
# 확인용 요약
for t0, t1, vdb in spans:
    a, b = int(t0 * SR), int(t1 * SR)
    print(f"{t0:6.1f}s 목소리 {vdb:5.1f} · 음악 {10 * np.log10(np.mean(y[a:b].mean(1) ** 2) + 1e-12):5.1f} dB")
