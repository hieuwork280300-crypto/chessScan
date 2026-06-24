#!/usr/bin/env python3
"""Build the chess move sounds (move / capture / check) from a REAL wooden-chess recording.

Source: Freesound #629181 "Chess_foley.mp3" by Amatsuuu — license CC0 1.0 (public domain), so it is
free to ship in a commercial / paid app with no attribution required. We do NOT use Lichess's own
sounds: their COPYING.md marks the wooden "standard" set as non-free, and the other sets are AGPL or
CC BY-NC — none usable in a closed paid app.

Pipeline: download the CC0 source → decode to mono 44.1k WAV → slice one clean "tock" → derive the
three cohesive variants (move = the tock; capture = pitched down + a low body thump; check = the tock
+ a subtle bright overtone so it reads as "attention"). Needs: ffmpeg + network. Run:
    python3 scripts/gen-move-sounds.py
"""
import math
import os
import struct
import subprocess
import tempfile
import urllib.request
import wave

SR = 44100
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(HERE, "assets", "sounds")
SRC_URL = "https://cdn.freesound.org/previews/629/629181_13772767-hq.mp3"
ONSET_T = 20.5  # seconds — a clean, isolated single piece-placement in the recording (clip "#02")


def fetch_wav(tmp):
    mp3 = os.path.join(tmp, "src.mp3")
    wav = os.path.join(tmp, "src.wav")
    urllib.request.urlretrieve(SRC_URL, mp3)  # noqa: S310 (trusted CC0 asset)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", mp3, "-ac", "1", "-ar", str(SR), wav], check=True)
    with wave.open(wav) as w:
        raw = w.readframes(w.getnframes())
    return [struct.unpack("<h", raw[i:i + 2])[0] / 32768.0 for i in range(0, len(raw), 2)]


def slice_tock(x, t):
    """One clean tock: search a 0.4 s window from `t` for the peak, take from just before it to decay."""
    lo, hi = int((t - 0.05) * SR), int((t + 0.35) * SR)
    seg = x[lo:hi]
    peak_i = max(range(len(seg)), key=lambda i: abs(seg[i]))
    pk = abs(seg[peak_i]) or 1.0
    start = peak_i
    while start > 0 and abs(seg[start]) > pk * 0.04:
        start -= 1
    # decay end via a short block-RMS dropping below 7 % of the local max
    def rms(i, w=64):
        a = seg[max(0, i - w):i + 1]
        return math.sqrt(sum(v * v for v in a) / max(1, len(a)))
    lmax = max(rms(peak_i + k) for k in range(0, int(0.05 * SR)))
    end = peak_i
    while end < len(seg) - 1 and end < peak_i + int(0.4 * SR) and rms(end) > lmax * 0.07:
        end += 1
    return seg[max(0, start - int(0.004 * SR)):end]


def dsine(n, freq, tau, amp):
    return [amp * math.exp(-i / SR / tau) * math.sin(2 * math.pi * freq * i / SR) for i in range(n)]


def resample(x, step):  # step < 1 → lower pitch & longer
    n = int(len(x) / step)
    out = []
    for i in range(n):
        t = i * step
        j = int(t)
        f = t - j
        out.append(x[j] * (1 - f) + x[j + 1] * f if j + 1 < len(x) else (x[j] if j < len(x) else 0.0))
    return out


def mix(*layers):
    n = max(len(l) for l in layers)
    out = [0.0] * n
    for l in layers:
        for i, v in enumerate(l):
            out[i] += v
    return out


def norm(x, target, fade_out=int(0.012 * SR)):
    pk = max(abs(v) for v in x) or 1.0
    g = target / pk
    n = len(x)
    out = []
    for i, v in enumerate(x):
        val = v * g
        if i >= n - fade_out:
            val *= 0.5 * (1 + math.cos(math.pi * (i - (n - fade_out)) / fade_out))
        out.append(max(-1.0, min(1.0, val)))
    return out


def save_mp3(name, samples):
    with tempfile.NamedTemporaryFile(suffix=".wav", delete=False) as tf:
        wav = tf.name
    with wave.open(wav, "w") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(b"".join(struct.pack("<h", int(s * 32767)) for s in samples))
    mp3 = os.path.join(OUT_DIR, f"{name}.mp3")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav,
                    "-c:a", "libmp3lame", "-b:a", "128k", "-ac", "1", "-ar", str(SR), mp3], check=True)
    os.remove(wav)
    print(f"  {name}.mp3  ({len(samples)/SR*1000:.0f} ms)")


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        x = fetch_wav(tmp)
    wood = slice_tock(x, ONSET_T)

    # MOVE — the wooden tock, gentle.
    save_mp3("move", norm(wood, 0.62))
    # CAPTURE — pitched down 3 semitones (heavier/fuller) + a low body thump.
    down = resample(wood, 2 ** (-3 / 12))
    cap = mix([d * 0.95 for d in down],
              dsine(int(0.11 * SR), 116, 0.050, 0.50),
              dsine(int(0.11 * SR), 78, 0.060, 0.32))
    save_mp3("capture", norm(cap, 0.86))
    # CHECK — the tock + a subtle bright overtone (alert) so a check reads differently but stays woody.
    n = max(len(wood), int(0.16 * SR))
    chk = mix([w * 0.92 for w in wood],
              dsine(n, 1520, 0.090, 0.22), dsine(n, 2050, 0.075, 0.13), dsine(n, 3000, 0.050, 0.06))
    save_mp3("check", norm(chk, 0.78))
    print("Done →", OUT_DIR)


if __name__ == "__main__":
    main()
