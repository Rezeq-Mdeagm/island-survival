// Trees, palms, bushes, ore nodes and boulders. All instanced.
import * as THREE from 'three';
import { rng, clamp, noise, fbm, smooth } from './core.js';
import { scene } from './engine.js';
import { M, Kit, merge, rockGeo } from './kit.js';
import { groundH, slopeAt, MON, VOLC, LAKE, FALLS, HEAD, STONES, spawn, R, pathDist } from './terrain.js';

// ---------- foliage textures (painted leaf clusters) ----------
function leafTex(draw, S = 256) { const c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'); x.scale(S / 256, S / 256); draw(x);
  // bleed leaf colour into transparent texels so mipmaps don't get dark halos
  const im = x.getImageData(0, 0, S, S), d = im.data; for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 8) { d[i] = 150; d[i + 1] = 165; d[i + 2] = 105; }
  const t = new THREE.DataTexture(new Uint8Array(d.buffer.slice(0)), S, S, THREE.RGBAFormat); t.flipY = true; t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true; return t; }
const leaf = (x, px, py, a, l, w, c, vein) => { x.save(); x.translate(px, py); x.rotate(a); x.fillStyle = c; x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(l * .4, -w, l, 0); x.quadraticCurveTo(l * .4, w, 0, 0); x.fill(); x.strokeStyle = vein; x.lineWidth = 1.2; x.beginPath(); x.moveTo(0, 0); x.lineTo(l * .92, 0); x.stroke(); x.restore(); };
const shade = (r, l) => `hsl(${72 + r() * 18},${20 + r() * 14}%,${l}%)`;
const broadT = leafTex(x => { const r = rng(4); for (let i = 0; i < 64; i++) { const a = r() * 6.28, d = Math.sqrt(r()) * 84, l = 44 + i / 64 * 40 + r() * 8; leaf(x, 128 + Math.cos(a) * d * .8, 128 + Math.sin(a) * d * .8, a + (r() - .5) * 1.5, 30 + r() * 22, 9 + r() * 7, shade(r, l), 'rgba(255,255,220,.35)'); } });
const pineT = leafTex(x => { const r = rng(6); x.lineCap = 'round'; for (let k = 0; k < 9; k++) { const y0 = 128 + (k - 4) * 12, l = 118 - Math.abs(k - 4) * 9; for (let i = 0; i < 46; i++) { const t = i / 46, px = 8 + t * l * 2, py = y0 + (t - .1) * (k - 4) * 9; for (const s of [-1, 1]) { x.strokeStyle = shade(r, 34 + r() * 40); x.lineWidth = 2.4; x.beginPath(); x.moveTo(px, py); x.lineTo(px + 9 + r() * 7, py + s * (6 + r() * 9)); x.stroke(); } } } });
const palmT = leafTex(x => { const r = rng(7); for (let i = 0; i < 40; i++) { const px = 4 + i * 6.1, w = 118 * Math.pow(Math.sin(Math.min(1, (i + 4) / 40) * Math.PI * .93 + .1), .6); for (const s of [-1, 1]) leaf(x, px, 128, s * (.95 - i * .009), w * (.95 + r() * .1), 4.4, shade(r, 50 + r() * 30), 'rgba(255,255,210,.4)'); } x.strokeStyle = '#c9c98a'; x.lineWidth = 5; x.beginPath(); x.moveTo(0, 128); x.lineTo(250, 128); x.stroke(); });

function foliage(map, windAmt) {
  const m = new THREE.MeshLambertMaterial({ map, vertexColors: true, side: THREE.DoubleSide, alphaTest: .42 });
  m.onBeforeCompile = s => {
    s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `vec3 transformed=position;
     #ifdef USE_INSTANCING
     {vec3 o=instanceMatrix[3].xyz;float t=gParams.x;float k=max(position.y,0.)*${windAmt.toFixed(3)};
      transformed.x+=(sin(t*1.1+o.x*.3+o.z*.2)+sin(t*2.7+position.y*1.3+o.x)*.35)*k;transformed.z+=cos(t*.9+o.z*.3)*k*.7;
      transformed+=sin(vec3(t*3.1,t*3.7,t*2.9)+position.zxy*2.3+o.x)*.022;}
     #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=diffuseColor.rgb*gSunCol*(pow(max(dot(normalize(vFogW),gSunDir),0.),3.)*.85+.05);'); };
  m.customProgramCacheKey = () => 'foliage' + windAmt; return m;
}
const FM = { broad: foliage(broadT, .012), pine: foliage(pineT, .007), palm: foliage(palmT, .02), bush: foliage(broadT, .03) };

// card-cloud builder: every card shares the normal of the puff it belongs to, giving soft rounded light
function puffs(list, seed, cardsPer, size, up = .35) {
  const r = rng(seed), pos = [], nor = [], uv = [], col = [], q = new THREE.Quaternion(), v = new THREE.Vector3(), e = new THREE.Euler(), n = new THREE.Vector3();
  const lo = Math.min(...list.map(p => p[1] - p[3])), hi = Math.max(...list.map(p => p[1] + p[3]));
  for (const [cx, cy, cz, rad] of list) for (let i = 0; i < cardsPer; i++) {
    const a = r() * 6.283, c = r() * 2 - 1, s = Math.sqrt(1 - c * c), k = .55 + .45 * Math.cbrt(r()); const dx = Math.cos(a) * s, dy = c, dz = Math.sin(a) * s, px = cx + dx * rad * k, py = cy + dy * rad * k * .8, pz = cz + dz * rad * k;
    e.set(r() * 6.28, r() * 6.28, r() * 6.28); q.setFromEuler(e); const sz = size * (.75 + r() * .5) * rad;
    const h = (py - lo) / (hi - lo), sh = (.42 + .62 * h) * (.62 + .42 * k) * (.88 + r() * .24);
    const cs = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([u, w]) => v.set(u * sz, w * sz, 0).applyQuaternion(q).add({ x: px, y: py, z: pz }).toArray());
    n.set(dx, dy + up, dz).normalize();
    for (const j of [0, 1, 2, 0, 2, 3]) { pos.push(...cs[j]); nor.push(n.x, n.y, n.z); uv.push(j === 1 || j === 2 ? 1 : 0, j > 1 ? 1 : 0); col.push(sh, sh, sh); } }
  return geom(pos, nor, uv, col);
}
function geom(pos, nor, uv, col) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); if (nor) g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); if (!nor) g.computeVertexNormals(); g.computeBoundingSphere(); return g; }
// tapered tube along a curve
function tube(pts, rad, seg = 7, c0 = 0x8a6a4a, c1 = 0x9a7c58, uvs = 1) {
  const pos = [], uv = [], col = [], a = new THREE.Color(c0), b = new THREE.Color(c1), ring = (p, r, k) => { const o = []; for (let i = 0; i <= seg; i++) { const t = i / seg * 6.283; o.push([p[0] + Math.cos(t) * r, p[1], p[2] + Math.sin(t) * r]); } return o; };
  for (let k = 0; k < pts.length - 1; k++) { const A = ring(pts[k], rad[k]), B = ring(pts[k + 1], rad[k + 1]), t0 = k / (pts.length - 1), t1 = (k + 1) / (pts.length - 1), ca = a.clone().lerp(b, t0), cb = a.clone().lerp(b, t1);
    for (let i = 0; i < seg; i++) for (const [P, u, w, c] of [[A[i], i, t0, ca], [B[i], i, t1, cb], [B[i + 1], i + 1, t1, cb], [A[i], i, t0, ca], [B[i + 1], i + 1, t1, cb], [A[i + 1], i + 1, t0, ca]]) { pos.push(...P); uv.push(u / seg * uvs, w * pts.length * .5); col.push(c.r, c.g, c.b); } }
  const g = geom(pos, null, uv, col); // smooth radial normals
  const n = g.attributes.normal, p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = Math.min(pts.length - 2, Math.floor(i / (seg * 6))), up = (i % 6 === 0 || i % 6 === 3 || i % 6 === 5) ? k : k + 1; const x = p.getX(i) - pts[up][0], z = p.getZ(i) - pts[up][2], l = Math.hypot(x, z) || 1; n.setXYZ(i, x / l, .1, z / l); } return g;
}
function treeModel(kind, seed) {
  const r = rng(seed);
  if (kind === 'palm') { const lean = 1.1 + r() * 1.2, H = 5.6, pts = [], rad = []; for (let i = 0; i <= 9; i++) { const t = i / 9; pts.push([lean * t * t, -.3 + (H + .3) * t, 0]); rad.push(.27 - .13 * t + (i === 0 ? .12 : 0) + (i % 2 ? .012 : 0)); }
    const pos = [], uv = [], col = [], top = [lean, H, 0], F = 15;
    for (let f = 0; f < F; f++) { const a = f / F * 6.283 * 2.02 + r() * .3, L = 2.9 + r() * .7, rise = f < 6 ? .95 : f < 11 ? .45 : -.12, W = .62, seg = 6, P = t => [top[0] + Math.cos(a) * L * t * (1 - .12 * t), top[1] + rise * L * t * .7 - L * t * t * .78, top[2] + Math.sin(a) * L * t * (1 - .12 * t)], sx = -Math.sin(a), sz = Math.cos(a), sh = (.62 + rise * .4) * (.9 + r() * .2);
      for (let k = 0; k < seg; k++) for (const s of [-1, 1]) { const A = P(k / seg), B = P((k + 1) / seg), e = p => [p[0] + sx * W * s, p[1] - .2, p[2] + sz * W * s], q = [[A, k, .5], [B, k + 1, .5], [e(B), k + 1, s > 0 ? 1 : 0], [A, k, .5], [e(B), k + 1, s > 0 ? 1 : 0], [e(A), k, s > 0 ? 1 : 0]]; for (const [p, u, w] of s > 0 ? q : [q[0], q[2], q[1], q[3], q[5], q[4]]) { pos.push(...p); uv.push(u / seg, w); col.push(sh, sh, sh); } } }
    const leaves = geom(pos, null, uv, col); const n = leaves.attributes.normal; for (let i = 0; i < n.count; i++) if (n.getY(i) < 0) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
    const parts = [tube(pts, rad, 8, 0x8b765a, 0xa8926e, 2)]; for (let i = 0; i < 5; i++) { const g = new THREE.SphereGeometry(.17, 6, 4).toNonIndexed(), a = i * 1.256; g.translate(top[0] + Math.cos(a) * .24, top[1] - .2, Math.sin(a) * .24); const c = new Float32Array(g.attributes.position.count * 3); for (let j = 0; j < c.length; j += 3) { c[j] = .16; c[j + 1] = .1; c[j + 2] = .035; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); parts.push(g); }
    return { trunk: merge(parts), leaves, mat: FM.palm }; }
  if (kind === 'pine') { const H = 7.4, trunk = tube([[0, -.3, 0], [0, .4, 0], [.04, 3, 0], [0, H * .96, 0]], [.38, .25, .18, .03], 7, 0x5d4431, 0x7c5f45, 1.5), pos = [], nor = [], uv = [], col = [], v = new THREE.Vector3();
    for (let l = 0; l < 13; l++) { const t = l / 12, y = 1.35 + t * (H - 1.5), L = 2.35 * (1 - t) ** .85 + .35, n = Math.round(9 - t * 4); for (let i = 0; i < n; i++) { const a = i / n * 6.283 + l * 1.1 + r() * .35, droop = .42 - t * .75 + r() * .14, W = L * .46, ca = Math.cos(a), sa = Math.sin(a), sh = (.5 + .55 * t) * (.86 + r() * .28), tilt = (r() - .5) * .3;
        const c = [[0, -1], [1, -1], [1, 1], [0, 1]].map(([u, w]) => [ca * L * u - sa * W * w, y - droop * L * u + tilt * w * W - Math.abs(w) * .1, sa * L * u + ca * W * w]); v.set(ca * .75, .75, sa * .75).normalize();
        for (const j of [0, 1, 2, 0, 2, 3]) { pos.push(...c[j]); nor.push(v.x, v.y, v.z); uv.push(j === 1 || j === 2 ? 1 : 0, j > 1 ? .95 : .05); const k = sh * (j === 1 || j === 2 ? 1.18 : .55); col.push(k, k, k); } } }
    return { trunk, leaves: geom(pos, nor, uv, col), mat: FM.pine }; }
  // broadleaf
  const H = 3.1 + r() * .8, bend = r() * .5 - .25, parts = [tube([[0, -.35, 0], [.02, .25, 0], [bend * .5, H * .55, bend * .3], [bend, H, 0]], [.52, .3, .22, .17], 8, 0x6b5138, 0x8d7253, 2)], list = [[bend, H + 1.75, 0, 1.55]], nb = 6;
  for (let i = 0; i < nb; i++) { const a = i / nb * 6.283 + r() * .5, d = 1.15 + r() * .75, y = H + .35 + r() * 1.2; list.push([bend + Math.cos(a) * d, y, Math.sin(a) * d, 1.0 + r() * .4]); if (i % 2 === 0) parts.push(tube([[bend * .6, H * .62, 0], [bend + Math.cos(a) * d * .5, H * .95, Math.sin(a) * d * .5], [bend + Math.cos(a) * d * .9, y, Math.sin(a) * d * .9]], [.13, .1, .05], 5, 0x7a5f42, 0x8d7253)); }
  return { trunk: merge(parts), leaves: puffs(list, seed + 1, 34, .56), mat: FM.broad };
}

// ---------- placement ----------
const r = rng(1207);
const near = (x, z, p, d) => Math.hypot(x - p.x, z - p.z) < d;
const reserved = (x, z, m = 0) => near(x, z, MON, 23 + m) || near(x, z, STONES, 10 + m) || near(x, z, HEAD, 13 + m) || pathDist(x, z) < 3.4 || near(x, z, { x: spawn.x + 11, z: spawn.z - 1 }, 9) || near(x, z, spawn, 6) || near(x, z, VOLC, 24) || near(x, z, { x: -6, z: 50 }, 11);
export function scatter(n, { min = 1, max = 99, rad = R + 12, slope = .55, gap = 0, avoid = [], cond = null }) {
  const out = []; let guard = 0; while (out.length < n && guard++ < n * 90) { const a = r() * 6.283, d = Math.sqrt(r()) * rad, x = Math.cos(a) * d, z = Math.sin(a) * d, h = groundH(x, z);
    if (h < min || h > max || slopeAt(x, z) > slope || reserved(x, z)) continue; if (cond && !cond(x, z, h)) continue; if (gap && (out.some(p => near(x, z, p, gap)) || avoid.some(p => near(x, z, p, gap)))) continue; out.push({ x, z, h }); } return out; }
const spots = [...scatter(46, { min: .95, max: 2.0, gap: 4 }).map(p => ({ ...p, kind: 'palm' }))];
spots.push(...scatter(215, { min: 2.0, max: 26, gap: 3.2, slope: .75, avoid: spots, cond: (x, z, h) => fbm(x * .03 + 7, z * .03, 3) > .4 || r() < .16 }).map(p => ({ ...p, kind: p.h > 8.5 || near(p.x, p.z, VOLC, 58) || noise(p.x * .025 + 50, p.z * .025) > .66 ? 'pine' : 'broad' })));
// a few framing palms beside the spawn view
for (const [dx, dz] of [[-9, -5], [-13, -1], [-7.5, -11], [21, -8], [17, -13]]) { const x = spawn.x + dx, z = spawn.z + dz; if (groundH(x, z) > .6) spots.push({ x, z, h: groundH(x, z), kind: 'palm' }); }
const models = { palm: [treeModel('palm', 3), treeModel('palm', 9)], pine: [treeModel('pine', 5), treeModel('pine', 15)], broad: [treeModel('broad', 7), treeModel('broad', 17), treeModel('broad', 27)] };
export const trees = spots.map(p => ({ ...p, hp: 100, alive: true, respawn: 0, s: p.kind === 'palm' ? r.range(.8, 1.25) : r.range(.85, 1.55), rot: r() * 6.28, v: Math.floor(r() * models[p.kind].length) }));
const D = new THREE.Object3D(), tint = new THREE.Color();
for (const [kind, vs] of Object.entries(models)) vs.forEach((mod, v) => { const mine = trees.filter(t => t.kind === kind && t.v === v); mod.tr = new THREE.InstancedMesh(mod.trunk, M.bark, mine.length); mod.lf = new THREE.InstancedMesh(mod.leaves, mod.mat, mine.length);
  mine.forEach((t, i) => { t.i = i; t.mod = mod; const q = r(); if (kind === 'broad') { if (q < .07) tint.setRGB(1.5, .42, .42); else if (q < .13) tint.setRGB(1.5, .62, .95); else if (q < .2) tint.setRGB(1.35, .92, .3); else tint.setRGB(.42 + r() * .3, .72 + r() * .3, .26 + r() * .12); } else if (kind === 'pine') tint.setRGB(.3 + r() * .1, .55 + r() * .2, .32 + r() * .1); else tint.setRGB(.62 + r() * .25, .95 + r() * .15, .36);
    t.tint = tint.clone(); mod.lf.setColorAt(i, tint); });
  for (const m of [mod.tr, mod.lf]) { m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; scene.add(m); } });
export function treeMatrix(i) { const t = trees[i], s = t.alive ? t.s * (t.grow ?? 1) : .0001; D.position.set(t.x, t.h - .05, t.z); D.rotation.set(0, t.rot, 0); D.scale.setScalar(s); D.updateMatrix(); for (const m of [t.mod.tr, t.mod.lf]) { m.setMatrixAt(t.i, D.matrix); m.instanceMatrix.needsUpdate = true; } }
trees.forEach((_, i) => treeMatrix(i));
// felled trees tip over, land and sink away
const falling = [];
export function fellTree(i, dir, onLand) { const t = trees[i], g = new THREE.Group(), lm = t.mod.mat.clone(); lm.color.copy(t.tint); lm.onBeforeCompile = t.mod.mat.onBeforeCompile; lm.customProgramCacheKey = t.mod.mat.customProgramCacheKey;
  for (const [geo, mat] of [[t.mod.trunk, M.bark], [t.mod.leaves, lm]]) { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.rotation.y = t.rot; m.scale.setScalar(t.s); g.add(m); } g.position.set(t.x, t.h - .05, t.z); scene.add(g); falling.push({ g, lm, a: .02, v: 0, axis: new THREE.Vector3(Math.sin(dir), 0, -Math.cos(dir)).negate(), t: 0, dir, onLand, h: 5 * t.s }); }
export function stepFalling(dt) { for (let i = falling.length - 1; i >= 0; i--) { const f = falling[i]; f.t += dt; if (f.a < 1.5) { f.v += (.25 + Math.sin(f.a) * 3.2) * dt; f.a = Math.min(1.5, f.a + f.v * dt); f.g.quaternion.setFromAxisAngle(f.axis, f.a); if (f.a >= 1.5) { f.land = f.t; f.onLand?.(f.g.position.x + Math.cos(f.dir) * f.h * .7, f.g.position.z + Math.sin(f.dir) * f.h * .7); } } else if (f.t > f.land + 1.4) { f.g.position.y -= dt * .9; if (f.t > f.land + 4) { scene.remove(f.g); f.lm.dispose(); falling.splice(i, 1); } } } }

// ---------- ore ----------
export const nodeTypes = { stone: { res: 'stone', label: 'Stone Node' }, metal: { res: 'metal', label: 'Metal Node' }, sulfur: { res: 'sulfur', label: 'Sulfur Node' } };
export const nodes = [];
for (const [type, n, tone] of [['stone', 36, 0x9c978c], ['metal', 20, 0x7e5f50], ['sulfur', 18, 0x8d8765]]) {
  const kit = new Kit(), q = rng(type.length * 31); kit.add(M.rock, rockGeo(type.length + 2, 2, .42, tone)); kit.add(M.rock, rockGeo(type.length + 7, 1, .4, tone), { x: .75, y: -.25, z: .5, s: .5 }); kit.add(M.rock, rockGeo(type.length + 9, 1, .4, tone), { x: -.7, y: -.3, z: -.45, s: .42 });
  if (type !== 'stone') for (let i = 0; i < 15; i++) { const a = q() * 6.28, el = q() * 1.1 + .1, d = .82, o = { x: Math.cos(a) * Math.cos(el) * d, y: Math.sin(el) * d * .95, z: Math.sin(a) * Math.cos(el) * d, rx: q() * 3, ry: q() * 3, rz: q() * 3 };
    if (type === 'metal') kit.add(M.metal, new THREE.DodecahedronGeometry(.13 + q() * .13, 0), { ...o, c: [0xd98a55, 0xc9c4bc, 0xe0a070][i % 3] }); else kit.add(M.crystal, new THREE.OctahedronGeometry(.13 + q() * .15, 0), { ...o, sy: 1.9, c: [0xffd21c, 0xffe867, 0xf0b400][i % 3], rx: (q() - .5) * .9, rz: (q() - .5) * .9 }); }
  const pts = scatter(n, { min: 1.3, max: 30, slope: .8, gap: 3, avoid: [...trees, ...nodes] }), ims = kit.geos().map(([m, g]) => { const im = new THREE.InstancedMesh(g, m, pts.length); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; scene.add(im); return im; });
  pts.forEach((p, i) => { const nd = { ...p, type, hp: 120, alive: true, respawn: 0, s: r.range(.85, 1.35), ims, idx: i, rot: r() * 6.28 }; nodes.push(nd); nodeMatrix(nd); });
}
export function nodeMatrix(nd) { const s = nd.alive ? nd.s : .0001; D.position.set(nd.x, nd.h + .4 * nd.s, nd.z); D.rotation.set(0, nd.rot, 0); D.scale.set(s, s, s); D.updateMatrix(); for (const im of nd.ims) { im.setMatrixAt(nd.idx, D.matrix); im.instanceMatrix.needsUpdate = true; } }

// ---------- berry bushes ----------
export const bushes = scatter(52, { min: 1.4, max: 14, gap: 2.4, avoid: [...trees, ...nodes] }).map(p => ({ ...p, hp: 30, alive: true, respawn: 0 }));
const bushLeaf = puffs([[0, .5, 0, .62], [.42, .4, .2, .45], [-.35, .38, .3, .46], [.05, .36, -.42, .46]], 91, 26, .5), berryG = (() => { const q = rng(8), k = new Kit(); for (let i = 0; i < 26; i++) { const a = q() * 6.28, el = q() * 1.35, d = .72 + q() * .16; k.add(M.std, new THREE.OctahedronGeometry(.056, 0), { x: Math.cos(a) * Math.cos(el) * d, y: .38 + Math.sin(el) * d * .75, z: Math.sin(a) * Math.cos(el) * d, c: i % 4 ? 0xd9203a : 0xff5a4a }); } return k.geos()[0][1]; })();
const bushIMs = [new THREE.InstancedMesh(bushLeaf, FM.bush, bushes.length), new THREE.InstancedMesh(berryG, M.std, bushes.length)]; bushIMs.forEach((m, i) => { m.castShadow = !i; m.receiveShadow = true; m.frustumCulled = false; scene.add(m); });
bushes.forEach((b, i) => { tint.setRGB(.4 + r() * .15, .82 + r() * .2, .32); bushIMs[0].setColorAt(i, tint); });
export function bushMatrix(i) { const b = bushes[i]; D.position.set(b.x, b.h, b.z); D.rotation.set(0, i * 1.7, 0); D.scale.setScalar(b.alive ? 1.05 + (i % 5) * .08 : .0001); D.updateMatrix(); bushIMs.forEach(m => { m.setMatrixAt(i, D.matrix); m.instanceMatrix.needsUpdate = true; }); }
bushes.forEach((_, i) => bushMatrix(i));

// ---------- scenery rocks, sea stacks, ferns ----------
export const boulders = [];
{ const put = (geo, list) => { const im = new THREE.InstancedMesh(geo, M.rock, list.length); im.castShadow = im.receiveShadow = true; im.frustumCulled = false; list.forEach((p, i) => { D.position.set(p.x, p.y, p.z); D.rotation.set(p.rx || 0, p.rot, p.rz || 0); D.scale.set(p.sx, p.sy, p.sz); D.updateMatrix(); im.setMatrixAt(i, D.matrix); }); scene.add(im); };
  const big = [], shore = [], small = [], tall = [];
  for (const p of scatter(26, { min: 1.5, max: 30, slope: 1.2, gap: 4, avoid: [...trees, ...nodes, ...bushes] })) { const s = r.range(1, 2.4); big.push({ x: p.x, y: p.h + s * .2, z: p.z, rot: r() * 6, sx: s * 1.2, sy: s * .85, sz: s }); boulders.push({ x: p.x, z: p.z, r: s * 1.05 + .3 }); }
  for (let i = 0; i < 90; i++) { const a = r() * 6.283; for (let d = 150; d > 80; d -= 1.2) { const x = Math.cos(a) * d, z = Math.sin(a) * d; if (groundH(x, z) > -.4) { if (Math.abs(x) < 26 && z > 60) break; const s = r.range(.4, 1.9), dx = x + r.range(-4, 2); shore.push({ x: dx, y: groundH(dx, z) + s * .15, z, rot: r() * 6, sx: s * 1.3, sy: s * .8, sz: s }); if (s > .7) boulders.push({ x: dx, z, r: s + .3 }); break; } } }
  // rocks around the lake and waterfall
  for (let i = 0; i < 30; i++) { const a = r() * 6.283, d = r.range(13, 19), x = LAKE.x + Math.cos(a) * d, z = LAKE.z + Math.sin(a) * d, s = r.range(.4, 1.3), h = groundH(x, z); if (h > 1.4) continue; shore.push({ x, y: h + s * .15, z, rot: r() * 6, sx: s * 1.2, sy: s * .8, sz: s }); }
  for (let i = 0; i < 260; i++) { const a = r() * 6.283, d = Math.sqrt(r()) * 132, x = Math.cos(a) * d, z = Math.sin(a) * d, h = groundH(x, z); if (h < .3) continue; const s = r.range(.07, .3); small.push({ x, y: h + s * .1, z, rot: r() * 6, sx: s * 1.2, sy: s * .8, sz: s }); }
  for (const [x, z, h, w] of [[-30, 158, 13, 5], [-41, 165, 8, 4], [142, 62, 17, 6], [151, 52, 9, 4.5], [-150, 20, 15, 6.5], [-158, 6, 8, 4], [60, -150, 14, 6], [30, 172, 7, 3.6], [128, -92, 12, 5]]) tall.push({ x, y: h * .3 - 3, z, rot: r() * 6, sx: w, sy: h, sz: w * .85, rz: r.range(-.08, .08) });
  put(rockGeo(21, 3, .4, 0x8b8579), big); put(rockGeo(33, 2, .42, 0x716c63), shore); put(rockGeo(35, 1, .4, 0x8f897c), small); put(rockGeo(44, 4, .5, 0x8a8174), tall); }
{ // ferns: cheap ground cover in the woods
  const pos = [], uv = [], col = []; for (let f = 0; f < 8; f++) { const a = f / 8 * 6.283, L = .85, P = t => [Math.cos(a) * L * t, .62 * Math.sin(t * 2.3), Math.sin(a) * L * t], w = .2; for (let k = 0; k < 3; k++) { const A = P(k / 3), B = P((k + 1) / 3), e = (p, s) => [p[0] - Math.sin(a) * w * s, p[1], p[2] + Math.cos(a) * w * s], q = [[e(A, -1), k, 0], [e(B, -1), k + 1, 0], [e(B, 1), k + 1, 1], [e(A, -1), k, 0], [e(B, 1), k + 1, 1], [e(A, 1), k, 1]]; for (const [p, u, v] of q) { pos.push(...p); uv.push(u / 3, v); col.push(.55 + u * .2, .55 + u * .2, .55 + u * .2); } } }
  const g = geom(pos, null, uv, col); const n = g.attributes.normal; for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 1, 0);
  const pts = scatter(190, { min: 2, max: 16, cond: (x, z) => fbm(x * .03 + 7, z * .03, 3) > .42 }), im = new THREE.InstancedMesh(g, FM.palm, pts.length); im.receiveShadow = true; im.frustumCulled = false; pts.forEach((p, i) => { D.position.set(p.x, p.h - .02, p.z); D.rotation.set(0, r() * 6, 0); D.scale.setScalar(r.range(.7, 1.35)); D.updateMatrix(); im.setMatrixAt(i, D.matrix); tint.setRGB(.24 + r() * .14, .56 + r() * .2, .2); im.setColorAt(i, tint); }); scene.add(im); }
