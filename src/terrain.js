// The island: heightfield, painted ground, ocean/lake/river water and wind-blown grass.
import * as THREE from 'three';
import { G, globalUniforms, noiseTex, noise, fbm, clamp, lerp, smooth, rng } from './core.js';
import { scene, onQuality } from './engine.js';

export const R = 128, WORLD = 340, N = 512;
export const MON = { x: 0, z: -38 }, VOLC = { x: -60, z: -56, r: 52, crater: 8.5, lava: 31 }, LAKE = { x: 46, z: -14 }, FALLS = { x: 50, z: -46 }, HEAD = { x: 94, z: 38 }, STONES = { x: -66, z: 34 };
const RIVER = [[56, -12], [80, -3], [104, -13], [150, -8]];
const seg = (px, pz, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = clamp(((px - a[0]) * dx + (pz - a[1]) * dz) / (dx * dx + dz * dz), 0, 1); return Math.hypot(px - a[0] - dx * t, pz - a[1] - dz * t); };
const polyDist = (x, z, p) => { let d = 1e9; for (let i = 0; i < p.length - 1; i++) d = Math.min(d, seg(x, z, p[i], p[i + 1])); return d; };

function rawHeight(x, z) {
  const d = Math.hypot(x, z), a = Math.atan2(z, x);
  const coast = 120 * (1 + .07 * Math.sin(a * 3 + 1) + .05 * Math.sin(a * 5 + .5)) + (fbm(x * .035 + 5, z * .035) - .5) * 26, e = coast - d;
  let h;
  if (e < 0) h = Math.max(e > -26 ? e * .062 : -1.61 + (e + 26) * .24, -12);
  else { const land = smooth(12, 46, e); h = Math.min(e, 14) * .085 + land * (2.1 + (fbm(x * .018 + 9, z * .018) - .34) * 9.5 + (fbm(x * .06, z * .06 + 40) - .5) * 1.7); if (e > 14) h = Math.max(h, 1.12); }
  // gentle meadow behind the spawn beach: easy first base
  h = lerp(h, Math.min(h, 3.3 + noise(x * .05, z * .05) * .5), smooth(38, 20, Math.hypot(x + 6, z - 52)));
  const dm = Math.hypot(x - MON.x, z - MON.z);
  const dv = Math.hypot(x - VOLC.x, z - VOLC.z);
  if (dv < VOLC.r) { const q = 1 - dv / VOLC.r, an = Math.atan2(z - VOLC.z, x - VOLC.x), ridge = Math.abs(Math.sin(an * 5 + noise(x * .07, z * .07) * 4));
    h += 48 * Math.pow(q, 1.8) * (1 - .22 * ridge * (1 - q)) + (fbm(x * .12, z * .12) - .5) * 5 * smooth(0, .35, q);
    if (dv < 14) h = lerp(h, VOLC.lava - 3, smooth(11, 5.5, dv)); }
  h = lerp(h, 4.6, smooth(33, 20, dm));
  h = lerp(h, 5 + noise(x * .1, z * .1) * .3, smooth(20, 11, Math.hypot(x - STONES.x, z - STONES.z)));
  const w = (noise(x * .11, z * .11) - .5) * 5;
  h = lerp(h, 14.5 + noise(x * .2, z * .2) * 1.6, smooth(16.5, 12.5, Math.hypot(x - FALLS.x, z - FALLS.z) + w * .4));
  h = lerp(h, 9 + noise(x * .15, z * .15) * .7, smooth(21, 12, Math.hypot(x - HEAD.x, z - HEAD.z) + w * .5));
  h = lerp(h, -2.6, smooth(23, 8, Math.hypot(x - LAKE.x, z - LAKE.z) + w));
  if (h > -1.2) h = lerp(h, -1.2, smooth(11, 3.2, polyDist(x, z, RIVER) + w * .35));
  return h;
}
const H = new Float32Array(N * N); for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) H[j * N + i] = rawHeight((i / (N - 1) - .5) * WORLD, (j / (N - 1) - .5) * WORLD);
export function groundH(x, z) {
  const u = (x / WORLD + .5) * (N - 1), v = (z / WORLD + .5) * (N - 1), i = Math.floor(u), j = Math.floor(v);
  if (i < 0 || j < 0 || i >= N - 1 || j >= N - 1) return -12;
  const a = u - i, b = v - j, k = j * N + i; return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + N] * (1 - a) + H[k + N + 1] * a) * b;
}
export const slopeAt = (x, z) => Math.hypot(groundH(x + .8, z) - groundH(x - .8, z), groundH(x, z + .8) - groundH(x, z - .8)) / 1.6;
export const spawn = (() => { let z = 165; while (groundH(0, z) < .95) z -= .5; return { x: 0, z }; })();
export const PATHS = [[[spawn.x, spawn.z - 3], [-6, 84], [4, 58], [-3, 30], [3, 6], [0, -18]], [[4, 58], [34, 44], [62, 34], [82, 38], [92, 38]], [[-3, 30], [-30, 26], [-54, 34]], [[3, 6], [20, 4], [30, -6]]];

export const pathDist = (x, z) => Math.min(...PATHS.map(p => polyDist(x, z, p)));
// GPU copy of the heightfield: R height, G grass density, B path, A lava streams
const STREAMS = [-.35, 1.15, 2.6].map(a => ({ a }));
const field = new Uint16Array(N * N * 4), grassBase = new Float32Array(N * N), hf = THREE.DataUtils.toHalfFloat;
for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
  const x = (i / (N - 1) - .5) * WORLD, z = (j / (N - 1) - .5) * WORLD, k = j * N + i, h = H[k], s = slopeAt(x, z), dv = Math.hypot(x - VOLC.x, z - VOLC.z);
  let p = 0; for (const q of PATHS) p = Math.max(p, smooth(2.3, .7, polyDist(x, z, q) + (noise(x * .4, z * .4) - .5) * 1.6)); p *= smooth(.5, 1, h);
  let g = smooth(1.0, 1.7, h) * smooth(.75, .45, s) * smooth(VOLC.r - 22, VOLC.r - 6, dv) * smooth(17, 21, Math.hypot(x - MON.x, z - MON.z)) * (1 - p) * smooth(.16, .42, fbm(x * .06 + 3, z * .06, 3));
  let lava = 0; if (dv > 7 && dv < 40) { const an = Math.atan2(z - VOLC.z, x - VOLC.x); for (const st of STREAMS) { let da = an - st.a - Math.sin(dv * .17 + st.a * 5) * .16; da = Math.atan2(Math.sin(da), Math.cos(da)); lava = Math.max(lava, smooth(1.9 - dv * .025, .5, Math.abs(da) * dv) * smooth(39, 26, dv)); } }
  grassBase[k] = g; field.set([hf(h), hf(g), hf(p), hf(lava)], k * 4);
}
const fieldTex = new THREE.DataTexture(field, N, N, THREE.RGBAFormat, THREE.HalfFloatType); fieldTex.minFilter = fieldTex.magFilter = THREE.LinearFilter; fieldTex.needsUpdate = true;
export function clearGrass(x, z, half, clear = true) { // keep blades from growing through floors
  const c = v => (v / WORLD + .5) * (N - 1); for (let j = Math.floor(c(z - half)); j <= Math.ceil(c(z + half)); j++) for (let i = Math.floor(c(x - half)); i <= Math.ceil(c(x + half)); i++) { const k = j * N + i; field[k * 4 + 1] = hf(clear ? 0 : grassBase[k]); } fieldTex.needsUpdate = true; }

const COMMON = `uniform sampler2D tNoise,tField;
vec4 fieldAt(vec2 w){return texture2D(tField,w/${WORLD.toFixed(1)}*${((N - 1) / N).toFixed(6)}+.5);}
vec3 grassTone(vec2 w){float a=texture2D(tNoise,w*.0085).r,b=texture2D(tNoise,w*.031+.4).r;
 vec3 c=mix(vec3(.075,.17,.022),vec3(.19,.31,.045),smoothstep(.25,.75,a));c=mix(c,vec3(.36,.36,.085),smoothstep(.56,.9,b)*.6);return mix(c,vec3(.04,.125,.03),smoothstep(.5,.15,b)*.55);}
float cloudShade(vec2 w,float t){return mix(.6,1.,smoothstep(.62,.42,texture2D(tNoise,w*.0036+t*vec2(.0022,.0012)).r));}`;
const fieldU = s => { s.uniforms.tNoise = { value: noiseTex }; s.uniforms.tField = { value: fieldTex }; };

// ---------- ground ----------
{
  const seg = 288, geo = new THREE.PlaneGeometry(WORLD, WORLD, seg, seg); geo.rotateX(-Math.PI / 2); const p = geo.attributes.position, n = geo.attributes.normal;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, groundH(x, z)); const e = .7, nx = groundH(x - e, z) - groundH(x + e, z), nz = groundH(x, z - e) - groundH(x, z + e), l = 1 / Math.hypot(nx, 2 * e, nz); n.setXYZ(i, nx * l, 2 * e * l, nz * l); }
  const mat = new THREE.MeshLambertMaterial();
  mat.onBeforeCompile = s => { fieldU(s);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWN;').replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvWN=normal;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWN;\n' + COMMON).replace('#include <map_fragment>', `
   vec3 wp=vFogW+cameraPosition;vec3 wn=normalize(vWN);vec4 fd=fieldAt(wp.xz);float T=gParams.x;
   vec4 n1=texture2D(tNoise,wp.xz*.021),n2=texture2D(tNoise,wp.xz*.13),n3=texture2D(tNoise,wp.xz*.71);
   float slope=1.-wn.y,h=wp.y;float dv=distance(wp.xz,vec2(${VOLC.x}.,${VOLC.z}.));float vol=smoothstep(${VOLC.r - 6}.,${VOLC.r - 26}.,dv+n1.r*10.-5.);
   vec3 sand=mix(vec3(.66,.47,.26),vec3(.80,.62,.38),n2.r)*(.86+.2*n3.g);
   float rip=sin((wp.x*.6+wp.z*1.2+n2.r*7.)*3.2);sand*=1.+rip*.035;
   sand=mix(sand,sand*vec3(.46,.44,.42),smoothstep(.42,.08,h+(n2.r-.5)*.24));
   vec3 grass=grassTone(wp.xz)*(.62+.5*n3.g)*(.8+.35*n2.r);
   vec3 dirt=mix(vec3(.23,.135,.065),vec3(.36,.235,.125),n2.g)*(.72+.45*n3.r);dirt*=.75+.25*smoothstep(.0,.35,n3.a);
   vec3 tw=abs(wn);tw=tw*tw*tw;tw/=tw.x+tw.y+tw.z;
   vec4 rk=texture2D(tNoise,wp.zy*vec2(.11,.17))*tw.x+texture2D(tNoise,wp.xz*.13)*tw.y+texture2D(tNoise,wp.xy*vec2(.11,.17))*tw.z;
   vec4 rk2=texture2D(tNoise,wp.zy*.47)*tw.x+texture2D(tNoise,wp.xz*.47)*tw.y+texture2D(tNoise,wp.xy*.47)*tw.z;
   float strata=.5+.5*sin(h*2.1+rk.r*5.);
   vec3 rock=mix(vec3(.21,.19,.165),vec3(.45,.41,.35),rk.r*.75+strata*.22)*(.55+.45*smoothstep(0.,.3,rk.a))*(.7+.5*rk2.g);
   rock=mix(rock,mix(vec3(.028,.024,.026),vec3(.13,.105,.1),rk.r*.7+rk2.g*.35)*(.55+.45*smoothstep(0.,.25,rk.a)),vol);
   vec3 c=sand;
   float gm=smoothstep(.95,1.55,h+(n2.r-.5)*.9);c=mix(c,grass,gm);
   c=mix(c,dirt,max(fd.b*.94,smoothstep(.62,.8,n1.r)*.3*gm));
   c=mix(c,rock,smoothstep(.15,.30,slope+(rk.r-.5)*.16)*smoothstep(-.6,.9,h));
   c=mix(c,rock,vol*smoothstep(.1,.5,vol+rk.r-.5));
   float dm=distance(wp.xz,vec2(${MON.x}.,${MON.z}.));float pad=smoothstep(19.4,18.2,dm+(n2.r-.5)*4.);
   vec3 conc=vec3(.33,.325,.3)*(.7+.45*n2.r)*(.85+.25*n3.g);vec2 sl=abs(fract(wp.xz/4.)-.5);conc*=1.-.55*smoothstep(.475,.495,max(sl.x,sl.y));conc*=.6+.4*smoothstep(.0,.13,n1.a);conc=mix(conc,grass,smoothstep(.13,.02,n1.a)*.8);
   c=mix(c,conc,pad);
   vec3 glowc=vec3(0.);
   float lv=fd.a;if(lv>.01){float cr=texture2D(tNoise,wp.xz*.16-vec2(0.,T*.004)).a;float cr2=texture2D(tNoise,wp.zy*.16).a;float k=smoothstep(.34,.0,min(cr,cr2))*lv;c=mix(c,vec3(.018,.014,.014),lv*.85);glowc+=vec3(3.4,.62,.06)*k*(1.1+.5*sin(T*1.3+wp.y*.6));}
   if(h<.05){float dp=-h;vec2 q=wp.xz*.16;float ca=min(texture2D(tNoise,q+T*.013).b,texture2D(tNoise,q*1.13-T*.011+.37).b);
     c*=mix(vec3(1.),vec3(.5,.82,.84),clamp(dp*.55,0.,1.));glowc+=gSunCol*vec3(.4,.62,.52)*pow(1.-ca,7.)*smoothstep(0.,.35,dp)*smoothstep(4.5,.8,dp)*.8*c*2.6;}
   c*=cloudShade(wp.xz,T);
   diffuseColor.rgb=c;`)
      .replace('#include <normal_fragment_maps>', `
   {float amp=mix(.35,.95,smoothstep(.12,.3,slope));vec4 a=texture2D(tNoise,wp.xz*.33),b=texture2D(tNoise,wp.xz*.33+vec2(.006,0.)),d=texture2D(tNoise,wp.xz*.33+vec2(0.,.006));
    vec3 pn=normalize(wn+vec3(a.r-b.r+(a.g-b.g)*.7,0.,a.r-d.r+(a.g-d.g)*.7)*amp*3.2);normal=normalize((viewMatrix*vec4(pn,0.)).xyz);}`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=glowc;'); };
  const m = new THREE.Mesh(geo, mat); m.receiveShadow = true; m.castShadow = false; m.name = 'ground'; scene.add(m);
  // phones draw every second vertex: a quarter of the triangles, same silhouette at walking distance
  const full = geo.index, half = [], w = seg + 1; for (let j = 0; j < seg; j += 2) for (let i = 0; i < seg; i += 2) { const a = j * w + i, b = a + 2 * w; half.push(a, b, a + 2, b, b + 2, a + 2); }
  const lite = new THREE.BufferAttribute(new Uint32Array(half), 1); onQuality(q => geo.setIndex(q.tier === 'high' ? full : lite));
}

// ---------- water ----------
export const water = {};
{
  const mat = new THREE.ShaderMaterial({ transparent: true, fog: true, uniforms: { ...globalUniforms(), fogColor: { value: scene.fog.color }, fogDensity: { value: 0 }, fogNear: { value: 0 }, fogFar: { value: 0 }, tNoise: { value: noiseTex }, tField: { value: fieldTex }, uZen: { value: new THREE.Color() } },
    vertexShader: `#include <fog_pars_vertex>
   varying vec3 vP;void main(){vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;vec4 mvPosition=viewMatrix*w;gl_Position=projectionMatrix*mvPosition;
   #include <fog_vertex>
   }`,
    fragmentShader: `precision highp float;varying vec3 vP;uniform vec3 uZen;
   #include <fog_pars_fragment>
   ${COMMON}
   vec2 slopeN(vec2 u){float e=.008;float a=texture2D(tNoise,u).r;return vec2(a-texture2D(tNoise,u+vec2(e,0.)).r,a-texture2D(tNoise,u+vec2(0.,e)).r)/e;}
   void main(){float T=gParams.x;vec2 w=vP.xz;float dist=length(vFogW);vec3 V=-vFogW/dist;
    float inside=step(max(abs(w.x),abs(w.y)),${(WORLD / 2 - 1).toFixed(1)});float depth=inside>.5?-fieldAt(w).r:12.;depth+=vP.y;
    vec2 s=slopeN(w*.021+T*vec2(.008,.005))*.055+slopeN(w*.067-T*vec2(.013,-.009))*.04;
    float nearF=exp(-dist*.02);s+=slopeN(w*.21+T*vec2(.03,.022))*.03*nearF;s*=mix(.45,1.,smoothstep(0.,2.,depth));
    vec3 N=normalize(vec3(s.x,1.,s.y));
    float nv=max(dot(N,V),0.);float F=.025+.975*pow(1.-nv,5.);F=min(F,.82);
    vec3 Rf=reflect(-V,N);Rf.y=abs(Rf.y);
    vec3 skyc=mix(fogColor,uZen,1.-pow(1.-Rf.y,3.));float gs=max(dot(Rf,gSunDir),0.);
    skyc=mix(skyc,gFogSun,pow(gs,6.)*.6);
    float day=1.-gParams.y*.93;
    float light=(dot(gSunCol,vec3(.4))+.12)*day+.012;
    vec3 shallow=vec3(.07,.62,.56),mid=vec3(.012,.30,.40),deep=vec3(.006,.085,.19);
    vec3 body=mix(shallow,mid,smoothstep(.2,2.2,depth));body=mix(body,deep,smoothstep(1.8,9.,depth));
    body*=light*cloudShade(w,T);
    body+=vec3(.03,.42,.34)*gSunCol*pow(max(dot(-V,gSunDir),0.),3.)*max(s.x+s.y,0.)*1.5;
    vec3 c=mix(body,skyc,F);
    c+=gSunCol*(pow(gs,420.)*26.+pow(gs,70.)*.9);
    float a=mix(.3,.97,smoothstep(0.,3.,depth));a=max(a,F);
    float fn=texture2D(tNoise,w*.12+T*.02).r*.6+texture2D(tNoise,w*.42-T*.03).g*.4;
    float swell=sin(depth*3.4+T*1.15+texture2D(tNoise,w*.018).r*9.);
    float band=smoothstep(.62,1.,swell)*smoothstep(2.1,.15,depth)*smoothstep(.42,.62,fn);
    float edge=smoothstep(.34+.12*sin(T*1.1+w.x*.12),.0,depth)*smoothstep(.22,.52,fn+.12);
    float cap=smoothstep(.74,.86,fn)*smoothstep(.55,.8,texture2D(tNoise,w*.011+T*.004).r)*smoothstep(4.,9.,depth)*.7;
    float foam=clamp(band*.85+edge+cap,0.,1.);
    c=mix(c,vec3(.95,.99,1.)*(light*1.15+.02),foam);a=max(a,foam*.95);
    a*=smoothstep(-.02,.07,depth);
    gl_FragColor=vec4(haze(c,vFogW),a);}` });
  const geo = new THREE.CircleGeometry(1300, 64); geo.rotateX(-Math.PI / 2); const m = new THREE.Mesh(geo, mat); m.position.y = .02; m.renderOrder = 1; m.name = 'water'; scene.add(m);
  water.mesh = m; water.zen = mat.uniforms.uZen.value;
}

// ---------- grass, flowers ----------
export const lawns = [];
function bladeField({ count, tile, blades, seed, flower }) {
  const r = rng(seed), pos = [], idx = [], info = []; // info: height along blade, petal flag
  for (let b = 0; b < blades; b++) { const a = r() * 6.28, d = flower ? 0 : Math.sqrt(r()) * .3, ox = Math.cos(a) * d, oz = Math.sin(a) * d, f = r() * 3.14, w = flower ? .012 : .03 + r() * .022, h = (.62 + r() * .5), lean = flower ? .05 : .12 + r() * .24, la = r() * 6.28, o = pos.length / 3;
    const cx = Math.cos(f) * w, cz = Math.sin(f) * w, L = t => [ox + Math.cos(la) * lean * t * t, h * t, oz + Math.sin(la) * lean * t * t];
    for (const [t, k] of [[0, 1], [.5, .8]]) { const p = L(t); pos.push(p[0] - cx * k, p[1], p[2] - cz * k, p[0] + cx * k, p[1], p[2] + cz * k); info.push(t, 0, t, 0); }
    const p = L(1); pos.push(...p); info.push(1, 0); idx.push(o, o + 1, o + 3, o, o + 3, o + 2, o + 2, o + 3, o + 4);
    if (flower) for (let k = 0; k < 5; k++) { const q = pos.length / 3, t0 = k / 5 * 6.283, t1 = t0 + 1.0; pos.push(p[0], p[1] + .01, p[2], p[0] + Math.cos(t0) * .1, p[1] + .045, p[2] + Math.sin(t0) * .1, p[0] + Math.cos(t1) * .1, p[1] + .045, p[2] + Math.sin(t1) * .1); info.push(1, .4, 1, 1, 1, 1); idx.push(q, q + 1, q + 2); } }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => i % 3 === 1 ? 1 : 0), 3)); g.setAttribute('aInfo', new THREE.Float32BufferAttribute(info, 2)); g.setIndex(idx);
  const off = new Float32Array(count * 4); for (let i = 0; i < count; i++) off.set([r() * 512, r() * 512, r(), r()], i * 4); g.setAttribute('aOff', new THREE.InstancedBufferAttribute(off, 4)); g.instanceCount = count;
  const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), uTile = { value: tile };
  mat.onBeforeCompile = s => { fieldU(s); s.uniforms.uTile = uTile;
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aOff;attribute vec2 aInfo;uniform float uTile;varying vec3 vC;varying float vTr;\n` + COMMON)
      .replace('#include <begin_vertex>', `
     vec2 c=cameraPosition.xz;vec2 cell=mod(aOff.xy,uTile);vec2 w=c+mod(cell-c+uTile*.5,uTile)-uTile*.5;
     vec2 id=floor((w-cell)/uTile+.5);float r1=fract(aOff.z+id.x*.37+id.y*.71),r2=fract(aOff.w+id.x*.61+id.y*.23);
     vec4 f=fieldAt(w);float far=distance(w,c)/(uTile*.5);
     float keep=${flower ? 'step(.55,f.g)*step(.52,texture2D(tNoise,w*.02+.2).r)' : 'step(r1*.95+.03,f.g)'}*smoothstep(1.,.72,far);
     float a=r2*6.283;mat2 rt=mat2(cos(a),sin(a),-sin(a),cos(a));
     float sz=keep*${flower ? '(.42+.3*r1)' : '(.34+.55*r1)*(.75+.7*texture2D(tNoise,w*.03).r)'};
     vec3 p=position;p.xz=rt*p.xz;p*=vec3(${flower ? '1.,1.,1.' : '1.25,1.,1.25'})*sz;
     float t=gParams.x,bend=aInfo.x*aInfo.x*sz;float gust=texture2D(tNoise,w*.016-t*vec2(.028,.018)).r;
     p.xz+=vec2(.8,.5)*bend*((gust-.36)*1.25+sin(t*2.6+w.x*.7+w.y*.5+r1*3.)*.1);
     vec2 away=w-gPlayer.xz;float pd=length(away);p.xz+=away/max(pd,.05)*smoothstep(1.15,.2,pd)*bend*.9;p.y*=1.-.45*smoothstep(1.1,.2,pd);
     vec3 transformed=vec3(w.x,f.r-.03,w.y)+p;
     vec3 tone=grassTone(w)*cloudShade(w,t);vC=mix(tone*.5,tone*1.6+vec3(.02,.03,0.)+vec3(.05,.06,.02)*smoothstep(.5,.75,gust),aInfo.x);vTr=aInfo.x;
     ${flower ? `vec3 pc=r2<.3?vec3(.95,.82,.9):r2<.55?vec3(.95,.55,.06):r2<.8?vec3(.62,.2,.75):vec3(.9,.13,.14);if(aInfo.y>.2)vC=aInfo.y<.6?vec3(.9,.6,.08):pc*cloudShade(w,t);` : ''}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vC;varying float vTr;').replace('#include <map_fragment>', 'diffuseColor.rgb=vC;')
      .replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal);vec3 nonPerturbedNormal=normal;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=vC*gSunCol*pow(max(dot(normalize(vFogW),gSunDir),0.),4.)*vTr*.9;'); };
  mat.customProgramCacheKey = () => 'blade' + flower;
  const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.receiveShadow = true; scene.add(m); lawns.push({ m, g, count, uTile, tile, flower }); return m;
}
bladeField({ count: 30000, tile: 62, blades: 5, seed: 21, flower: false });
bladeField({ count: 1500, tile: 70, blades: 1, seed: 33, flower: true });
onQuality(q => lawns.forEach(l => { const k = q.grass; l.g.instanceCount = Math.floor(l.count * k); l.uTile.value = l.tile * (k < .3 ? .55 : k < .8 ? .76 : 1); }));

// ---------- minimap picture ----------
export function mapImage(size) {
  const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d'), im = x.createImageData(size, size), W = WORLD;
  const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) { const wx = (i / size - .5) * W, wz = (j / size - .5) * W, h = groundH(wx, wz), dv = Math.hypot(wx - VOLC.x, wz - VOLC.z); let c;
    if (h < 0) c = mix([92, 205, 200], [18, 70, 112], clamp(-h / 5, 0, 1));
    else { c = h < 1.2 ? [232, 208, 150] : mix([116, 158, 66], [62, 112, 52], fbm(wx * .05, wz * .05, 2)); const s = slopeAt(wx, wz); c = mix(c, [128, 118, 104], smooth(.5, .9, s)); c = mix(c, [58, 50, 52], smooth(44, 26, dv)); if (dv < 8) c = [255, 130, 40];
      if (Math.hypot(wx - MON.x, wz - MON.z) < 18) c = [160, 158, 148]; let p = 9; for (const q of PATHS) p = Math.min(p, polyDist(wx, wz, q)); if (p < 1.5) c = mix(c, [205, 170, 118], .75);
      const sh = clamp(1 + (groundH(wx - 1.2, wz - 1.2) - groundH(wx + 1.2, wz + 1.2)) * -.16, .55, 1.4); c = c.map(v => v * sh); }
    im.data.set([c[0], c[1], c[2], 255], (j * size + i) * 4); }
  x.putImageData(im, 0, 0); return { canvas: c, span: W };
}
