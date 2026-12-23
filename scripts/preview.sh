#!/bin/bash
# @file: preview.sh
# @desc: encode silent App Store previews
set -euo pipefail
if [[ $# != 3 || ! $2 =~ ^[0-9]{3,4}x[0-9]{3,4}$ || $3 != *.mp4 || ! -f $1 || -e $3 ]]; then
  echo "Usage: bash preview.sh recording.mov WIDTHxHEIGHT new-file.mp4" >&2
  exit 2
fi
width=${2%x*}
height=${2#*x}
input=$1
output=$3
duration=$(ffprobe -v error -select_streams v:0 -show_entries stream=duration -of csv=p=0 "$input")
if ! awk -v t="$duration" 'BEGIN {exit !(t >= 15 && t <= 30)}'; then
  echo "Edit the screen recording to 15–30 seconds first (found ${duration}s)." >&2
  exit 1
fi
if ! (( (width == 886 && height == 1920) || (width == 1920 && height == 886) ||
        (width == 1200 && height == 1600) || (width == 1600 && height == 1200) ||
        (width == 1920 && height == 1080) )); then
  echo "Use a dedicated encode for this size. Check the current placement specifications." >&2
  exit 1
fi
mkdir -p "$(dirname "$output")"
scratch=$(mktemp -d "$(dirname "$output")/.preview.XXXXXX")
trap 'rm -f "$scratch/export.mp4"; rmdir "$scratch"' EXIT
ffmpeg -loglevel error -nostdin -n -i "$input" -f lavfi -i anullsrc=r=48000:cl=stereo \
  -map 0:v:0 -map 1:a:0 -map_metadata -1 -map_chapters -1 -t "$duration" \
  -vf "fps=30,scale=${width}:${height}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:color=0x091529,setsar=1,format=yuv420p" \
  -c:v libx264 -profile:v high -level:v 4.0 -preset fast -b:v 10500k -minrate 10500k -maxrate 10500k \
  -bufsize 21000k -x264-params 'nal-hrd=cbr:force-cfr=1' -c:a aac -b:a 256k -ar 48000 -ac 2 \
  -movflags +faststart "$scratch/export.mp4"
ffprobe -v error -show_entries stream=codec_name,width,height,duration,avg_frame_rate,profile,level,pix_fmt,sample_rate,channels,bit_rate "$scratch/export.mp4"
ln "$scratch/export.mp4" "$output"
