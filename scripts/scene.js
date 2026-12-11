// Kinetic typography 3D scene. Deterministic: renderFrame(t) depends only on t.
// Driven headless by render_kinetic.mjs (Playwright + Chromium, software WebGL).
import * as THREE from 'three';
import { parse as parseFont } from 'opentype';

// ---------- palettes (config parameter; project.palette = preset name or object) ----------
export const PALETTES = {
  // Reference pink (user-approved default): pale blush, hot pink, burgundy, black, white
  pink: {
    bgLight: '#f7c8d8', bgDark: '#2a0a14', gridLight: '#e58bb0', gridDark: '#7a2440',
    accent: '#ff2e88', accent2: '#ff7ab0', deep: '#5e0f26', ink: '#160409', paper: '#ffffff',
    letters: ['#160409', '#5e0f26', '#ff2e88', '#ffffff'],
  },
  neon: {
    bgLight: '#d9f6ff', bgDark: '#07031f', gridLight: '#7fd4ea', gridDark: '#2a2a72',
    accent: '#00e5ff', accent2: '#ff2ea6', deep: '#3b0f6e', ink: '#0a0620', paper: '#ffffff',
    letters: ['#0a0620', '#3b0f6e', '#ff2ea6', '#ffffff'],
  },
  redblue: {
    bgLight: '#dbe7ff', bgDark: '#0a1030', gridLight: '#93aede', gridDark: '#2c3f7d',
    accent: '#ff3131', accent2: '#2e7bff', deep: '#12275e', ink: '#0a0f24', paper: '#ffffff',
    letters: ['#0a0f24', '#12275e', '#ff3131', '#ffffff'],
  },
  blackgold: {
    bgLight: '#f3e5c3', bgDark: '#0d0a04', gridLight: '#d9bd7f', gridDark: '#5c4a1e',
    accent: '#ffb400', accent2: '#ffd76a', deep: '#4a3405', ink: '#140e02', paper: '#fffaf0',
    letters: ['#140e02', '#4a3405', '#ffb400', '#fffaf0'],
  },
  mintcream: {
    bgLight: '#e6f7ec', bgDark: '#06231a', gridLight: '#9fd8b4', gridDark: '#1e5c44',
    accent: '#00c853', accent2: '#ff8a3d', deep: '#0b4a34', ink: '#04150e', paper: '#ffffff',
    letters: ['#04150e', '#0b4a34', '#00c853', '#ffffff'],
  },
};

const CONNECTORS = new Set(['na','ni','wo','de','mo','kara','yo','ga','hi','no','to','wa','e','ya','ne','ka','mo','ba','te']);
const clamp = (v,a,b)=>Math.max(a,Math.min(b,v));
const lerp = (a,b,k)=>a+(b-a)*k;
const easeOutBack = k => { const c=1.70158; k=clamp(k,0,1); return 1+(c+1)*Math.pow(k-1,3)+c*Math.pow(k-1,2); };
const easeOutCubic = k => 1-Math.pow(1-clamp(k,0,1),3);
const easeInOut = k => { k=clamp(k,0,1); return k<.5?2*k*k:1-Math.pow(-2*k+2,2)/2; };
function rng(seed){ let s=seed>>>0; return ()=>{ s=(s*1664525+1013904223)>>>0; return s/4294967296; }; }

let P, PAL, renderer, scene, camera, overlay, octx, W, H;
let fonts = {};            // style -> opentype font
let words = [];            // flat word list with line idx, style, colors, slot end
let roomMats = {}, rings = [], props = [], eqBars = [], eqGroup;
let wordCache = new Map(); // key -> THREE.Group (extruded word)
let ribbonGroup = null, ribbonWords = [];
let pillGroup = null, pills = [];
let stackGroup = null;
let burstGroup = null, burstItems = [];
let titleGroup = null;
let envelope = [];         // per-frame RMS 0..1 (from renderer)
let darkRanges = [];       // [start,end] dark-room ranges
let flipPoints = [];       // times where light/dark flips

function col(hex){ return new THREE.Color(hex); }
function mixHex(a,b,k){ return col(a).lerp(col(b),k); }

// ---------- text geometry from font glyph outlines (true extrusion) ----------
function contourArea(pts){ let a=0; for(let i=0;i<pts.length;i++){ const p=pts[i],q=pts[(i+1)%pts.length]; a+=p.x*q.y-q.x*p.y; } return a/2; }
function pointInPoly(p, poly){ let inside=false; for(let i=0,j=poly.length-1;i<poly.length;j=i++){ const a=poly[i],b=poly[j];
  if(((a.y>p.y)!==(b.y>p.y)) && (p.x < (b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x)) inside=!inside; } return inside; }

function textShapes(font, text, size){
  const path = font.getPath(text, 0, 0, size);
  const contours = []; let cur = null;
  for(const c of path.commands){
    if(c.type==='M'){ cur={cmds:[c], pts:[{x:c.x,y:-c.y}]}; contours.push(cur); }
    else if(!cur){ continue; }
    else { cur.cmds.push(c); if(c.x!==undefined) cur.pts.push({x:c.x,y:-c.y}); }
  }
  const shapes = [];
  for(const ct of contours){
    if(ct.pts.length<3) continue;
    ct.area = contourArea(ct.pts);
    const sh = new THREE.Shape();
    for(const c of ct.cmds){
      if(c.type==='M') sh.moveTo(c.x,-c.y);
      else if(c.type==='L') sh.lineTo(c.x,-c.y);
      else if(c.type==='C') sh.bezierCurveTo(c.x1,-c.y1,c.x2,-c.y2,c.x,-c.y);
      else if(c.type==='Q') sh.quadraticCurveTo(c.x1,-c.y1,c.x,-c.y);
      else if(c.type==='Z') sh.closePath();
    }
    ct.shape = sh;
  }
  const solid = contours.filter(c=>c.shape && Math.abs(c.area)>0.5);
  for(const ct of solid){
    // hole if its first point lies inside another contour with larger |area|
    const parent = solid.find(o=>o!==ct && Math.abs(o.area)>Math.abs(ct.area) && pointInPoly(ct.pts[0], o.pts));
    if(parent){ (parent.shape.holes = parent.shape.holes||[]).push(new THREE.Path(ct.shape.getPoints(24))); }
    else shapes.push(ct.shape);
  }
  return shapes;
}

function makeWord(text, style, faceHex, sideHex, depth=0.55){
  const key = [text,style,faceHex,sideHex,depth].join('|');
  if(wordCache.has(key)) return wordCache.get(key);
  const font = fonts[style] || fonts.condensed;
  const shapes = textShapes(font, text, 100);
  const geo = new THREE.ExtrudeGeometry(shapes, {
    depth: depth*100, bevelEnabled:true, bevelThickness:2.4, bevelSize:1.7, bevelSegments:1, curveSegments:5,
  });
  geo.computeBoundingBox();
  const bb = geo.boundingBox, w = bb.max.x-bb.min.x, h = bb.max.y-bb.min.y;
  geo.translate(-(bb.min.x+bb.max.x)/2, -(bb.min.y+bb.max.y)/2, -depth*50);
  geo.scale(0.01,0.01,0.01); // font units (size 100) -> world units
  const face = new THREE.MeshStandardMaterial({ color: faceHex, roughness:0.32, metalness:0.05 });
  const side = new THREE.MeshStandardMaterial({ color: sideHex, roughness:0.42, metalness:0.05 });
  const mesh = new THREE.Mesh(geo, [face, side]);
  const g = new THREE.Group(); g.add(mesh);
  g.userData.w = w/100; g.userData.h = h/100; // in "em" units at size 100
  wordCache.set(key, g);
  return g;
}
function fitWord(g, targetW, maxH=Infinity){ const s = Math.min(targetW / g.userData.w, maxH / g.userData.h); g.scale.setScalar(s); return s; }

// ---------- room ----------
function gridTexture(bg, line){
  const c = document.createElement('canvas'); c.width=c.height=256;
  const x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0,0,256,256);
  x.strokeStyle = line; x.lineWidth = 3;
  x.beginPath(); x.moveTo(0,1.5); x.lineTo(256,1.5); x.moveTo(1.5,0); x.lineTo(1.5,256); x.stroke();
  const t = new THREE.CanvasTexture(c);
  t.wrapS=t.wrapT=THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function buildRoom(){
  // curved cyclorama backdrop: interior of a big cylinder segment
  const tex = gridTexture('#ffffff','#cccccc'); tex.repeat.set(26,14);
  roomMats.wall = new THREE.MeshStandardMaterial({ map:tex, roughness:0.95, metalness:0, side:THREE.BackSide });
  const cyl = new THREE.Mesh(new THREE.CylinderGeometry(17,17,34,48,1,true, Math.PI*0.72, Math.PI*0.56), roomMats.wall);
  cyl.position.set(0,2,10.5); scene.add(cyl);
  // floor
  const ftex = gridTexture('#ffffff','#cccccc'); ftex.repeat.set(22,22);
  roomMats.floor = new THREE.MeshStandardMaterial({ map:ftex, roughness:0.9, metalness:0 });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(17,40), roomMats.floor);
  floor.rotation.x = -Math.PI/2; floor.position.y = -5.4; scene.add(floor);
  // portal rings
  const ringCols = [PAL.accent, PAL.deep, PAL.paper, PAL.accent2];
  [3.1,3.65,4.25,4.9].forEach((r,i)=>{
    const m = new THREE.Mesh(new THREE.TorusGeometry(r, 0.075-0.012*i, 10, 72),
      new THREE.MeshStandardMaterial({ color:ringCols[i], roughness:0.3, metalness:0.15, emissive:ringCols[i], emissiveIntensity:0.25 }));
    m.position.set(0,0.4,-3.6-0.35*i); scene.add(m); rings.push(m);
  });
  // floating props
  const R = rng(1234);
  const propCols = [PAL.accent, PAL.accent2, PAL.deep, PAL.paper, PAL.ink];
  const starShape = new THREE.Shape();
  for(let i=0;i<10;i++){ const a=i/10*Math.PI*2-Math.PI/2, r=i%2?0.42:1;
    const px=Math.cos(a)*r, py=Math.sin(a)*r; i?starShape.lineTo(px,py):starShape.moveTo(px,py); }
  starShape.closePath();
  const geos = [
    new THREE.SphereGeometry(0.42,18,13),
    new THREE.BoxGeometry(0.62,0.62,0.62),
    new THREE.TorusGeometry(0.42,0.16,12,28),
    new THREE.ExtrudeGeometry(starShape,{depth:0.28,bevelEnabled:true,bevelThickness:0.06,bevelSize:0.05,bevelSegments:1}),
    new THREE.CapsuleGeometry(0.24,0.55,6,14),
    new THREE.ConeGeometry(0.4,0.85,20),
    new THREE.SphereGeometry(0.16,16,12),
  ];
  for(let i=0;i<30;i++){
    const gi = i%geos.length;
    const mat = new THREE.MeshStandardMaterial({ color:propCols[i%propCols.length], roughness:0.28, metalness:0.08 });
    const m = new THREE.Mesh(geos[gi], mat);
    let x,y; do { x=(R()*2-1)*5.6; y=(R()*2-1)*6.4+0.4; } while(Math.abs(x)<2.5 && Math.abs(y)<2.1);
    m.position.set(x,y,-2.6-R()*4.6);
    m.rotation.set(R()*3,R()*3,R()*3);
    const s = 0.42+R()*0.75; m.scale.setScalar(s);
    m.userData = { bx:x, by:y, ph:R()*6.28, rs:(R()-0.5)*0.9, bob:0.14+R()*0.3 };
    scene.add(m); props.push(m);
  }
  // sticky note with heart scribble
  const sc = document.createElement('canvas'); sc.width=sc.height=256;
  const sx = sc.getContext('2d');
  sx.fillStyle = PAL.paper; sx.fillRect(0,0,256,256);
  sx.strokeStyle = PAL.accent; sx.lineWidth=13; sx.lineCap='round';
  sx.beginPath();
  sx.moveTo(128,205); sx.bezierCurveTo(40,140,52,55,105,58); sx.bezierCurveTo(122,60,128,74,128,86);
  sx.bezierCurveTo(128,74,134,60,151,58); sx.bezierCurveTo(204,55,216,140,128,205); sx.stroke();
  const stex = new THREE.CanvasTexture(sc); stex.colorSpace = THREE.SRGBColorSpace;
  const note = new THREE.Mesh(new THREE.PlaneGeometry(1.5,1.5),
    new THREE.MeshStandardMaterial({ map:stex, roughness:0.85, side:THREE.DoubleSide }));
  note.position.set(-3.9,3.4,-2.6); note.rotation.z = -0.14;
  note.userData = { bx:-3.9, by:3.4, ph:1.3, rs:0.12, bob:0.18 };
  scene.add(note); props.push(note);
  // EQ bars around portal (dark scene)
  eqGroup = new THREE.Group(); scene.add(eqGroup);
  for(let i=0;i<28;i++){
    const a = (i/27-0.5)*Math.PI*1.15 - Math.PI/2;
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.17,1,0.17),
      new THREE.MeshStandardMaterial({ color:PAL.accent, emissive:PAL.accent, emissiveIntensity:0.85, roughness:0.4 }));
    bar.position.set(Math.cos(a)*4.55, 0.4+Math.sin(a)*4.55, -3.2);
    bar.rotation.z = a+Math.PI/2;
    bar.userData.ph = i*0.7;
    eqGroup.add(bar); eqBars.push(bar);
  }
  eqGroup.visible = false;
}

// ---------- word plan ----------
function planWords(){
  words = [];
  P.lines.forEach((ln,li)=> ln.words.forEach((w,wi)=> words.push({ ...w, line:li, wi })));
  words.forEach((w,i)=>{
    const next = words[i+1];
    w.slotEnd = next ? Math.min(next.start, w.end+1.1) : w.end+0.6;
    if(next && next.start - w.end > 1.1) w.slotEnd = w.end + 0.85;
    const t = w.t.toLowerCase();
    if(CONNECTORS.has(t)) w.style='script';
    else if(t.length>=8) w.style='condensed';
    else w.style = ['condensed','bubble','serif','black','condensed','bubble'][i%6];
    w.display = (w.style==='condensed'||w.style==='black') ? w.t.toUpperCase() : w.t;
    w.ci = i % PAL.letters.length;
  });
  // dark ranges from scene config (line indices) + a few accent flips
  const darkLines = new Set([...(P.scenes?.darkLines||[]), 3, 7, 11]);
  darkRanges = [];
  P.lines.forEach((ln,li)=>{ if(darkLines.has(li)) darkRanges.push([ln.start, ln.end]); });
  flipPoints = [...new Set(darkRanges.flat())].sort((a,b)=>a-b);
}
function darkAmount(t){
  // 0 light, 1 dark, 0.16s transitions at range edges
  let d = 0;
  for(const [a,b] of darkRanges){
    if(t>=a-0.08 && t<=b+0.08) d = Math.max(d, Math.min(easeInOut((t-(a-0.08))/0.16), easeInOut(((b+0.08)-t)/0.16)));
  }
  return clamp(d,0,1);
}
function wordColors(w, dark){
  let face = PAL.letters[w.ci];
  // keep contrast: no white face on light room, no black face on dark room
  const isPaper = face.toLowerCase()===PAL.paper.toLowerCase();
  const isInk = face.toLowerCase()===PAL.ink.toLowerCase();
  if(isPaper && dark<0.5) face = PAL.accent;
  if(isInk && dark>=0.5) face = PAL.paper;
  let side = (face.toLowerCase()===PAL.accent.toLowerCase()) ? PAL.deep : PAL.accent;
  if(face.toLowerCase()===PAL.deep.toLowerCase()) side = PAL.accent2;
  return [face, side];
}

// ---------- special scenes ----------
function buildRibbon(){
  const li = P.scenes.ribbonLine;
  const line = P.lines[li];
  ribbonGroup = new THREE.Group(); ribbonGroup.visible=false; scene.add(ribbonGroup);
  ribbonWords = line.words.map((w,i)=>{
    const [face,side] = [PAL.deep, PAL.accent2];
    const g = makeWord(w.t, w.t.length>=7?'condensed':'bubble', face, side, 0.4);
    fitWord(g, 2.05, 0.95);
    const holder = new THREE.Group(); holder.add(g);
    ribbonGroup.add(holder);
    return { ...w, holder, g, idx:i };
  });
  // ring behind ribbon
  const ring = new THREE.Mesh(new THREE.TorusGeometry(4.7,0.06,10,90),
    new THREE.MeshStandardMaterial({ color:PAL.accent, emissive:PAL.accent, emissiveIntensity:0.5, roughness:0.35 }));
  ring.position.z = -0.7; ribbonGroup.add(ring);
  ribbonGroup.position.set(0,0.35,-1.2);
}
function buildPills(){
  const { line, word } = P.scenes.pillWord;
  pillGroup = new THREE.Group(); pillGroup.visible=false; scene.add(pillGroup);
  const R = rng(777);
  const cols = [PAL.ink, PAL.paper, PAL.accent, PAL.deep];
  for(let i=0;i<16;i++){
    const holder = new THREE.Group();
    const cap = new THREE.Mesh(new THREE.CapsuleGeometry(0.34,1.15,6,16),
      new THREE.MeshStandardMaterial({ color:cols[i%4], roughness:0.3, metalness:0.05 }));
    cap.rotation.z = Math.PI/2; cap.scale.z = 0.45;
    holder.add(cap);
    const face = (i%4===1||i%4===2) ? PAL.ink : PAL.paper;
    const g = makeWord(word, 'bubble', face, PAL.deep, 0.22);
    fitWord(g, 1.35); g.position.z = 0.22; holder.add(g);
    holder.userData = { x:(R()*2-1)*4.6, y:(R()*2-1)*5.6+0.4, z0:-6+R()*5, sp:2.2+R()*2.6,
      rz:(R()-0.5)*0.9, ry:(R()-0.5)*1.1, s:0.5+R()*0.95, ph:R()*6.28 };
    pillGroup.add(holder); pills.push(holder);
  }
}
function buildStack(){
  const li = P.scenes.climaxLine;
  const line = P.lines[li];
  stackGroup = new THREE.Group(); stackGroup.visible=false; scene.add(stackGroup);
  const styles = ['script','condensed','bubble'];
  const ys = [2.35, 0.35, -1.95];
  line.words.slice(0,3).forEach((w,i)=>{
    const style = styles[i%3];
    const disp = style==='condensed' ? w.t.toUpperCase() : w.t;
    const face = [PAL.deep, PAL.ink, PAL.accent][i%3];
    const g = makeWord(disp, style, face, i===2?PAL.deep:PAL.accent, 0.6);
    g.userData.base = fitWord(g, [3.2,5.4,4.6][i], [1.6,2.2,2.0][i]);
    g.position.y = ys[i]; g.userData.start = w.start; g.userData.baseY = ys[i];
    stackGroup.add(g);
  });
}
function buildBurst(){
  burstGroup = new THREE.Group(); burstGroup.visible=false; scene.add(burstGroup);
  const R = rng(4242);
  const cols = [PAL.accent, PAL.accent2, PAL.deep, PAL.paper, PAL.ink];
  const starShape = new THREE.Shape();
  for(let i=0;i<10;i++){ const a=i/10*Math.PI*2-Math.PI/2, r=i%2?0.42:1;
    const px=Math.cos(a)*r, py=Math.sin(a)*r; i?starShape.lineTo(px,py):starShape.moveTo(px,py); }
  starShape.closePath();
  const geos = [ new THREE.SphereGeometry(0.4,20,14), new THREE.BoxGeometry(0.6,0.6,0.6),
    new THREE.TorusGeometry(0.42,0.16,10,24),
    new THREE.ExtrudeGeometry(starShape,{depth:0.26,bevelEnabled:false}),
    new THREE.CapsuleGeometry(0.22,0.5,5,12), new THREE.ConeGeometry(0.38,0.8,16) ];
  for(let i=0;i<42;i++){
    const m = new THREE.Mesh(geos[i%geos.length],
      new THREE.MeshStandardMaterial({ color:cols[i%cols.length], roughness:0.3, metalness:0.06 }));
    const a = R()*Math.PI*2, sp = 2.4+R()*4.6;
    m.userData = { vx:Math.cos(a)*sp, vy:Math.sin(a)*sp*0.95+2.2, vz:(R()-0.3)*3,
      rx:(R()-0.5)*5, ry:(R()-0.5)*5, s:0.55+R()*1.25 };
    burstGroup.add(m); burstItems.push(m);
  }
  // end title
  titleGroup = new THREE.Group(); titleGroup.visible=false; scene.add(titleGroup);
  const t1 = makeWord(P.title, 'script', PAL.deep, PAL.accent2, 0.4); fitWord(t1, 4.9); t1.position.y=0.95;
  const t2 = makeWord(P.artist, 'condensed', PAL.ink, PAL.accent, 0.45); fitWord(t2, 3.6); t2.position.y=-0.75;
  titleGroup.add(t1,t2); titleGroup.position.z = 0.5;
}

// ---------- camera shots ----------
function shotFor(idx, k){ // k: 0..1 progress within word slot
  const e = easeOutCubic(k);
  switch(idx % 6){
    case 0: return { pos:[0, 0.35, lerp(15.5,12.2,e)], look:[0,0.2,0] };                    // front push-in
    case 1: return { pos:[lerp(-6.4,-3.4,e), 0.9, 11.6], look:[0,0.2,0] };                 // orbit left
    case 2: return { pos:[lerp(6.4,3.4,e), -0.4, 11.6], look:[0,0.2,0] };                  // orbit right
    case 3: return { pos:[lerp(1.6,-1.2,e), -0.7, lerp(10.6,8.8,e)], look:[0,0.1,0] };     // close crop sweep
    case 4: return { pos:[0, lerp(-3.6,-1.6,e), 12.6], look:[0,0.55,0] };                  // low angle rise
    default: return { pos:[lerp(-2.6,2.6,e), lerp(3.4,2.0,e), 12.4], look:[0,0,0] };       // high sweep
  }
}

// ---------- overlay (HUD) ----------
function drawOverlay(t, info){
  const x = octx; x.clearRect(0,0,W,H);
  const dark = info.dark;
  const ink = dark>0.5 ? PAL.paper : PAL.deep;
  x.strokeStyle = ink; x.globalAlpha = 0.75; x.lineWidth = Math.max(3, W*0.006);
  const m = W*0.045, L = W*0.075;
  for(const [cx,cy,dx,dy] of [[m,m,1,1],[W-m,m,-1,1],[m,H-m,1,-1],[W-m,H-m,-1,-1]]){
    x.beginPath(); x.moveTo(cx+dx*L,cy); x.lineTo(cx,cy); x.lineTo(cx,cy+dy*L); x.stroke();
  }
  x.globalAlpha = 1;
  // ruler counter right side
  x.fillStyle = ink; x.font = `600 ${Math.round(W*0.03)}px monospace`; x.textAlign='right';
  const counter = (10.4 + (t/P.duration)*4.8).toFixed(1);
  x.fillText('+'+counter+'M', W-m-4, H*0.30);
  x.globalAlpha=0.55;
  for(let i=0;i<9;i++){ const y=H*0.33+i*H*0.035; x.fillRect(W-m-(i%3?14:26), y, i%3?14:26, 3); }
  x.globalAlpha=1;
  if(info.hud){
    x.textAlign='center'; x.fillStyle = PAL.accent;
    x.font = `700 ${Math.round(W*0.042)}px monospace`;
    x.fillText((P.bpm||120).toFixed(2)+' BPM', W/2, H*0.865);
  }
  if(info.scribble){
    // hand-drawn underline under the giant word
    x.strokeStyle = PAL.accent; x.lineWidth = Math.max(5,W*0.011); x.lineCap='round';
    const y = H*0.635, x0=W*0.16, x1=W*0.84;
    x.beginPath(); x.moveTo(x0,y);
    for(let i=1;i<=24;i++){ const px=lerp(x0,x1,i/24); x.lineTo(px, y+Math.sin(i*1.7+t*2)*H*0.004); }
    x.stroke();
  }
}

// ---------- main ----------
export function init(project, fontData, env, width, height){
  P = project; W = width; H = height; envelope = env || [];
  PAL = typeof P.palette==='string' ? (PALETTES[P.palette]||PALETTES.pink) : { ...PALETTES.pink, ...P.palette };
  for(const [style,b64] of Object.entries(fontData)){
    const bin = atob(b64); const buf = new ArrayBuffer(bin.length); const u8 = new Uint8Array(buf);
    for(let i=0;i<bin.length;i++) u8[i]=bin.charCodeAt(i);
    fonts[style] = parseFont(buf);
  }
  const gl = document.getElementById('gl');
  renderer = new THREE.WebGLRenderer({ canvas:gl, antialias:true, preserveDrawingBuffer:true });
  renderer.setPixelRatio(1); renderer.setSize(W,H,false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.12;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(42, W/H, 0.1, 80);
  overlay = document.getElementById('ov'); overlay.width=W; overlay.height=H;
  octx = overlay.getContext('2d');
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a5a6a, 1.05));
  const key = new THREE.DirectionalLight(0xffffff, 2.4); key.position.set(6,9,10); scene.add(key);
  const rim = new THREE.PointLight(col(PAL.accent), 60, 40); rim.position.set(-8,3,4); scene.add(rim);
  const rim2 = new THREE.PointLight(col(PAL.accent2), 40, 40); rim2.position.set(8,-3,5); scene.add(rim2);
  planWords(); buildRoom(); buildRibbon(); buildPills(); buildStack(); buildBurst();
  return { words: words.length, palette: PAL };
}

let currentWordGroup = null, currentWordIdx = -1;
export function renderFrame(t){
  const dark = darkAmount(t);
  const beat = (t*(P.bpm||120)/60)%1;
  const pulse = Math.pow(1-beat, 2.2);
  const env = envelope.length ? envelope[clamp(Math.floor(t*(P.fps||30)),0,envelope.length-1)] : 0.5;
  // room colors
  const bg = mixHex(PAL.bgLight, PAL.bgDark, dark);
  scene.background = bg;
  scene.fog = new THREE.Fog(bg, 20, 46);
  roomMats.wall.color.copy(mixHex(PAL.bgLight, PAL.bgDark, dark));
  roomMats.wall.map.repeat.set(26,14);
  // tint grid via material color multiply: bake light grid in texture, tint toward dark
  roomMats.floor.color.copy(mixHex(PAL.bgLight, PAL.bgDark, dark).multiplyScalar(0.96));
  rings.forEach((r,i)=>{ r.rotation.z = t*(0.05+0.03*i)*(i%2?-1:1);
    const s = 1+pulse*0.02*(1+i*0.4); r.scale.setScalar(s); });
  for(const p of props){
    p.position.y = p.userData.by + Math.sin(t*0.9+p.userData.ph)*p.userData.bob;
    p.rotation.y += 0; p.rotation.set(p.rotation.x, p.userData.ph + t*p.userData.rs, p.rotation.z);
  }
  const S = P.scenes||{};
  const ribbonLine = P.lines[S.ribbonLine], pillLine = P.lines[S.pillWord?.line], climaxLine = P.lines[S.climaxLine];
  const pillWord = pillLine?.words.find(w=>w.t===S.pillWord.word);
  const inRibbon = ribbonLine && t>=ribbonLine.start-0.05 && t<ribbonLine.end+0.35 && !(S.pillWord && S.pillWord.line===S.ribbonLine && t>=pillWord?.start);
  const inPills = pillWord && t>=pillWord.start && t<pillWord.end+0.55;
  const inStack = climaxLine && t>=climaxLine.start && t<climaxLine.end+0.9;
  const burstStart = P.lines[P.lines.length-1].end + 0.55;
  const inBurst = t>=burstStart;
  const inDarkEq = dark>0.55 && !inRibbon && !inStack;

  eqGroup.visible = inDarkEq;
  if(eqGroup.visible){
    eqBars.forEach((b,i)=>{
      const v = clamp(env*1.25*(0.55+0.45*Math.sin(t*7+b.userData.ph)) + pulse*0.35, 0.06, 1.9);
      b.scale.y = 0.25+v*1.5;
    });
  }
  ribbonGroup.visible = !!inRibbon;
  pillGroup.visible = !!inPills;
  stackGroup.visible = !!inStack;
  burstGroup.visible = !!inBurst;
  titleGroup.visible = t>=burstStart+0.9;

  let hud=false, scribble=false;
  // giant word
  const wi = words.findIndex(w=> t>=w.start && t<w.slotEnd);
  const w = wi>=0 ? words[wi] : null;
  const special = inRibbon||inPills||inStack||inBurst;
  if(w && !special){
    if(wi!==currentWordIdx){
      if(currentWordGroup) scene.remove(currentWordGroup);
      const [face,side] = wordColors(w, dark);
      currentWordGroup = makeWord(w.display, w.style, face, side, w.style==='script'?0.4:0.6);
      scene.add(currentWordGroup); currentWordIdx = wi;
      const targetW = w.style==='script' ? clamp(1.5+w.t.length*0.42,2.2,4.4)
        : clamp(6.0 - Math.max(0,w.t.length-5)*0.32, 4.4, 5.75);
      currentWordGroup.userData.targetW = targetW;
      currentWordGroup.userData.tilt = ((wi*37)%11-5)*0.016;
    }
    const age = t - w.start;
    const pop = easeOutBack(age/0.22);
    const hold = clamp((w.slotEnd-t)/0.18, 0, 1);
    const base = Math.min(currentWordGroup.userData.targetW / currentWordGroup.userData.w, 3.4 / currentWordGroup.userData.h);
    currentWordGroup.scale.setScalar(base * Math.max(0.001,pop) * (0.35+0.65*hold) * (1+pulse*0.022));
    currentWordGroup.position.set(0, 0.25+Math.sin(t*1.6+wi)*0.07, 0);
    currentWordGroup.rotation.set(0, Math.sin(t*0.8+wi*2)*0.05, currentWordGroup.userData.tilt*(1-easeOutCubic(age/0.3)));
    currentWordGroup.visible = true;
    scribble = (wi%4===1);
    const k = clamp((t-w.start)/Math.max(0.3,(w.slotEnd-w.start)),0,1);
    const shot = shotFor(wi,k);
    camera.position.set(...shot.pos); camera.lookAt(...shot.look);
  } else if(currentWordGroup){ currentWordGroup.visible=false; currentWordIdx=-1; }

  if(inRibbon){
    const line = ribbonLine;
    const total = line.words.length;
    // active index by time
    let ai = line.words.findIndex(x=> t>=x.start && t<x.end);
    if(ai<0) ai = t<line.start?0:total-1;
    const prog = clamp((t-line.start)/(line.end-line.start),0,1);
    const aw = line.words[ai];
    const focus = ai + clamp((t-aw.start)/Math.max(0.2,aw.end-aw.start),0,1)*0.8;
    ribbonWords.forEach((rw,i)=>{
      const a = (i-focus)*0.52;               // arc angle offset
      const Rr = 4.7;
      rw.holder.position.set(Math.sin(a)*Rr, Math.sin(i*1.3)*0.22, (Math.cos(a)-1)*Rr*0.85);
      rw.holder.rotation.y = a*0.92;
      const active = i===ai;
      const target = active?1.28:0.82;
      rw.holder.scale.setScalar(target*(1+(active?pulse*0.05:0)));
      rw.g.children[0].material[0].color.set(active?PAL.paper:PAL.deep);
      rw.g.children[0].material[1].color.set(active?PAL.accent:PAL.accent2);
    });
    camera.position.set(Math.sin(prog*2.2-1.1)*2.4, 0.7, 12.6);
    camera.lookAt(0,0.3,-1);
    hud = true;
  }
  if(inPills){
    const age = t - pillWord.start;
    for(const p of pills){
      const u = p.userData;
      const z = u.z0 + ((age*u.sp + u.ph) % 9);
      p.position.set(u.x + Math.sin(t*1.4+u.ph)*0.35, u.y + Math.cos(t*1.1+u.ph)*0.3, z-5.2);
      p.rotation.set(Math.sin(t+u.ph)*0.25, u.ry + Math.sin(t*0.9+u.ph)*0.3, u.rz);
      p.scale.setScalar(u.s);
    }
    camera.position.set(Math.sin(t*1.8)*1.6, 0.4, 12.8); camera.lookAt(0,0.3,0);
  }
  if(inStack){
    stackGroup.children.forEach((g,i)=>{
      const age = t - g.userData.start;
      const pop = age<0?0:easeOutBack(age/0.24);
      const base = g.userData.base;
      g.scale.setScalar(Math.max(0.001, base*pop*(1+pulse*0.02)));
      g.visible = age>=0;
    });
    const k = clamp((t-climaxLine.start)/Math.max(0.5,climaxLine.end-climaxLine.start),0,1);
    camera.position.set(lerp(-3.2,2.4,easeInOut(k)), lerp(1.4,0.2,easeInOut(k)), lerp(14.5,12.4,easeInOut(k)));
    camera.lookAt(0,0.15,0);
    hud = true;
  }
  if(inBurst){
    const age = t - burstStart;
    for(const m of burstItems){
      const u = m.userData;
      m.position.set(u.vx*age*0.62, 0.3 + u.vy*age*0.62 - 1.55*age*age, u.vz*age*0.5);
      m.rotation.set(u.rx*age, u.ry*age, 0);
      m.scale.setScalar(u.s*Math.min(1,age*3));
    }
    if(titleGroup.visible){
      const tp = easeOutBack((t-(burstStart+0.9))/0.5);
      titleGroup.scale.setScalar(Math.max(0.001,tp));
      titleGroup.position.y = Math.sin(t*1.3)*0.08;
    }
    camera.position.set(Math.sin(age*0.5)*2.2, 0.6, lerp(13.5,15.5,clamp(age/3,0,1)));
    camera.lookAt(0,0.2,0);
  }
  if(!w && !special){
    // gap: slow drift over room + rings
    camera.position.set(Math.sin(t*0.45)*3.4, 0.8+Math.sin(t*0.3)*0.7, 13.6);
    camera.lookAt(0,0.25,-1);
  }
  renderer.render(scene,camera);
  drawOverlay(t,{dark,hud,scribble});
  // composite
  const out = document.getElementById('out');
  if(out.width!==W){ out.width=W; out.height=H; }
  const ox = out.getContext('2d');
  ox.drawImage(document.getElementById('gl'),0,0);
  ox.drawImage(overlay,0,0);
  return out.toDataURL('image/jpeg',0.92);
}
