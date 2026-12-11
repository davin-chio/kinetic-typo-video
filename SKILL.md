# Kinetic Typography 3D Lyric Video

Create a vertical **true-3D kinetic typography** lyric video: every sung
word becomes one giant extruded 3D object that pops in exactly on the
beat inside a curved graph-paper grid room. Modeled on the reference
Short the user shared ("Claude Built Kinetic Typography: Every Word on
the Beat", @ai.withphil) — recreate the style/mechanics, never its
exact content. Rendered with Three.js/WebGL headless (Playwright +
Chromium, software rendering) — the user explicitly chose real 3D over
2.5D because flat lyric videos felt unsatisfying (2026-12-11).

## Locked style rules (do not change without the user asking)

- **Real 3D, never flat:** letters are true extruded geometry (glyph
  outlines from the font files, extruded with bevel; face material +
  contrasting side/extrusion material, glossy highlights). Camera
  orbits/zooms/sweeps in 3D space with parallax props.
- **One giant word at a time**, centered, filling ~50–100% of frame
  width (slight edge crop at close shots is in-style). Word pops with a
  hard cut + fast overshoot scale exactly at its sung start time;
  never shown early, no soft fades, no typewriter. Next word replaces
  it via cut/camera move.
- **Mixed fonts per word:** bold condensed caps (Anton) for long/
  emphasis words, heavy sans (Archivo Black), rounded bubble display
  (Lilita One), italic serif (Playfair Display Italic), handwriting
  script (Pacifico) for connector particles (na/ni/wo/de/kara/…).
- **Grid room:** curved cyclorama backdrop + floor with graph-paper
  grid, concentric portal rings center-back, floating 3D props
  (glossy spheres, cubes, torus, stars, pills, cones, sticky note
  with heart scribble). Room flips between light and dark versions of
  the palette on chosen lines — the flip is a visual pulse on the beat.
- **Palette is a config parameter** (`project.palette`): preset name
  or custom object with roles `bgLight, bgDark, gridLight, gridDark,
  accent, accent2, deep, ink, paper, letters[]`. Presets: `pink`
  (reference default, user-chosen 2026-12-11: pale blush, hot pink,
  burgundy, black, white), `neon`, `redblue`, `blackgold`,
  `mintcream`. Letter face colors rotate through `letters`, adjusted
  for contrast against light/dark room; extrusion side is a
  contrasting palette color.
- **Special scenes** (configured per project in `scenes`):
  - `ribbonLine`: that line's words lie along a rotating 3D ring arc;
    active word bright paper/accent, neighbours dim deep; camera
    follows the arc.
  - `pillWord {line, word}`: the word duplicates into ~16 flying 3D
    pill labels at varied depth/rotation/scale.
  - `climaxLine`: last line stacks three font styles cumulatively
    (script / condensed caps / bubble) with a monospace BPM HUD.
  - `darkLines`: dark room + 3D equalizer bars around the portal,
    driven by the real audio RMS envelope + beat pulse.
  - Ending: after the last line, shapes explode/scatter and the
    title/artist appear as 3D script/condensed text.
- HUD decorations: viewfinder corner brackets, ruler counter,
  hand-drawn scribble underline under some words, BPM label.
- Vertical **720x1280 @ 30fps** default (540x960 only if render time
  demands; say so honestly). Lyrics verbatim, original language/order;
  transliteration (romaji) only when the user asks.

## Workflow

1. Pick the iconic ~40s chorus cut. Fetch official lyrics with
   `scripts/fetch_lyrics.py` (LRCLIB) and word-align with
   `scripts/transcribe_lyrics.py` (faster-whisper), same approach as
   chalk_lyric_video — or reuse an existing project's timings for the
   same cut. Save `assets/window_lyrics.txt` (verbatim window lyrics).
2. Write `project.json` (see `templates/project.template.json`):
   title/artist/audio/duration/bpm, `palette`, `scenes` choices
   (ribbon line = a line with 4–7 words; pill word = a repeated or
   exclamatory word; climax = final line; darkLines = 1–3 lines),
   lines with word timings.
3. Lint: `python3 scripts/lint_kinetic.py <projectDir>` — must pass
   **0 errors** (palette validity, timings, verbatim lyrics, scenes).
4. Benchmark first: `node scripts/render_kinetic.mjs <projectDir>
   --frames-only --limit-seconds 3`, check frames visually.
5. Full render (detached, log to file; ~1.8 fps at 720x1280 on this
   GPU-less VM ⇒ ~11 min for 40s):
   `PLAYWRIGHT_BROWSERS_PATH=~/workspace/tools/ms-playwright
   TMPDIR=~/workspace/tmp_big node scripts/render_kinetic.mjs <projectDir>`
6. Verify with ffprobe + frame checks across scenes (word pop,
   ribbon, pills, dark EQ, climax stack, explosion ending). Make a
   thumbnail from a strong frame + posting package (3 title options,
   description, hashtags).

## Environment

- Node v24, FFmpeg 8.1.2. Playwright + Chromium under
  `~/workspace/tools/` (`PLAYWRIGHT_BROWSERS_PATH=~/workspace/tools/ms-playwright`,
  renderer defaults `PLAYWRIGHT_PATH` to
  `~/workspace/tools/lyric-deps/node_modules/playwright/index.mjs`).
- Three.js + opentype.js are **vendored** in `vendor/` (no CDN at
  render time). Fonts are **bundled** in `fonts/` (Anton, Archivo
  Black, Pacifico, Playfair Display Italic, Lilita One; OFL, see
  `fonts/LICENSES.md`) — renderer resolves `project.fontDir` >
  bundled `fonts/` > `~/workspace/tools/fonts/`. Playwright resolves
  `$PLAYWRIGHT_PATH` > `~/workspace/tools/lyric-deps/…` > installed
  `playwright` package, so the skill is shareable as-is.
- Deterministic: scene clock = frame index / fps; same project ⇒ same
  frames. ES modules need http — the renderer serves the skill folder
  on 127.0.0.1 itself.
