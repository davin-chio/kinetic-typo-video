#!/usr/bin/env node
// Render a kinetic-typography 3D lyric video (Three.js headless via Playwright).
// Usage: node render_kinetic.mjs <projectDir> [--frames-only] [--limit-seconds N]
// Env: PLAYWRIGHT_PATH, PLAYWRIGHT_BROWSERS_PATH, TMPDIR (see SKILL.md)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const skillDir = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const projectDir = path.resolve(process.argv[2] || '.');
const limitSec = (() => { const i = process.argv.indexOf('--limit-seconds'); return i > 0 ? parseFloat(process.argv[i + 1]) : null; })();
const project = JSON.parse(fs.readFileSync(path.join(projectDir, 'project.json'), 'utf8'));
const W = project.width || 720, H = project.height || 1280, FPS = project.fps || 30;
const duration = limitSec || project.duration;
const totalFrames = Math.round(duration * FPS);

const FONT_FILES = {
  condensed: 'Anton-Regular.ttf',      // bold condensed caps
  black: 'ArchivoBlack-Regular.ttf',   // heavy sans
  script: 'Pacifico-Regular.ttf',      // handwriting/script connectors
  serif: 'PlayfairDisplay-Italic.ttf', // italic serif connectors
  bubble: 'LilitaOne-Regular.ttf',     // rounded glossy display
};
// Font resolution: project.fontDir (relative = relative to projectDir)
// > fonts bundled with the skill (fonts/) > ~/workspace/tools/fonts.
const bundledFonts = path.join(skillDir, 'fonts');
const fontDir = project.fontDir
  ? path.resolve(projectDir, project.fontDir)
  : (Object.values(FONT_FILES).every(f => fs.existsSync(path.join(bundledFonts, f)))
      ? bundledFonts
      : path.join(process.env.HOME, 'workspace/tools/fonts'));
const fontData = {};
for (const [style, file] of Object.entries(FONT_FILES)) {
  fontData[style] = fs.readFileSync(path.join(fontDir, file)).toString('base64');
}

// --- audio RMS envelope per frame (16-bit PCM wav) ---
function envelope(wavPath, frames, fps) {
  const buf = fs.readFileSync(wavPath);
  let off = 12, dataOff = -1, dataLen = 0, channels = 2, rate = 48000;
  while (off + 8 <= buf.length) {
    const id = buf.toString('ascii', off, off + 4), size = buf.readUInt32LE(off + 4);
    if (id === 'fmt ') { channels = buf.readUInt16LE(off + 10); rate = buf.readUInt32LE(off + 12); }
    if (id === 'data') { dataOff = off + 8; dataLen = size; break; }
    off += 8 + size + (size % 2);
  }
  const env = new Array(frames).fill(0);
  if (dataOff < 0) return env;
  const spf = Math.floor(rate / fps);
  let peak = 0.0001;
  for (let f = 0; f < frames; f++) {
    let sum = 0, n = 0;
    const start = dataOff + f * spf * channels * 2;
    for (let s = 0; s < spf; s += 8) {
      const p = start + s * channels * 2;
      if (p + 2 > dataOff + dataLen) break;
      const v = buf.readInt16LE(p) / 32768; sum += v * v; n++;
    }
    env[f] = n ? Math.sqrt(sum / n) : 0; peak = Math.max(peak, env[f]);
  }
  return env.map(v => Math.min(1, (v / peak) * 1.6));
}
const audioPath = path.join(projectDir, project.audio);
const env = envelope(audioPath, Math.round(project.duration * FPS), FPS);

// Playwright resolution: $PLAYWRIGHT_PATH > this machine's shared install
// > a normally installed 'playwright' npm package.
let chromium;
try {
  ({ chromium } = await import(process.env.PLAYWRIGHT_PATH ||
    path.join(process.env.HOME, 'workspace/tools/lyric-deps/node_modules/playwright/index.mjs')));
} catch {
  try { ({ chromium } = await import('playwright')); }
  catch {
    console.error('Playwright tidak ditemukan. Pasang dengan: npm i playwright && npx playwright install chromium\n' +
      'atau atur PLAYWRIGHT_PATH ke berkas index.mjs paket playwright kamu.');
    process.exit(1);
  }
}
import http from 'node:http';
// ES modules are CORS-blocked on file:// — serve the skill folder locally.
const server = http.createServer((req, res) => {
  const fp = path.join(skillDir, decodeURIComponent(req.url.split('?')[0]));
  if (!fp.startsWith(skillDir) || !fs.existsSync(fp)) { res.writeHead(404); return res.end(); }
  const type = fp.endsWith('.html') ? 'text/html' : fp.endsWith('.js') ? 'text/javascript' : 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type }); fs.createReadStream(fp).pipe(res);
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--no-sandbox'] });
const page = await browser.newPage({ viewport: { width: W, height: H } });
page.on('pageerror', e => console.error('[pageerror]', e.message));
page.on('console', m => { if (m.type() === 'error') console.error('[console]', m.text()); });
await page.goto(`http://127.0.0.1:${port}/scripts/scene.html`);
await page.waitForFunction(() => window.__ready === true);
const info = await page.evaluate(([p, f, e, w, h]) => window.__init(p, f, e, w, h), [project, fontData, env, W, H]);
console.log('scene init:', JSON.stringify(info.words), 'words');

const framesDir = path.join(projectDir, 'frames');
fs.mkdirSync(framesDir, { recursive: true });
const t0 = Date.now();
for (let f = 0; f < totalFrames; f++) {
  const dataUrl = await page.evaluate(t => window.__renderFrame(t), f / FPS);
  fs.writeFileSync(path.join(framesDir, `f${String(f).padStart(5, '0')}.jpg`),
    Buffer.from(dataUrl.split(',')[1], 'base64'));
  if (f % 150 === 0 || f === totalFrames - 1)
    console.log(`frame ${f + 1}/${totalFrames} (${((Date.now() - t0) / 1000).toFixed(1)}s elapsed)`);
}
await browser.close(); server.close();
const renderSec = (Date.now() - t0) / 1000;
console.log(`rendered ${totalFrames} frames in ${renderSec.toFixed(1)}s (${(totalFrames / renderSec).toFixed(1)} fps)`);

if (process.argv.includes('--frames-only')) process.exit(0);
const outName = project.output || `${project.slug || 'kinetic'}_${W}x${H}_${FPS}fps.mp4`;
const outPath = path.join(projectDir, outName);
execFileSync('ffmpeg', ['-y', '-framerate', String(FPS), '-i', path.join(framesDir, 'f%05d.jpg'),
  '-i', audioPath, '-t', String(duration), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '21',
  '-preset', 'medium', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', outPath],
  { stdio: 'inherit', env: { ...process.env, TMPDIR: process.env.TMPDIR || path.join(process.env.HOME, 'workspace/tmp_big') } });
console.log('wrote', outPath);
