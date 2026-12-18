"""Render the bundled teacher narration offline. Run from the repository root."""
import argparse
from array import array
import json
from pathlib import Path
import subprocess
import sys

from imageio_ffmpeg import get_ffmpeg_exe
from piper_tts import PiperVoice, SynthesisConfig

parser = argparse.ArgumentParser()
parser.add_argument("bengali", type=Path)
parser.add_argument("english", type=Path)
parser.add_argument("names", nargs="*", help="Optional output stems to regenerate")
args = parser.parse_args()
folder = Path("public/english/audio")
voices = {True: PiperVoice.load(args.bengali), False: PiperVoice.load(args.english)}
rate = 22050
ffmpeg = get_ffmpeg_exe()
assert all(v.config.sample_rate == rate for v in voices.values())
teacher = json.loads(Path(__file__).with_name("narration.json").read_text(encoding="utf-8"))
course = json.loads(subprocess.check_output([
    "node", "-e", "global.window=global; require('./public/english/lessons.js'); process.stdout.write(JSON.stringify(lessons));"
], encoding="utf-8"))


def render(stem, text):
    if args.names and stem not in args.names:
        return
    pcm = array("h", [0] * (rate // 20))
    for part in text.split("|"):
        bengali = any("\u0980" <= char <= "\u09ff" for char in part)
        config = (SynthesisConfig(speaker_id=11, length_scale=1.02, noise_scale=0.45,
                                  noise_w_scale=0.32) if bengali else SynthesisConfig(length_scale=1.07))
        for chunk in voices[bengali].synthesize(part, syn_config=config):
            data = array("h", chunk.audio_int16_bytes)
            # Trim excess edge silence but keep consonant releases between examples.
            start = next((i for i, value in enumerate(data) if abs(value) > 160), len(data))
            end = next((i for i, value in enumerate(reversed(data)) if abs(value) > 160), len(data))
            if start + end >= len(data):
                raise ValueError(f"Silent voice for {stem}")
            pcm.extend(data[max(0, start-900):len(data)-max(0, end-1400)])
            pcm.extend([0] * (rate // 5))
    if len(pcm) < rate // 3:
        raise ValueError(f"Empty recording for {stem}")
    if sys.byteorder == "big":
        pcm.byteswap()
    subprocess.run([ffmpeg, "-loglevel", "error", "-y", "-f", "s16le", "-ar", str(rate),
                    "-ac", "1", "-i", "pipe:0", "-codec:a", "libmp3lame", "-b:a", "64k",
                    str(folder / (stem + ".mp3"))], input=pcm.tobytes(), check=True)
    print(stem, round(len(pcm)/rate, 2), flush=True)


for cue, script in teacher["speaking"].items():
    render(f"voice-{cue}-0", script)
for lesson in course:
    key = lesson["id"]
    tips = teacher["tips"][key]
    assert len(tips) == len(lesson["lines"])
    for idx, (line, tip) in enumerate(zip(lesson["lines"], tips)):
        render(f"bn-{key}-{idx}", line[1])
        render(f"tip-{key}-{idx}", tip)
