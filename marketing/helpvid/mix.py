# ======================= marketing/helpvid/mix.py =======================
# 🔊 2026-11-30 교육 영상 소리 합치기 — 목소리 조각들을 정해진 시각에 놓고, 아래에 끊김 없는 배경음악(말할 때는 살짝 낮춤)
#  사용: python3 marketing/helpvid/mix.py <plan.json> <out.wav>
#   plan = { total, bgm: mp3 경로, clips: [{ t, src: wav 경로, ss?: 시작초, d?: 길이초 }] }
import sys, json, subprocess, numpy as np

R = 44100
plan = json.load(open(sys.argv[1], encoding="utf-8")); out = sys.argv[2]
def load(path, ss=None, d=None):
    cmd = ["ffmpeg", "-v", "error"] + (["-ss", str(ss)] if ss is not None else []) + ["-i", path] + (["-t", str(d)] if d is not None else []) + ["-ac", "1", "-ar", str(R), "-f", "f32le", "-"]
    return np.frombuffer(subprocess.run(cmd, capture_output=True, check=True).stdout, dtype="<f4").copy()
n = int(plan["total"] * R) + R
voice = np.zeros(n, np.float32)
for c in plan["clips"]:
    y = load(c["src"], c.get("ss"), c.get("d"))
    if not len(y): continue
    f = min(len(y) // 4, int(0.03 * R))  # 앞뒤 30ms 부드럽게(딸깍 방지)
    if f: y[:f] *= np.linspace(0, 1, f); y[-f:] *= np.linspace(1, 0, f)
    # 문장마다 크기 맞추기(기존 조각 · 새 조각이 섞여도 같은 크기로) — 말하는 부분 RMS 기준
    act = y[np.abs(y) > 0.02]; rms = float(np.sqrt(np.mean(act ** 2))) if len(act) else 0
    if rms > 0: y *= 0.11 / rms
    i = int(c["t"] * R); j = min(n, i + len(y)); voice[i:j] += y[: j - i]
# 배경음악 — 되풀이해서 끝까지, 말할 때는 -6dB
bgm = load(plan["bgm"])
reps = int(np.ceil(n / len(bgm))); music = np.tile(bgm, reps)[:n]
env = np.abs(voice); k = int(0.25 * R)
env = np.convolve(env > 0.01, np.ones(k) / k, mode="same")
duck = 1 - 0.5 * np.clip(env * 3, 0, 1)
music *= 0.09 * duck
fade = int(2.0 * R); music[:fade] *= np.linspace(0, 1, fade); end = int(plan["total"] * R); music[end - fade:end] *= np.linspace(1, 0, fade); music[end:] = 0
mix = voice + music
peak = float(np.max(np.abs(mix))) or 1
if peak > 0.97: mix *= 0.97 / peak
mix = mix[: int(plan["total"] * R)]
# 크기 맞추기 — 기존 교육 영상과 같은 크기(평균 약 -18dB)로: EBU R128 -16 LUFS · 최고 -1.5dB
subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(R), "-ac", "1", "-i", "-", "-af", "loudnorm=I=-16:TP=-1.5:LRA=11", "-ar", str(R), "-ac", "2", out], input=mix.astype("<f4").tobytes(), check=True)
print("✓", out, f"{len(mix) / R:.1f}초")
