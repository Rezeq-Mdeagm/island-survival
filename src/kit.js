// Modelling toolkit: canvas-painted PBR textures, a shared material palette and a
// small builder that merges chamfered primitives into one mesh per material.
import * as THREE from 'three';
import { rng, fbm, noiseTex, clamp } from './core.js';

const col = new THREE.Color();
// ---------- textures ----------
function paint(size, fn, strength = 2) {
  const mk = () => { const c = document.createElement('canvas'); c.width = c.height = size; return c; };
  const c = mk(), h = mk(), x = c.getContext('2d'), y = h.getContext('2d', { willReadFrequently: true });
  x.scale(size / 512, size / 512); y.scale(size / 512, size / 512); y.fillStyle = '#808080'; y.fillRect(0, 0, 512, 512);
  fn(x, y);
  const src = y.getImageData(0, 0, size, size).data, out = new Uint8Array(size * size * 4), g = (a, b) => src[(((b + size) % size) * size + (a + size) % size) * 4] / 255;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const nx = (g(i - 1, j) - g(i + 1, j)) * strength, ny = (g(i, j + 1) - g(i, j - 1)) * strength, l = 1 / Math.hypot(nx, ny, 1), k = ((size - 1 - j) * size + i) * 4;
    out[k] = (nx * l * .5 + .5) * 255; out[k + 1] = (-ny * l * .5 + .5) * 255; out[k + 2] = (l * .5 + .5) * 255; out[k + 3] = 255; }
  const wrap = t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  const map = wrap(new THREE.CanvasTexture(c)); map.colorSpace = THREE.SRGBColorSpace;
  return { map, normalMap: wrap(new THREE.DataTexture(out, size, size)) };
}
const speckle = (x, r, n, a, dark = '0,0,0', light = '255,255,255') => { for (let i = 0; i < n; i++) { x.fillStyle = `rgba(${r() < .5 ? dark : light},${r() * a})`; const s = 1 + r() * 3; x.fillRect(r() * 512, r() * 512, s, s); } };
const TEX = {
  planks: paint(512, (x, h) => { const r = rng(3); for (let i = 0; i < 4; i++) { const l = 60 + r() * 16; x.fillStyle = `hsl(${27 + r() * 6},${34 + r() * 8}%,${l * .62}%)`; x.fillRect(i * 128, 0, 128, 512);
      h.fillStyle = '#a0a0a0'; h.fillRect(i * 128, 0, 128, 512);
      for (let k = 0; k < 60; k++) { const px = i * 128 + 6 + r() * 116, w = r() * 5; x.strokeStyle = `rgba(${r() < .6 ? '45,24,8' : '255,220,170'},${.08 + r() * .2})`; x.lineWidth = .6 + r() * 1.8; x.beginPath(); x.moveTo(px, 0); x.bezierCurveTo(px + w, 170, px - w, 340, px, 512); x.stroke();
        h.strokeStyle = `rgba(0,0,0,${r() * .3})`; h.lineWidth = 1.5; h.beginPath(); h.moveTo(px, 0); h.bezierCurveTo(px + w, 170, px - w, 340, px, 512); h.stroke(); }
      if (r() < .8) { const kx = i * 128 + 35 + r() * 58, ky = r() * 460 + 26; for (let q = 5; q > 0; q--) { x.strokeStyle = 'rgba(50,25,8,.45)'; x.beginPath(); x.ellipse(kx, ky, q * 2.6, q * 4.4, 0, 0, 7); x.stroke(); } }
      x.fillStyle = 'rgba(20,10,3,.85)'; x.fillRect(i * 128 - 3, 0, 6, 512); h.fillStyle = '#000'; h.fillRect(i * 128 - 4, 0, 8, 512); if (!i) { x.fillRect(509, 0, 3, 512); h.fillRect(508, 0, 4, 512); }
      for (const ny of [28, 484]) for (const nx of [24, 104]) { x.fillStyle = '#2b2622'; x.beginPath(); x.arc(i * 128 + nx, ny, 5, 0, 7); x.fill(); h.fillStyle = '#fff'; h.beginPath(); h.arc(i * 128 + nx, ny, 5, 0, 7); h.fill(); } } }),
  stone: paint(512, (x, h) => { const r = rng(8); x.fillStyle = '#5e594f'; x.fillRect(0, 0, 512, 512); h.fillStyle = '#202020'; h.fillRect(0, 0, 512, 512);
      for (let row = 0; row < 6; row++) { const rh = 512 / 6; let px = -r() * 60, first = px; while (px < 512) { const w = 70 + r() * 80, l = 50 + r() * 17, y = row * rh; const box = (c, ox) => { c.beginPath(); c.roundRect(px + ox + 4, y + 4, w - 8, rh - 8, 13); c.fill(); };
          x.fillStyle = `hsl(${32 + r() * 18},${6 + r() * 7}%,${l}%)`; box(x, 0); const g = 130 + r() * 110 | 0; h.fillStyle = `rgb(${g},${g},${g})`; box(h, 0);
          for (let k = 0; k < 12; k++) { x.fillStyle = `rgba(${r() < .5 ? '30,28,24' : '255,250,235'},${r() * .16})`; x.beginPath(); x.ellipse(px + 12 + r() * (w - 24), y + 12 + r() * (rh - 24), 3 + r() * 14, 2 + r() * 8, r() * 3, 0, 7); x.fill(); }
          px += w; } } speckle(x, r, 4000, .13); speckle(h, r, 3000, .3); }, 2.6),
  sheet: paint(512, (x, h) => { const r = rng(4); for (let i = 0; i < 512; i++) { const w = Math.sin(i / 512 * Math.PI * 2 * 10) * .5 + .5; const c = 108 + w * 62; x.fillStyle = `rgb(${c * .93 | 0},${c | 0},${c * 1.04 | 0})`; x.fillRect(i, 0, 1, 512); const g = w * 255 | 0; h.fillStyle = `rgb(${g},${g},${g})`; h.fillRect(i, 0, 1, 512); }
      for (let k = 0; k < 46; k++) { const px = r() * 512, py = r() * 512, s = 10 + r() * 55; const gr = x.createRadialGradient(px, py, 0, px, py, s); gr.addColorStop(0, `rgba(${140 + r() * 40 | 0},${64 + r() * 26 | 0},24,${.3 + r() * .5})`); gr.addColorStop(1, 'rgba(120,60,24,0)'); x.fillStyle = gr; x.fillRect(px - s, py - s, s * 2, s * 2.5); }
      for (const y of [6, 256, 500]) for (let i = 0; i < 10; i++) { x.fillStyle = '#33383c'; x.beginPath(); x.arc(i * 51.2 + 14, y, 4, 0, 7); x.fill(); } speckle(x, r, 2500, .14); }, 3),
  armor: paint(512, (x, h) => { const r = rng(6); x.fillStyle = '#454d55'; x.fillRect(0, 0, 512, 512);
      for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) { const px = i * 256, py = j * 256; const g = x.createLinearGradient(px, py, px + 256, py + 256); g.addColorStop(0, '#6a747e'); g.addColorStop(1, '#434b54'); x.fillStyle = g; x.beginPath(); x.roundRect(px + 7, py + 7, 242, 242, 18); x.fill(); h.fillStyle = '#d0d0d0'; h.beginPath(); h.roundRect(px + 7, py + 7, 242, 242, 18); h.fill();
        for (const [a, b] of [[28, 28], [228, 28], [28, 228], [228, 228], [128, 28], [128, 228], [28, 128], [228, 128]]) { x.fillStyle = '#889199'; x.beginPath(); x.arc(px + a, py + b, 9, 0, 7); x.fill(); h.fillStyle = '#fff'; h.beginPath(); h.arc(px + a, py + b, 9, 0, 7); h.fill(); } }
      for (let k = 0; k < 90; k++) { x.strokeStyle = `rgba(${r() < .5 ? '210,220,230' : '15,18,22'},${r() * .35})`; x.lineWidth = r() * 1.6; const a = r() * 512, b = r() * 512; x.beginPath(); x.moveTo(a, b); x.lineTo(a + r() * 90 - 45, b + r() * 90 - 45); x.stroke(); } speckle(x, r, 3000, .1); }, 2.6),
  concrete: paint(512, (x, h) => { const r = rng(9); x.fillStyle = '#a39f94'; x.fillRect(0, 0, 512, 512); const im = x.getImageData(0, 0, x.canvas.width, x.canvas.height), S = x.canvas.width; for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) { const n = (fbm(i / S * 6, j / S * 6, 5, 6) - .5) * 95, k = (j * S + i) * 4; im.data[k] += n; im.data[k + 1] += n; im.data[k + 2] += n * .9; } x.putImageData(im, 0, 0);
      for (let k = 0; k < 12; k++) { let a = r() * 512, b = r() * 512, t = r() * 7; x.strokeStyle = 'rgba(35,32,28,.75)'; h.strokeStyle = '#000'; x.lineWidth = 1 + r() * 2; h.lineWidth = 3; x.beginPath(); h.beginPath(); x.moveTo(a, b); h.moveTo(a, b); for (let q = 0; q < 9; q++) { t += r() - .5; a += Math.cos(t) * 24; b += Math.sin(t) * 24; x.lineTo(a, b); h.lineTo(a, b); } x.stroke(); h.stroke(); }
      for (let k = 0; k < 16; k++) { const a = r() * 512, w = 6 + r() * 26; const g = x.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, 'rgba(52,58,38,0)'); g.addColorStop(.12 + r() * .2, `rgba(52,58,38,${r() * .5})`); g.addColorStop(1, 'rgba(60,60,40,0)'); x.fillStyle = g; x.fillRect(a, 0, w, 512); } speckle(x, r, 5000, .14); speckle(h, r, 2000, .4); }),
  twig: paint(512, (x, h) => { const r = rng(2); x.fillStyle = '#3d2a15'; x.fillRect(0, 0, 512, 512); h.fillStyle = '#000'; h.fillRect(0, 0, 512, 512);
      const stick = (a, b, c, d, w) => { const l = 42 + r() * 24; for (const [t, hh] of [[1, 90], [.6, 170], [.25, 250]]) { h.strokeStyle = `rgb(${hh},${hh},${hh})`; h.lineWidth = w * t; h.beginPath(); h.moveTo(a, b); h.lineTo(c, d); h.stroke(); x.strokeStyle = `hsl(${31 + r() * 8},${36 + r() * 12}%,${l * (1.12 - t * .42)}%)`; x.lineWidth = w * t; x.beginPath(); x.moveTo(a, b); x.lineTo(c, d); x.stroke(); } };
      for (let i = 0; i < 22; i++) { const y = i * 23.3 + 10; stick(-10, y + r() * 8 - 4, 522, y + r() * 8 - 4, 21); } for (let i = 0; i < 6; i++) { const px = i * 85.3 + 42; stick(px + r() * 8, -10, px + r() * 8, 522, 24); }
      for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) { const px = i * 85.3 + 45, y = j * 128 + 60; for (let q = 0; q < 4; q++) { x.strokeStyle = q % 2 ? '#c7a86c' : '#92763f'; x.lineWidth = 5; x.beginPath(); x.moveTo(px - 17, y - 10 + q * 6); x.lineTo(px + 17, y - 4 + q * 6); x.stroke(); } } }, 2.6),
  bark: paint(256, (x, h) => { const r = rng(12); x.fillStyle = '#d2c0a8'; x.fillRect(0, 0, 512, 512); for (let i = 0; i < 260; i++) { const a = r() * 512, b = r() * 512, w = 5 + r() * 16, l = 40 + r() * 120; x.fillStyle = `rgba(${r() < .55 ? '78,58,40' : '240,224,200'},${.15 + r() * .35})`; x.beginPath(); x.ellipse(a, b, w / 2, l / 2, 0, 0, 7); x.fill(); const g = r() < .5 ? 0 : 255; h.fillStyle = `rgba(${g},${g},${g},.3)`; h.beginPath(); h.ellipse(a, b, w / 2, l / 2, 0, 0, 7); h.fill(); } }, 2.6),
};

// ---------- materials ----------
const std = o => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .85, ...o });
// world-space grime so large flat surfaces never look like flat colour
export function weather(mat, scale = .3, amt = .5, moss = 0) {
  mat.onBeforeCompile = s => { s.uniforms.tNoise = { value: noiseTex };
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D tNoise;').replace('#include <color_fragment>', `#include <color_fragment>
    {vec3 wp=vFogW+cameraPosition;vec3 fn=normalize(cross(dFdx(wp),dFdy(wp)));vec3 w=abs(fn);w=w*w*w;w/=(w.x+w.y+w.z);
     vec4 n=(texture2D(tNoise,wp.zy*${scale.toFixed(3)})*w.x+texture2D(tNoise,wp.xz*${scale.toFixed(3)})*w.y+texture2D(tNoise,wp.xy*${scale.toFixed(3)})*w.z);
     vec4 m=(texture2D(tNoise,wp.zy*${(scale * 3.7).toFixed(3)})*w.x+texture2D(tNoise,wp.xz*${(scale * 3.7).toFixed(3)})*w.y+texture2D(tNoise,wp.xy*${(scale * 3.7).toFixed(3)})*w.z);
     diffuseColor.rgb*=mix(1.,.45+n.r*.75+m.g*.35,${amt.toFixed(2)});
     float crack=smoothstep(.0,.16,m.a);diffuseColor.rgb*=mix(1.,.62+.38*crack,${amt.toFixed(2)});
     ${moss ? `float ms=smoothstep(.35,.75,fn.y*sign(dot(fn,-vFogW))*.7+n.r*.65-.12)*${moss.toFixed(2)};diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.09,.17,.035)*(.6+m.g),ms);` : ''}}`); };
  mat.customProgramCacheKey = () => 'w' + scale + amt + moss; return mat;
}
export const M = {
  std: std({}), flat: std({ flatShading: true }), metal: std({ metalness: .85, roughness: .38 }), rust: weather(std({ metalness: .35, roughness: .68 }), .9, .75),
  rock: weather(std({ flatShading: true, roughness: .92 }), .28, .8, .85), plaster: weather(std({ roughness: .9 }), .35, .55),
  planks: std({ ...TEX.planks, roughness: .8 }), stone: std({ ...TEX.stone, roughness: .92 }), sheet: std({ ...TEX.sheet, roughness: .5, metalness: .55 }),
  armor: std({ ...TEX.armor, roughness: .38, metalness: .8 }), concrete: weather(std({ ...TEX.concrete, roughness: .95 }), .12, .4, .5), twig: std({ ...TEX.twig, roughness: .95 }),
  stoneheld: std({ flatShading: true, roughness: .8, normalMap: TEX.concrete.normalMap }),
  bark: std({ ...TEX.bark, roughness: .95 }), cloth: std({ roughness: 1, side: THREE.DoubleSide }),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true }), crystal: std({ metalness: .1, roughness: .12, flatShading: true, emissive: 0xffffff, emissiveIntensity: 0 }),
};
M.glow.color.setScalar(3.2); // HDR so it blooms
M.crystal.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance=vColor.rgb*(.28+.5*gParams.y);'); };

// ---------- geometry helpers ----------
export function chamferBox(w, h, d, b = .03) {
  b = Math.min(b, w * .3, h * .3, d * .3); const X = w / 2, Y = h / 2, Z = d / 2, p = [];
  const tri = (a, c, e) => { const ux = c[0] - a[0], uy = c[1] - a[1], uz = c[2] - a[2], vx = e[0] - a[0], vy = e[1] - a[1], vz = e[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; if (nx * (a[0] + c[0] + e[0]) + ny * (a[1] + c[1] + e[1]) + nz * (a[2] + c[2] + e[2]) < 0) p.push(...a, ...e, ...c); else p.push(...a, ...c, ...e); };
  const q = (a, c, e, f) => { tri(a, c, e); tri(a, e, f); };
  const px = (sx, sy, sz) => [sx * X, sy * (Y - b), sz * (Z - b)], py = (sx, sy, sz) => [sx * (X - b), sy * Y, sz * (Z - b)], pz = (sx, sy, sz) => [sx * (X - b), sy * (Y - b), sz * Z];
  for (const s of [-1, 1]) { q(px(s, -1, -1), px(s, 1, -1), px(s, 1, 1), px(s, -1, 1)); q(py(-1, s, -1), py(1, s, -1), py(1, s, 1), py(-1, s, 1)); q(pz(-1, -1, s), pz(1, -1, s), pz(1, 1, s), pz(-1, 1, s));
    for (const t of [-1, 1]) { q(px(s, t, -1), px(s, t, 1), py(s, t, 1), py(s, t, -1)); q(px(s, -1, t), px(s, 1, t), pz(s, 1, t), pz(s, -1, t)); q(py(-1, s, t), py(1, s, t), pz(1, s, t), pz(-1, s, t));
      for (const u of [-1, 1]) tri(px(s, t, u), py(s, t, u), pz(s, t, u)); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals();
  const n = g.attributes.normal, uv = [];
  for (let i = 0; i < p.length / 3; i++) { const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i)), x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
    if (ay >= ax && ay >= az) uv.push(x, z); else if (ax > az) uv.push(z, y); else uv.push(x, y); }
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return g;
}
const e = new THREE.Euler(), q0 = new THREE.Quaternion(), m4 = new THREE.Matrix4(), p0 = new THREE.Vector3(), s0 = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
export class Kit {
  constructor() { this.b = new Map(); }
  // o: position x,y,z  rotation rx,ry,rz  scale s|sx,sy,sz  colour c  uv scale uv
  add(mat, geo, o = {}) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    m4.compose(p0.set(o.x || 0, o.y || 0, o.z || 0), o.q || q0.setFromEuler(e.set(o.rx || 0, o.ry || 0, o.rz || 0)), s0.set(o.sx ?? o.s ?? 1, o.sy ?? o.s ?? 1, o.sz ?? o.s ?? 1)); g.applyMatrix4(m4);
    const n = g.attributes.position.count; if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n * 2), 2));
    if (o.uv) { const a = g.attributes.uv.array; for (let i = 0; i < a.length; i++) a[i] *= o.uv; }
    if (!g.attributes.color || o.c !== undefined) { col.set(o.c ?? 0xffffff); const c = new Float32Array(n * 3); for (let i = 0; i < n; i++) { c[i * 3] = col.r; c[i * 3 + 1] = col.g; c[i * 3 + 2] = col.b; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); }
    if (!this.b.has(mat)) this.b.set(mat, []); this.b.get(mat).push(g); return this;
  }
  box(mat, w, h, d, o) { return this.add(mat, chamferBox(w, h, d, o?.b ?? .025), o); }
  cyl(mat, a, b, h, o = {}) { return this.add(mat, new THREE.CylinderGeometry(a, b, h, o.seg || 12, o.hs || 1, !!o.open), o); }
  ball(mat, r, o = {}) { return this.add(mat, new THREE.SphereGeometry(r, o.seg || 12, o.hs || 9), o); }
  cone(mat, r, h, o = {}) { return this.add(mat, new THREE.ConeGeometry(r, h, o.seg || 10), o); }
  torus(mat, r, t, o = {}) { return this.add(mat, new THREE.TorusGeometry(r, t, o.ts || 6, o.seg || 20, o.arc || Math.PI * 2), o); }
  rod(mat, a, b, r1, r2 = r1, o = {}) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
    return this.add(mat, new THREE.CylinderGeometry(r2, r1, L, o.seg || 8), { ...o, x: (A.x + B.x) / 2, y: (A.y + B.y) / 2, z: (A.z + B.z) / 2, q: new THREE.Quaternion().setFromUnitVectors(Y, d.normalize()) }); }
  limb(mat, a, b, r, c) { this.rod(mat, a, b, r, r * .85, { c, seg: 9 }); this.ball(mat, r, { x: a[0], y: a[1], z: a[2], c, seg: 9, hs: 7 }); return this.ball(mat, r * .85, { x: b[0], y: b[1], z: b[2], c, seg: 9, hs: 7 }); }
  geos() { return [...this.b].map(([mat, gs]) => [mat, merge(gs)]); }
  build(shadow = true) { const g = new THREE.Group(); for (const [mat, geo] of this.geos()) { const m = new THREE.Mesh(geo, mat); m.castShadow = shadow && mat !== M.glow; m.receiveShadow = shadow; g.add(m); } return g; }
}
export function merge(gs) {
  const out = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3]]) { const t = gs.reduce((s, g) => s + g.attributes.position.count, 0) * n, a = new Float32Array(t); let o = 0; for (const g of gs) { a.set(g.attributes[k].array, o); o += g.attributes[k].array.length; } out.setAttribute(k, new THREE.BufferAttribute(a, n)); }
  out.computeBoundingSphere(); return out;
}
// Displaced boulder. Colour is baked per face, darker underneath.
export function rockGeo(seed, detail = 2, rough = .34, color = 0x8d877b) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, c = new Float32Array(p.count * 3), base = new THREE.Color(color), v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const k = seed * 13.7, n = fbm(v.x * 1.3 + k, v.y * 1.3 + v.z * 1.7 + k, 3) * 1.5 + fbm(v.z * 2.8 - k, v.x * 2.8 + v.y * 2 + k, 2) * .5; v.multiplyScalar(1 + (n - 1) * rough * 1.6); v.y = Math.max(v.y, -.62); p.setXYZ(i, v.x, v.y, v.z); }
  for (let i = 0; i < p.count; i += 3) { const y = (p.getY(i) + p.getY(i + 1) + p.getY(i + 2)) / 3, t = clamp(.62 + y * .42, .4, 1.1) * (.9 + .2 * fbm(i * .37, seed, 1)); for (let j = 0; j < 3; j++) { c[(i + j) * 3] = base.r * t; c[(i + j) * 3 + 1] = base.g * t; c[(i + j) * 3 + 2] = base.b * t; } }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.computeVertexNormals(); return g;
}
