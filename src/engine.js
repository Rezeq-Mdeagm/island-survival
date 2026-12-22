// Renderer, sky dome, day/night lighting, image-based light and post effects.
import * as THREE from 'three';
import { G, globalUniforms, noiseTex, clamp, smooth, lerp } from './core.js';

export const isTouch = matchMedia('(pointer:coarse)').matches;
export const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.NoToneMapping; // done in the final post pass
renderer.info.autoReset = false;
export const scene = new THREE.Scene(); scene.fog = new THREE.FogExp2(0xa8cfe4, .005);
export const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, .08, 1500);
camera.rotation.order = 'YXZ'; scene.add(camera);

const hemi = new THREE.HemisphereLight(0xcfe8ff, 0x6a7a4a, 1); scene.add(hemi);
export const sun = new THREE.DirectionalLight(0xffe3b3, 3); sun.castShadow = true;
sun.shadow.camera.near = 1; sun.shadow.camera.far = 260; sun.shadow.bias = -.0006; sun.shadow.normalBias = .06;
scene.add(sun, sun.target);

// ---------- sky ----------
const skyU = { ...globalUniforms(), tNoise: { value: noiseTex }, uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() },
  uCloudLit: { value: new THREE.Color() }, uCloudDark: { value: new THREE.Color() }, uRealSun: { value: new THREE.Vector3() },
  uMoon: { value: new THREE.Vector3() }, uDisc: { value: 1 }, uSunC: { value: new THREE.Color() } };
const skyMat = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: true, uniforms: skyU,
  vertexShader: `varying vec3 vD;void main(){vD=position;vec4 p=projectionMatrix*mat4(mat3(viewMatrix))*vec4(position,1.);gl_Position=p.xyww;gl_Position.z*=.99999;}`,
  fragmentShader: `precision highp float;varying vec3 vD;uniform vec3 uZen,uHor,uCloudLit,uCloudDark,uRealSun,uMoon,gFogSun,uSunC;uniform vec4 gParams;uniform float uDisc;uniform sampler2D tNoise;
  float h3(vec3 p){p=fract(p*vec3(.1031,.11369,.13787));p+=dot(p,p.yzx+19.19);return fract((p.x+p.y)*p.z);}
  float cl(vec2 u){return texture2D(tNoise,u).r*.55+texture2D(tNoise,u*2.7+.31).r*.3+texture2D(tNoise,u*7.1-.17).r*.15;}
  void main(){vec3 d=normalize(vD);float y=max(d.y,0.);
   vec3 c=mix(uHor,uZen,1.-pow(1.-y,3.6));
   float sd=dot(d,uRealSun),s=max(sd,0.);
   c=mix(c,gFogSun,pow(s,5.)*.75*(1.-smoothstep(0.,.55,y))*(1.-gParams.y));
   c+=uSunC*(pow(s,26.)*.22+pow(s,240.)*.7);
   float night=gParams.y;
   if(night>.01){
    vec3 q=d*170.,id=floor(q);float r=h3(id);vec3 f=fract(q)-.5;
    float star=step(.9935,r)*smoothstep(.42,.0,length(f))*(.55+.45*sin(gParams.x*2.+r*900.));
    float band=pow(texture2D(tNoise,vec2(d.x*.5+d.y*.3,d.z*.5)).r,2.)*smoothstep(.55,0.,abs(dot(d,normalize(vec3(.6,.35,-.7)))));
    c+=(vec3(.8,.9,1.)*star*2.2+vec3(.22,.26,.5)*band*.55)*night*smoothstep(0.,.2,d.y);
    float m=dot(d,uMoon);float disc=smoothstep(.99885,.9991,m);
    float crat=.75+.4*texture2D(tNoise,d.xy*9.).b;
    c+=(vec3(.95,.97,1.)*disc*2.4*crat*uDisc+vec3(.3,.42,.75)*(pow(max(m,0.),300.)*.8+pow(max(m,0.),18.)*.16))*night;
   }
   c+=uSunC*smoothstep(.99935,.99965,sd)*24.*uDisc;
   if(d.y>.015){vec2 u=d.xz/(d.y+.16)*.085+gParams.x*vec2(.0011,.0006);
    float n=cl(u);float cov=smoothstep(.5,.76,n);
    vec2 toS=normalize(uRealSun.xz+.0001)*.018;float n2=cl(u+toS);
    float lit=clamp(.55+(n-n2)*4.5,0.,1.);
    vec3 cc=mix(uCloudDark,uCloudLit,lit);cc+=uSunC*pow(s,10.)*(1.-cov)*.8;
    c=mix(c,cc,cov*.92*smoothstep(.015,.16,d.y));}
   c=mix(uHor*.85,c,smoothstep(-.06,.015,d.y));
   gl_FragColor=vec4(min(c,vec3(30.)),1.);}` });
const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), skyMat); sky.frustumCulled = false; sky.renderOrder = 50; scene.add(sky);
const envScene = new THREE.Scene(); { const m = new THREE.Mesh(sky.geometry, skyMat); m.frustumCulled = false; envScene.add(m); }
const pmrem = new THREE.PMREMGenerator(renderer); let envRT = null, envDay = -9;
function updateEnv(dayT) {
  if (Math.abs(dayT - envDay) < .025) return; envDay = dayT; skyU.uDisc.value = 0;
  const rt = pmrem.fromScene(envScene, .02, .1, 10); skyU.uDisc.value = 1;
  if (envRT) envRT.dispose(); envRT = rt; scene.environment = rt.texture;
}

// ---------- time of day ----------
const col = h => new THREE.Color(h);
const KEYS = [ // by sun height
  { h: -.28, zen: col(0x0b1738), hor: col(0x263f70), fs: col(0x24406f), lit: col(0x33456f), dark: col(0x0c142b), sun: col(0xff7a35), hs: 3.4, hc: col(0x6d90d8), gc: col(0x2c3a50) },
  { h: -.05, zen: col(0x26356f), hor: col(0xc06a63), fs: col(0xff7a3c), lit: col(0xff9d78), dark: col(0x483a62), sun: col(0xff6a28), hs: 2.3, hc: col(0x8d86c4), gc: col(0x4a3d40) },
  { h: .12, zen: col(0x4a80cc), hor: col(0xf6b98a), fs: col(0xffa257), lit: col(0xffd9b0), dark: col(0x9a86a3), sun: col(0xff9a4a), hs: 2.3, hc: col(0xb9c0ea), gc: col(0x7a6a4c) },
  { h: .4, zen: col(0x2f7fd8), hor: col(0xb4e0f2), fs: col(0xffe6b8), lit: col(0xffffff), dark: col(0xa3b9d2), sun: col(0xffe2b0), hs: 2.3, hc: col(0xc0e0ff), gc: col(0x76804c) },
  { h: 1, zen: col(0x2a7ddb), hor: col(0xaee2f5), fs: col(0xfff1cf), lit: col(0xffffff), dark: col(0xa9c0da), sun: col(0xfff0d2), hs: 2.4, hc: col(0xc4e4ff), gc: col(0x7d8850) }];
const cur = Object.fromEntries(['zen', 'hor', 'fs', 'lit', 'dark', 'sun', 'hc', 'gc'].map(k => [k, new THREE.Color()]));
export const sunState = { zen: cur.zen, h: 1, day: 1, night: 0, dir: new THREE.Vector3() };
const tmp = new THREE.Vector3(), realSun = new THREE.Vector3(), moon = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3();
export function setTime(dayT, focus, time) {
  const a = (dayT - .25) * Math.PI * 2, h = Math.sin(a);
  realSun.set(Math.cos(a) * .92, h, -.42).normalize(); moon.set(-Math.cos(a) * .8, Math.max(-h, .02) + .12, -.5).normalize();
  let i = 0; while (i < KEYS.length - 2 && h > KEYS[i + 1].h) i++;
  const A = KEYS[i], B = KEYS[i + 1], t = smooth(A.h, B.h, h);
  for (const k in cur) cur[k].lerpColors(A[k], B[k], t);
  const night = 1 - smooth(-.24, -.02, h), day = smooth(-.12, .25, h);
  const sI = smooth(-.03, .22, h) * 4.4, mI = smooth(-.05, -.2, h) * 1.9, useSun = h > -.04;
  const dir = useSun ? realSun : moon; sunState.h = h; sunState.day = day; sunState.night = night; sunState.dir.copy(dir);
  sun.intensity = useSun ? sI : mI; if (useSun) sun.color.copy(cur.sun); else sun.color.set(0x8fb4ff);
  hemi.intensity = lerp(A.hs, B.hs, t); hemi.color.copy(cur.hc); hemi.groundColor.copy(cur.gc);
  scene.environmentIntensity = .9 + night * .5;
  scene.fog.color.copy(cur.hor);
  skyU.uZen.value.copy(cur.zen); skyU.uHor.value.copy(cur.hor); skyU.uCloudLit.value.copy(cur.lit); skyU.uCloudDark.value.copy(cur.dark);
  skyU.uRealSun.value.copy(realSun); skyU.uMoon.value.copy(moon); skyU.uSunC.value.copy(cur.sun).multiplyScalar(smooth(-.14, .05, h));
  G.sunDir.set([dir.x, dir.y, dir.z]);
  const sc = useSun ? cur.sun : sun.color, si = useSun ? sI / 4.4 : .34; G.sunCol.set([sc.r * si, sc.g * si, sc.b * si]);
  G.fogSun.set([cur.fs.r, cur.fs.g, cur.fs.b]); G.params[0] = time; G.params[1] = night; G.params[2] = .0036 + (1 - day) * .0012;
  // shadow frustum follows the focus point, snapped to texels so edges never shimmer
  const cam = sun.shadow.camera, texel = (cam.right - cam.left) / sun.shadow.mapSize.x;
  right.set(0, 1, 0).cross(dir).normalize(); up.copy(dir).cross(right);
  const px = Math.round(focus.dot(right) / texel) * texel, py = Math.round(focus.dot(up) / texel) * texel, pz = focus.dot(dir);
  tmp.set(0, 0, 0).addScaledVector(right, px).addScaledVector(up, py).addScaledVector(dir, pz);
  sun.target.position.copy(tmp); sun.position.copy(tmp).addScaledVector(dir, 130);
  updateEnv(dayT);
}

// ---------- post processing ----------
const quad = new THREE.Mesh(new THREE.BufferGeometry(), null); quad.frustumCulled = false;
quad.geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
const qScene = new THREE.Scene(); qScene.add(quad); const qCam = new THREE.Camera();
const VS = 'varying vec2 vU;void main(){vU=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}';
const pass = (fs, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'precision highp float;varying vec2 vU;' + fs, uniforms, depthTest: false, depthWrite: false, ...extra });
const T = () => ({ value: null }), V2 = () => ({ value: new THREE.Vector2() });
const mBright = pass(`uniform sampler2D t;uniform vec2 px;void main(){vec3 c=min(texture2D(t,vU+px*vec2(-.5,-.5)).rgb,vec3(18.))+min(texture2D(t,vU+px*vec2(.5,-.5)).rgb,vec3(18.))+min(texture2D(t,vU+px*vec2(-.5,.5)).rgb,vec3(18.))+min(texture2D(t,vU+px*vec2(.5,.5)).rgb,vec3(18.));c*=.25;
 float l=max(c.r,max(c.g,c.b));gl_FragColor=vec4(c*smoothstep(.95,2.1,l),1.);}`, { t: T(), px: V2() });
const mDown = pass(`uniform sampler2D t;uniform vec2 px;void main(){vec3 c=texture2D(t,vU).rgb*4.;c+=texture2D(t,vU-px).rgb+texture2D(t,vU+px).rgb+texture2D(t,vU+vec2(px.x,-px.y)).rgb+texture2D(t,vU-vec2(px.x,-px.y)).rgb;gl_FragColor=vec4(c/8.,1.);}`, { t: T(), px: V2() });
const mUp = pass(`uniform sampler2D t;uniform vec2 px;void main(){vec3 c=(texture2D(t,vU+vec2(px.x,0.)).rgb+texture2D(t,vU-vec2(px.x,0.)).rgb+texture2D(t,vU+vec2(0.,px.y)).rgb+texture2D(t,vU-vec2(0.,px.y)).rgb)*2.;c+=texture2D(t,vU+px).rgb+texture2D(t,vU-px).rgb+texture2D(t,vU+vec2(px.x,-px.y)).rgb+texture2D(t,vU-vec2(px.x,-px.y)).rgb;gl_FragColor=vec4(c/12.,1.);}`,
  { t: T(), px: V2() }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
const mRays = pass(`uniform sampler2D t;uniform vec2 sun;void main(){vec2 d=(sun-vU)/22.;float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.98,78.2)))*43758.5);vec2 u=vU+d*j;vec3 c=vec3(0.);float w=1.;for(int i=0;i<20;i++){c+=min(texture2D(t,u).rgb,vec3(2.5))*w;w*=.93;u+=d;}gl_FragColor=vec4(c/20.,1.);}`, { t: T(), sun: V2() });
const mFinal = pass(`uniform sampler2D tC,tB,tR;uniform float bloom,rays,hurt,time,exposure,rad,wet;uniform vec2 res;
 vec3 aces(vec3 v){const mat3 A=mat3(.59719,.07600,.02840,.35458,.90834,.13383,.04823,.01566,.83777);const mat3 B=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);v=A*v;v=(v*(v+.0245786)-.000090537)/(v*(.983729*v+.4329510)+.238081);return clamp(B*v,0.,1.);}
 void main(){vec2 q=vU-.5;float r2=dot(q,q);vec2 u=vU;
 vec3 c=max(texture2D(tC,u).rgb,vec3(0.));
 if(hurt>.01||rad>.01){vec2 o=q*r2*(.03*hurt+.022*rad);c.r=texture2D(tC,u+o).r;c.b=texture2D(tC,u-o).b;}
 c+=texture2D(tB,u).rgb*bloom;c+=texture2D(tR,u).rgb*rays;
 c=aces(c*exposure);
 float l=dot(c,vec3(.2126,.7152,.0722));c=mix(vec3(l),c,1.13);
 c=mix(c,c*c*(3.-2.*c),.22);c+=vec3(-.006,.002,.014)*(1.-l)*(1.-l);
 c*=1.-r2*.62;
 c=mix(c,vec3(.55,.02,.01),clamp(hurt*r2*2.6,0.,.75));
 c=mix(c,vec3(.35,.75,.12)*(.4+l),clamp(rad*r2*1.1,0.,.5));
 c=pow(max(c,0.),vec3(1./2.2));
 c+=(fract(sin(dot(gl_FragCoord.xy+time,vec2(12.9898,78.233)))*43758.5453)-.5)*.014;
 gl_FragColor=vec4(c,1.);}`,
  { tC: T(), tB: T(), tR: T(), bloom: { value: .5 }, rays: { value: 0 }, hurt: { value: 0 }, rad: { value: 0 }, wet: { value: 0 }, time: { value: 0 }, exposure: { value: 1.05 }, res: V2() });
const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); black.needsUpdate = true;
export const post = mFinal.uniforms;

let rtMain = null, chain = [], rtRays = null;
export const Q = { tier: 'high', bloom: true, rays: true, shadowEvery: 1, pixRatio: 1 };
const TIERS = {
  low: { dpr: 1, msaa: 0, bloom: false, rays: false, shadow: 0, range: 40, every: 1, grass: .16 },
  medium: { dpr: 1.4, msaa: 2, bloom: true, rays: false, shadow: 1024, range: 42, every: 2, grass: .42 },
  high: { dpr: 1.8, msaa: 4, bloom: true, rays: true, shadow: 2048, range: 58, every: 1, grass: 1 } };
const listeners = []; export const onQuality = f => listeners.push(f);
export function setQuality(tier) {
  const q = TIERS[tier] || TIERS.high; Object.assign(Q, q, { tier: TIERS[tier] ? tier : 'high' });
  Q.pixRatio = Math.min(devicePixelRatio || 1, q.dpr);
  sun.castShadow = q.shadow > 0;
  if (q.shadow) { sun.shadow.mapSize.set(q.shadow, q.shadow); const c = sun.shadow.camera; c.left = c.bottom = -q.range; c.right = c.top = q.range; c.updateProjectionMatrix();
    if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } }
  resize(); listeners.forEach(f => f(Q));
}
export function setPixelRatio(r) { Q.pixRatio = r; resize(); }
export function resize() {
  const w = innerWidth, h = innerHeight; camera.aspect = w / h; camera.updateProjectionMatrix();
  renderer.setPixelRatio(Q.pixRatio); renderer.setSize(w, h);
  const W = Math.max(2, Math.floor(w * Q.pixRatio)), H = Math.max(2, Math.floor(h * Q.pixRatio));
  [rtMain, rtRays, ...chain].forEach(r => r?.dispose()); chain = []; rtRays = null;
  const o = { type: THREE.HalfFloatType, depthBuffer: false };
  rtMain = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: Q.msaa || 0 });
  if (Q.bloom) { let a = W >> 1, b = H >> 1; for (let i = 0; i < 5 && a > 8 && b > 8; i++) { chain.push(new THREE.WebGLRenderTarget(a, b, o)); a >>= 1; b >>= 1; } }
  if (Q.rays) rtRays = new THREE.WebGLRenderTarget(W >> 2, H >> 2, o);
}
addEventListener('resize', resize);
const draw = (mat, target, clear = true) => { quad.material = mat; renderer.setRenderTarget(target); renderer.autoClear = clear; renderer.render(qScene, qCam); renderer.autoClear = true; };
let frame = 0; const sp = new THREE.Vector3(), fw = new THREE.Vector3();
export function renderFrame() {
  frame++; renderer.info.reset();
  renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = sun.castShadow && frame % Q.every === 0 || frame < 4;
  renderer.setRenderTarget(rtMain); renderer.render(scene, camera);
  post.tC.value = rtMain.texture; post.tB.value = post.tR.value = black; post.rays.value = 0;
  if (chain.length) {
    mBright.uniforms.t.value = rtMain.texture; mBright.uniforms.px.value.set(1 / rtMain.width, 1 / rtMain.height); draw(mBright, chain[0]);
    for (let i = 1; i < chain.length; i++) { mDown.uniforms.t.value = chain[i - 1].texture; mDown.uniforms.px.value.set(1 / chain[i - 1].width, 1 / chain[i - 1].height); draw(mDown, chain[i]); }
    if (rtRays) { sp.set(...G.sunDir).multiplyScalar(500).add(camera.position); camera.getWorldDirection(fw);
      const facing = fw.dot(sp.clone().sub(camera.position).normalize());
      if (facing > .2 && sunState.h > -.02) { sp.project(camera); mRays.uniforms.t.value = chain[1].texture; mRays.uniforms.sun.value.set(sp.x * .5 + .5, sp.y * .5 + .5); draw(mRays, rtRays);
        post.tR.value = rtRays.texture; post.rays.value = smooth(.2, .75, facing) * .34; } }
    for (let i = chain.length - 1; i > 0; i--) { mUp.uniforms.t.value = chain[i].texture; mUp.uniforms.px.value.set(1 / chain[i].width, 1 / chain[i].height); draw(mUp, chain[i - 1], false); }
    post.tB.value = chain[0].texture; post.bloom.value = .22 + sunState.night * .16;
  }
  post.time.value = G.params[0] % 10; draw(mFinal, null);
}
