# ======================= marketing/edu/voice-durs.py =======================
# 🎬 2026-12-05 안전교육 영상 목소리에서 줄마다 말 길이를 잰다 → build.mjs --publish 에 넣는다
#  사용: python3 marketing/edu/voice-durs.py <목소리.m4a> <줄 수> <out.json>
#   · 목소리 = public/videos/scene/safety-<id>/voice.m4a(원래 영상에서 목소리만 뽑은 것)
#   · build.mjs 는 음성 앞 0.05초 · 뒤 0.1초를 남기고 잘랐다 → 말 시작 -0.05 ~ 말 끝 +0.1 이 그 줄 길이
#   · 줄 사이는 0.55초 이상 쉬므로, 말 덩어리가 줄 수와 같아지는 쉼 길이를 찾는다
import sys, json, subprocess
import numpy as np

src, n, out = sys.argv[1], int(sys.argv[2]), sys.argv[3]
R = 16000
pcm = subprocess.run(["ffmpeg", "-loglevel", "error", "-i", src, "-ac", "1", "-ar", str(R), "-f", "s16le", "-"], capture_output=True, check=True).stdout
x = np.abs(np.frombuffer(pcm, np.int16).astype(np.float32) / 32768)
F = R // 200  # 5ms
pk = x[: len(x) // F * F].reshape(-1, F).max(1)

def segs(th, gap):
    on = pk > th
    s = []; i = 0; L = len(on)
    while i < L:
        if on[i]:
            j = i
            while j < L and on[j]: j += 1
            if s and (i - s[-1][1]) * 0.005 < gap: s[-1][1] = j
            else: s.append([i, j])
            i = j
        else: i += 1
    # 아주 짧은 덩어리(숨소리 · 잔향)는 버린다
    return [(a * 0.005, b * 0.005) for a, b in s if (b - a) * 0.005 > 0.12]

best = None
for th in (0.02, 0.025, 0.03, 0.015, 0.035, 0.04):
    for gap in np.arange(0.30, 0.71, 0.02):
        s = segs(th, gap)
        if len(s) == n:
            best = (th, gap, s); break
    if best: break
if not best:
    print("줄 수를 맞추지 못했어요", n, [len(segs(0.02, g)) for g in (0.3, 0.4, 0.5, 0.6, 0.7)]); sys.exit(2)
th, gap, s = best
durs = [round(b + 0.1 - (a - 0.05), 4) for a, b in s]
json.dump({"durs": durs, "onsets": [round(a - 0.05, 3) for a, _ in s], "th": th, "gap": round(float(gap), 2)}, open(out, "w"))
print(f"{n}줄 · 기준 {th} · 쉼 {gap:.2f}초")
