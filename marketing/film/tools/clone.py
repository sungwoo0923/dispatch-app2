#!/usr/bin/env python3
"""무료 · 로컬 음성 복제 녹음 — narration.json 에서 "engine": "clone" 인 줄만 audio/vo-<id>.flac 로 만들어요.
 · 모델: Qwen3-TTS-12Hz-1.7B-Base(Apache-2.0) — 원래 Charon 녹음(narration.json clone.ref)을 참고 삼아 같은 목소리로
 · 줄마다 TAKES 번 녹음 → 무료 심사로 고르기: Whisper 받아쓰기 일치도(대본과 같아야 함) + ECAPA 화자 유사도(원래 Charon 줄들 평균)
 · 원고가 같으면 건너뛰어요(.src 태그). 다시 녹음하려면 audio/vo-<id>.flac 를 지우세요.
준비(한 번): python3 -m venv tts-env && . tts-env/bin/activate && pip install qwen-tts faster-whisper speechbrain soundfile
사용: python tools/clone.py [줄번호 ...]   (TAKES=3)"""
import os, sys, json, re, hashlib, subprocess, difflib
import numpy as np, torch, soundfile as sf

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUD = os.path.join(HERE, "audio"); TAKE_DIR = os.path.join(AUD, ".takes"); os.makedirs(TAKE_DIR, exist_ok=True)
N = json.load(open(os.path.join(HERE, "narration.json"), encoding="utf8"))
C = N["clone"]; TAKES = int(os.environ.get("TAKES", "3"))
# 2026-11-30 문장 끝 "~다"가 잘려 씹히는 소리 — 모델이 마지막 음절을 끊어 버려요. 대본 끝에 " ..." 를 붙이면 자연스럽게 잦아들어요(실험으로 확인)
PAD = " ..."
# 2026-11-30 발음 힌트: 줄에 "say" 가 있으면 녹음은 그 글로(자막 · 화면은 "ko" 그대로). 예) "수백 건의" → "수백 건에"(조사 '의'를 [에]로 — 표준 발음 허용, 모델이 [이]로 읽어 버려서)
say = lambda l: l.get("say", l["ko"])
torch.set_num_threads(os.cpu_count() or 4)

def load16(f):
    b = subprocess.run(["ffmpeg", "-v", "error", "-i", f, "-ac", "1", "-ar", "16000", "-f", "f32le", "-"], capture_output=True, check=True).stdout
    return np.frombuffer(b, np.float32)

only = set(sys.argv[1:])
todo = []
for l in N["lines"]:
    if l.get("engine") != "clone" or (only and l["id"] not in only): continue
    h = hashlib.md5((C["model"] + C["ref"] + say(l) + PAD).encode()).hexdigest()[:10]
    out = os.path.join(AUD, f"vo-{l['id']}.flac"); tag = out + ".src"
    if os.path.exists(out) and os.path.exists(tag) and open(tag).read().strip() == h: print(l["id"], "건너뜀"); continue
    todo.append((l, out, tag, h))
if not todo: sys.exit(0)

from qwen_tts import Qwen3TTSModel
from faster_whisper import WhisperModel
from speechbrain.inference.speaker import EncoderClassifier
tts = Qwen3TTSModel.from_pretrained(C["model"], device_map="cpu", dtype=torch.float32)
asr = WhisperModel("large-v3-turbo", device="cpu", compute_type="int8")
enc = EncoderClassifier.from_hparams(source="speechbrain/spkrec-ecapa-voxceleb", savedir=os.path.join(os.path.expanduser("~"), ".cache", "ecapa"))
emb = lambda f: enc.encode_batch(torch.tensor(load16(f)).unsqueeze(0)).squeeze()
# 원래 Charon 줄들(복제가 아닌 줄)의 목소리 평균
refs = [os.path.join(AUD, f"vo-{l['id']}.flac") for l in N["lines"] if l.get("engine") != "clone" and os.path.exists(os.path.join(AUD, f"vo-{l['id']}.flac"))]
voice = torch.stack([emb(f) for f in refs]).mean(0)
ref_text = next(l["ko"] for l in N["lines"] if l["id"] == C["ref_id"])
norm = lambda s: re.sub(r"[^가-힣A-Za-z]", "", s.replace("10년", "십 년"))

for l, out, tag, h in todo:
    best = None
    for k in range(TAKES):
        w, sr = tts.generate_voice_clone(text=say(l) + PAD, language="Korean", ref_audio=os.path.join(HERE, C["ref"]), ref_text=ref_text)
        f = os.path.join(TAKE_DIR, f"{l['id']}-clone-t{k + 1}.wav"); sf.write(f, w[0], sr)
        # 앞뒤 무음 자르기
        g = f.replace(".wav", "-trim.wav")
        subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", f, "-af", "silenceremove=start_periods=1:start_threshold=-50dB,areverse,silenceremove=start_periods=1:start_threshold=-55dB,afade=t=in:d=0.06,areverse", g], check=True)
        segs, _ = asr.transcribe(load16(g), language="ko", beam_size=5)
        heard = "".join(s.text for s in segs); print("   들림:", heard)
        acc = difflib.SequenceMatcher(None, norm(l["ko"]), norm(heard)).ratio()
        sim = float(torch.nn.functional.cosine_similarity(emb(g), voice, dim=0))
        score = acc * 2 + sim  # 정확도가 먼저, 그다음 목소리
        print(f"  {l['id']} 테이크 {k + 1}: 일치 {acc * 100:.1f}% · 목소리 {sim:.3f}", flush=True)
        if best is None or score > best[0]: best = (score, g, acc, sim)
    subprocess.run(["ffmpeg", "-y", "-v", "error", "-i", best[1], "-c:a", "flac", out], check=True)
    open(tag, "w").write(h)
    print(l["id"], f"→ 일치 {best[2] * 100:.1f}% · 목소리 {best[3]:.3f}", flush=True)
