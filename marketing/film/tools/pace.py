#!/usr/bin/env python3
"""내레이션 속도 다듬기 — audio/vo-XX.flac → audio/paced/vo-XX.flac (원본은 그대로 둬요)
 · 문장 안의 긴 쉼(MAX_PAUSE 초 넘는 무음)을 MAX_PAUSE 로 줄여요(앞뒤 0.06초 페이드 — 숨소리가 끊기지 않게)
 · 그다음 음높이는 그대로, 속도만 SPEED 배(ffmpeg atempo)
사용: python3 marketing/film/tools/pace.py [SPEED=1.0] [MAX_PAUSE=0.65]
render.mjs 는 narration.json 의 "paced": true 면 audio/paced/ 를 써요."""
import os, sys, re, json, subprocess, numpy as np

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUD = os.path.join(HERE, "audio"); OUT = os.path.join(AUD, "paced"); os.makedirs(OUT, exist_ok=True)
SPEED = float(sys.argv[1]) if len(sys.argv) > 1 else 1.0   # 2026-11-30 1.08 → 1.0(천천히)
MAX_PAUSE = float(sys.argv[2]) if len(sys.argv) > 2 else 0.65
SR = 24000

def load(f):
    b = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-ac", "1", "-ar", str(SR), "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(b, np.float32).astype(np.float64)

N = json.load(open(os.path.join(HERE, "narration.json"), encoding="utf8"))
lens = {}; maps = {}; rates = {}; trimmed = {}
for l in N["lines"]:
    src = os.path.join(AUD, f"vo-{l['id']}.flac")
    if not os.path.exists(src): continue
    x = load(src)
    # 무음 찾기(-40dB, 20ms 창)
    hop = int(0.02 * SR); n = len(x) // hop
    rms = np.array([np.sqrt(np.mean(x[i * hop:(i + 1) * hop] ** 2)) for i in range(n)])
    quiet = 20 * np.log10(rms + 1e-9) < -40
    keep = np.ones(len(x), bool); i = 0; cut = 0.0
    while i < n:
        if quiet[i]:
            j = i
            while j < n and quiet[j]: j += 1
            dur = (j - i) * hop / SR
            if i > 0 and j < n and dur > MAX_PAUSE:  # 문장 안의 쉼만(앞뒤 끝은 이미 잘려 있음)
                drop = dur - MAX_PAUSE; a = int((i * hop + (j * hop)) / 2 - drop * SR / 2); b = a + int(drop * SR)
                keep[a:b] = False; cut += drop
            i = j
        else: i += 1
    # 잘린 자리마다 짧은 크로스페이드
    y = []; f = int(0.06 * SR); idx = np.where(np.diff(keep.astype(int)) != 0)[0] + 1
    bounds = np.split(np.arange(len(x)), idx)
    for seg in bounds:
        if not keep[seg[0]]: continue
        s = x[seg].copy()
        if len(s) > 2 * f:
            if seg[0] != 0: s[:f] *= np.linspace(0, 1, f)
            if seg[-1] != len(x) - 1: s[-f:] *= np.linspace(1, 0, f)
        y.append(s)
    y = np.concatenate(y)
    # 앞뒤 끝 아주 짧은 페이드(10ms · 30ms) — 문장 끝이 '툭' 끊기는 소리 방지(2026-11-30)
    a, b = int(0.01 * SR), int(0.03 * SR); y[:a] *= np.linspace(0, 1, a); y[-b:] *= np.linspace(1, 0, b)
    syl = len(re.findall(r"[가-힣A-Za-z0-9]", l["ko"]))
    rates[l["id"]] = syl / (len(y) / SR)   # 쉼을 줄인 뒤 원래 속도(음절/초)
    trimmed[l["id"]] = (y, keep, len(x), cut)
orig = [rates[l["id"]] * SPEED for l in N["lines"] if l["id"] in rates and l.get("engine") != "clone"]
target = float(np.median(orig)) if orig else 6.0   # 영상에 쓰는 Charon 줄의 빠르기(음절/초)
print(f"목표 빠르기 {target:.2f} 음절/초")
for l in N["lines"]:
    if l["id"] not in trimmed: continue
    y, keep, nx, cut = trimmed[l["id"]]
    # 원래 Charon 줄은 SPEED 그대로, 복제 줄은 원래 Charon 줄과 같은 빠르기가 되게(0.9~1.2배)
    sp = SPEED if l.get("engine") != "clone" else float(np.clip(target / rates[l["id"]], 0.9, 1.2))
    # 시각 대응표(원래 녹음 초 → 새 녹음 초) — 화면 글자 등장 시점(brand.html 의 v05+3.3 같은 값)을 옮길 때 써요
    kept = np.cumsum(keep) / SR / sp
    maps[l["id"]] = [round(float(kept[min(len(kept) - 1, int(t * SR))]), 3) for t in np.arange(0, nx / SR + 0.01, 0.05)]
    dst = os.path.join(OUT, f"vo-{l['id']}.flac")
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-f", "f64le", "-ar", str(SR), "-ac", "1", "-i", "-", "-af", f"atempo={sp:.4f}", "-c:a", "flac", dst],
                   input=y.tobytes(), check=True)
    d = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", dst], capture_output=True, text=True).stdout)
    lens[l["id"]] = round(d, 2)
    print(l["id"], f"{nx/SR:.2f}s → {d:.2f}s (쉼 {cut:.2f}s 줄임 · 속도 {sp:.3f})")
json.dump(lens, open(os.path.join(OUT, "durations.json"), "w"), indent=1)
json.dump(maps, open(os.path.join(OUT, "timemap.json"), "w"))
print("합계", round(sum(lens.values()), 1), "초 · 속도", SPEED, "· 최대 쉼", MAX_PAUSE)
