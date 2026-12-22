// Shared maths, seeded noise, global shader uniforms and the atmospheric fog
// that every material in the game uses.
import * as THREE from 'three';

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a, b) => a + Math.random() * (b - a);
export const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Deterministic RNG: the island is identical on every load, so a saved base
// never ends up with a tree growing through it.
export function rng(seed) {
  let s = seed >>> 0;
  const f = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  f.range = (a, b) => a + f() * (b - a);
  f.pick = arr => arr[Math.floor(f() * arr.length)];
  return f;
}
const hash = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
// value noise; `per` > 0 makes it tile
export function noise(x, y, per = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const w = per ? (n => ((n % per) + per) % per) : (n => n);
  const a = hash(w(xi), w(yi)), b = hash(w(xi + 1), w(yi)), c = hash(w(xi), w(yi + 1)), d = hash(w(xi + 1), w(yi + 1));
  return lerp(lerp(a, b, u), lerp(c, d, u), v);
}
export function fbm(x, y, oct = 4, per = 0) {
  let s = 0, a = .5, n = 0;
  for (let i = 0; i < oct; i++) { s += a * noise(x + i * (per ? 0 : 17.3), y, per); n += a; a *= .5; x *= 2; y *= 2; per *= 2; }
  return s / n;
}

// Uniforms shared by every shader. Plain typed arrays survive three's uniform
// cloning by reference, so one write per frame updates every material.
export const G = {
  sunDir: new Float32Array([.4, .7, .3]),
  sunCol: new Float32Array([1, .9, .7]),   // sun tint x strength, for glints and translucency
  fogSun: new Float32Array([1, .8, .6]),   // haze colour when looking toward the sun
  params: new Float32Array([0, 0, .0058, 1]), // time, night 0-1, haze density, wind
  player: new Float32Array([0, 0, 0]),
};
export const globalUniforms = () => ({ gSunDir: { value: G.sunDir }, gSunCol: { value: G.sunCol }, gFogSun: { value: G.fogSun },
  gParams: { value: G.params }, gPlayer: { value: G.player } });
const DECL = 'uniform vec3 gSunDir,gSunCol,gFogSun,gPlayer;uniform vec4 gParams;\n';
for (const lib of Object.values(THREE.ShaderLib)) if (lib.uniforms?.fogColor) Object.assign(lib.uniforms, globalUniforms());

const C = THREE.ShaderChunk;
C.fog_pars_vertex = `#ifdef USE_FOG
${DECL}varying vec3 vFogW;
#endif`;
C.fog_vertex = `#ifdef USE_FOG
vFogW = transpose(mat3(viewMatrix)) * mvPosition.xyz;
#endif`;
C.fog_pars_fragment = `#ifdef USE_FOG
uniform vec3 fogColor;
${DECL}varying vec3 vFogW;
vec3 haze(vec3 col, vec3 toP){
  float d=length(toP); vec3 dir=toP/max(d,.001);
  float lowlying=mix(1.25,.55,clamp((cameraPosition.y+toP.y)/34.,0.,1.));
  float f=1.-exp(-pow(d*gParams.z*lowlying,1.35));
  float s=pow(max(dot(dir,gSunDir),0.),5.);
  return mix(col, mix(fogColor,gFogSun,s*.75), f);
}
#endif`;
C.fog_fragment = `#ifdef USE_FOG
gl_FragColor.rgb = haze(gl_FragColor.rgb, vFogW);
#endif`;

// Tiling noise: R soft clouds, G fine grain, B cellular, A cracks
export const noiseTex = (() => {
  const S = 256, d = new Uint8Array(S * S * 4), r = rng(5), cells = [];
  const CN = 12; for (let i = 0; i < CN * CN; i++) cells.push([r(), r()]);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const i = (y * S + x) * 4, u = x / S, v = y / S;
    d[i] = clamp((fbm(u * 6, v * 6, 5, 6) - .5) * 1.7 + .5, 0, 1) * 255;
    d[i + 1] = clamp((fbm(u * 40, v * 40, 3, 40) - .5) * 1.6 + .5, 0, 1) * 255;
    const cx = Math.floor(u * CN), cy = Math.floor(v * CN); let a = 9, b = 9;
    for (let oy = -1; oy < 2; oy++) for (let ox = -1; ox < 2; ox++) {
      const c = cells[((cy + oy + CN) % CN) * CN + (cx + ox + CN) % CN];
      const q = Math.hypot(cx + ox + c[0] - u * CN, cy + oy + c[1] - v * CN);
      if (q < a) { b = a; a = q; } else if (q < b) b = q; }
    d[i + 2] = clamp(a, 0, 1) * 255; d[i + 3] = clamp((b - a) * 2.2, 0, 1) * 255;
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true;
  return t;
})();
