"""Rebuild RUNNIT coach clips locally. See docs/street-voices.md for models, usage and credits."""

import argparse, re, subprocess, json
from pathlib import Path

root = Path(__file__).resolve().parents[1]
src = root / "src/street/motion"
out = root / "public/street/voice"
voices = [
    ("Zoe", "kerstin-low", 1.076),
    ("Zak", "thorsten-medium", 1.033),
]


def tutorial(mode):
    coach = (src / "Coach.tsx").read_text(encoding="utf-8")
    steps = coach.split("const steps = [", 1)[1].split("];", 1)[0]
    hints = coach.split("const contextual: Record<string, string> = {", 1)[1].split("};", 1)[0]
    # Resolve the same branch as Vite without evaluating source code. Reject
    # unknown expressions instead of silently shifting later clip numbers.
    steps = re.sub(
        r"import\.meta\.env\.MODE\s*!==\s*'street'\s*\?\s*('[^']+')\s*:\s*('[^']+')",
        lambda match: match[2 if mode == "street" else 1],
        steps,
    )
    texts = re.findall(r"^\s*\['[^']+', '[^']+', '([^']*)'\],", steps, re.M)
    greeting = re.search(r"const greeting = `([^`]+)`", coach)
    tips = re.findall(r"^\s*'(/[^']+)':'([^']+)'", hints, re.M)
    if (len(texts) != 10 or texts[0] or not all(texts[1:]) or
            not greeting or greeting[1].count("${coach}") != 1 or len(tips) != 7):
        raise ValueError("Check tutorial text and filenames before generation")
    texts[0] = greeting[1]
    clips = {str(i): text for i, text in enumerate(texts)}
    for path, text in tips:
        key = re.sub(r"^/races\?mode=|^/", "", path)
        if not re.fullmatch("[a-z]+", key) or key in clips or key == "route":
            raise ValueError("Invalid or duplicate coach filename")
        clips[key] = text
    return clips


def race():
    clips = {
        "lead": "Noch etwa",
        "unit": "Meter.",
        "left": "Die geplante Strecke führt gleich nach links.",
        "right": "Die geplante Strecke führt gleich nach rechts.",
        "behind": "Dein Ghost liegt vorne.",
        "ahead": "Du liegst vorne.",
        "record": "Du liegst vor dem Rekord-Ghost.",
    }
    for n in [*range(10, 100, 10), *range(100, 1000, 100), *range(1000, 50001, 1000)]:
        clips[str(n)] = str(n)
    return clips


parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("parts", nargs="+", choices=("tour", "race"))
parser.add_argument("--mode", choices=("account", "street"), default="account")
parser.add_argument("--plan", action="store_true", help="Print filenames and text without writing audio")
args = parser.parse_args()
lessons = tutorial(args.mode) if "tour" in args.parts else {}
segments = race() if "race" in args.parts else {}
plan = {}
for who, _, _ in voices:
    for key, text in lessons.items():
        plan[f"{who}-{key}.mp3"] = text.replace("${coach}", who)
    if segments:
        plan[f"{who}-route.mp3"] = segments
if args.plan:
    print(json.dumps(plan, ensure_ascii=False, indent=2))
    raise SystemExit

import numpy as np
import sherpa_onnx

out.mkdir(exist_ok=True)
offsets = {}
for who, voice, rise in voices:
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

    for key in lessons:
        filename = f"{who}-{key}.mp3"
        text = plan[filename]
        y, rate = render(text)
        print(who, key, text, round(len(y) / rate, 2), flush=True)
        encode(y, rate, out / filename, "56k")
    if segments:
        ranges = {}
        track = []
        time = 0
        for key, text in segments.items():
            y, rate = render(text)
            ranges[key] = [round(time / rate, 4), round(len(y) / rate, 4)]
            track.extend([y, np.zeros(round(0.09 * rate))])
            time += len(y) + len(track[-1])
        print(who, "race", time / rate, flush=True)
        offsets[who] = ranges
        encode(np.concatenate(track), rate, out / f"{who}-route.mp3", "48k")
if segments:
    (src / "voiceRanges.json").write_text(
        json.dumps(offsets, separators=(",", ":")) + "\n"
    )
