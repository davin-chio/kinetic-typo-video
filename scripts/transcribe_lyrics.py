#!/usr/bin/env python3
"""Word-level alignment with faster-whisper, fed as a numpy array.

Feeding audio as an array avoids the PyAV file decoding crash seen on this
machine with the file path route. The lyrics prompt keeps Whisper aligned to
the official words. Output timings are clamped to be monotonic and inside
the clip.

Usage:
  transcribe_lyrics.py --audio assets/edit_16k.wav --lyrics assets/window_lyrics.txt --out assets/word_timings.json [--language jw]
"""
import argparse, json, wave
import numpy as np

def read_wav_mono16k(path):
    with wave.open(path, "rb") as w:
        n = w.getnframes()
        raw = w.readframes(n)
        sr = w.getframerate()
        ch = w.getnchannels()
    audio = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
    if ch > 1:
        audio = audio.reshape(-1, ch).mean(axis=1)
    if sr != 16000:
        raise SystemExit(f"audio must be 16 kHz, got {sr}. Convert with ffmpeg -ar 16000 -ac 1 first.")
    return audio

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--audio", required=True)
    ap.add_argument("--lyrics", required=True, help="official lyrics of the cut window, used as the prompt")
    ap.add_argument("--out", required=True)
    ap.add_argument("--model", default="small")
    ap.add_argument("--language", default=None)
    a = ap.parse_args()

    from faster_whisper import WhisperModel
    prompt = open(a.lyrics, encoding="utf-8").read().strip().replace("\n", " ")
    audio = read_wav_mono16k(a.audio)
    model = WhisperModel(a.model, device="cpu", compute_type="int8")
    segments, info = model.transcribe(
        audio, language=a.language, word_timestamps=True,
        initial_prompt=prompt, vad_filter=False,
    )
    duration = len(audio) / 16000.0
    words = []
    last_end = 0.0
    for seg in segments:
        for w in (seg.words or []):
            start = max(0.0, min(float(w.start), duration))
            end = max(start + 0.05, min(float(w.end), duration))
            if start < last_end:
                start = last_end
                end = max(end, start + 0.05)
            last_end = end
            words.append({"word": w.word.strip(), "start": round(start, 3), "end": round(end, 3)})
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump({"language": info.language, "duration": duration, "words": words}, f, ensure_ascii=False, indent=1)
    print(f"language={info.language} words={len(words)} duration={duration:.2f}s -> {a.out}")

if __name__ == "__main__":
    main()
