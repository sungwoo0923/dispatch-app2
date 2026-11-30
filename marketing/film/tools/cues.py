"""문장 안 구절이 시작되는 순간(초) — 화면 글자를 내레이션에 맞춰 띄울 때 써요(timeline_v3.py · timeline_cuts.py 가 같이 씀)
phrase(id, 앞부분 글자): 녹음(audio/paced/vo-<id>.flac)의 쉼 가운데, 대본에서 그 글자 뒤(글자 수 비율)와 가장 가까운 쉼이 끝나는 시각"""
import os, re, json, subprocess

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
N = {l["id"]: l for l in json.load(open(os.path.join(HERE, "narration.json"), encoding="utf8"))["lines"]}
D = json.load(open(os.path.join(HERE, "audio", "paced", "durations.json")))

def pauses(i):
    o = subprocess.run(["ffmpeg", "-hide_banner", "-i", os.path.join(HERE, "audio", "paced", f"vo-{i}.flac"), "-af", "silencedetect=n=-36dB:d=0.12", "-f", "null", "-"], capture_output=True, text=True).stderr
    return [float(x) for x in re.findall(r"silence_end: ([\d.]+)", o)]

def phrase(i, before):
    ko = N[i]["ko"]; k = ko.index(before) + len(before)
    syl = lambda s: len(re.findall(r"[가-힣A-Za-z0-9]", s))
    guess = D[i] * syl(ko[:k]) / syl(ko)
    ps = [p for p in pauses(i) if p < D[i] - 0.2]
    return round(min(ps, key=lambda p: abs(p - guess)) if ps else guess, 2)
