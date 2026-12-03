#!/usr/bin/env bash
# 음성 없는 숏츠(자막 + 음악) 한 편 만들기
#   bash marketing/video/tools/make-short.sh intro-scan       → out/intro-scan.mp4
#   SKIP_RENDER=1 bash ... : 화면은 그대로 두고 소리만 다시 입히기
# 1) 장면 HTML 을 한 장씩 찍어 소리 없는 영상 만들기(render.mjs)
# 2) 배경음악: music/*.mp3 (Pixabay 무료 음악, music/README.md) 에서 OFF 초부터 잘라 씀
#    — 곡이 커지는 부분이 장면 전환(소개형 5.33초 · 유쾌형 2초)에 오도록 OFF 를 맞춤
#    유쾌형은 효과음(tools/score_*.py, SFX_ONLY=1)을 음악 아래에 섞음
# 3) 합치기 · 유튜브 기준 소리 크기(-14 LUFS, 최고 -1 dBTP)
# 준비: Pretendard 폰트(base.css 가 local() 로 찾는다) · pip install numpy scipy
set -euo pipefail
cd "$(dirname "$0")/.."
NAME="$1"
SFX=""; MUTE=""; FIN=0.6
case "$NAME" in
  intro-scan)      MUSIC=music/atlasaudio-inspirational-technology-613524.mp3; OFF=14.47; LEN=32; THUMB=4.5 ;;   # 곡 19.8초(커지는 곳) = 영상 5.33초
  intro-ops)       MUSIC=music/the_mountain-inspiring-technology-179473.mp3;   OFF=0;     LEN=32; THUMB=4.5; FIN=1.5 ;;
  fun-coffee-scan) MUSIC=music/tatamusic-pop-pop-music-628002.mp3; OFF=14.5; LEN=26; THUMB=5.6; SFX=tools/score_fun.py; MUTE="between(t,9.98,12.0)" ;;  # 곡 16.5초(비트 시작) = 영상 2초 · 10~12초 '잠깐!' 멈춤
  intro-fare)      MUSIC=music/the_mountain-inspiring-technology-179473.mp3;   OFF=0;     LEN=32; THUMB=4.5; FIN=1.5 ;;
  fun-fare)        MUSIC=music/tatamusic-pop-pop-music-628002.mp3; OFF=14.5; LEN=25; THUMB=16.6; SFX=tools/score_fare.py; MUTE="between(t,7.98,10.0)" ;;  # 8~10초 '다른 데 맡겼어요' 멈춤
  fun-pov-monday)  MUSIC=music/tatamusic-pop-pop-music-628002.mp3; OFF=14.5; LEN=25; THUMB=10.8; SFX=tools/score_pov.py ;;
  *) echo "모르는 장면: $NAME"; exit 1 ;;
esac
TMP=$(mktemp -d)
[ "${SKIP_RENDER:-}" = 1 ] || node render.mjs "$NAME"
FO=2.5
M="[1:a]aresample=48000,aformat=channel_layouts=stereo,afade=t=in:d=$FIN,afade=t=out:st=$(echo "$LEN-$FO" | bc):d=$FO${MUTE:+,volume=0:enable='$MUTE'}"
if [ -n "$SFX" ]; then
  SFX_ONLY=1 python3 "$SFX" "$TMP/sfx.wav" "$LEN"
  IN=(-ss "$OFF" -t "$LEN" -i "$MUSIC" -i "$TMP/sfx.wav")
  FC="$M[m];[2:a]volume=0.5[x];[m][x]amix=inputs=2:normalize=0,loudnorm=I=-14:TP=-1.0:LRA=11,aresample=48000,alimiter=limit=0.89:level=false[a]"
else
  IN=(-ss "$OFF" -t "$LEN" -i "$MUSIC")
  FC="$M,loudnorm=I=-14:TP=-1.0:LRA=11,aresample=48000,alimiter=limit=0.89:level=false[a]"
fi
ffmpeg -y -loglevel error -i "out/$NAME.mp4" "${IN[@]}" -filter_complex "$FC" -map 0:v -map "[a]" -c:v copy \
  -c:a aac -b:a 192k -t "$LEN" -movflags +faststart "$TMP/final.mp4"
mv "$TMP/final.mp4" "out/$NAME.mp4"
ffmpeg -y -loglevel error -ss "$THUMB" -i "out/$NAME.mp4" -frames:v 1 -q:v 3 "out/thumb-$NAME.jpg"
rm -rf "$TMP"
echo "완료 → marketing/video/out/$NAME.mp4"
