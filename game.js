import * as THREE from 'three';
const $=id=>document.getElementById(id);
const isTouch=matchMedia('(pointer:coarse)').matches;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)), rand=(a,b)=>a+Math.random()*(b-a);
const V3=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);

// ---------- renderer / scene ----------
const renderer=new THREE.WebGLRenderer({antialias:!isTouch,powerPreference:'high-performance'});
let pixRatio=Math.min(devicePixelRatio||1,isTouch?1.25:1.6);
renderer.setPixelRatio(pixRatio);renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;
$('game').appendChild(renderer.domElement);
const scene=new THREE.Scene();scene.background=new THREE.Color(0x8ec9e8);scene.fog=new THREE.Fog(0xa8cfe4,55,190);
const camera=new THREE.PerspectiveCamera(72,innerWidth/innerHeight,.1,400);
const hemi=new THREE.HemisphereLight(0xcfe8ff,0x6a7a4a,.95);scene.add(hemi);
const sun=new THREE.DirectionalLight(0xffe3b3,2.4);sun.castShadow=true;
sun.shadow.mapSize.set(1024,1024);sun.shadow.camera.left=-45;sun.shadow.camera.right=45;sun.shadow.camera.top=45;sun.shadow.camera.bottom=-45;sun.shadow.camera.far=220;sun.shadow.bias=-0.0004;
scene.add(sun,sun.target);
const torchLight=new THREE.PointLight(0xff9a3c,0,14,1.6);scene.add(torchLight);
addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight)});

// ---------- island terrain ----------
const R=92;
function groundH(x,z){const d=Math.hypot(x,z);const fall=clamp(1-Math.pow(d/R,2.6),0,1);
 return -2.2+fall*7.5+Math.sin(x*.055)*Math.cos(z*.047)*2.2*fall+Math.sin(x*.16+z*.11)*.55*fall;}
{
 const geo=new THREE.PlaneGeometry(R*2.5,R*2.5,110,110);geo.rotateX(-Math.PI/2);
 const pos=geo.attributes.position,cols=[];
 const cSand=new THREE.Color(0xe6d29a),cGrass=new THREE.Color(0x67a84e),cGrass2=new THREE.Color(0x4d8a3e),cRock=new THREE.Color(0x8a8578),tmp=new THREE.Color();
 for(let i=0;i<pos.count;i++){const x=pos.getX(i),z=pos.getZ(i),h=groundH(x,z);pos.setY(i,h);
  if(h<.75)tmp.copy(cSand);else if(h>6.2)tmp.copy(cRock);else tmp.copy(cGrass).lerp(cGrass2,clamp((Math.sin(x*.3)*Math.cos(z*.27)+1)/2,0,1));
  cols.push(tmp.r,tmp.g,tmp.b);}
 geo.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));geo.computeVertexNormals();
 const ground=new THREE.Mesh(geo,new THREE.MeshLambertMaterial({vertexColors:true}));ground.receiveShadow=true;scene.add(ground);
}
const water=new THREE.Mesh(new THREE.CircleGeometry(R*2.2,48),new THREE.MeshPhongMaterial({color:0x2e7fb8,transparent:true,opacity:.72,shininess:160}));
water.rotation.x=-Math.PI/2;water.position.y=.02;scene.add(water);
// sun disc + clouds
const sunDisc=new THREE.Mesh(new THREE.CircleGeometry(9,24),new THREE.MeshBasicMaterial({color:0xfff2c0,fog:false}));scene.add(sunDisc);
const clouds=new THREE.Group();const cloudMat=new THREE.MeshLambertMaterial({color:0xffffff,transparent:true,opacity:.85});
for(let i=0;i<16;i++){const c=new THREE.Group();for(let j=0;j<4;j++){const s=new THREE.Mesh(new THREE.SphereGeometry(rand(3,6),8,6),cloudMat);s.position.set(j*rand(2.5,4)-5,rand(-.6,.6),rand(-2,2));s.scale.y=.42;c.add(s);}
 c.position.set(rand(-150,150),rand(38,58),rand(-150,150));clouds.add(c);}scene.add(clouds);

// ---------- state ----------
const inv={wood:0,stone:0,metal:0,sulfur:0,cloth:0,food:0,meat:0,cooked:0,arrows:0,gunpowder:0,pistolAmmo:0,rifleAmmo:0,rockets:0,satchel:0,c4:0,radpills:0,scrap:0};
const tools={rock:true,torch:true,hatchet:false,bow:false,hammer:false,revolver:false,semi:false,ak:false,launcher:false};
const armor={cloth:false,metal:false,radsuit:false};let armorWorn='none';
const GUNS={revolver:{label:'Revolver',ammo:'pistolAmmo',mag:6,dmg:42,rate:.48,recoil:.035,spread:.012,auto:false},
 semi:{label:'Semi Rifle',ammo:'rifleAmmo',mag:12,dmg:36,rate:.28,recoil:.028,spread:.008,auto:false},
 ak:{label:'AK Rifle',ammo:'rifleAmmo',mag:30,dmg:34,rate:.115,recoil:.042,spread:.02,auto:true},
 launcher:{label:'Rocket Launcher',ammo:'rockets',mag:1,dmg:0,rate:1.1,recoil:.09,spread:.004,auto:false}};
const mags={revolver:0,semi:0,ak:0,launcher:0};let reloading=0,ads=false,fireHeld=false,recoilKick=0;
const settings={sens:1,quality:isTouch?'low':'high',aimAssist:true,autoFire:false,btnScale:1};
try{Object.assign(settings,JSON.parse(localStorage.getItem('island-survival-settings')||'{}'));}catch(e){}
let hotbar=['rock','torch',null,null,null,null],sel=0;
const vit={hp:100,hunger:100,thirst:100,temp:22,rad:0};
let playing=false,dead=false,buildMode=false,buildPiece='foundation',buildRot=0,panelOpen=false;
let respawnPoint=null,dayT=.32,kills=0;
const objectives=[['Chop 100 wood',()=>inv.wood>=100],['Mine 50 stone',()=>inv.stone>=50],['Craft a hatchet',()=>tools.hatchet],
 ['Place a foundation',()=>pieces.some(p=>p.type==='foundation')],['Build walls + roof',()=>pieces.some(p=>p.type==='wall')&&pieces.some(p=>p.type==='roof')],
 ['Place a Tool Cupboard',()=>pieces.some(p=>p.type==='tc')],['Loot a barrel',()=>looted>0],['Craft a bow',()=>tools.bow],
 ['Place Workbench L1',()=>pieces.some(p=>p.type==='wb1')],['Craft a revolver',()=>tools.revolver],
 ['Loot the radiation monument',()=>looted>=3],['Place Workbench L2',()=>pieces.some(p=>p.type==='wb2')],
 ['Craft a semi rifle',()=>tools.semi],['Place Workbench L3',()=>pieces.some(p=>p.type==='wb3')],
 ['Craft an AK / raid gear',()=>tools.ak||inv.c4>0||inv.rockets>0]];
let looted=0;
const ITEM={rock:['🪨','Rock'],torch:['🔥','Torch'],hatchet:['🪓','Hatchet'],bow:['🏹','Bow'],hammer:['🔨','Hammer'],food:['🍎','Food'],cooked:['🍖','Cooked'],revolver:['🔫','Revolver'],semi:['🎯','Semi'],ak:['🔥','AK'],launcher:['🚀','Rockets'],satchel:['🧨','Satchel'],c4:['💣','C4']};
function toast(msg,ms=2200){const t=$('toast');t.textContent=msg;t.style.opacity=1;clearTimeout(t._h);t._h=setTimeout(()=>t.style.opacity=0,ms);}
let actx=null;function blip(f=440,d=.07,type='sine',g=.05){try{actx=actx||new(window.AudioContext||window.webkitAudioContext)();
 const o=actx.createOscillator(),gn=actx.createGain();o.type=type;o.frequency.value=f;gn.gain.setValueAtTime(g,actx.currentTime);
 gn.gain.exponentialRampToValueAtTime(.0001,actx.currentTime+d);o.connect(gn).connect(actx.destination);o.start();o.stop(actx.currentTime+d);}catch(e){}}

function noiseBurst(d=.18,g=.16,fc=900){try{actx=actx||new(window.AudioContext||window.webkitAudioContext)();
 const len=actx.sampleRate*d,buf=actx.createBuffer(1,len,actx.sampleRate),ch=buf.getChannelData(0);
 for(let i=0;i<len;i++)ch[i]=(Math.random()*2-1)*(1-i/len);
 const src=actx.createBufferSource();src.buffer=buf;const f=actx.createBiquadFilter();f.type='lowpass';f.frequency.value=fc;
 const gn=actx.createGain();gn.gain.value=g;src.connect(f).connect(gn).connect(actx.destination);src.start();}catch(e){}}
function gunSound(big=false){noiseBurst(big?.35:.16,big?.28:.18,big?500:1400);blip(big?70:110,.12,'square',.08);}
function boomSound(){noiseBurst(.8,.4,320);blip(48,.7,'sine',.22);}
// ---------- world entities ----------
const dummy=new THREE.Object3D();
function scatter(n,minH,maxR){const out=[];let guard=0;while(out.length<n&&guard++<n*40){const a=rand(0,Math.PI*2),d=Math.sqrt(Math.random())*maxR;
 const x=Math.cos(a)*d,z=Math.sin(a)*d,h=groundH(x,z);if(h>minH)out.push({x,z,h});}return out;}
// trees (instanced trunk + foliage)
const trees=scatter(130,.9,R-8).map(p=>({...p,hp:100,alive:true,respawn:0,s:rand(.8,1.5),rot:rand(0,6.28)}));
const trunkIM=new THREE.InstancedMesh(new THREE.CylinderGeometry(.22,.34,2.6,6),new THREE.MeshLambertMaterial({color:0x7a5230}),trees.length);
const leafIM=new THREE.InstancedMesh(new THREE.ConeGeometry(1.7,4.4,7),new THREE.MeshLambertMaterial({color:0x3e7d34}),trees.length);
trunkIM.castShadow=leafIM.castShadow=true;scene.add(trunkIM,leafIM);
function treeMatrix(i){const t=trees[i];const s=t.alive?t.s:0.0001;
 dummy.position.set(t.x,t.h+1.3*t.s,t.z);dummy.rotation.set(0,t.rot,0);dummy.scale.setScalar(s);dummy.updateMatrix();trunkIM.setMatrixAt(i,dummy.matrix);
 dummy.position.y=t.h+(2.6+2.1)*t.s;dummy.updateMatrix();leafIM.setMatrixAt(i,dummy.matrix);
 trunkIM.instanceMatrix.needsUpdate=leafIM.instanceMatrix.needsUpdate=true;}
trees.forEach((_,i)=>treeMatrix(i));
// palm-ish beach trees + grass tufts (decor)
const grass=scatter(500,.55,R-4);
const grassIM=new THREE.InstancedMesh(new THREE.ConeGeometry(.32,.8,5),new THREE.MeshLambertMaterial({color:0x5da24a}),grass.length);
grass.forEach((p,i)=>{dummy.position.set(p.x,p.h+.35,p.z);dummy.rotation.set(rand(-.2,.2),rand(0,3),0);dummy.scale.setScalar(rand(.7,1.6));dummy.updateMatrix();grassIM.setMatrixAt(i,dummy.matrix);});
scene.add(grassIM);
// resource nodes
const nodeTypes={stone:{color:0x9a968c,res:'stone',label:'Stone Node'},metal:{color:0xb87355,res:'metal',label:'Metal Node'},sulfur:{color:0xe8c832,res:'sulfur',label:'Sulfur Node'}};
const nodes=[];
for(const[type,cfg]of Object.entries(nodeTypes)){
 const pts=scatter(type==='stone'?34:16,1.1,R-10);
 const im=new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1.05,0),new THREE.MeshLambertMaterial({color:cfg.color,flatShading:true}),pts.length);
 im.castShadow=true;scene.add(im);
 pts.forEach((p,i)=>{const nd={...p,type,hp:120,alive:true,respawn:0,s:rand(.8,1.35),im,idx:i};nodes.push(nd);nodeMatrix(nd);});}
function nodeMatrix(nd){const s=nd.alive?nd.s:.0001;dummy.position.set(nd.x,nd.h+.55*nd.s,nd.z);dummy.rotation.set(0,nd.idx*1.7,0);
 dummy.scale.set(s,s*.82,s);dummy.updateMatrix();nd.im.setMatrixAt(nd.idx,dummy.matrix);nd.im.instanceMatrix.needsUpdate=true;}
// hemp/berry bushes
const bushes=scatter(46,.8,R-8).map(p=>({...p,hp:30,alive:true,respawn:0}));
const bushIM=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.65,0),new THREE.MeshLambertMaterial({color:0x7fae3f,flatShading:true}),bushes.length);
bushIM.castShadow=true;scene.add(bushIM);
function bushMatrix(i){const b=bushes[i];dummy.position.set(b.x,b.h+.45,b.z);dummy.rotation.set(0,i,0);dummy.scale.setScalar(b.alive?1:.0001);dummy.updateMatrix();bushIM.setMatrixAt(i,dummy.matrix);bushIM.instanceMatrix.needsUpdate=true;}
bushes.forEach((_,i)=>bushMatrix(i));
// barrels + monument-ish crates/ruins
const barrels=[];
const barrelGeo=new THREE.CylinderGeometry(.42,.42,1.05,12);
[0x3f7fbf,0xc24a3a,0x4a9e57].forEach(()=>{});
scatter(18,.7,R-6).forEach((p,i)=>{const m=new THREE.Mesh(barrelGeo,new THREE.MeshLambertMaterial({color:[0x3f7fbf,0xc24a3a,0x4a9e57][i%3]}));
 m.position.set(p.x,p.h+.53,p.z);m.castShadow=true;scene.add(m);barrels.push({...p,mesh:m,alive:true,respawn:0});});
// ruined monument: broken concrete blocks + tower inland
const ruinMat=new THREE.MeshLambertMaterial({color:0xb8b2a4});
for(let i=0;i<14;i++){const a=i/14*Math.PI*2,x=Math.cos(a)*13,z=-38+Math.sin(a)*13,h=groundH(x,z);
 const b=new THREE.Mesh(new THREE.BoxGeometry(4,rand(2,6.5),1.2),ruinMat);b.position.set(x,h+1.6,z);b.rotation.y=-a+rand(-.2,.2);b.castShadow=b.receiveShadow=true;scene.add(b);}
const tower=new THREE.Mesh(new THREE.CylinderGeometry(2.6,3.2,15,10),ruinMat);
tower.position.set(6,groundH(6,-44)+7.5,-44);tower.castShadow=true;scene.add(tower);
scatter(6,.8,20).forEach(p=>{const x=p.x,z=p.z-38;const m=new THREE.Mesh(barrelGeo,new THREE.MeshLambertMaterial({color:0xc9a227}));
 m.position.set(x,groundH(x,z)+.53,z);m.castShadow=true;scene.add(m);barrels.push({x,z,h:groundH(x,z),mesh:m,alive:true,respawn:0,rich:true});});

// particles (pooled points)
const PMAX=600,pPos=new Float32Array(PMAX*3),pVel=new Float32Array(PMAX*3),pLife=new Float32Array(PMAX);
const pGeo=new THREE.BufferGeometry();pGeo.setAttribute('position',new THREE.BufferAttribute(pPos,3));
const points=new THREE.Points(pGeo,new THREE.PointsMaterial({color:0xffe0a0,size:.14,transparent:true,opacity:.95}));
points.frustumCulled=false;scene.add(points);let pHead=0;
function burst(x,y,z,n=14,spread=2.4,up=2.6){for(let k=0;k<n;k++){const i=pHead;pHead=(pHead+1)%PMAX;
 pPos.set([x,y,z],i*3);pVel.set([rand(-spread,spread),rand(.5,up),rand(-spread,spread)],i*3);pLife[i]=rand(.35,.8);}}
function stepParticles(dt){for(let i=0;i<PMAX;i++){if(pLife[i]<=0){pPos[i*3+1]=-50;continue;}pLife[i]-=dt;
 pVel[i*3+1]-=7*dt;pPos[i*3]+=pVel[i*3]*dt;pPos[i*3+1]+=pVel[i*3+1]*dt;pPos[i*3+2]+=pVel[i*3+2]*dt;}
 pGeo.attributes.position.needsUpdate=true;}

// ---------- player ----------
const player={pos:V3(0,0,R-14),vel:V3(),yaw:0,pitch:-.05,onGround:true};
player.pos.y=groundH(player.pos.x,player.pos.z)+1.7;
// viewmodel
const vm=new THREE.Group();camera.add(vm);scene.add(camera);vm.position.set(.42,-.42,-.75);
let vmMesh=null,swingT=0;
function buildViewmodel(){if(vmMesh)vm.remove(vmMesh);vmMesh=new THREE.Group();const t=hotbar[sel];
 const wood=new THREE.MeshLambertMaterial({color:0x8a5a33}),stoneM=new THREE.MeshLambertMaterial({color:0x8f8a7d}),dark=new THREE.MeshLambertMaterial({color:0x3a3a3a});
 if(t==='rock'){const m=new THREE.Mesh(new THREE.DodecahedronGeometry(.13,0),stoneM);vmMesh.add(m);}
 else if(t==='torch'){const s=new THREE.Mesh(new THREE.CylinderGeometry(.035,.045,.5,7),wood);s.rotation.z=.25;
  const f=new THREE.Mesh(new THREE.ConeGeometry(.09,.26,8),new THREE.MeshBasicMaterial({color:0xffa63c}));f.position.set(-.06,.34,0);vmMesh.add(s,f);}
 else if(t==='hatchet'){const s=new THREE.Mesh(new THREE.CylinderGeometry(.03,.035,.55,7),wood);s.rotation.z=.3;
  const h=new THREE.Mesh(new THREE.BoxGeometry(.2,.13,.035),dark);h.position.set(-.13,.26,0);vmMesh.add(s,h);}
 else if(t==='hammer'){const s=new THREE.Mesh(new THREE.CylinderGeometry(.03,.035,.5,7),wood);s.rotation.z=.3;
  const h=new THREE.Mesh(new THREE.BoxGeometry(.22,.1,.1),stoneM);h.position.set(-.12,.24,0);vmMesh.add(s,h);}
 else if(t==='bow'){const curve=new THREE.Mesh(new THREE.TorusGeometry(.34,.022,6,20,Math.PI*1.15),wood);
  curve.rotation.z=Math.PI*.92;curve.position.x=-.05;vmMesh.add(curve);}
 else if(GUNS[t]){const len=t==='revolver'?.34:t==='launcher'?.85:.72;
  const body=new THREE.Mesh(new THREE.BoxGeometry(.07,.11,len),dark);body.position.z=-len/3;vmMesh.add(body);
  const barrel=new THREE.Mesh(new THREE.CylinderGeometry(t==='launcher'?.055:.025,t==='launcher'?.055:.025,len*.55,8),dark);
  barrel.rotation.x=Math.PI/2;barrel.position.set(0,.035,-len*.72);vmMesh.add(barrel);
  const grip=new THREE.Mesh(new THREE.BoxGeometry(.06,.2,.09),wood);grip.position.set(0,-.13,.02);grip.rotation.x=.35;vmMesh.add(grip);
  if(t==='ak'||t==='semi'){const mag=new THREE.Mesh(new THREE.BoxGeometry(.05,.24,.09),dark);mag.position.set(0,-.16,-.28);mag.rotation.x=.25;vmMesh.add(mag);}}
 else if(t==='satchel'||t==='c4'){const m=new THREE.Mesh(new THREE.BoxGeometry(.24,.17,.12),
  new THREE.MeshLambertMaterial({color:t==='c4'?0x39424a:0x7a5a35}));vmMesh.add(m);
  const wire=new THREE.Mesh(new THREE.TorusGeometry(.07,.012,5,12),new THREE.MeshBasicMaterial({color:0xe04a3a}));wire.position.y=.13;vmMesh.add(wire);}
 else if(t==='food'||t==='cooked'){const m=new THREE.Mesh(new THREE.SphereGeometry(.1,10,8),new THREE.MeshLambertMaterial({color:t==='food'?0xd64545:0x9e5a2e}));vmMesh.add(m);}
 vm.add(vmMesh);}

// ---------- building ----------
const pieces=[]; // {type,tier,mesh,x,z,rot,hp,upkeepWood}
const TIER={twig:{color:0xc9a86a,hp:60},wood:{color:0x9a6a3d,hp:250},stone:{color:0x9d998e,hp:600},sheet:{color:0x6f7d86,hp:1100},armored:{color:0x3d454d,hp:2000}};
const PIECE={foundation:{label:'Foundation',cost:{wood:50}},wall:{label:'Wall',cost:{wood:50}},doorway:{label:'Doorway',cost:{wood:35}},
 roof:{label:'Roof',cost:{wood:50}},door:{label:'Door',cost:{wood:60}},tc:{label:'Tool Cupboard',cost:{wood:100,stone:50}},
 campfire:{label:'Campfire',cost:{wood:50,stone:20}},sleepingbag:{label:'Sleeping Bag',cost:{cloth:40}},
 wb1:{label:'Workbench L1',cost:{wood:150,stone:50,metal:20}},wb2:{label:'Workbench L2',cost:{wood:200,metal:80,scrap:20}},
 wb3:{label:'Workbench L3',cost:{wood:250,metal:180,scrap:60}},metaldoor:{label:'Metal Door',cost:{metal:60}},
 garage:{label:'Garage Door',cost:{metal:120,scrap:15}},largebox:{label:'Large Box',cost:{wood:120,metal:20}}};
function pieceMesh(type,tier){const g=new THREE.Group();const mat=new THREE.MeshLambertMaterial({color:TIER[tier].color});
 const dark=new THREE.MeshLambertMaterial({color:0x5a4630});
 const box=(w,h,d,x,y,z,m=mat)=>{const b=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m);b.position.set(x,y,z);b.castShadow=b.receiveShadow=true;g.add(b);return b;};
 if(type==='foundation')box(3,.35,3,0,.18,0);
 else if(type==='wall')box(3,2.7,.22,0,1.55,0);
 else if(type==='doorway'){box(.85,2.7,.22,-1.07,1.55,0);box(.85,2.7,.22,1.07,1.55,0);box(1.3,.65,.22,0,2.58,0);}
 else if(type==='roof')box(3,.22,3,0,2.95,0);
 else if(type==='door'||type==='metaldoor')box(1.25,2.05,.14,0,1.2,0,type==='door'?dark:new THREE.MeshLambertMaterial({color:0x6f7d86}));
 else if(type==='garage'){for(let i=0;i<5;i++)box(2.7,.48,.16,0,.35+i*.52,0,new THREE.MeshLambertMaterial({color:i%2?0x7d8a93:0x626f78}));}
 else if(type==='tc'){box(1.1,1.5,.7,0,.75,0,new THREE.MeshLambertMaterial({color:0xb03a2e}));box(1.2,.12,.8,0,1.56,0,dark);}
 else if(type==='campfire'){for(let i=0;i<5;i++){const s=new THREE.Mesh(new THREE.CylinderGeometry(.06,.06,.9,6),dark);
   s.rotation.z=Math.PI/2;s.rotation.y=i*1.26;s.position.y=.12;g.add(s);}
  const f=new THREE.Mesh(new THREE.ConeGeometry(.34,.85,8),new THREE.MeshBasicMaterial({color:0xff8a2a}));f.position.y=.55;f.name='flame';g.add(f);
  const l=new THREE.PointLight(0xff9a3c,14,13,1.7);l.position.y=1;g.add(l);}
 else if(type==='sleepingbag')box(1.1,.18,2.2,0,.1,0,new THREE.MeshLambertMaterial({color:0x4a7a5e}));
 else if(type==='door'||type==='metaldoor'||type==='garage'){}
 else if(type.startsWith('wb')){const lvl=+type.slice(2);box(2,.16,1,0,.95,0,
   new THREE.MeshLambertMaterial({color:[0,0x9a6a3d,0x4a7a9e,0xb03a2e][lvl]}));
  box(.16,.95,.16,-.85,.48,-.35,dark);box(.16,.95,.16,.85,.48,-.35,dark);box(.16,.95,.16,-.85,.48,.35,dark);box(.16,.95,.16,.85,.48,.35,dark);
  for(let i=0;i<lvl;i++)box(.18,.34,.18,-.55+i*.55,1.2,0,new THREE.MeshBasicMaterial({color:0xffd34d}));}
 else if(type==='largebox'){box(1.5,.9,.8,0,.45,0,new THREE.MeshLambertMaterial({color:0x7a5a35}));box(1.6,.12,.9,0,.96,0,dark);}
 return g;}
let ghost=null;
function ghostTarget(){const fwd=V3(-Math.sin(player.yaw),0,-Math.cos(player.yaw));
 const p=player.pos.clone().addScaledVector(fwd,4.2);
 const snap=v=>Math.round(v/3)*3;
 const edge=(['wall','doorway','door','metaldoor','garage'].includes(buildPiece));
 let x,z,rot=buildRot;
 if(edge){ // snap to cell edge nearest facing
   if(Math.abs(fwd.x)>Math.abs(fwd.z)){x=snap(p.x)+ (fwd.x>0?1.5:-1.5)*0+ (Math.round((p.x)/3)*3); x=Math.round(p.x/3)*3; z=snap(p.z); rot=Math.PI/2;}
   else{x=snap(p.x);z=Math.round(p.z/3)*3;rot=0;}
   // place on edge of snapped cell toward player facing
   if(rot===0)z+= (fwd.z>0?1.5:-1.5); else x+=(fwd.x>0?1.5:-1.5);
 }else{x=snap(p.x);z=snap(p.z);}
 return{x,z,rot,y:groundH(x,z)};}
function refreshGhost(){if(ghost){scene.remove(ghost);ghost=null;}
 if(!buildMode)return;const t=ghostTarget();ghost=pieceMesh(buildPiece,'twig');
 ghost.traverse(o=>{if(o.isMesh){o.material=o.material.clone();o.material.transparent=true;o.material.opacity=.55;
  o.material.color=new THREE.Color(canAfford(PIECE[buildPiece].cost)?0x53d769:0xe04a3a);o.castShadow=false;}});
 ghost.position.set(t.x,t.y,t.z);ghost.rotation.y=t.rot;scene.add(ghost);}
function canAfford(cost){return Object.entries(cost).every(([k,v])=>inv[k]>=v);}
function pay(cost){for(const[k,v]of Object.entries(cost))inv[k]-=v;}
function costStr(cost){return Object.entries(cost).map(([k,v])=>`${v} ${k}`).join(' + ');}
function placePiece(){const def=PIECE[buildPiece];
 if(!canAfford(def.cost)){toast(`Need ${costStr(def.cost)}`);blip(160,.12,'square');return;}
 const t=ghostTarget();
 if(pieces.some(p=>p.type===buildPiece&&Math.abs(p.x-t.x)<.6&&Math.abs(p.z-t.z)<.6)){toast('Blocked — piece already there');return;}
 if(buildPiece==='wb2'&&!pieces.some(p=>p.type==='wb1')){toast('🔒 Place Workbench L1 first');return;}
 if(buildPiece==='wb3'&&!pieces.some(p=>p.type==='wb2')){toast('🔒 Place Workbench L2 first');return;}
 pay(def.cost);const tier=(['tc','campfire','sleepingbag','wb1','wb2','wb3','largebox'].includes(buildPiece))?'wood':
  buildPiece==='metaldoor'||buildPiece==='garage'?'sheet':'twig';
 const mesh=pieceMesh(buildPiece,tier);mesh.position.set(t.x,t.y,t.z);mesh.rotation.y=t.rot;scene.add(mesh);
 pieces.push({type:buildPiece,tier,mesh,x:t.x,z:t.z,rot:t.rot,hp:buildPiece==='garage'?1400:TIER[tier].hp,upkeep:0,stored:0});
 if(buildPiece==='sleepingbag'){respawnPoint={x:t.x,z:t.z};toast('🛏️ Respawn point set!');}
 else toast(`${def.label} placed (${tier})`);blip(320,.09,'triangle',.07);burst(t.x,t.y+1,t.z,10,1.6,2);
 refreshHUD();refreshGhost();}
function upgradePiece(p){const order=['twig','wood','stone','sheet','armored'];
 const next=order[order.indexOf(p.tier)+1]||null;
 if(!next){toast('Already armored — max tier');return;}
 if(next==='sheet'&&nearbyWorkbench()<2){toast('🔒 Sheet-metal upgrade needs Workbench L2 nearby');return;}
 if(next==='armored'&&nearbyWorkbench()<3){toast('🔒 Armored upgrade needs Workbench L3 nearby');return;}
 const cost=next==='wood'?{wood:100}:next==='stone'?{stone:150}:next==='sheet'?{metal:120}:{metal:250,scrap:20};
 if(!canAfford(cost)){toast(`Upgrade needs ${costStr(cost)}`);return;}
 pay(cost);p.tier=next;p.hp=TIER[next].hp;const old=p.mesh;
 p.mesh=pieceMesh(p.type,next);p.mesh.position.copy(old.position);p.mesh.rotation.y=p.rot;scene.remove(old);scene.add(p.mesh);
 toast(`⬆️ Upgraded to ${next}!`);blip(520,.12,'triangle',.08);burst(p.x,groundH(p.x,p.z)+1.6,p.z,16,2,3);refreshHUD();}

// ---------- creatures ----------
const creatures=[];
function makeBoar(x,z){const g=new THREE.Group();const mat=new THREE.MeshLambertMaterial({color:0x6e4a35});
 const body=new THREE.Mesh(new THREE.BoxGeometry(1.15,.72,.62),mat);body.position.y=.62;body.castShadow=true;g.add(body);
 const head=new THREE.Mesh(new THREE.BoxGeometry(.45,.42,.45),mat);head.position.set(.75,.62,0);g.add(head);
 const snout=new THREE.Mesh(new THREE.BoxGeometry(.2,.24,.3),new THREE.MeshLambertMaterial({color:0xc98a7a}));snout.position.set(1.05,.55,0);g.add(snout);
 [[-.4,-.2],[.4,-.2],[-.4,.2],[.4,.2]].forEach(([lx,lz])=>{const l=new THREE.Mesh(new THREE.BoxGeometry(.14,.45,.14),mat);l.position.set(lx,.22,lz);g.add(l);});
 g.position.set(x,groundH(x,z),z);scene.add(g);
 return{kind:'boar',mesh:g,x,z,hp:60,dir:rand(0,6.28),t:rand(1,4),atkCd:0,alive:true,respawn:0};}
function makeRaider(x,z){const g=new THREE.Group();
 const body=new THREE.Mesh(new THREE.BoxGeometry(.55,.85,.34),new THREE.MeshLambertMaterial({color:0x7a3b2e}));body.position.y=1.05;body.castShadow=true;g.add(body);
 const head=new THREE.Mesh(new THREE.SphereGeometry(.24,10,8),new THREE.MeshLambertMaterial({color:0xd9a37a}));head.position.y=1.72;g.add(head);
 const hood=new THREE.Mesh(new THREE.ConeGeometry(.3,.5,8),new THREE.MeshLambertMaterial({color:0x4a4a3a}));hood.position.y=1.92;g.add(hood);
 [[-.16],[.16]].forEach(([lx])=>{const l=new THREE.Mesh(new THREE.BoxGeometry(.2,.65,.24),new THREE.MeshLambertMaterial({color:0x3d4450}));l.position.set(lx,.33,0);g.add(l);});
 const bow=new THREE.Mesh(new THREE.TorusGeometry(.42,.03,6,16,Math.PI*1.1),new THREE.MeshLambertMaterial({color:0x8a5a33}));
 bow.position.set(.45,1.15,.1);bow.rotation.z=1.2;g.add(bow);
 g.position.set(x,groundH(x,z),z);scene.add(g);
 return{kind:'raider',mesh:g,x,z,hp:100,dir:rand(0,6.28),t:rand(1,4),atkCd:rand(1,2),alive:true,respawn:0,home:{x,z}};}
for(let i=0;i<7;i++){const p=scatter(1,1.2,R-16)[0];if(p)creatures.push(makeBoar(p.x,p.z));}
[[10,-30],[-14,-34],[2,-52]].forEach(([x,z])=>creatures.push(makeRaider(x,z)));
// loot bags
const bags=[];
function dropBag(x,z,contents,label='Loot Bag'){const m=new THREE.Mesh(new THREE.SphereGeometry(.5,9,7),
 new THREE.MeshLambertMaterial({color:0x8a6a3a}));m.scale.y=.65;m.position.set(x,groundH(x,z)+.3,z);m.castShadow=true;scene.add(m);
 bags.push({x,z,mesh:m,contents,label});}

// arrows (pooled)
const arrows=[];
for(let i=0;i<24;i++){const m=new THREE.Mesh(new THREE.CylinderGeometry(.02,.02,.7,5),new THREE.MeshLambertMaterial({color:0xd9c9a0}));
 m.visible=false;scene.add(m);arrows.push({mesh:m,vel:V3(),active:false,friendly:true,dmg:34});}
function shootArrow(from,dir,friendly,dmg=34){const a=arrows.find(a=>!a.active);if(!a)return;
 a.active=true;a.friendly=friendly;a.dmg=dmg;a.mesh.visible=true;a.mesh.position.copy(from);
 a.vel.copy(dir).multiplyScalar(34);a.mesh.quaternion.setFromUnitVectors(V3(0,1,0),dir.clone().normalize());}

// ---------- crafting ----------
const RECIPES=[
 {id:'hatchet',tier:0,label:'🪓 Hatchet',cost:{wood:60,stone:20},desc:'Chop/mine 2.5× faster',can:()=>!tools.hatchet,give:()=>{tools.hatchet=true;assignHotbar('hatchet');}},
 {id:'hammer',tier:0,label:'🔨 Hammer',cost:{wood:50,stone:30},desc:'Upgrade twig→wood→stone→sheet→armored',can:()=>!tools.hammer,give:()=>{tools.hammer=true;assignHotbar('hammer');}},
 {id:'bow',tier:0,label:'🏹 Hunting Bow',cost:{wood:80,cloth:30},desc:'Needs arrows',can:()=>!tools.bow,give:()=>{tools.bow=true;assignHotbar('bow');}},
 {id:'arrows',tier:0,label:'➶ Arrows ×5',cost:{wood:10,stone:5},desc:'Bow ammo',can:()=>true,give:()=>inv.arrows+=5},
 {id:'bandage',tier:0,label:'🩹 Bandage',cost:{cloth:15},desc:'+1 food slot (heals when eaten)',can:()=>true,give:()=>inv.food+=1},
 {id:'clotharmor',tier:0,label:'🧥 Cloth Armor',cost:{cloth:80},desc:'Wear: +warmth, 15% less damage',can:()=>!armor.cloth,give:()=>{armor.cloth=true;armorWorn='cloth';}},
 {id:'gunpowder',tier:0,label:'🧂 Gunpowder ×20',cost:{sulfur:30,wood:20},desc:'For ammo & explosives',can:()=>true,give:()=>inv.gunpowder+=20},
 {id:'revolver',tier:1,label:'🔫 Revolver',cost:{metal:60,wood:20,scrap:5},desc:'6-round pistol. Needs pistol ammo',can:()=>!tools.revolver,give:()=>{tools.revolver=true;assignHotbar('revolver');}},
 {id:'pistolAmmo',tier:1,label:'🔸 Pistol Ammo ×12',cost:{metal:15,gunpowder:10},desc:'Revolver ammo',can:()=>true,give:()=>inv.pistolAmmo+=12},
 {id:'radpills',tier:1,label:'💊 Rad Pills ×3',cost:{cloth:20,scrap:5},desc:'Use in Bag: -60 radiation',can:()=>true,give:()=>inv.radpills+=3},
 {id:'radsuit',tier:1,label:'☢️ Rad Suit',cost:{cloth:100,scrap:20},desc:'Wear: 85% radiation protection',can:()=>!armor.radsuit,give:()=>{armor.radsuit=true;armorWorn='radsuit';}},
 {id:'satchel',tier:1,label:'🧨 Satchel Charge',cost:{cloth:30,gunpowder:40,metal:10},desc:'Place on a wall: ~180 dmg, unreliable timer',can:()=>true,give:()=>{inv.satchel++;assignHotbar('satchel');}},
 {id:'semi',tier:2,label:'🎯 Semi Rifle',cost:{metal:140,wood:30,scrap:25},desc:'12-round rifle. Needs rifle ammo',can:()=>!tools.semi,give:()=>{tools.semi=true;assignHotbar('semi');}},
 {id:'rifleAmmo',tier:2,label:'🔹 Rifle Ammo ×20',cost:{metal:25,gunpowder:20},desc:'Semi / AK ammo',can:()=>true,give:()=>inv.rifleAmmo+=20},
 {id:'metalarmor',tier:2,label:'🛡️ Metal Armor',cost:{metal:120,cloth:40},desc:'Wear: 40% less damage, +warmth',can:()=>!armor.metal,give:()=>{armor.metal=true;armorWorn='metal';}},
 {id:'c4',tier:2,label:'💣 Timed C4',cost:{gunpowder:80,metal:30,cloth:20,scrap:10},desc:'Place on wall: 550 dmg after 8s',can:()=>true,give:()=>{inv.c4++;assignHotbar('c4');}},
 {id:'ak',tier:3,label:'🔥 AK Rifle',cost:{metal:220,wood:40,scrap:60},desc:'Full-auto, 30 rounds. Needs rifle ammo',can:()=>!tools.ak,give:()=>{tools.ak=true;assignHotbar('ak');}},
 {id:'launcher',tier:3,label:'🚀 Rocket Launcher',cost:{metal:200,scrap:50},desc:'Fires rockets. Huge building damage',can:()=>!tools.launcher,give:()=>{tools.launcher=true;assignHotbar('launcher');}},
 {id:'rocket',tier:3,label:'🚀 Rocket ×1',cost:{gunpowder:100,metal:40},desc:'Rocket launcher ammo',can:()=>true,give:()=>inv.rockets+=1},
];
function assignHotbar(item){if(hotbar.includes(item))return;const i=hotbar.indexOf(null);if(i>=0)hotbar[i]=item;else hotbar[5]=item;}
function nearbyWorkbench(){let lvl=0;for(const p of pieces)if(p.type.startsWith('wb')&&Math.hypot(p.x-player.pos.x,p.z-player.pos.z)<4.5)lvl=Math.max(lvl,+p.type.slice(2));return lvl;}
function craft(r){if((r.tier||0)>nearbyWorkbench()){toast(`🔒 Needs Workbench L${r.tier} nearby`);blip(150,.12,'square');return;}
 if(!canAfford(r.cost)){toast(`Need ${costStr(r.cost)}`);return;}pay(r.cost);r.give();
 toast(`Crafted ${r.label}`);blip(620,.1,'triangle',.07);refreshHUD();openPanel(panelTab);}

// ---------- HUD ----------
const VDEF=[['hp','❤️ HP','#e04a3a',100],['hunger','🍗 Food','#e8912d',100],['thirst','💧 Water','#3a9ee0',100],['temp','🌡️ Temp','#b48ae0',40],['rad','☢️ Rad','#8ee04a',100]];
$('vitals').innerHTML=VDEF.map(([k,label,color])=>`<div class="vbar">${label} <span id="v-${k}"></span><div class="track"><div class="fill" id="f-${k}" style="background:${color}"></div></div></div>`).join('');
function drawMinimap(){const c=$('minimap');if(!c)return;const x=c.getContext('2d');const W=c.width,H=c.height;
 x.clearRect(0,0,W,H);x.fillStyle='#2e7fb8';x.fillRect(0,0,W,H);
 x.fillStyle='#67a84e';x.beginPath();x.arc(W/2,H/2,W*.46,0,7);x.fill();
 const px=v=>W/2+v/(R*2.2)*W,pz=v=>H/2+v/(R*2.2)*H;
 x.fillStyle='#e8c832';x.beginPath();x.arc(px(0),pz(-38),5,0,7);x.fill();
 x.fillStyle='#fff';x.font='bold 9px sans-serif';x.fillText('☢',px(0)-4,pz(-38)-7);
 const tc=pieces.find(p=>p.type==='tc');if(tc){x.fillStyle='#ffb347';x.fillRect(px(tc.x)-3,pz(tc.z)-3,6,6);}
 x.fillStyle='#e04a3a';creatures.forEach(cr=>{if(cr.alive&&cr.kind==='raider'){x.beginPath();x.arc(px(cr.x),pz(cr.z),2.5,0,7);x.fill();}});
 x.save();x.translate(px(player.pos.x),pz(player.pos.z));x.rotate(-player.yaw);
 x.fillStyle='#fff';x.beginPath();x.moveTo(0,-6);x.lineTo(4,5);x.lineTo(-4,5);x.closePath();x.fill();x.restore();}
function refreshHUD(){
 for(const[k,, ,max]of VDEF){const v=vit[k];$('v-'+k).textContent=k==='temp'?Math.round(v)+'°C':Math.round(v);
  $('f-'+k).style.width=clamp(v/max*100,0,100)+'%';}
 $('hotbar').innerHTML=hotbar.map((t,i)=>`<div class="slot ${i===sel?'sel':''}" data-i="${i}">${t?ITEM[t][0]:''}<small>${t?ITEM[t][1]:''}</small>${t==='bow'?`<span class="cnt">${inv.arrows}</span>`:''}${GUNS[t]?`<span class="cnt">${mags[t]}/${inv[GUNS[t].ammo]}</span>`:''}${t==='satchel'||t==='c4'?`<span class="cnt">${inv[t]}</span>`:''}${(t==='food'||t==='cooked')?`<span class="cnt">${inv[t]}</span>`:''}</div>`).join('');
 document.querySelectorAll('.slot').forEach(s=>s.onclick=()=>{sel=+s.dataset.i;buildViewmodel();refreshHUD();updateActBtn();});
 const dirs=['N','NE','E','SE','S','SW','W','NW'];
 const deg=(((-player.yaw)*180/Math.PI)%360+360)%360;
 const monD=Math.round(Math.hypot(player.pos.x-0,player.pos.z+38));
 const tcP=pieces.find(p=>p.type==='tc');const baseD=tcP?Math.round(Math.hypot(player.pos.x-tcP.x,player.pos.z-tcP.z)):null;
 $('compass').textContent=`${dirs[Math.round(deg/45)%8]} · ${dayT<.55?'☀️':'🌙'} · ☠️${kills} · ☢️Monument ${monD}m${baseD!==null?` · 🏠Base ${baseD}m`:''}${vit.rad>1?` · RAD ${Math.round(vit.rad)}`:''}`;
 $('objective').innerHTML='<b>🎯 First steps</b><br>'+objectives.map(([label,fn])=>`<span class="${fn()?'done':''}">${fn()?'✅':'⬜'} ${label}</span>`).join('<br>');
 const armed=hotbar[sel]==='bow'||!!GUNS[hotbar[sel]];
 $('btnFire').style.display=armed?'flex':'none';$('btnFire').innerHTML=GUNS[hotbar[sel]]?'🔫<br>Fire':'🏹<br>Fire';
 $('btnAim').style.display=GUNS[hotbar[sel]]?'flex':'none';$('btnReload').style.display=GUNS[hotbar[sel]]?'flex':'none';
 drawMinimap();
}
let panelTab='craft';
function openPanel(tab){if(buildMode)setBuildMode(false);panelTab=tab;panelOpen=true;const p=$('panel');p.style.display='block';
 const invLine=`🪵${inv.wood} 🪨${inv.stone} ⛏️Metal ${inv.metal} 🟡Sulfur ${inv.sulfur} 🧵${inv.cloth} 🔩Scrap ${inv.scrap}<br>🧂Powder ${inv.gunpowder} 🔸Pistol ${inv.pistolAmmo} 🔹Rifle ${inv.rifleAmmo} 🚀${inv.rockets} 🧨${inv.satchel} 💣${inv.c4} 💊${inv.radpills}<br>🍎${inv.food} 🥩${inv.meat} 🍖${inv.cooked} ➶${inv.arrows} · Armor: <b>${armorWorn}</b> · Workbench nearby: <b>${nearbyWorkbench()?('L'+nearbyWorkbench()):'none'}</b>`;
 let html=`<h2>🎒 Backpack</h2><div id="invLine">${invLine}</div>
 <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">
  <button class="tbtn" id="useFood">🍎 Eat food (+30🍗)</button>
  <button class="tbtn" id="useCooked">🍖 Eat cooked (+60🍗 +25❤️)</button>
  <button class="tbtn" id="usePill">💊 Rad pill (-60☢️)</button>
  <button class="tbtn" id="cycleArmor">🧥 Armor: ${armorWorn}</button>
  <button class="tbtn" id="saveBtn">💾 Save</button>
  <button class="tbtn" id="closePanel">✖ Close</button></div>
 <h3>🔨 Crafting — stand near a Workbench for tier recipes</h3><div class="grid">`;
 const wbLvl=nearbyWorkbench();
 html+=RECIPES.map((r,i)=>{const locked=(r.tier||0)>wbLvl;return `<div class="card" style="${locked?'opacity:.55':''}"><b>${locked?'🔒 ':''}${r.label}</b> ${r.tier?`<small>WB L${r.tier}</small>`:'<small>hand</small>'}<br>${r.desc}<br>Cost: ${costStr(r.cost)}<br>
  <button data-craft="${i}" ${(!r.can()||!canAfford(r.cost)||locked)?'disabled':''}>${locked?('Needs WB L'+r.tier):r.can()?'Craft':'Owned'}</button></div>`;}).join('');
 html+=`</div><h3>🏠 Building pieces (place in Build mode)</h3><div class="grid">`;
 html+=Object.entries(PIECE).map(([k,v])=>`<div class="card"><b>${v.label}</b><br>Cost: ${costStr(v.cost)}<br>
  <button data-build="${k}" ${canAfford(v.cost)?'':'disabled'}>Build this</button></div>`).join('');
 const tc=pieces.find(p=>p.type==='tc');
 html+=`</div><h3>🗄️ Tool Cupboard</h3><div class="card">${tc?
  `Upkeep stored: <b>${tc.upkeep} wood</b> · Building pieces: <b>${pieces.length}</b> · Uses 1 wood / 4s per piece. Empty TC = your base decays!
   <button id="deposit">Deposit 100 wood</button>`:'No Tool Cupboard yet — build one inside your base to stop decay.'}</div>`;
 html+=`<h3>⚙️ Settings</h3><div class="card">
  Sensitivity <input id="setSens" type="range" min="0.4" max="2" step="0.1" value="${settings.sens}">
  Button size <input id="setBtn" type="range" min="0.8" max="1.4" step="0.1" value="${settings.btnScale}"><br>
  Quality <select id="setQ">${['low','medium','high'].map(q=>`<option ${settings.quality===q?'selected':''}>${q}</option>`).join('')}</select>
  <label><input id="setAssist" type="checkbox" ${settings.aimAssist?'checked':''}> Aim assist</label>
  <label><input id="setAuto" type="checkbox" ${settings.autoFire?'checked':''}> Auto-fire</label>
  <button id="wipeBtn" style="background:#7a1f1f">🗑️ Wipe save & restart</button></div>
 <p style="opacity:.75;font-size:13px">Single-player prototype. Progress auto-saves on this device. Multiplayer comes in the Unity version.</p>`;
 p.innerHTML=html;
 $('closePanel').onclick=closePanel;
 $('useFood').onclick=()=>eat('food');$('useCooked').onclick=()=>eat('cooked');
 $('usePill').onclick=()=>{if(inv.radpills<=0){toast('No rad pills — craft at WB L1');return;}inv.radpills--;vit.rad=Math.max(0,vit.rad-60);toast('💊 Radiation reduced');refreshHUD();openPanel(panelTab);};
 $('cycleArmor').onclick=()=>{const opts=['none',...(armor.cloth?['cloth']:[]),...(armor.metal?['metal']:[]),...(armor.radsuit?['radsuit']:[])];
  armorWorn=opts[(opts.indexOf(armorWorn)+1)%opts.length];toast('🧥 Armor: '+armorWorn);openPanel(panelTab);};
 $('saveBtn').onclick=()=>{saveGame();toast('💾 Saved');};
 const bindSet=(id,key,fn)=>{const el=$(id);if(el)el.onchange=()=>{fn(el);saveSettings();applySettings();};};
 bindSet('setSens','sens',el=>settings.sens=+el.value);bindSet('setBtn','btn',el=>settings.btnScale=+el.value);
 bindSet('setQ','q',el=>settings.quality=el.value);bindSet('setAssist','a',el=>settings.aimAssist=el.checked);
 bindSet('setAuto','af',el=>settings.autoFire=el.checked);
 $('wipeBtn').onclick=()=>{if(confirm('Wipe saved island and restart?')){localStorage.removeItem(SAVE_KEY);location.reload();}};
 p.querySelectorAll('[data-craft]').forEach(b=>b.onclick=()=>craft(RECIPES[+b.dataset.craft]));
 p.querySelectorAll('[data-build]').forEach(b=>b.onclick=()=>{buildPiece=b.dataset.build;setBuildMode(true);closePanel();});
 const dep=$('deposit');if(dep)dep.onclick=()=>{const amt=Math.min(100,inv.wood);if(amt<=0){toast('No wood to deposit');return;}
  inv.wood-=amt;tc.upkeep+=amt;toast(`Deposited ${amt} wood into TC`);refreshHUD();openPanel(panelTab);};}
function closePanel(){panelOpen=false;$('panel').style.display='none';}
function eat(kind){if(inv[kind]<=0){toast(kind==='food'?'No food — pick berries 🫐 or loot barrels':'No cooked meat — cook 🥩 at a campfire');return;}
 inv[kind]--;if(kind==='food'){vit.hunger=clamp(vit.hunger+30,0,100);vit.hp=clamp(vit.hp+5,0,100);}
 else{vit.hunger=clamp(vit.hunger+60,0,100);vit.hp=clamp(vit.hp+25,0,100);}
 toast('😋 Yum');blip(500,.1,'sine',.06);refreshHUD();if(panelOpen)openPanel(panelTab);}
function setBuildMode(on){buildMode=on;$('buildBar').style.display=on?'flex':'none';
 $('hint').style.display=on?'block':'none';
 if(on){$('hint').textContent='Tap ⛏️ Place · 🔄 Rotate · B / Build button to exit';
  $('buildBar').innerHTML=Object.entries(PIECE).map(([k,v])=>`<button class="bpiece ${k===buildPiece?'sel':''}" data-p="${k}">${v.label}<br><small>${costStr(v.cost)}</small></button>`).join('')
   +'<button class="bpiece" id="rotBtn">🔄 Rotate</button>';
  document.querySelectorAll('.bpiece[data-p]').forEach(b=>b.onclick=()=>{buildPiece=b.dataset.p;setBuildMode(true);});
  $('rotBtn').onclick=()=>{buildRot+=Math.PI/2;refreshGhost();};}
 refreshGhost();updateActBtn();}
$('btnInv').onclick=()=>panelOpen?closePanel():openPanel('craft');
$('btnBuild').onclick=()=>setBuildMode(!buildMode);

// ---------- interaction ----------
function facingDot(x,z){const dx=x-player.pos.x,dz=z-player.pos.z,d=Math.hypot(dx,dz)||1;
 return(-Math.sin(player.yaw)*dx-Math.cos(player.yaw)*dz)/d;}
function nearestTarget(){let best=null,bd=3.6;
 const consider=(x,z,obj,label)=>{const d=Math.hypot(x-player.pos.x,z-player.pos.z);
  if(d<bd&&facingDot(x,z)>.25){bd=d;best={...obj,label,x,z,d};}};
 trees.forEach((t,i)=>{if(t.alive)consider(t.x,t.z,{kind:'tree',i},'🪓 Chop Tree');});
 nodes.forEach((nd,i)=>{if(nd.alive)consider(nd.x,nd.z,{kind:'node',i},'⛏️ Mine '+nodeTypes[nd.type].label);});
 bushes.forEach((b,i)=>{if(b.alive)consider(b.x,b.z,{kind:'bush',i},'🫐 Pick Berries');});
 barrels.forEach((b,i)=>{if(b.alive)consider(b.x,b.z,{kind:'barrel',i},'📦 Loot Barrel');});
 bags.forEach((b,i)=>consider(b.x,b.z,{kind:'bag',i},'🎒 Loot '+b.label));
 pieces.forEach((p,i)=>{if(p.type==='campfire')consider(p.x,p.z,{kind:'campfire',i},inv.meat>0?'🔥 Cook Meat':'🔥 Campfire (warm)');
  else if(p.type==='tc')consider(p.x,p.z,{kind:'tc',i},'🗄️ Tool Cupboard');
  else if(p.type.startsWith('wb'))consider(p.x,p.z,{kind:'workbench',i},'🛠️ Workbench L'+p.type.slice(2));
  else if(p.type==='largebox')consider(p.x,p.z,{kind:'largebox',i},'📦 Large Box');
  else if((hotbar[sel]==='satchel'||hotbar[sel]==='c4')&&['wall','doorway','door','metaldoor','garage','foundation','roof'].includes(p.type))
   consider(p.x,p.z,{kind:'explosive',i},hotbar[sel]==='c4'?'💣 Place C4':'🧨 Place Satchel');
  else if(hotbar[sel]==='hammer')consider(p.x,p.z,{kind:'piece',i},`🔨 Upgrade ${p.type} (${p.tier})`);});
 creatures.forEach((c,i)=>{if(c.alive)consider(c.x,c.z,{kind:'creature',i},c.kind==='boar'?'🐗 Attack Boar':'⚔️ Attack Raider');});
 if(!best&&groundH(player.pos.x,player.pos.z)<.55)best={kind:'water',label:'💧 Drink Water',x:player.pos.x,z:player.pos.z,d:0};
 return best;}
let actCd=0;
function updateActBtn(){const b=$('btnAct');
 if(buildMode){b.innerHTML='🏠<br>Place';return;}
 const t=nearestTarget();b.innerHTML=t?t.label.replace(' ','<br>'):(GUNS[hotbar[sel]]?'🔫<br>Fire':hotbar[sel]==='bow'?'🏹<br>Shoot':'🪨<br>Gather');}
function gatherYield(res,amt,label){inv[res]+=amt;toast(`+${amt} ${label}`,1100);}
function doAction(){if(!playing||dead||panelOpen)return;
 if(buildMode){placePiece();return;}
 if(hotbar[sel]==='food'||hotbar[sel]==='cooked'){eat(hotbar[sel]);return;}
 if(GUNS[hotbar[sel]]){fireGun();return;}
 if(hotbar[sel]==='satchel'||hotbar[sel]==='c4'){placeExplosive();return;}
 if(hotbar[sel]==='bow'){fireBow();return;}
 swingT=1;const tool=hotbar[sel];const power=tool==='hatchet'?2.5:1;
 const t=nearestTarget();blip(tool==='hatchet'?220:180,.06,'triangle',.05);
 if(!t)return;const gy=groundH(t.x,t.z);
 if(t.kind==='tree'){const tr=trees[t.i];tr.hp-=22*power;burst(t.x,gy+1.6,t.z,12,1.8,2.4);
  gatherYield('wood',Math.round(rand(8,14)*power),'🪵 Wood');
  if(tr.hp<=0){tr.alive=false;tr.respawn=70;treeMatrix(t.i);gatherYield('wood',40,'🪵 Wood (tree felled!)');}}
 else if(t.kind==='node'){const nd=nodes[t.i];nd.hp-=20*power;burst(t.x,gy+1,t.z,12,1.8,2.4);
  const res=nodeTypes[nd.type].res;gatherYield(res,Math.round(rand(6,11)*power),res);
  if(nd.hp<=0){nd.alive=false;nd.respawn=80;nodeMatrix(nd);gatherYield(res,30,res+' (node broken!)');}}
 else if(t.kind==='bush'){const b=bushes[t.i];b.alive=false;b.respawn=45;bushMatrix(t.i);
  gatherYield('cloth',Math.round(rand(8,16)),'🧵 Cloth');inv.food+=Math.round(rand(1,3));toast('+🍎 Food',1100);}
 else if(t.kind==='barrel'){const b=barrels[t.i];b.alive=false;b.respawn=90;b.mesh.visible=false;looted++;
  const loot=b.rich?{metal:rand(25,55),sulfur:rand(20,45),cloth:rand(10,25),food:rand(1,3),scrap:rand(15,35),gunpowder:rand(10,30),pistolAmmo:rand(0,8),radpills:rand(0,2)}:{metal:rand(5,18),cloth:rand(5,18),food:rand(0,2),arrows:rand(0,4),scrap:rand(2,10)};
  for(const[k,v]of Object.entries(loot)){inv[k]+=Math.round(v);if(v>=1)toast(`+${Math.round(v)} ${k}`,1300);}
  blip(760,.12,'triangle',.07);burst(t.x,gy+1,t.z,18,2,3);}
 else if(t.kind==='bag'){const b=bags[t.i];for(const[k,v]of Object.entries(b.contents))if(inv[k]!==undefined)inv[k]+=v;
  scene.remove(b.mesh);bags.splice(t.i,1);toast('🎒 Looted!');blip(700,.12,'triangle',.07);}
 else if(t.kind==='water'){vit.thirst=100;toast('💧 Thirst quenched');blip(400,.15,'sine',.06);}
 else if(t.kind==='campfire'){if(inv.meat>0){const n=inv.meat;inv.meat=0;inv.cooked+=n;toast(`🍖 Cooked ${n} meat!`);}
  else toast('🔥 Warm and cozy. Bring raw meat to cook.');vit.temp=clamp(vit.temp+4,0,40);}
 else if(t.kind==='tc'){openPanel('tc');}
 else if(t.kind==='workbench'){openPanel('craft');toast('🛠️ Workbench L'+pieces[t.i].type.slice(2)+' — tier recipes unlocked');}
 else if(t.kind==='largebox'){const p=pieces[t.i];const dep=Math.min(200,inv.wood+inv.stone+inv.metal);
   if(dep>0){let left=dep;for(const k of['wood','stone','metal']){const take=Math.min(left,inv[k]);inv[k]-=take;p.stored=(p.stored||0)+take;left-=take;if(!left)break;}
    toast(`📦 Stored ${dep} resources (total ${p.stored})`);}else if(p.stored>0){inv.wood+=p.stored;toast(`📦 Withdrew ${p.stored} as wood`);p.stored=0;}
   else toast('📦 Large Box empty — bring resources to store');}
 else if(t.kind==='explosive'){placeExplosive(pieces[t.i]);}
 else if(t.kind==='piece'){upgradePiece(pieces[t.i]);}
 else if(t.kind==='creature'){hitCreature(creatures[t.i],tool==='hatchet'?34:20);}
 refreshHUD();updateActBtn();}
function hitCreature(c,dmg){if(!c.alive)return;c.hp-=dmg;burst(c.x,groundH(c.x,c.z)+1,c.z,10,1.6,2.2);blip(300,.07,'square',.05);
 if(c.kind==='boar')c.dir=Math.atan2(c.z-player.pos.z,c.x-player.pos.x);
 if(c.hp<=0){c.alive=false;c.respawn=90;c.mesh.visible=false;kills++;
  if(c.kind==='boar'){inv.meat+=rand(2,4)|0;inv.cloth+=8;toast('🐗 Boar down! +🥩 meat +🧵 cloth');}
  else{dropBag(c.x,c.z,{metal:40,sulfur:25,cloth:20,food:2,arrows:6,scrap:15,pistolAmmo:8,rifleAmmo:10,gunpowder:15},'Raider Loot');toast('⚔️ Raider down! Loot his bag');}
  blip(880,.16,'triangle',.08);refreshHUD();}}
function fireBow(){if(inv.arrows<=0){toast('No arrows — craft ➶ in Bag');blip(150,.1,'square');return;}
 inv.arrows--;swingT=1;const dir=V3(-Math.sin(player.yaw)*Math.cos(player.pitch),Math.sin(player.pitch)+.04,-Math.cos(player.yaw)*Math.cos(player.pitch)).normalize();
 shootArrow(player.pos.clone().add(V3(0,-.1,0)),dir,true,38);blip(900,.06,'sawtooth',.03);refreshHUD();}
$('btnAct').addEventListener('pointerdown',e=>{e.preventDefault();if(actCd<=0){doAction();actCd=.42;}});
const fireDown=e=>{e.preventDefault();fireHeld=true;if(actCd<=0){const t=hotbar[sel];
 if(GUNS[t]){fireGun();actCd=GUNS[t].rate;}else{fireBow();actCd=.55;}}};
$('btnFire').addEventListener('pointerdown',fireDown);
addEventListener('pointerup',()=>fireHeld=false);addEventListener('pointercancel',()=>fireHeld=false);
$('btnAim').addEventListener('pointerdown',e=>{e.preventDefault();ads=true;$('btnAim').style.background='#e07b2a';});
$('btnAim').addEventListener('pointerup',()=>{ads=false;$('btnAim').style.background='';});
$('btnReload').addEventListener('pointerdown',e=>{e.preventDefault();reloadGun();});
$('btnJump').addEventListener('pointerdown',e=>{e.preventDefault();jump();});
function jump(){if(player.onGround&&playing){player.vel.y=6.4;player.onGround=false;}}


// ---------- firearms / explosives / raiding ----------
const tracers=[],rockets=[],charges=[];let shake=0;
const muzzle=new THREE.PointLight(0xffc36b,0,18,1.8);scene.add(muzzle);
function aimDir(spread=0){let yaw=player.yaw,pitch=player.pitch;
 if(settings.aimAssist){let best=null,bd=.16;
  for(const c of creatures){if(!c.alive)continue;const dx=c.x-player.pos.x,dz=c.z-player.pos.z,d=Math.hypot(dx,dz);if(d>45)continue;
   const ty=Math.atan2(-dx,-dz);let diff=Math.abs(((ty-yaw+Math.PI*3)%(Math.PI*2))-Math.PI);
   if(diff<bd){bd=diff;best=ty;}}
  if(best!==null)yaw+=(best-yaw)*.65;}
 const sp=spread*(ads?.35:1);
 return V3(-Math.sin(yaw+rand(-sp,sp))*Math.cos(pitch),Math.sin(pitch+rand(-sp,sp)),-Math.cos(yaw+rand(-sp,sp))*Math.cos(pitch)).normalize();}
function tracer(from,to,color=0xffd98a){const g=new THREE.BufferGeometry().setFromPoints([from,to]);
 const l=new THREE.Line(g,new THREE.LineBasicMaterial({color,transparent:true,opacity:.95}));scene.add(l);
 tracers.push({mesh:l,life:.09});}
function damagePiece(piece,dmg,why=''){if(!piece||piece.hp===undefined)return;piece.hp-=dmg;
 burst(piece.x,groundH(piece.x,piece.z)+1.4,piece.z,16,2.4,3);
 if(piece.hp<=0){scene.remove(piece.mesh);const i=pieces.indexOf(piece);if(i>=0)pieces.splice(i,1);
  toast(`💥 ${piece.type} destroyed${why?' — '+why:''}`);boomSound();}}
function explodeAt(pos,radius,maxDmg){boomSound();shake=Math.min(1,shake+.8);
 burst(pos.x,pos.y,pos.z,90,6,7);burst(pos.x,pos.y+.5,pos.z,50,3,9);
 muzzle.position.copy(pos);muzzle.intensity=90;
 for(const piece of[...pieces]){const d=Math.hypot(piece.x-pos.x,piece.z-pos.z);
  if(d<radius+1.6){let dmg=maxDmg*(1-d/(radius+2.2));
   if(piece.tier==='armored')dmg*=.55;else if(piece.tier==='sheet')dmg*=.75;
   damagePiece(piece,Math.max(0,dmg),'explosion');}}
 for(const c of creatures)if(c.alive&&Math.hypot(c.x-pos.x,c.z-pos.z)<radius)hitCreature(c,maxDmg*.8);
 const pd=pos.distanceTo(player.pos);if(pd<radius)damagePlayer(maxDmg*.45*(1-pd/radius),'Explosion',true);
 refreshHUD();}
function reloadGun(){const t=hotbar[sel],g=GUNS[t];if(!g||reloading>0)return;
 const need=g.mag-mags[t],take=Math.min(need,inv[g.ammo]);
 if(take<=0){toast(`No ${g.ammo} — craft ammo at a workbench`);blip(150,.1,'square');return;}
 reloading=1.15;toast('🔄 Reloading…',900);blip(280,.08,'square',.05);
 setTimeout(()=>{mags[t]+=take;inv[g.ammo]-=take;reloading=0;blip(520,.08,'square',.06);refreshHUD();},1150);}
function fireGun(){const t=hotbar[sel],g=GUNS[t];if(!g||reloading>0)return;
 if(mags[t]<=0){blip(180,.06,'square',.05);reloadGun();return;}
 mags[t]--;swingT=.55;recoilKick+=g.recoil*(ads?.55:1);player.pitch=clamp(player.pitch+g.recoil*.55,-1.35,1.35);
 gunSound(t==='ak'||t==='launcher');muzzle.position.copy(player.pos).add(V3(0,.1,0));muzzle.intensity=55;
 const from=player.pos.clone().add(V3(0,-.08,0)),dir=aimDir(g.spread);
 if(t==='launcher'){const m=new THREE.Mesh(new THREE.CylinderGeometry(.07,.09,.55,8),
   new THREE.MeshLambertMaterial({color:0x5a6a4a}));m.position.copy(from);scene.add(m);
  rockets.push({mesh:m,vel:dir.multiplyScalar(30),life:4});
  toast('🚀 Rocket away!',800);refreshHUD();return;}
 // hitscan: nearest creature / piece / ground along ray
 let bestT=90,bestC=null,bestP=null;
 for(const c of creatures){if(!c.alive)continue;const to=V3(c.x,groundH(c.x,c.z)+1,c.z).sub(from);
  const tt=to.dot(dir);if(tt<0||tt>bestT)continue;const perp=to.clone().addScaledVector(dir,-tt).length();
  if(perp<.85){bestT=tt;bestC=c;bestP=null;}}
 for(const piece of pieces){const to=V3(piece.x,groundH(piece.x,piece.z)+1.4,piece.z).sub(from);
  const tt=to.dot(dir);if(tt<0||tt>bestT)continue;const perp=to.clone().addScaledVector(dir,-tt).length();
  if(perp<1.55){bestT=tt;bestP=piece;bestC=null;}}
 const end=from.clone().addScaledVector(dir,bestT);tracer(from.clone().add(V3(.25,-.18,0)),end);
 burst(end.x,end.y,end.z,8,1.4,2);
 if(bestC)hitCreature(bestC,g.dmg);else if(bestP)damagePiece(bestP,g.dmg*.35,'gunfire');
 if(mags[t]===0)setTimeout(reloadGun,250);
 refreshHUD();}
function placeExplosive(targetPiece){const kind=hotbar[sel];
 if(inv[kind]<=0){toast(`No ${kind} — craft it at a workbench`);return;}
 let piece=targetPiece||null;
 if(!piece){let bd=3.8;for(const p of pieces){if(!['wall','doorway','door','metaldoor','garage','foundation','roof'].includes(p.type))continue;
  const d=Math.hypot(p.x-player.pos.x,p.z-player.pos.z);
  if(d<bd&&facingDot(p.x,p.z)>.2){bd=d;piece=p;}}}
 if(!piece||!['wall','doorway','door','metaldoor','garage','foundation','roof'].includes(piece.type)){
  toast('🧨 Stand facing a wall/door to place it');return;}
 inv[kind]--;const timer=kind==='c4'?8:rand(5,11);
 const m=new THREE.Mesh(new THREE.BoxGeometry(.34,.24,.14),
  new THREE.MeshLambertMaterial({color:kind==='c4'?0x39424a:0x7a5a35}));
 m.position.set(piece.x,groundH(piece.x,piece.z)+1.3,piece.z);scene.add(m);
 charges.push({kind,piece,mesh:m,timer});
 toast(kind==='c4'?'💣 C4 placed — 8s! Run!':'🧨 Satchel lit — unreliable timer, run!');
 blip(980,.12,'square',.07);refreshHUD();}
function stepCombat(dt){muzzle.intensity=Math.max(0,muzzle.intensity-dt*260);
 for(let i=tracers.length-1;i>=0;i--){tracers[i].life-=dt;tracers[i].mesh.material.opacity=Math.max(0,tracers[i].life/.09);
  if(tracers[i].life<=0){scene.remove(tracers[i].mesh);tracers.splice(i,1);}}
 for(let i=rockets.length-1;i>=0;i--){const r=rockets[i];r.life-=dt;r.vel.y-=3.5*dt;
  r.mesh.position.addScaledVector(r.vel,dt);
  r.mesh.quaternion.setFromUnitVectors(V3(0,1,0),r.vel.clone().normalize());
  burst(r.mesh.position.x,r.mesh.position.y,r.mesh.position.z,2,.4,.4);
  const pos=r.mesh.position;let hit=pos.y<groundH(pos.x,pos.z)||r.life<=0;
  if(!hit)for(const piece of pieces)if(Math.hypot(piece.x-pos.x,piece.z-pos.z)<1.5&&pos.y<groundH(piece.x,piece.z)+3.1){hit=true;break;}
  if(!hit)for(const c of creatures)if(c.alive&&Math.hypot(c.x-pos.x,c.z-pos.z)<.9){hit=true;break;}
  if(hit){explodeAt(pos.clone(),5.5,850);scene.remove(r.mesh);rockets.splice(i,1);}}
 for(let i=charges.length-1;i>=0;i--){const c=charges[i];c.timer-=dt;
  c.mesh.material.color.setHex(Math.floor(c.timer*4)%2?0xe04a3a:(c.kind==='c4'?0x39424a:0x7a5a35));
  if(c.timer<=0){const pos=c.mesh.position.clone();scene.remove(c.mesh);charges.splice(i,1);
   if(c.kind==='satchel'&&Math.random()<.18){toast('🧨 Satchel fizzled out!');blip(200,.3,'sawtooth',.06);}
   else explodeAt(pos,c.kind==='c4'?3.4:2.8,c.kind==='c4'?620:300);}}
 if(fireHeld&&playing&&!dead&&!panelOpen){const t=hotbar[sel];
  if((GUNS[t]&&(GUNS[t].auto||settings.autoFire))&&actCd<=0){fireGun();actCd=GUNS[t].rate;}}}

// ---------- input ----------
const keys={};let joyVec={x:0,y:0};
addEventListener('keydown',e=>{keys[e.code]=true;
 if(e.code==='KeyE'&&actCd<=0){doAction();actCd=.42;}
 if(e.code==='Space'){e.preventDefault();jump();}
 if(e.code==='KeyB')setBuildMode(!buildMode);
 if(e.code==='KeyR'&&GUNS[hotbar[sel]])reloadGun();
 if(e.code==='KeyF')ads=!ads;
 if(e.code==='KeyR'&&buildMode){buildRot+=Math.PI/2;refreshGhost();}
 if(e.code==='Tab'){e.preventDefault();panelOpen?closePanel():openPanel('craft');}
 if(e.code.startsWith('Digit')){const i=+e.code.slice(5)-1;if(i>=0&&i<6){sel=i;buildViewmodel();refreshHUD();updateActBtn();}}});
addEventListener('keyup',e=>keys[e.code]=false);
// look drag (mouse + touch on right side / canvas)
let lookId=null,lastLX=0,lastLY=0;
renderer.domElement.addEventListener('pointerdown',e=>{lookId=e.pointerId;lastLX=e.clientX;lastLY=e.clientY;
 if(!isTouch&&playing&&document.pointerLockElement!==renderer.domElement)renderer.domElement.requestPointerLock?.();});
addEventListener('pointermove',e=>{
 if(document.pointerLockElement===renderer.domElement){player.yaw-=e.movementX*.0022*settings.sens*(ads?.55:1);player.pitch=clamp(player.pitch-e.movementY*.0022*settings.sens*(ads?.55:1),-1.35,1.35);return;}
 if(e.pointerId!==lookId)return;player.yaw-=(e.clientX-lastLX)*.0042*settings.sens*(ads?.55:1);player.pitch=clamp(player.pitch-(e.clientY-lastLY)*.0042*settings.sens*(ads?.55:1),-1.35,1.35);
 lastLX=e.clientX;lastLY=e.clientY;});
addEventListener('pointerup',e=>{if(e.pointerId===lookId)lookId=null;});
renderer.domElement.addEventListener('mousedown',()=>{fireHeld=true;
 if(playing&&document.pointerLockElement===renderer.domElement&&actCd<=0){doAction();
  const t=hotbar[sel];actCd=GUNS[t]?GUNS[t].rate:.42;}});
addEventListener('mouseup',()=>fireHeld=false);
// joystick
const joy=$('joy'),knob=$('joyKnob');let joyId=null;
function joyMove(e){const r=joy.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;
 let dx=(e.clientX-cx)/(r.width/2),dy=(e.clientY-cy)/(r.height/2);const m=Math.hypot(dx,dy);
 if(m>1){dx/=m;dy/=m;}joyVec={x:dx,y:dy};knob.style.transform=`translate(calc(-50% + ${dx*36}px),calc(-50% + ${dy*36}px))`;}
joy.addEventListener('pointerdown',e=>{joyId=e.pointerId;joy.setPointerCapture(e.pointerId);joyMove(e);e.preventDefault();});
joy.addEventListener('pointermove',e=>{if(e.pointerId===joyId)joyMove(e);});
const joyEnd=e=>{if(e.pointerId===joyId){joyId=null;joyVec={x:0,y:0};knob.style.transform='translate(-50%,-50%)';}};
joy.addEventListener('pointerup',joyEnd);joy.addEventListener('pointercancel',joyEnd);

// ---------- damage / death ----------
function damagePlayer(d,why,bypassArmor=false){if(dead||!playing)return;
 if(!bypassArmor){if(armorWorn==='cloth')d*=.85;else if(armorWorn==='metal')d*=.6;else if(armorWorn==='radsuit')d*=.8;}
 vit.hp-=d;blip(140,.15,'sawtooth',.07);
 toast(`💥 ${why} -${Math.round(d)} HP`,1200);refreshHUD();
 if(vit.hp<=0){dead=true;playing=false;document.exitPointerLock?.();
  const contents={...inv};for(const k in inv)inv[k]=0;
  dropBag(player.pos.x,player.pos.z,contents,'Your Loot');
  $('deathMsg').textContent=respawnPoint?'Your loot dropped where you fell. Respawn at your sleeping bag.':'Your loot dropped where you fell. No sleeping bag — back to the beach.';
  $('death').style.display='flex';}}
$('respawnBtn').onclick=()=>{dead=false;playing=true;$('death').style.display='none';
 vit.hp=100;vit.hunger=Math.max(vit.hunger,55);vit.thirst=Math.max(vit.thirst,55);
 if(respawnPoint){player.pos.set(respawnPoint.x,0,respawnPoint.z);}else player.pos.set(0,0,R-14);
 player.pos.y=groundH(player.pos.x,player.pos.z)+1.7;player.vel.set(0,0,0);
 hotbar=['rock','torch',tools.ak?'ak':tools.semi?'semi':tools.revolver?'revolver':tools.bow?'bow':null,
  tools.hatchet?'hatchet':null,tools.hammer?'hammer':null,inv.satchel>0?'satchel':inv.c4>0?'c4':null];sel=0;
 buildViewmodel();refreshHUD();toast('🌅 You wake up… go get your loot back!');};


// ---------- settings + persistence ----------
const SAVE_KEY='island-survival-save-v2';
function saveSettings(){try{localStorage.setItem('island-survival-settings',JSON.stringify(settings));}catch(e){}}
function applySettings(){document.documentElement.style.setProperty('--btnScale',settings.btnScale);
 const q=settings.quality;pixRatio=Math.min(devicePixelRatio||1,q==='low'?1:q==='medium'?1.35:1.8);
 renderer.setPixelRatio(pixRatio);renderer.shadowMap.enabled=q!=='low';
 sun.castShadow=q!=='low';if(q==='high')sun.shadow.mapSize.set(2048,2048);else sun.shadow.mapSize.set(1024,1024);
 if(sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null;}}
function saveGame(){if(!playing&&!dead)return;try{localStorage.setItem(SAVE_KEY,JSON.stringify({
 v:2,inv,tools,armor,armorWorn,hotbar,sel,vit,mags,kills,looted,dayT,respawnPoint,
 player:{x:player.pos.x,y:player.pos.y,z:player.pos.z,yaw:player.yaw,pitch:player.pitch},
 pieces:pieces.map(p=>({type:p.type,tier:p.tier,x:p.x,z:p.z,rot:p.rot,hp:p.hp,upkeep:p.upkeep||0,stored:p.stored||0}))}));}catch(e){}}
function hasSave(){try{return !!localStorage.getItem(SAVE_KEY);}catch(e){return false;}}
function loadGame(){try{const d=JSON.parse(localStorage.getItem(SAVE_KEY)||'null');if(!d)return false;
 Object.assign(inv,d.inv||{});Object.assign(tools,d.tools||{});Object.assign(armor,d.armor||{});
 armorWorn=d.armorWorn||'none';hotbar=d.hotbar||hotbar;sel=d.sel||0;Object.assign(vit,d.vit||{});
 Object.assign(mags,d.mags||{});kills=d.kills||0;looted=d.looted||0;dayT=d.dayT??.32;respawnPoint=d.respawnPoint||null;
 if(d.player){player.pos.set(d.player.x,d.player.y,d.player.z);player.yaw=d.player.yaw||0;player.pitch=d.player.pitch||0;}
 for(const sp of(d.pieces||[])){const mesh=pieceMesh(sp.type,sp.tier);
  mesh.position.set(sp.x,groundH(sp.x,sp.z),sp.z);mesh.rotation.y=sp.rot;scene.add(mesh);
  pieces.push({...sp,mesh});}
 return true;}catch(e){return false;}}
addEventListener('beforeunload',saveGame);
document.addEventListener('visibilitychange',()=>{if(document.hidden)saveGame();});

// ---------- main loop ----------
const clock=new THREE.Clock();let vitT=0,upkeepT=0,fpsT=0,fpsN=0,actBtnT=0,saveT=0,raidT=150;
function animate(){requestAnimationFrame(animate);const dt=Math.min(clock.getDelta(),.05);const t=clock.elapsedTime;
 // day cycle (6 min)
 dayT=(dayT+dt/360)%1;const sunA=(dayT-.25)*Math.PI*2;const sunH=Math.sin(sunA);
 const dayF=clamp(sunH*2.2+.25,0,1);
 sun.position.set(player.pos.x+Math.cos(sunA)*90,Math.max(sunH,0.04)*95+8,player.pos.z+38);
 sun.target.position.copy(player.pos);sun.intensity=.25+dayF*2.2;
 sun.color.setHSL(.09,.75,.62+dayF*.12);hemi.intensity=.32+dayF*.65;
 scene.background.setHSL(.58,.55,.16+dayF*.5);scene.fog.color.copy(scene.background);
 sunDisc.position.set(player.pos.x+Math.cos(sunA)*260,Math.max(sunH,-.1)*240+10,player.pos.z+105);
 sunDisc.lookAt(camera.position);sunDisc.material.color.setHSL(.1,.9,.55+dayF*.3);
 water.position.y=.02+Math.sin(t*1.3)*.05;clouds.children.forEach((c,i)=>{c.position.x+=dt*(1+i%3*.4);if(c.position.x>180)c.position.x=-180;});
 pieces.forEach(p=>{if(p.type==='campfire'){const f=p.mesh.getObjectByName('flame');if(f){f.scale.set(1,1+Math.sin(t*11+p.x)*.22,1);}}});
 if(playing&&!dead){
  // movement
  let mx=joyVec.x,mz=joyVec.y;
  if(keys.KeyW)mz-=1;if(keys.KeyS)mz+=1;if(keys.KeyA)mx-=1;if(keys.KeyD)mx+=1;
  const mag=Math.hypot(mx,mz);const sprint=(keys.ShiftLeft||mag>.92)&&vit.hunger>2;
  const speed=sprint?8.2:5.1;
  if(mag>.08){const nx=mx/Math.max(mag,1),nz=mz/Math.max(mag,1);
   const sin=Math.sin(player.yaw),cos=Math.cos(player.yaw);
   player.pos.x+=(nx*cos-nz*sin)*speed*dt*Math.min(mag,1);
   player.pos.z+=(-nx*sin-nz*cos)*speed*dt*Math.min(mag,1);}
  const dc=Math.hypot(player.pos.x,player.pos.z);if(dc>R+16){player.pos.x*=(R+16)/dc;player.pos.z*=(R+16)/dc;}
  // simple collisions: trees/nodes/pieces
  const collide=(x,z,r)=>{const dx=player.pos.x-x,dz=player.pos.z-z,d=Math.hypot(dx,dz);
   if(d<r&&d>.001){player.pos.x=x+dx/d*r;player.pos.z=z+dz/d*r;}};
  trees.forEach(tr=>{if(tr.alive&&Math.abs(tr.x-player.pos.x)<2&&Math.abs(tr.z-player.pos.z)<2)collide(tr.x,tr.z,.75);});
  nodes.forEach(nd=>{if(nd.alive&&Math.abs(nd.x-player.pos.x)<2.4&&Math.abs(nd.z-player.pos.z)<2.4)collide(nd.x,nd.z,1.25);});
  pieces.forEach(p=>{if(['wall','doorway','door','metaldoor','garage','tc','wb1','wb2','wb3','largebox'].includes(p.type)&&Math.abs(p.x-player.pos.x)<2.6&&Math.abs(p.z-player.pos.z)<2.6){
   // AABB in piece local space
   const c=Math.cos(-p.rot),s=Math.sin(-p.rot);let lx=(player.pos.x-p.x)*c-(player.pos.z-p.z)*s,lz=(player.pos.x-p.x)*s+(player.pos.z-p.z)*c;
   const hw=['tc','wb1','wb2','wb3','largebox'].includes(p.type)?.85:1.55,hd=['tc','wb1','wb2','wb3','largebox'].includes(p.type)?.7:.42;
   if(Math.abs(lx)<hw&&Math.abs(lz)<hd){if(hw-Math.abs(lx)<hd-Math.abs(lz))lx=Math.sign(lx||1)*hw;else lz=Math.sign(lz||1)*hd;
    const c2=Math.cos(p.rot),s2=Math.sin(p.rot);player.pos.x=p.x+lx*c2-lz*s2;player.pos.z=p.z+lx*s2+lz*c2;}}});
  // gravity / ground (foundation/roof standing)
  let floorY=groundH(player.pos.x,player.pos.z);
  pieces.forEach(p=>{if((p.type==='foundation'||p.type==='roof')&&Math.abs(p.x-player.pos.x)<1.55&&Math.abs(p.z-player.pos.z)<1.55)
   floorY=Math.max(floorY,groundH(p.x,p.z)+(p.type==='roof'?3.06:.36));});
  player.vel.y-=17*dt;player.pos.y+=player.vel.y*dt;
  if(player.pos.y<=floorY+1.7){player.pos.y=floorY+1.7;player.vel.y=0;player.onGround=true;}
  actCd-=dt;actBtnT-=dt;if(actBtnT<=0){updateActBtn();actBtnT=.25;}
  if(buildMode)refreshGhost();
  // vitals tick
  vitT+=dt;
  if(vitT>=1){vitT=0;const active=mag>.1;
   vit.hunger=clamp(vit.hunger-(active?.16:.09),0,100);vit.thirst=clamp(vit.thirst-(active?.22:.13),0,100);
   const nearFire=pieces.some(p=>p.type==='campfire'&&Math.hypot(p.x-player.pos.x,p.z-player.pos.z)<5);
   const warmth=armorWorn==='cloth'?4:armorWorn==='metal'?3:armorWorn==='radsuit'?2:0;
   const targetTemp=nearFire?26:12+dayF*13-(player.pos.y>8?4:0)+warmth;
   vit.temp+=(targetTemp-vit.temp)*.08;
   const monDist=Math.hypot(player.pos.x-0,player.pos.z+38);
   if(monDist<24){const prot=armorWorn==='radsuit'?.15:1;
    vit.rad=clamp(vit.rad+(24-monDist)*.22*prot,0,100);
    if(Math.random()<.25)toast(`☢️ Radiation! ${Math.round(vit.rad)} — rad suit / pills help`,1400);}
   else vit.rad=clamp(vit.rad-.7,0,100);
   if(vit.rad>55)damagePlayer((vit.rad-55)*.045,'Radiation sickness',true);
   if(vit.hunger<=0||vit.thirst<=0)damagePlayer(1.2,vit.thirst<=0?'Dehydrated':'Starving',true);
   else if(vit.temp<9)damagePlayer(.8,'Freezing',true);
   else if(vit.hunger>55&&vit.thirst>55)vit.hp=clamp(vit.hp+1.1,0,100);
   refreshHUD();}
  // TC upkeep / decay
  upkeepT+=dt;
  if(upkeepT>=4){upkeepT=0;const tc=pieces.find(p=>p.type==='tc');
   if(tc&&pieces.length>1){if(tc.upkeep>=pieces.length)tc.upkeep-=pieces.length;
    else{tc.upkeep=0;pieces.forEach(p=>{if(p.type!=='tc')p.hp-=4;});
     if(Math.random()<.3)toast('⚠️ TC empty — base decaying! Deposit wood.',1800);
     for(let i=pieces.length-1;i>=0;i--)if(pieces[i].hp<=0&&pieces[i].type!=='tc'){scene.remove(pieces[i].mesh);pieces.splice(i,1);toast('🏚️ A building piece decayed!');}}}}
 }
 saveT+=dt;if(saveT>12){saveT=0;saveGame();}
 raidT-=dt;const tcBase=pieces.find(p=>p.type==='tc');
 if(raidT<=0){raidT=rand(170,260);
  if(tcBase&&pieces.length>=4&&playing){toast('🚨 Raiders are attacking your base!',3500);boomSound();
   for(let i=0;i<2;i++){const a=rand(0,6.28),r=makeRaider(tcBase.x+Math.cos(a)*18,tcBase.z+Math.sin(a)*18);
    r.hp=120;r.baseRaid=true;creatures.push(r);}}}
 // creatures AI
 creatures.forEach(c=>{if(!c.alive){c.respawn-=dt;if(c.respawn<=0){c.alive=true;c.hp=c.kind==='boar'?60:100;c.mesh.visible=true;
   if(c.kind==='raider'){c.x=c.home.x;c.z=c.home.z;}}return;}
  const dx=player.pos.x-c.x,dz=player.pos.z-c.z,dist=Math.hypot(dx,dz);c.t-=dt;c.atkCd-=dt;
  let sp=0;
  if(c.kind==='boar'){if(dist<7&&c.hp<60){c.dir=Math.atan2(dz,dx);sp=3.4;
     if(dist<1.7&&c.atkCd<=0){damagePlayer(9,'Boar attack');c.atkCd=1.1;}}
    else if(c.t<=0){c.dir=rand(0,6.28);c.t=rand(2,5);}else sp=.8;}
  else{const tcB=pieces.find(p=>p.type==='tc');
   if(c.baseRaid&&tcB){const bx=tcB.x-c.x,bz=tcB.z-c.z,bd=Math.hypot(bx,bz);
    c.dir=Math.atan2(bz,bx);sp=bd>9?3.2:0;
    if(bd<16&&c.atkCd<=0){const wall=pieces.filter(p=>['wall','door','metaldoor','garage','doorway'].includes(p.type))
      .sort((a,b)=>Math.hypot(a.x-c.x,a.z-c.z)-Math.hypot(b.x-c.x,b.z-c.z))[0];
     const from=V3(c.x,groundH(c.x,c.z)+1.5,c.z);
     if(wall){tracer(from,V3(wall.x,groundH(wall.x,wall.z)+1.4,wall.z),0xff9a7a);gunSound();
      damagePiece(wall,14,'raider gunfire');}
     else{tracer(from,player.pos.clone(),0xff9a7a);gunSound();if(Math.random()<.4)damagePlayer(7,'Raider gunfire');}
     c.atkCd=rand(1.1,1.9);}}
   else if(playing&&dist<30){c.dir=Math.atan2(dz,dx);sp=dist>13?3.1:0;
     if(dist<27&&c.atkCd<=0){const from=V3(c.x,groundH(c.x,c.z)+1.5,c.z);
      const gunRaider=Math.hypot(c.x,c.z+38)<30; // monument raiders carry guns
      if(gunRaider){const end=player.pos.clone();end.x+=rand(-1.1,1.1);end.y+=rand(-.5,.5);end.z+=rand(-1.1,1.1);
       tracer(from,end,0xff9a7a);gunSound();muzzle.position.copy(from);muzzle.intensity=35;
       if(Math.random()<.38)damagePlayer(rand(6,12),'Raider gunfire');
       toast('🔫 Raider shooting!',900);c.atkCd=rand(1.3,2.2);}
      else{const dir=player.pos.clone().sub(from).normalize();dir.x+=rand(-.045,.045);dir.y+=rand(0,.05);dir.z+=rand(-.045,.045);
       shootArrow(from,dir.normalize(),false,11);c.atkCd=rand(1.6,2.6);toast('🏹 Raider shooting!',900);}}}
    else if(c.t<=0){c.dir=rand(0,6.28);c.t=rand(2,5);}else sp=.9;}
  c.x+=Math.cos(c.dir)*sp*dt;c.z+=Math.sin(c.dir)*sp*dt;
  const dc2=Math.hypot(c.x,c.z);if(dc2>R-6){c.dir+=Math.PI;c.x*=.99;c.z*=.99;}
  c.mesh.position.set(c.x,groundH(c.x,c.z)+Math.abs(Math.sin(t*7+c.x))*(sp>0?.06:0),c.z);
  c.mesh.rotation.y=c.kind==='boar'?-c.dir:-c.dir+Math.PI/2;});
 // arrows
 arrows.forEach(a=>{if(!a.active)return;a.vel.y-=11*dt;a.mesh.position.addScaledVector(a.vel,dt);
  a.mesh.quaternion.setFromUnitVectors(V3(0,1,0),a.vel.clone().normalize());
  const p=a.mesh.position;
  if(p.y<groundH(p.x,p.z)){a.active=false;a.mesh.visible=false;burst(p.x,p.y+.2,p.z,5,1,1.4);return;}
  if(a.friendly){for(const c of creatures){if(c.alive&&Math.hypot(c.x-p.x,c.z-p.z)<.85&&Math.abs(p.y-(groundH(c.x,c.z)+1))<1.2){
    hitCreature(c,a.dmg);a.active=false;a.mesh.visible=false;break;}}}
  else if(playing&&p.distanceTo(player.pos)<.85){damagePlayer(a.dmg,'Arrow hit');a.active=false;a.mesh.visible=false;}});
 // respawns
 trees.forEach((tr,i)=>{if(!tr.alive){tr.respawn-=dt;if(tr.respawn<=0){tr.alive=true;tr.hp=100;treeMatrix(i);}}});
 nodes.forEach(nd=>{if(!nd.alive){nd.respawn-=dt;if(nd.respawn<=0){nd.alive=true;nd.hp=120;nodeMatrix(nd);}}});
 bushes.forEach((b,i)=>{if(!b.alive){b.respawn-=dt;if(b.respawn<=0){b.alive=true;bushMatrix(i);}}});
 barrels.forEach(b=>{if(!b.alive){b.respawn-=dt;if(b.respawn<=0){b.alive=true;b.mesh.visible=true;}}});
 stepParticles(dt);stepCombat(dt);
 // camera + viewmodel
 camera.position.copy(player.pos);camera.rotation.order='YXZ';camera.rotation.y=player.yaw;camera.rotation.x=player.pitch;
 const bob=(playing&&(Math.abs(joyVec.x)+Math.abs(joyVec.y)>.1||keys.KeyW))?Math.sin(t*9)*.035:0;
 camera.position.y+=bob;
 if(shake>0){camera.position.x+=rand(-1,1)*shake*.14;camera.position.y+=rand(-1,1)*shake*.14;shake=Math.max(0,shake-dt*2.2);}
 recoilKick=Math.max(0,recoilKick-dt*.22);camera.rotation.x+=recoilKick;
 camera.fov+=(((ads&&GUNS[hotbar[sel]])?52:72)-camera.fov)*Math.min(1,dt*10);camera.updateProjectionMatrix();
 vm.position.x+=(((ads&&GUNS[hotbar[sel]])?0:.42)-vm.position.x)*Math.min(1,dt*10);
 vm.position.y+=(((ads&&GUNS[hotbar[sel]])?-.24:-.42)-vm.position.y)*Math.min(1,dt*10);
 if(swingT>0){swingT=Math.max(0,swingT-dt*3.2);vm.rotation.x=-Math.sin(swingT*Math.PI)*1.15;vm.position.z=-.75-Math.sin(swingT*Math.PI)*.18;}
 else{vm.rotation.x=Math.sin(t*1.8)*.03;vm.position.z=-.75;}
 torchLight.intensity=hotbar[sel]==='torch'?16+Math.sin(t*13)*3:(dayF<.35?3:0);
 torchLight.position.copy(player.pos).add(V3(0,.2,0));
 // auto quality: drop pixel ratio if slow
 fpsT+=dt;fpsN++;if(fpsT>3){const fps=fpsN/fpsT;fpsT=0;fpsN=0;
  if(fps<27&&pixRatio>.75){pixRatio=Math.max(.75,pixRatio-.25);renderer.setPixelRatio(pixRatio);}}
 renderer.render(scene,camera);
}
applySettings();buildViewmodel();refreshHUD();animate();
window.__ready=true;$('loading').style.display='none';$('start').style.display='flex';
if(hasSave()){$('continueBtn').style.display='block';$('wipeStartBtn').style.display='block';
 $('playBtn').textContent='▶ NEW ISLAND (keeps save until you save)';}
$('playBtn').onclick=()=>{playing=true;$('start').style.display='none';blip(660,.12,'triangle',.07);
 toast('🌴 Chop a tree with the big button!',3000);refreshHUD();};
$('continueBtn').onclick=()=>{if(loadGame()){playing=true;$('start').style.display='none';
 buildViewmodel();refreshHUD();toast('💾 Island restored — welcome back!',3000);}else toast('No save found');};
$('wipeStartBtn').onclick=()=>{if(confirm('Wipe saved island?')){localStorage.removeItem(SAVE_KEY);
 $('continueBtn').style.display='none';$('wipeStartBtn').style.display='none';$('playBtn').textContent='▶ PLAY';}};
// test hooks (validation only)
window.__game={inv,tools,armor,vit,pieces,player,trees,nodes,creatures,settings,mags,charges,
 give:(k,v)=>{inv[k]+=v;refreshHUD();},start:()=>$('playBtn').click(),continueGame:()=>$('continueBtn').click(),
 teleport:(x,z)=>{player.pos.set(x,groundH(x,z)+1.7,z);},look:(yaw,pitch=0)=>{player.yaw=yaw;player.pitch=pitch;},
 setBuild:(piece)=>{buildPiece=piece;setBuildMode(true);},place:placePiece,action:doAction,
 craft:id=>{const r=RECIPES.find(r=>r.id===id);if(r)craft(r);return !!r;},
 equip:item=>{assignHotbar(item);sel=hotbar.indexOf(item);buildViewmodel();refreshHUD();updateActBtn();},
 fire:fireGun,reload:reloadGun,placeExplosive,save:saveGame,load:loadGame,hasSave,nearbyWorkbench,
 openPanel,explodeAt:(x,z)=>explodeAt(V3(x,groundH(x,z)+1.2,z),4,650),
 state:()=>({playing,inv:{...inv},tools:{...tools},pieces:pieces.map(p=>({type:p.type,tier:p.tier,hp:Math.round(p.hp)})),
  hp:vit.hp,rad:vit.rad,mags:{...mags},wb:nearbyWorkbench(),hotbar:[...hotbar]})};
