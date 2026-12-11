# Production lessons

- **ES modules are CORS-blocked on file://** in Chromium. The renderer
  serves the skill folder over a tiny local http server on 127.0.0.1
  and loads `scripts/scene.html` from there; vendor imports resolve
  via import map. No CDN at render time (three.module.js +
  opentype.module.js vendored in `vendor/`).
- **Font-unit scaling trap:** glyph outlines are built at font size
  100, so geometry is ~100× world scale. Extrude depth must be given
  in font units (worldDepth×100), then `geo.scale(0.01,0.01,0.01)`.
  Forgetting this puts the camera inside the letters (solid-color
  frames).
- **Holes in glyphs** (a, o, e…): split path contours, a contour
  whose first point lies inside a larger contour becomes a hole
  (`THREE.Path` from its points). Works for Anton/Pacifico/Playfair/
  Lilita/Archivo Black incl. variable-font Playfair (default instance).
- **Software WebGL speed:** ~1.8 fps at 720x1280 (SwiftShader, 1.5
  shared CPU) ⇒ ~11 min per 40s video. Levers if needed: 540x960,
  lower curveSegments/bevelSegments, fewer props, antialias off
  (hurts edges). Benchmark 3s with `--limit-seconds 3 --frames-only`
  before committing. Run full renders detached with a log file.
- **Frame capture:** deterministic stepping — `renderFrame(t)` with
  t = frame/fps, composite WebGL + 2D HUD overlay into one canvas,
  `toDataURL('image/jpeg', 0.92)`. preserveDrawingBuffer must be on.
- **Word slots:** a word holds until the next word starts (cap
  end+1.1s; long gaps shrink out after end+0.85s and the camera
  drifts over the room). Upcoming words are never shown early.
- **Contrast guard:** rotating letter colors must be adjusted per
  light/dark room or white-on-blush / black-on-burgundy words vanish.
- **Audio envelope:** RMS per frame parsed from the 16-bit PCM wav in
  Node; drives EQ bars. Beat pulse from project BPM.
- Fonts are bundled in the skill's `fonts/` (Anton, Archivo Black,
  Pacifico, Playfair Display Italic, Lilita One — Google Fonts, OFL;
  renderer falls back to `~/workspace/tools/fonts/`).
  Renderer passes them base64 into the page; opentype.js parses them.
