set -eu
mkdir -p predictions
for f in "$1"/*.mp3; do
 b="predictions/$(basename "$f" .mp3)"
 ffmpeg -y -loglevel error -i "$f" -ac 1 -ar 44100 -f f32le "$b.pcm"
 node v6/folk.cjs "$b" > "$b.ff"
 rm "$b.pcm"
done
