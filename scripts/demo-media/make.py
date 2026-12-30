"""Makes the media of the demo project: `python3 scripts/demo-media/make.py layers/studio/public/demo`.

Three loops of 12 seconds, each a moving picture with its own sound: two speakers without a voice or a face, and music.
Beside them a short jingle for the overlay.
Everything is drawn and synthesized here, so nothing in them belongs to anybody else. Needs numpy, Pillow and ffmpeg.
"""

import subprocess
import sys
import wave
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

SECONDS, FPS, RATE = 12, 30, 48000
SIZE = (960, 540)
SURFACE, LINE, ACCENT, INK = (18, 18, 18), (42, 42, 42), (34, 255, 134), (255, 255, 255)

t = np.arange(SECONDS * RATE) / RATE


def bumps(starts, length):
    """Soft syllables: 1 in the middle of each, 0 outside. A syllable over the end goes on at the start."""
    envelope = np.zeros_like(t)
    for start in starts:
        phase = ((t - start) % SECONDS) / length
        envelope += np.where(phase < 1, np.sin(np.pi * np.clip(phase, 0, 1)) ** 2, 0)
    return np.clip(envelope, 0, 1)


def tone(frequency, partials):
    """Whole periods in the loop, so its end meets its start."""
    base = round(frequency * SECONDS) / SECONDS
    return sum(level * np.sin(2 * np.pi * base * (n + 1) * t) for n, level in enumerate(partials))


def speaker(frequency, spoken, seed):
    """Syllables of tones in the rhythm of a talk. `spoken`: seconds from and to."""
    random = np.random.default_rng(seed)
    sound = np.zeros_like(t)
    envelope = np.zeros_like(t)
    for begin, end in spoken:
        at = begin
        while at < end - 0.2:
            length = random.uniform(0.16, 0.3)
            shape = bumps([at], length)
            sound += shape * tone(frequency * random.choice([1, 9 / 8, 6 / 5, 4 / 3]), [0.6, 0.25, 0.1, 0.05])
            envelope += shape
            at += length + random.uniform(0.02, 0.12)
    return sound * 0.35, np.clip(envelope, 0, 1)


def music():
    chords = [(220.0, 261.6, 329.6), (174.6, 220.0, 261.6), (196.0, 246.9, 293.7), (164.8, 196.0, 246.9)]
    sound = np.zeros_like(t)
    beat = np.zeros_like(t)
    for bar, chord in enumerate(chords):
        pad = bumps([bar * 3 - 0.4], 3.8)
        sound += pad * sum(tone(note, [0.5, 0.12]) for note in chord) * 0.12
        for step in range(6):
            pluck = bumps([bar * 3 + step * 0.5], 0.45)
            sound += pluck * tone(chord[step % 3] * 2, [0.5, 0.2, 0.05]) * 0.14
            beat += pluck
    return sound * 0.9, np.clip(beat, 0, 1)


def jingle():
    at = np.arange(int(1.6 * RATE)) / RATE
    notes = [(0.0, 523.3), (0.12, 659.3), (0.24, 784.0), (0.36, 1046.5)]
    sound = sum(np.where(at >= start, np.sin(2 * np.pi * note * (at - start)) * np.exp(-5 * np.clip(at - start, 0, None)), 0) for start, note in notes)
    return sound * 0.16 * np.clip((1.6 - at) / 0.2, 0, 1)


def corners(draw, colour, inset=28, length=44, width=5):
    w, h = SIZE
    for x, y, dx, dy in [(inset, inset, 1, 1), (w - inset, inset, -1, 1), (inset, h - inset, 1, -1), (w - inset, h - inset, -1, -1)]:
        draw.line([(x + dx * length, y), (x, y), (x, y + dy * length)], fill=colour, width=width)


def mix(a, b, share):
    return tuple(round(x + (y - x) * share) for x, y in zip(a, b))


def draw_speaker(level, turn, rings):
    image = Image.new("RGB", SIZE, SURFACE)
    draw = ImageDraw.Draw(image)
    cx, cy = SIZE[0] / 2, SIZE[1] / 2
    for n in range(rings, 0, -1):
        radius = 62 + n * 26 + level * n * 9
        draw.ellipse([cx - radius, cy - radius, cx + radius, cy + radius], outline=mix(LINE, ACCENT, level * (1 - n / (rings + 2))), width=4)
    radius = 56 + level * 12
    draw.ellipse([cx - radius, cy - radius, cx + radius, cy + radius], fill=mix((120, 120, 120), INK, level))
    angle = 2 * np.pi * turn
    orbit = 62 + rings * 26 + 22
    x, y = cx + orbit * np.cos(angle), cy + orbit * np.sin(angle)
    draw.ellipse([x - 9, y - 9, x + 9, y + 9], fill=ACCENT)
    corners(draw, mix(LINE, ACCENT, 0.25 + 0.75 * level))
    return image


def draw_music(level, turn, _):
    image = Image.new("RGB", SIZE, SURFACE)
    draw = ImageDraw.Draw(image)
    bars, gap = 24, 10
    width = (SIZE[0] - 120 - gap * (bars - 1)) / bars
    for n in range(bars):
        wave_ = 0.5 + 0.5 * np.sin(2 * np.pi * (turn * (1 + n % 3) + n / 7))
        height = 40 + 340 * wave_ * (0.35 + 0.65 * level)
        x = 60 + n * (width + gap)
        draw.rectangle([x, SIZE[1] / 2 - height / 2, x + width, SIZE[1] / 2 + height / 2], fill=mix(LINE, ACCENT, wave_ * (0.3 + 0.7 * level)))
    return image


def write_track(out, name, sound):
    track = out / f"{name}.wav"
    with wave.open(str(track), "wb") as file:
        file.setparams((1, 2, RATE, 0, "NONE", ""))
        file.writeframes((np.clip(sound, -1, 1) * 32767).astype("<i2").tobytes())
    return track


def save_jingle(out):
    track = write_track(out, "jingle", jingle())
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(track), "-b:a", "96k", "-fflags", "+bitexact", str(out / "jingle.mp3")], check=True)
    track.unlink()


def save(out, name, sound, envelope, draw, extra):
    track = write_track(out, name, sound)
    encoder = subprocess.Popen(
        ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{SIZE[0]}x{SIZE[1]}", "-r", str(FPS),
         "-i", "-", "-i", str(track), "-c:v", "libvpx-vp9", "-crf", "38", "-b:v", "0", "-row-mt", "1", "-pix_fmt", "yuv420p",
         "-c:a", "libopus", "-b:a", "64k", "-fflags", "+bitexact", "-shortest", str(out / f"{name}.webm")],
        stdin=subprocess.PIPE,
    )
    frames = SECONDS * FPS
    for frame in range(frames):
        encoder.stdin.write(draw(float(envelope[frame * RATE // FPS]), frame / frames, extra).tobytes())
    encoder.stdin.close()
    if encoder.wait() != 0:
        raise SystemExit(f"ffmpeg failed for {name}")
    track.unlink()


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    folder.mkdir(parents=True, exist_ok=True)
    save(folder, "microphone", *speaker(146.8, [(0.2, 3.6), (6.4, 8.8)], 1), draw_speaker, 5)
    save(folder, "guest", *speaker(220.0, [(3.9, 6.2), (9.0, 11.6)], 2), draw_speaker, 3)
    save(folder, "music", *music(), draw_music, None)
    save_jingle(folder)
