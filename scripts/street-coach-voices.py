"""Rebuild RUNNIT coach clips locally. See docs/street-voices.md for models, usage and credits."""

import sys, re, subprocess, json
import numpy as np
import sherpa_onnx
from pathlib import Path

root = Path(__file__).resolve().parents[1]
src = root / "src/street/motion"
out = root / "public/street/voice"
out.mkdir(exist_ok=True)
coach = (src / "Coach.tsx").read_text()
texts = [*re.findall(r"^  \['[^']+', '[^']+', '([^']*)'\]", coach, re.M)]
tips = re.findall(r"^  '(/[^']+)':'([^']+)'", coach, re.M)
if not {"tour", "race"}.intersection(sys.argv[1:]):
    raise SystemExit("Specify tour and/or race")
if len(texts) != 10 or len(tips) != 7:
    raise ValueError("Check tutorial text and filenames before generation")
offsets = {}
for who, voice, rise in [
    ("Zoe", "kerstin-low", 1.076),
    ("Zak", "thorsten-medium", 1.033),
]:
    p = Path("vits-piper-de_DE-" + voice + "-int8")
    vits = sherpa_onnx.OfflineTtsVitsModelConfig(
        model=str(next(p.glob("*.onnx"))),
        tokens=str(p / "tokens.txt"),
        data_dir=str(p / "espeak-ng-data"),
        noise_scale=0.52,
        noise_scale_w=0.43,
    )
    tts = sherpa_onnx.OfflineTts(
        sherpa_onnx.OfflineTtsConfig(
            model=sherpa_onnx.OfflineTtsModelConfig(vits=vits, num_threads=2)
        )
    )

    def render(text):
        text = (
            text.replace("Ghost", "Gohst")
            .replace("GPS", "Ge Pe Ess")
            .replace("Runner", "Ranner")
            .replace("Zoe", "Soë")
            .replace("Zak", "Säck")
            .replace("Crew", "Kru")
        )
        audio = tts.generate(text, speed=1.03 if who == "Zak" else 1.01)
        rate = round(audio.sample_rate * rise)
        y = np.array(audio.samples, "float32")
        pos = np.flatnonzero(abs(y) > 0.006)
        y = y[max(0, pos[0] - round(0.045 * rate)) : pos[-1] + round(0.11 * rate)]
        y = y * min(0.87 / np.max(abs(y)), 0.122 / np.std(y))
        return y, rate

    def encode(y, rate, path, kbps):
        subprocess.run(
            [
                "ffmpeg",
                "-loglevel",
                "error",
                "-y",
                "-f",
                "f32le",
                "-ar",
                str(rate),
                "-ac",
                "1",
                "-i",
                "-",
                "-ar",
                "24000",
                "-c:a",
                "libmp3lame",
                "-b:a",
                kbps,
                "-map_metadata",
                "-1",
                str(path),
            ],
            input=y.astype("<f4").tobytes(),
            check=True,
        )

    if "tour" in sys.argv:
        texts[0] = (
            re.search(r"const greeting = `([^`]+)`", coach)
            .group(1)
            .replace("${coach}", who)
        )
        for key, text in [
            *enumerate(texts),
            *((re.sub(r"/races\?mode=|/", "", k), v) for k, v in tips),
        ]:
            y, rate = render(text)
            print(who, key, text, round(len(y) / rate, 2), flush=True)
            encode(y, rate, out / f"{who}-{key}.mp3", "56k")
    if "race" in sys.argv:
        ranges = {}
        track = []
        time = 0
        clips = {
            "lead": "Noch etwa",
            "unit": "Meter.",
            "left": "Die geplante Strecke führt gleich nach links.",
            "right": "Die geplante Strecke führt gleich nach rechts.",
            "behind": "Dein Ghost liegt vorne.",
            "ahead": "Du liegst vorne.",
            "record": "Du liegst vor dem Rekord-Ghost.",
        }
        for n in [
            *range(10, 100, 10),
            *range(100, 1000, 100),
            *range(1000, 50001, 1000),
        ]:
            clips[str(n)] = str(n)
        for key, text in clips.items():
            y, rate = render(text)
            ranges[key] = [round(time / rate, 4), round(len(y) / rate, 4)]
            track.extend([y, np.zeros(round(0.09 * rate))])
            time += len(y) + len(track[-1])
        print(who, "race", time / rate, flush=True)
        offsets[who] = ranges
        encode(np.concatenate(track), rate, out / f"{who}-route.mp3", "48k")
if "race" in sys.argv:
    (src / "voiceRanges.json").write_text(
        json.dumps(offsets, separators=(",", ":")) + "\n"
    )
