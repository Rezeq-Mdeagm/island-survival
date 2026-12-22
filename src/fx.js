// Particles, fire, smoke plumes, waterfall, ambient life, and the synthesised soundscape.
import * as THREE from 'three';
import { rand, rng, globalUniforms, noiseTex, clamp } from './core.js';
import { scene, sunState } from './engine.js';
import { M, Kit } from './kit.js';
import { groundH, VOLC, LAKE, FALLS, MON } from './terrain.js';

// ---------- pooled particles ----------
const MAX = 1400, P = { pos: new Float32Array(MAX * 3), col: new Float32Array(MAX * 4), size: new Float32Array(MAX), vel: new Float32Array(MAX * 3), life: new Float32Array(MAX), max: new Float32Array(MAX), k: new Array(MAX) };
const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(P.pos, 3)); geo.setAttribute('aCol', new THREE.BufferAttribute(P.col, 4)); geo.setAttribute('aSize', new THREE.BufferAttribute(P.size, 1));
const pScale = { value: 600 };
const pts = new THREE.Points(geo, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { uS: pScale },
  vertexShader: 'attribute vec4 aCol;attribute float aSize;varying vec4 vC;uniform float uS;void main(){vC=aCol;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=aSize<=0.?0.:clamp(aSize*uS/-p.z,1.,420.);}',
  // negative alpha encodes additive glow
  fragmentShader: 'varying vec4 vC;void main(){vec2 q=gl_PointCoord-.5;float d=length(q)*2.;float a=smoothstep(1.,.15,d)*abs(vC.a);if(a<.004)discard;gl_FragColor=vec4(vC.rgb*a,vC.a<0.?0.:a);}' }));
pts.frustumCulled = false; pts.renderOrder = 5; scene.add(pts);
const KIND = { // colours, size, end-size, gravity, drag, life, alpha (neg = glow)
  dust: { c: [0xb9a27c, 0xcdb891], s: .3, e: .75, g: -.6, d: 2.5, l: [.5, 1], a: .4 }, wood: { c: [0xd8a867, 0x9a6a3a, 0xf0c98a], s: .085, e: .05, g: -10, d: .4, l: [.5, 1], a: 1 },
  leaf: { c: [0x6fae3a, 0x4f8a2c, 0xa4c84a], s: .12, e: .09, g: -1.6, d: 1.8, l: [1, 2.2], a: 1 }, stone: { c: [0xb6b0a3, 0x86807a, 0x5f5b55], s: .1, e: .06, g: -12, d: .3, l: [.45, .9], a: 1 },
  spark: { c: [0xffc25a, 0xff8a2a, 0xfff0b0], s: .07, e: .01, g: -7, d: .6, l: [.25, .65], a: -1, hdr: 5 }, blood: { c: [0x9a1a14, 0x6e100c], s: .11, e: .05, g: -9, d: .5, l: [.3, .6], a: .9 },
  smoke: { c: [0x4a4642, 0x6b665f, 0x35322f], s: .8, e: 3.4, g: 1.1, d: 1.6, l: [1.4, 3], a: .5 }, fire: { c: [0xff9a2e, 0xffd26a, 0xff5a14], s: 1.1, e: .25, g: 1.5, d: 3, l: [.3, .75], a: -.9, hdr: 4 },
  water: { c: [0xe4fbff, 0xbdeaf5], s: .12, e: .2, g: -8, d: .6, l: [.4, .9], a: .7 }, metal: { c: [0xd9d9d4, 0xb87a50], s: .08, e: .05, g: -12, d: .3, l: [.4, .8], a: 1 }, sulfur: { c: [0xffe24a, 0xd9b41e], s: .1, e: .05, g: -10, d: .4, l: [.4, .9], a: 1 } };
for (const k of Object.values(KIND)) k.c = k.c.map(h => new THREE.Color(h));
let head = 0;
export function burst(x, y, z, n = 14, spread = 2.4, up = 2.6, kind = 'dust') { const K = KIND[kind] || KIND.dust, lit = K.a < 0 ? (K.hdr || 1) : .22 + sunState.day * .85;
  for (let i = 0; i < n; i++) { const k = head; head = (head + 1) % MAX; P.pos[k * 3] = x + rand(-.12, .12); P.pos[k * 3 + 1] = y + rand(-.12, .12); P.pos[k * 3 + 2] = z + rand(-.12, .12); P.vel[k * 3] = rand(-spread, spread); P.vel[k * 3 + 1] = rand(up * .15, up); P.vel[k * 3 + 2] = rand(-spread, spread);
    P.life[k] = P.max[k] = rand(...K.l); P.k[k] = K; const c = K.c[Math.random() * K.c.length | 0]; P.col[k * 4] = c.r * lit; P.col[k * 4 + 1] = c.g * lit; P.col[k * 4 + 2] = c.b * lit; P.scale = 1; } }
export function stepParticles(dt) { for (let i = 0; i < MAX; i++) { if (P.life[i] <= 0) { P.size[i] = 0; continue; } P.life[i] -= dt; const K = P.k[i], t = 1 - Math.max(P.life[i], 0) / P.max[i], dr = Math.exp(-K.d * dt);
    P.vel[i * 3] *= dr; P.vel[i * 3 + 2] *= dr; P.vel[i * 3 + 1] = P.vel[i * 3 + 1] * dr + K.g * dt; for (let j = 0; j < 3; j++) P.pos[i * 3 + j] += P.vel[i * 3 + j] * dt;
    if (K.g < -5) { const g = groundH(P.pos[i * 3], P.pos[i * 3 + 2]) + .04; if (P.pos[i * 3 + 1] < g) { P.pos[i * 3 + 1] = g; P.vel[i * 3 + 1] *= -.3; } }
    P.size[i] = K.s + (K.e - K.s) * t; P.col[i * 4 + 3] = K.a * (t < .1 ? t * 10 : 1 - (t - .1) / .9); }
  pScale.value = innerHeight * .85; geo.attributes.position.needsUpdate = geo.attributes.aCol.needsUpdate = geo.attributes.aSize.needsUpdate = true; }

// ---------- flames ----------
const flameMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...globalUniforms(), tNoise: { value: noiseTex } },
  vertexShader: `varying vec2 vU;varying float vS;void main(){vU=uv;vec4 o=modelMatrix*vec4(0.,0.,0.,1.);vS=o.x*3.1+o.z;float sx=length(modelMatrix[0].xyz),sy=length(modelMatrix[1].xyz);
   vec3 r=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]);r.y=0.;r=normalize(r);vec3 p=o.xyz+r*position.x*sx+vec3(0.,1.,0.)*position.y*sy;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
  fragmentShader: `varying vec2 vU;varying float vS;uniform sampler2D tNoise;uniform vec4 gParams;void main(){float t=gParams.x+vS;vec2 u=vU;float n=texture2D(tNoise,vec2(u.x*.35+vS,u.y*.32-t*.55)).r,m=texture2D(tNoise,vec2(u.x*.8-vS,u.y*.6-t*.95)).r;
   float x=(u.x-.5)*2.+(n-.5)*1.1*u.y;float w=mix(.62,.06,pow(clamp(u.y,0.,1.),.8));float body=smoothstep(w,w*.15,abs(x))*smoothstep(0.,.1,u.y);float a=smoothstep(.12,.62,body*(1.25-u.y)+(m-.5)*.75*(.25+u.y));
   vec3 c=mix(vec3(1.7,.22,.02),vec3(3.6,1.45,.2),smoothstep(.2,.75,a));c=mix(c,vec3(5.,3.8,1.7),smoothstep(.75,1.,a)*(1.-u.y));gl_FragColor=vec4(c*a,1.);}` });
const flameGeo = new THREE.PlaneGeometry(1, 1).translate(0, .5, 0);
export function makeFlame(w = .8, h = 1.2) { const m = new THREE.Mesh(flameGeo, flameMat); m.scale.set(w, h, w); m.renderOrder = 4; m.name = 'flame'; return m; }

// ---------- looping smoke / mist, animated entirely on the GPU ----------
export function plume({ x, y, z, n = 40, rise = 30, life = 14, size = [4, 18], spread = 2, drift = [6, 2], color = 0x6a625e, glow = 0x000000, alpha = .5 }) {
  const r = rng(x * 7 + z | 0), a = new Float32Array(n * 3), s = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const t = r() * 6.28, d = Math.sqrt(r()) * spread; a.set([Math.cos(t) * d, 0, Math.sin(t) * d], i * 3); s.set([i / n, r(), r(), r()], i * 4); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('aS', new THREE.BufferAttribute(s, 4));
  const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: true, uniforms: { ...globalUniforms(), fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }, fogNear: { value: 0 }, fogFar: { value: 0 }, tNoise: { value: noiseTex }, uP: { value: new THREE.Vector4(rise, life, size[0], size[1]) }, uD: { value: new THREE.Vector2(...drift) }, uC: { value: new THREE.Color(color) }, uG: { value: new THREE.Color(glow) }, uA: { value: alpha }, uS: pScale },
    vertexShader: `#include <fog_pars_vertex>
   attribute vec4 aS;uniform vec4 uP;uniform vec2 uD;uniform float uS;varying float vT;varying vec2 vR;void main(){float t=fract(aS.x+gParams.x/uP.y);vT=t;vR=aS.yz*6.;float k=t*t*.6+t*.4;vec3 p=position*(1.+t*2.6)+vec3(uD.x*k,uP.x*(1.-pow(1.-t,1.6)),uD.y*k)+(aS.yzw-.5)*uP.w*.35*t;
   vec4 mvPosition=viewMatrix*(modelMatrix*vec4(p,1.));gl_Position=projectionMatrix*mvPosition;gl_PointSize=clamp(mix(uP.z,uP.w,t)*uS/-mvPosition.z,1.,512.);
   #include <fog_vertex>
   }`,
    fragmentShader: `#include <fog_pars_fragment>
   uniform sampler2D tNoise;uniform vec3 uC,uG;uniform float uA;varying float vT;varying vec2 vR;void main(){vec2 q=gl_PointCoord-.5;float n=texture2D(tNoise,q*.55+vR+gParams.x*.01).r;float d=length(q)*2.;float a=smoothstep(1.,.1,d+(n-.5)*.9)*uA*smoothstep(0.,.1,vT)*pow(clamp(1.-vT,0.,1.),1.2);if(a<.004)discard;
   float lit=.5+.5*dot(normalize(vec3(q.x,-q.y,.4)),gSunDir);vec3 c=uC*(gSunCol*lit*1.1+vec3(.16,.19,.25)*(1.-gParams.y*.75));c+=uG*pow(clamp(1.-vT,0.,1.),4.);gl_FragColor=vec4(haze(c,vFogW),a);}` }));
  m.position.set(x, y, z); m.frustumCulled = false; m.renderOrder = 3; scene.add(m); return m;
}

// ---------- waterfall ----------
{ const pos = [], uv = [], idx = [], W = 3.6, rows = 44, cols = 8, z0 = FALLS.z + 4, z1 = LAKE.z - 11; let len = 0, py = null;
  for (let i = 0; i <= rows; i++) { const z = z0 + (z1 - z0) * i / rows; for (let j = 0; j <= cols; j++) { const s = (j / cols - .5) * 2, x = FALLS.x + s * W * (.8 + i / rows * .35) + Math.sin(i * .5) * .12; let h = -9; for (let k = 0; k < 7; k++) h = Math.max(h, groundH(x + (k - 3) * .5, z - (k % 3) * .3)); const y = Math.max(h + .32 - Math.abs(s) ** 4 * .4, .03); if (j === cols >> 1) { if (py !== null) len += Math.hypot(y - py, (z1 - z0) / rows); py = y; } pos.push(x, y, z); uv.push(j / cols, len); } }
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) { const a = i * (cols + 1) + j; idx.push(a, a + cols + 1, a + 1, a + 1, a + cols + 1, a + cols + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, fog: true, side: THREE.DoubleSide, depthWrite: false, uniforms: { ...globalUniforms(), fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 }, fogNear: { value: 0 }, fogFar: { value: 0 }, tNoise: { value: noiseTex } },
    vertexShader: `#include <fog_pars_vertex>
   varying vec2 vU;varying float vSt;void main(){vU=uv;vSt=1.-abs(normal.y);vec4 mvPosition=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mvPosition;
   #include <fog_vertex>
   }`,
    fragmentShader: `#include <fog_pars_fragment>
   varying vec2 vU;varying float vSt;uniform sampler2D tNoise;void main(){float t=gParams.x;float a=texture2D(tNoise,vec2(vU.x*1.7,vU.y*.021-t*.2)).r,b=texture2D(tNoise,vec2(vU.x*4.1+.3,vU.y*.034-t*.36)).r;float s=a*.6+b*.5;float foam=smoothstep(.36,.66,s+vSt*.12);float e=smoothstep(0.,.16+a*.1,vU.x)*smoothstep(1.,.84-a*.1,vU.x);
   vec3 L=gSunCol*.95+vec3(.14,.18,.24)*(1.-gParams.y*.7);vec3 c=mix(vec3(.13,.5,.56),vec3(.95,1.,1.),foam)*L;gl_FragColor=vec4(haze(c,vFogW),e*mix(.6,.96,foam));}` })); m.renderOrder = 2; scene.add(m);
  plume({ x: FALLS.x, y: .2, z: LAKE.z - 15.5, n: 26, rise: 4.5, life: 4, size: [2.4, 6], spread: 3, drift: [0, 5], color: 0xf2fbff, alpha: .34 }); }
plume({ x: VOLC.x, y: VOLC.lava + 1, z: VOLC.z, n: 54, rise: 62, life: 26, size: [9, 42], spread: 4, drift: [44, 14], color: 0x6f6864, glow: 0x5a1606, alpha: .62 });
{ // crater lake of lava
  const m = new THREE.Mesh(new THREE.CircleGeometry(VOLC.crater + 2.5, 40).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: { ...globalUniforms(), tNoise: { value: noiseTex } }, vertexShader: 'varying vec2 vP;void main(){vP=position.xz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader: 'varying vec2 vP;uniform sampler2D tNoise;uniform vec4 gParams;void main(){float t=gParams.x*.012;vec2 w=vec2(texture2D(tNoise,vP*.05+t).r,texture2D(tNoise,vP*.05-t+.5).r)*.35;float c=texture2D(tNoise,vP*.075+w+t).a;float k=smoothstep(.42,.02,c);gl_FragColor=vec4(mix(vec3(.12,.012,.004),vec3(4.8,1.15,.1),k)+vec3(.5,.06,0.),1.);}' })); m.position.set(VOLC.x, VOLC.lava, VOLC.z); scene.add(m); }

// ---------- fireflies by night, pollen by day ----------
{ const n = 170, r = rng(3), a = new Float32Array(n * 3), s = new Float32Array(n); for (let i = 0; i < n; i++) { a.set([r() * 44, r(), r() * 44], i * 3); s[i] = r(); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(a, 3)); g.setAttribute('aR', new THREE.BufferAttribute(s, 1));
  const u = { ...globalUniforms(), uS: pScale }; const m = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: u,
    vertexShader: 'attribute float aR;uniform vec4 gParams;uniform float uS;varying float vG;varying float vN;void main(){float t=gParams.x;vec3 p=position;p.x+=sin(t*.35+aR*40.)*2.2;p.z+=cos(t*.28+aR*70.)*2.2;vec2 c=cameraPosition.xz;p.xz=c+mod(p.xz-c+22.,44.)-22.;p.y=cameraPosition.y-1.5+position.y*mix(5.,2.4,gParams.y)+sin(t*.8+aR*30.)*.35;float b=pow(.5+.5*sin(t*(1.+aR)+aR*60.),3.);vN=gParams.y;vG=mix(.22,b,vN);vec4 v=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*v;gl_PointSize=clamp(mix(.022,.13,vN)*uS/-v.z,1.,30.)*smoothstep(.4,1.6,-v.z);}',
    fragmentShader: 'varying float vG;varying float vN;uniform vec3 gSunCol;void main(){float d=length(gl_PointCoord-.5)*2.;float a=smoothstep(1.,0.,d);gl_FragColor=vec4(mix(gSunCol*.9,vec3(2.4,3.2,.5),vN)*a*a*vG,1.);}' })); m.frustumCulled = false; m.renderOrder = 6; scene.add(m); }

// ---------- gulls and butterflies ----------
function flock({ n, size, home, rad, hgt, speed, flap, colors, night = false }) {
  const g = new THREE.InstancedBufferGeometry(), S = size; // two bent wings and a slim body
  g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -.32, 1, 0, -.12, .5, 0, .2, 0, 0, -.32, .5, 0, .2, 0, 0, .2, 0, 0, -.32, -.5, 0, .2, -1, 0, -.12, 0, 0, -.32, 0, 0, .2, -.5, 0, .2, 0, 0, -.55, .09, .02, 0, 0, 0, .5, 0, 0, -.55, 0, 0, .5, -.09, .02, 0].map(v => v * S), 3));
  const r = rng(n * 7), a = new Float32Array(n * 4), b = new Float32Array(n * 3), c = new THREE.Color(); for (let i = 0; i < n; i++) { const h = home[i % home.length]; a.set([h[0] + r.range(-1, 1) * rad * .4, r.range(...hgt) + (h[2] ?? 0), h[1] + r.range(-1, 1) * rad * .4, r()], i * 4); c.set(colors[i % colors.length]); b.set([c.r, c.g, c.b], i * 3); }
  g.setAttribute('aI', new THREE.InstancedBufferAttribute(a, 4)); g.setAttribute('aC', new THREE.InstancedBufferAttribute(b, 3)); g.instanceCount = n;
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...globalUniforms(), uK: { value: new THREE.Vector4(rad, speed, flap, S) } }, vertexShader: 'attribute vec4 aI;attribute vec3 aC;uniform vec4 gParams,uK;varying vec3 vC;void main(){float t=gParams.x*uK.y*(.7+aI.w*.6)+aI.w*50.;float rr=uK.x*(.5+aI.w*.6);vec3 o=aI.xyz+vec3(cos(t)*rr,sin(t*2.3)*uK.x*.09,sin(t*1.15)*rr);vec2 d=normalize(vec2(-sin(t),1.15*cos(t*1.15)));float f=sin(gParams.x*uK.z*(.8+aI.w*.4)+aI.w*9.);vec3 p=position;float w=abs(p.x);p.y+=w*f*.75;p.x*=1.-abs(f)*.22;vec3 q=vec3(d.y*p.x+d.x*-p.z,p.y,-d.x*p.x+d.y*-p.z);vC=aC*(.75+.4*f);gl_Position=projectionMatrix*viewMatrix*vec4(o+q,1.);}', fragmentShader: 'varying vec3 vC;uniform vec3 gSunCol;uniform vec4 gParams;void main(){gl_FragColor=vec4(vC*(gSunCol*.7+vec3(.24,.28,.34)*(1.-gParams.y*.8)),1.);}' }));
  m.frustumCulled = false; scene.add(m); return m; }
flock({ n: 16, size: .75, home: [[10, 120, 0], [94, 44, 0], [-90, 60, 0]], rad: 26, hgt: [15, 27], speed: .22, flap: 5.5, colors: [0xffffff, 0xe6ebf0] });
flock({ n: 26, size: .1, home: [[-8, 54, groundH(-8, 54)], [16, 24, groundH(16, 24)], [30, 2, groundH(30, 2)], [-40, 30, groundH(-40, 30)], [-4, 78, groundH(-4, 78)]], rad: 6, hgt: [.7, 1.8], speed: .5, flap: 15, colors: [0xff9a2e, 0x5ab8ff, 0xffe45a, 0xe86ad0] });

// ---------- expanding shock ring ----------
const rings = [], ringGeo = new THREE.RingGeometry(.82, 1, 48).rotateX(-Math.PI / 2);
export function shockwave(x, y, z, r = 9) { const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 1.8, .8), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); m.position.set(x, y, z); scene.add(m); rings.push({ m, t: 0, r }); }
export function stepRings(dt) { for (let i = rings.length - 1; i >= 0; i--) { const k = rings[i]; k.t += dt * 2.6; k.m.scale.setScalar(.3 + k.r * (1 - (1 - k.t) ** 3)); k.m.material.opacity = (1 - k.t) * .8; if (k.t >= 1) { scene.remove(k.m); k.m.material.dispose(); rings.splice(i, 1); } } }

// ---------- sound ----------
let ac = null, master, amb; export const audio = { on: true };
const ctx = () => { if (!ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); master = ac.createGain(); master.connect(ac.destination); } if (ac.state === 'suspended') ac.resume(); master.gain.value = audio.on ? 1 : 0; return ac; };
export function blip(f = 440, d = .07, type = 'sine', g = .05) { try { const a = ctx(), o = a.createOscillator(), n = a.createGain(); o.type = type; o.frequency.value = f; n.gain.setValueAtTime(g, a.currentTime); n.gain.exponentialRampToValueAtTime(.0001, a.currentTime + d); o.connect(n).connect(master); o.start(); o.stop(a.currentTime + d); } catch (e) { } }
export function noiseBurst(d = .18, g = .16, fc = 900, type = 'lowpass', pow = 1) { try { const a = ctx(), len = a.sampleRate * d | 0, b = a.createBuffer(1, len, a.sampleRate), c = b.getChannelData(0); for (let i = 0; i < len; i++) c[i] = (Math.random() * 2 - 1) * (1 - i / len) ** pow; const s = a.createBufferSource(), f = a.createBiquadFilter(), n = a.createGain(); s.buffer = b; f.type = type; f.frequency.value = fc; n.gain.value = g; s.connect(f).connect(n).connect(master); s.start(); } catch (e) { } }
export const gunSound = (big = false) => { noiseBurst(big ? .4 : .2, big ? .3 : .2, big ? 700 : 1700, 'lowpass', 3); blip(big ? 62 : 95, .13, 'square', .08); };
export const boomSound = () => { noiseBurst(1.4, .5, 300, 'lowpass', 2); blip(42, .9, 'sine', .28); };
export const chopSound = () => { noiseBurst(.09, .22, 750, 'bandpass', 2); blip(150, .08, 'triangle', .12); };
export const mineSound = () => { noiseBurst(.06, .14, 3200, 'bandpass', 2); blip(1250 + Math.random() * 300, .11, 'triangle', .05); blip(210, .06, 'square', .04); };
export const stepSound = wet => noiseBurst(wet ? .16 : .07, wet ? .06 : .035, wet ? 1500 : 480, 'lowpass', 2);
let chirp = 3;
export function ambient(dt, p, playing) { if (!ac || !playing) return; if (!amb) { try { const len = ac.sampleRate * 4, b = ac.createBuffer(1, len, ac.sampleRate), c = b.getChannelData(0); let l = 0; for (let i = 0; i < len; i++) { l = l * .97 + (Math.random() * 2 - 1) * .03; c[i] = l * 6; } for (let i = 0; i < 4000; i++) c[i] = c[i] * i / 4000 + c[len - 4000 + i] * (1 - i / 4000); const mk = f => { const s = ac.createBufferSource(), q = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = b; s.loop = true; s.loopEnd = (len - 4000) / ac.sampleRate; q.type = 'lowpass'; q.frequency.value = f; g.gain.value = 0; s.connect(q).connect(g).connect(master); s.start(); return g; }; amb = { sea: mk(900), wind: mk(320), fall: mk(2600) }; } catch (e) { return; } }
  const t = performance.now() / 1000, shore = clamp(1 - Math.abs(groundH(p.x, p.z) - .3) / 3.2, 0, 1), fd = Math.hypot(p.x - FALLS.x, p.z - LAKE.z + 16); amb.sea.gain.value = .015 + shore * (.13 + .08 * Math.sin(t * .9)); amb.wind.gain.value = .05 + .03 * Math.sin(t * .21) + clamp(p.y / 60, 0, .3); amb.fall.gain.value = clamp(1 - fd / 34, 0, 1) ** 2 * .22;
  chirp -= dt; if (chirp < 0) { if (sunState.night > .5) { chirp = rand(.5, 1.6); for (let i = 0; i < 3; i++) setTimeout(() => blip(4300, .03, 'sine', .006), i * 55); } else { chirp = rand(1.5, 6); const f = rand(1900, 3300); for (let i = 0; i < 2 + Math.random() * 3; i++) setTimeout(() => blip(f + rand(-300, 400), .07, 'sine', .009), i * 95); } } }
