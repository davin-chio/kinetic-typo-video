#!/usr/bin/env python3
"""Quality gate for kinetic_typo_video projects. Usage: lint_kinetic.py <projectDir>"""
import json, os, re, sys

PRESETS = {"pink", "neon", "redblue", "blackgold", "mintcream"}
ROLES = ["bgLight", "bgDark", "gridLight", "gridDark", "accent", "accent2", "deep", "ink", "paper", "letters"]
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")

def main():
    proj_dir = sys.argv[1] if len(sys.argv) > 1 else "."
    p = json.load(open(os.path.join(proj_dir, "project.json")))
    errors, warnings = [], []
    dur = p.get("duration", 0)
    if not (15 <= dur <= 90): errors.append(f"duration {dur} outside 15-90s")
    if not p.get("bpm") or p["bpm"] <= 0: errors.append("bpm missing/invalid")
    pal = p.get("palette", "pink")
    if isinstance(pal, str):
        if pal not in PRESETS: errors.append(f"unknown palette preset '{pal}' (have: {sorted(PRESETS)})")
    elif isinstance(pal, dict):
        for r in ROLES:
            if r not in pal: errors.append(f"custom palette missing role '{r}'")
        for r, v in pal.items():
            if r == "letters":
                if not (isinstance(v, list) and len(v) >= 3 and all(HEX.match(x) for x in v)):
                    errors.append("palette.letters must be >=3 hex colors")
            elif not (isinstance(v, str) and HEX.match(v)):
                errors.append(f"palette.{r} not a hex color: {v}")
    else:
        errors.append("palette must be a preset name or object")
    lines = p.get("lines", [])
    if len(lines) < 4: errors.append(f"only {len(lines)} lines (need >=4)")
    words = []
    for li, ln in enumerate(lines):
        if ln["end"] <= ln["start"]: errors.append(f"line {li} end<=start")
        for w in ln["words"]:
            words.append((li, w))
            if not (ln["start"] - 0.05 <= w["start"] < w["end"] <= ln["end"] + 0.05):
                errors.append(f"word '{w['t']}' timing outside line {li}")
            if w["end"] > dur: errors.append(f"word '{w['t']}' ends after duration")
    for (l1, a), (l2, b) in zip(words, words[1:]):
        if b["start"] < a["start"]: errors.append(f"words out of order: {a['t']} -> {b['t']}")
        if b["start"] - a["end"] > 3.0: warnings.append(f"gap {b['start']-a['end']:.1f}s after '{a['t']}'")
    if len(words) < 20: warnings.append(f"only {len(words)} words; kinetic style wants dense word pops")
    sc = p.get("scenes", {})
    for key in ("ribbonLine", "climaxLine"):
        if key in sc and not (0 <= sc[key] < len(lines)): errors.append(f"scenes.{key} out of range")
    if "pillWord" in sc:
        pw = sc["pillWord"]
        if not (0 <= pw.get("line", -1) < len(lines)): errors.append("scenes.pillWord.line out of range")
        elif pw.get("word") not in [w["t"] for w in lines[pw["line"]]["words"]]:
            errors.append(f"pillWord '{pw.get('word')}' not in line {pw['line']}")
    for li in sc.get("darkLines", []):
        if not (0 <= li < len(lines)): errors.append(f"darkLines index {li} out of range")
    audio = os.path.join(proj_dir, p.get("audio", ""))
    if not os.path.exists(audio): errors.append(f"audio missing: {p.get('audio')}")
    lyrics_txt = os.path.join(proj_dir, "assets/window_lyrics.txt")
    if os.path.exists(lyrics_txt):
        expect = " ".join(open(lyrics_txt).read().split()).lower()
        got = " ".join(w["t"] for _, w in words).lower()
        if expect != got: errors.append("words do not match assets/window_lyrics.txt verbatim")
    for w_ in warnings: print("WARN:", w_)
    for e in errors: print("ERROR:", e)
    print(f"lint: {len(errors)} errors, {len(warnings)} warnings, {len(lines)} lines, {len(words)} words, palette={pal if isinstance(pal,str) else 'custom'}")
    sys.exit(1 if errors else 0)

if __name__ == "__main__":
    main()
