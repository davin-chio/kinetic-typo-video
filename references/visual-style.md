# Visual style — kinetic typography 3D

Reference: "Claude Built Kinetic Typography: Every Word on the Beat"
(@ai.withphil, Dua Lipa "Training Season", ~27s Short). Recreate the
mechanics, not the content.

## Composition
- One giant word at a time, centered, 50–100% of frame width; extreme
  close shots may crop letter edges. Short phrases occasionally stack
  2–3 words (climax scene).
- Curved graph-paper grid room (cyclorama cylinder interior + floor),
  concentric portal rings center-back, floating glossy props with
  parallax (spheres, cubes, torus, stars, pills, cones, sticky note
  with heart). No people, no photos.
- Room flips light ⇄ dark on chosen lines; geometry/palette roles stay
  the same, only the light/dark role values swap. Flip ≈0.16s.

## Type
- True extruded geometry from font glyph outlines (opentype.js →
  THREE.Shape with holes → ExtrudeGeometry, bevel). Face material +
  contrasting side material; glossy (roughness ~0.3), key/rim lights.
- Font mix per word: Anton (condensed caps, long/emphasis), Archivo
  Black, Lilita One (bubble), Playfair Display Italic (serif
  connectors), Pacifico (script particles: na/ni/wo/de/kara/…).
- Face colors rotate through `palette.letters`, contrast-adjusted for
  light/dark room (no white face on light, no black face on dark);
  extrusion side = accent/deep contrast.
- Entrance: hard pop, overshoot scale over ~0.22s, slight tilt settle,
  beat pulse ~2%. Exit: shrink in last 0.18s of slot. No fades.

## Camera (hard cut per word, move within the word)
Shot cycle: front push-in → orbit left → orbit right → close-crop
sweep → low-angle rise → high sweep. Cuts land exactly on word starts.

## Special scenes
- Ribbon: line words on a ring arc (radius ~4.7), active word paper/
  accent and larger, neighbours deep; focus glides across the arc as
  the line is sung; perspective foreshortening on the sides.
- Pills: repeated/exclamatory word duplicated into ~16 capsule labels
  flying toward camera at varied depth/rotation/scale, palette colors.
- Climax stack: script small / condensed caps giant / bubble below,
  cumulative pops + monospace BPM HUD.
- Dark EQ: 28 emissive bars around the portal, scale from real audio
  RMS envelope × beat pulse.
- Ending: shapes explode with gravity; title (script) + artist
  (condensed) 3D text pops in.
- HUD: corner brackets, ruler counter (+10.4M…), scribble underline
  under every 4th word, BPM label in ribbon/climax scenes.

## Palettes
`pink` (default, user-chosen): blush #f7c8d8 / hot pink #ff2e88 /
burgundy #5e0f26 / ink #160409 / white. Also `neon`, `redblue`,
`blackgold`, `mintcream`, or a custom role object. Mood: pop,
playful, scrapbook/Y2K, high contrast.
