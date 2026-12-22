// Island Survival: gameplay. Rendering, world and models live in src/.
import * as THREE from 'three';
import { clamp, rand, V3, G, smooth } from './src/core.js';
import { renderer, scene, camera, isTouch, sunState, setTime, setQuality, setPixelRatio, renderFrame, onQuality, post, Q } from './src/engine.js';
import { M } from './src/kit.js';
import { groundH, slopeAt, clearGrass, water, spawn, mapImage, R, WORLD, MON, VOLC, HEAD, FALLS, LAKE, STONES } from './src/terrain.js';
import { trees, treeMatrix, fellTree, stepFalling, nodes, nodeTypes, nodeMatrix, bushes, bushMatrix, boulders, scatter } from './src/flora.js';
import { burst, stepParticles, stepRings, shockwave, blip, noiseBurst, gunSound, boomSound, chopSound, mineSound, stepSound, ambient, audio } from './src/fx.js';
import { itemModel, itemIds, viewModel, pieceMesh, TIER, barrelMesh, bagMesh, arrowMesh, rocketMesh, boarMesh, raiderMesh } from './src/models.js';
import { solids, walls, glows, richSpots, stepLandmarks } from './src/landmarks.js';
const $=id=>document.getElementById(id);
$('game').appendChild(renderer.domElement);
// A fixed pool of lights: adding/removing lights would recompile every shader mid-game.
const torchLight=new THREE.PointLight(0xff9a3c,0,16,1.6);scene.add(torchLight);
const pool=[0,1].map(()=>{const l=new THREE.PointLight(0xffffff,0,14,1.7);scene.add(l);return l;});

// ---------- state ----------
const inv={wood:0,stone:0,metal:0,sulfur:0,cloth:0,food:0,meat:0,cooked:0,arrows:0,gunpowder:0,pistolAmmo:0,rifleAmmo:0,rockets:0,satchel:0,c4:0,radpills:0,scrap:0};
const tools={rock:true,torch:true,hatchet:false,bow:false,hammer:false,revolver:false,semi:false,ak:false,launcher:false};
const armor={cloth:false,metal:false,radsuit:false};let armorWorn='none';
const GUNS={revolver:{label:'Revolver',ammo:'pistolAmmo',mag:6,dmg:42,rate:.48,recoil:.035,spread:.012,auto:false},
 semi:{label:'Semi Rifle',ammo:'rifleAmmo',mag:12,dmg:36,rate:.28,recoil:.028,spread:.008,auto:false},
 ak:{label:'AK Rifle',ammo:'rifleAmmo',mag:30,dmg:34,rate:.115,recoil:.042,spread:.02,auto:true},
 launcher:{label:'Rocket Launcher',ammo:'rockets',mag:1,dmg:0,rate:1.1,recoil:.09,spread:.004,auto:false}};
const mags={revolver:0,semi:0,ak:0,launcher:0};let reloading=0,ads=false,fireHeld=false,recoilKick=0;
const settings={sens:1,quality:isTouch?'medium':'high',sound:true,aimAssist:true,autoFire:false,btnScale:1};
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
let shake=0,hurtFx=0,flash=0;
// ---------- barrels, creatures, loot ----------
const barrels=[];
scatter(20,{min:.8,max:12,gap:4,avoid:[...trees,...nodes,...bushes]}).forEach((p,i)=>{const m=barrelMesh([0x3c78b0,0xb5432f,0x4b8f52][i%3],false);
 m.position.set(p.x,p.h-.03,p.z);m.rotation.y=i;scene.add(m);barrels.push({...p,mesh:m,alive:true,respawn:0});});
richSpots.forEach((p,i)=>{const h=groundH(p.x,p.z),m=barrelMesh(0xd9ae1e,true);m.position.set(p.x,h-.03,p.z);m.rotation.y=i*2;scene.add(m);
 barrels.push({...p,h,mesh:m,alive:true,respawn:0,rich:true});});

const player={pos:V3(spawn.x,0,spawn.z),vel:V3(),yaw:.12,pitch:.02,onGround:true};
player.pos.y=groundH(player.pos.x,player.pos.z)+1.7;
const vm=new THREE.Group();camera.add(vm);vm.position.set(.42,-.42,-.75);
let vmMesh=null,swingT=0,vmDraw=0,vmFor=null;
function buildViewmodel(){if(vmMesh)vm.remove(vmMesh);const id=hotbar[sel];if(id!==vmFor){vmDraw=1;vmFor=id;}
 vmMesh=viewModel(id);vm.add(vmMesh);}

// ---------- building ----------
const pieces=[]; // {type,tier,mesh,x,z,y,rot,hp,upkeep,stored,open}
const PIECE={foundation:{label:'Foundation',cost:{wood:50}},wall:{label:'Wall',cost:{wood:50}},doorway:{label:'Doorway',cost:{wood:35}},
 roof:{label:'Roof',cost:{wood:50}},door:{label:'Door',cost:{wood:60}},tc:{label:'Tool Cupboard',cost:{wood:100,stone:50}},
 campfire:{label:'Campfire',cost:{wood:50,stone:20}},sleepingbag:{label:'Sleeping Bag',cost:{cloth:40}},
 wb1:{label:'Workbench L1',cost:{wood:150,stone:50,metal:20}},wb2:{label:'Workbench L2',cost:{wood:200,metal:80,scrap:20}},
 wb3:{label:'Workbench L3',cost:{wood:250,metal:180,scrap:60}},metaldoor:{label:'Metal Door',cost:{metal:60}},
 garage:{label:'Garage Door',cost:{metal:120,scrap:15}},largebox:{label:'Large Box',cost:{wood:120,metal:20}}};
const EDGE=['wall','doorway','door','metaldoor','garage'],DOORS=['door','metaldoor','garage'],BREAKABLE=[...EDGE,'foundation','roof'],DEPLOY=['tc','campfire','sleepingbag','wb1','wb2','wb3','largebox'];
const FLOOR=.36;
// Everything built on a foundation shares its level, and neighbouring foundations line up.
function baseY(type,x,z){const own=groundH(x,z);let best=null,bd=9;
 for(const p of pieces)if(p.type==='foundation'){const dx=Math.abs(p.x-x),dz=Math.abs(p.z-z),d=dx+dz;
  if((type==='foundation'?d<3.2&&Math.abs(p.y-own)<1.7:dx<1.6&&dz<1.6)&&d<bd){bd=d;best=p;}}
 if(best)return DEPLOY.includes(type)?best.y+FLOOR:best.y;
 if(type==='foundation'){let h=own;for(const a of[-1.4,1.4])for(const b of[-1.4,1.4])h=Math.max(h,groundH(x+a,z+b));return Math.min(h,own+1.2)-.06;}
 return own;}
function addPiece(d){const mesh=pieceMesh(d.type,d.tier);const p={upkeep:0,stored:0,open:false,...d,y:d.y??baseY(d.type,d.x,d.z),mesh};
 mesh.position.set(p.x,p.y,p.z);mesh.rotation.y=p.rot;scene.add(mesh);pieces.push(p);
 if(p.type==='foundation'){clearGrass(p.x,p.z,1.7);
  trees.forEach((t,i)=>{if(t.alive&&Math.hypot(t.x-p.x,t.z-p.z)<2.3){t.alive=false;t.respawn=1e9;treeMatrix(i);}});
  bushes.forEach((b,i)=>{if(b.alive&&Math.hypot(b.x-p.x,b.z-p.z)<2.3){b.alive=false;b.respawn=1e9;bushMatrix(i);}});}
 return p;}
function removePiece(p){scene.remove(p.mesh);const i=pieces.indexOf(p);if(i>=0)pieces.splice(i,1);if(p.type==='foundation')clearGrass(p.x,p.z,1.7,false);}
let ghost=null,ghostFor='';
const ghostMat=new THREE.MeshBasicMaterial({color:0x53d769,transparent:true,opacity:.42,depthWrite:false});
function ghostTarget(){const fwd=V3(-Math.sin(player.yaw),0,-Math.cos(player.yaw));
 const p=player.pos.clone().addScaledVector(fwd,4.2),snap=v=>Math.round(v/3)*3;
 let x=snap(p.x),z=snap(p.z),rot=buildRot;
 if(EDGE.includes(buildPiece)){
  if(Math.abs(fwd.x)>Math.abs(fwd.z)){rot=Math.PI/2;x+=fwd.x>0?1.5:-1.5;}
  else{rot=0;z+=fwd.z>0?1.5:-1.5;}}
 return{x,z,rot,y:baseY(buildPiece,x,z)};}
function refreshGhost(){if(!buildMode){if(ghost){scene.remove(ghost);ghost=null;ghostFor='';}return;}
 if(ghostFor!==buildPiece){if(ghost)scene.remove(ghost);ghost=pieceMesh(buildPiece,'twig');ghostFor=buildPiece;
  ghost.traverse(o=>{if(o.isMesh){if(o.name==='flame')o.visible=false;o.material=ghostMat;o.castShadow=o.receiveShadow=false;}});scene.add(ghost);}
 const t=ghostTarget();ghostMat.color.set(canAfford(PIECE[buildPiece].cost)?0x6fe08a:0xff5a48);
 ghost.position.set(t.x,t.y+.01,t.z);ghost.rotation.y=t.rot;}
function canAfford(cost){return Object.entries(cost).every(([k,v])=>inv[k]>=v);}
function pay(cost){for(const[k,v]of Object.entries(cost))inv[k]-=v;}
const costStr=cost=>Object.entries(cost).map(([k,v])=>`${v} ${NAME[k]||k}`).join(' + ');
const costHTML=cost=>`<div class="cost">${Object.entries(cost).map(([k,v])=>`<span class="${inv[k]>=v?'':'lack'}">${icon(k)}${v}</span>`).join('')}</div>`;
function placePiece(){const def=PIECE[buildPiece];
 if(!canAfford(def.cost)){toast(`Need ${costStr(def.cost)}`);blip(160,.12,'square');return;}
 const t=ghostTarget();
 if(pieces.some(p=>p.type===buildPiece&&Math.abs(p.x-t.x)<.6&&Math.abs(p.z-t.z)<.6)){toast('Blocked: piece already there');return;}
 if(buildPiece==='wb2'&&!pieces.some(p=>p.type==='wb1')){toast('Place Workbench L1 first');return;}
 if(buildPiece==='wb3'&&!pieces.some(p=>p.type==='wb2')){toast('Place Workbench L2 first');return;}
 pay(def.cost);const tier=DEPLOY.includes(buildPiece)?'wood':buildPiece==='metaldoor'||buildPiece==='garage'?'sheet':'twig';
 const p=addPiece({type:buildPiece,tier,x:t.x,z:t.z,rot:t.rot,hp:buildPiece==='garage'?1400:TIER[tier].hp});p.pop=1;
 if(buildPiece==='sleepingbag'){respawnPoint={x:t.x,z:t.z};toast('Respawn point set');}
 else toast(`${def.label} placed`);
 chopSound();blip(320,.09,'triangle',.07);burst(t.x,p.y+.3,t.z,16,2,1.6,'dust');burst(t.x,p.y+1,t.z,8,1.6,2,'wood');refreshHUD();}
function upgradePiece(p){const order=['twig','wood','stone','sheet','armored'];
 const next=order[order.indexOf(p.tier)+1]||null;
 if(!next){toast('Already armored: max tier');return;}
 if(next==='sheet'&&nearbyWorkbench()<2){toast('Sheet metal needs Workbench L2 nearby');return;}
 if(next==='armored'&&nearbyWorkbench()<3){toast('Armored needs Workbench L3 nearby');return;}
 const cost=next==='wood'?{wood:100}:next==='stone'?{stone:150}:next==='sheet'?{metal:120}:{metal:250,scrap:20};
 if(!canAfford(cost)){toast(`Upgrade needs ${costStr(cost)}`);return;}
 pay(cost);p.tier=next;p.hp=TIER[next].hp;scene.remove(p.mesh);p.mesh=pieceMesh(p.type,next);p.mesh.position.set(p.x,p.y,p.z);p.mesh.rotation.y=p.rot;scene.add(p.mesh);p.pop=1;
 toast(`Upgraded to ${next}`);blip(520,.12,'triangle',.08);mineSound();burst(p.x,p.y+1.6,p.z,22,2,3,'spark');burst(p.x,p.y+.6,p.z,12,2,1.5,'dust');refreshHUD();}

// ---------- creatures ----------
const creatures=[];let raiderN=0;
function makeBoar(x,z){const g=boarMesh();g.position.set(x,groundH(x,z),z);scene.add(g);
 return{kind:'boar',mesh:g,x,z,hp:60,dir:rand(0,6.28),t:rand(1,4),atkCd:0,alive:true,respawn:0,walk:0,face:0};}
function makeRaider(x,z){const g=raiderMesh(++raiderN);g.position.set(x,groundH(x,z),z);scene.add(g);
 return{kind:'raider',mesh:g,x,z,hp:100,dir:rand(0,6.28),t:rand(1,4),atkCd:rand(1,2),alive:true,respawn:0,home:{x,z},walk:0,face:0};}
scatter(8,{min:1.6,max:9,rad:R-16}).forEach(p=>creatures.push(makeBoar(p.x,p.z)));
[[10,-26],[-6,-28],[3,-55]].forEach(([x,z])=>creatures.push(makeRaider(x,z)));
const bags=[];
function dropBag(x,z,contents,label='Loot Bag'){const m=bagMesh();m.position.set(x,groundH(x,z),z);scene.add(m);bags.push({x,z,mesh:m,contents,label});}
const arrows=[];
for(let i=0;i<24;i++){const m=arrowMesh();m.visible=false;scene.add(m);arrows.push({mesh:m,vel:V3(),active:false,friendly:true,dmg:34});}
function shootArrow(from,dir,friendly,dmg=34){const a=arrows.find(a=>!a.active);if(!a)return;
 a.active=true;a.friendly=friendly;a.dmg=dmg;a.mesh.visible=true;a.mesh.position.copy(from);
 a.vel.copy(dir).multiplyScalar(34);a.mesh.quaternion.setFromUnitVectors(V3(0,1,0),dir.clone().normalize());}

// ---------- crafting ----------
const RECIPES=[
 {id:'hatchet',tier:0,label:'Hatchet',cost:{wood:60,stone:20},desc:'Chop/mine 2.5× faster',can:()=>!tools.hatchet,give:()=>{tools.hatchet=true;assignHotbar('hatchet');}},
 {id:'hammer',tier:0,label:'Hammer',cost:{wood:50,stone:30},desc:'Upgrade walls, floors and roofs',can:()=>!tools.hammer,give:()=>{tools.hammer=true;assignHotbar('hammer');}},
 {id:'bow',tier:0,label:'Hunting Bow',cost:{wood:80,cloth:30},desc:'Needs arrows',can:()=>!tools.bow,give:()=>{tools.bow=true;assignHotbar('bow');}},
 {id:'arrows',tier:0,label:'Arrows ×5',cost:{wood:10,stone:5},desc:'Bow ammo',can:()=>true,give:()=>inv.arrows+=5},
 {id:'bandage',tier:0,label:'Bandage',cost:{cloth:15},desc:'+1 food slot (heals when eaten)',can:()=>true,give:()=>inv.food+=1},
 {id:'clotharmor',tier:0,label:'Cloth Armor',cost:{cloth:80},desc:'Wear: +warmth, 15% less damage',can:()=>!armor.cloth,give:()=>{armor.cloth=true;armorWorn='cloth';}},
 {id:'gunpowder',tier:0,label:'Gunpowder ×20',cost:{sulfur:30,wood:20},desc:'For ammo & explosives',can:()=>true,give:()=>inv.gunpowder+=20},
 {id:'revolver',tier:1,label:'Revolver',cost:{metal:60,wood:20,scrap:5},desc:'6-round pistol. Needs pistol ammo',can:()=>!tools.revolver,give:()=>{tools.revolver=true;assignHotbar('revolver');}},
 {id:'pistolAmmo',tier:1,label:'Pistol Ammo ×12',cost:{metal:15,gunpowder:10},desc:'Revolver ammo',can:()=>true,give:()=>inv.pistolAmmo+=12},
 {id:'radpills',tier:1,label:'Rad Pills ×3',cost:{cloth:20,scrap:5},desc:'Use in Bag: -60 radiation',can:()=>true,give:()=>inv.radpills+=3},
 {id:'radsuit',tier:1,label:'Rad Suit',cost:{cloth:100,scrap:20},desc:'Wear: 85% radiation protection',can:()=>!armor.radsuit,give:()=>{armor.radsuit=true;armorWorn='radsuit';}},
 {id:'satchel',tier:1,label:'Satchel Charge',cost:{cloth:30,gunpowder:40,metal:10},desc:'Place on a wall: ~180 dmg, unreliable timer',can:()=>true,give:()=>{inv.satchel++;assignHotbar('satchel');}},
 {id:'semi',tier:2,label:'Semi Rifle',cost:{metal:140,wood:30,scrap:25},desc:'12-round rifle. Needs rifle ammo',can:()=>!tools.semi,give:()=>{tools.semi=true;assignHotbar('semi');}},
 {id:'rifleAmmo',tier:2,label:'Rifle Ammo ×20',cost:{metal:25,gunpowder:20},desc:'Semi / AK ammo',can:()=>true,give:()=>inv.rifleAmmo+=20},
 {id:'metalarmor',tier:2,label:'Metal Armor',cost:{metal:120,cloth:40},desc:'Wear: 40% less damage, +warmth',can:()=>!armor.metal,give:()=>{armor.metal=true;armorWorn='metal';}},
 {id:'c4',tier:2,label:'Timed C4',cost:{gunpowder:80,metal:30,cloth:20,scrap:10},desc:'Place on wall: 550 dmg after 8s',can:()=>true,give:()=>{inv.c4++;assignHotbar('c4');}},
 {id:'ak',tier:3,label:'AK Rifle',cost:{metal:220,wood:40,scrap:60},desc:'Full-auto, 30 rounds. Needs rifle ammo',can:()=>!tools.ak,give:()=>{tools.ak=true;assignHotbar('ak');}},
 {id:'launcher',tier:3,label:'Rocket Launcher',cost:{metal:200,scrap:50},desc:'Fires rockets. Huge building damage',can:()=>!tools.launcher,give:()=>{tools.launcher=true;assignHotbar('launcher');}},
 {id:'rocket',tier:3,label:'Rocket ×1',cost:{gunpowder:100,metal:40},desc:'Rocket launcher ammo',can:()=>true,give:()=>inv.rockets+=1},
];
function assignHotbar(item){if(hotbar.includes(item))return;const i=hotbar.indexOf(null);if(i>=0)hotbar[i]=item;else hotbar[5]=item;}
function nearbyWorkbench(){let lvl=0;for(const p of pieces)if(p.type.startsWith('wb')&&Math.hypot(p.x-player.pos.x,p.z-player.pos.z)<4.5)lvl=Math.max(lvl,+p.type.slice(2));return lvl;}
function craft(r){if((r.tier||0)>nearbyWorkbench()){toast(`Needs Workbench L${r.tier} nearby`);blip(150,.12,'square');return;}
 if(!canAfford(r.cost)){toast(`Need ${costStr(r.cost)}`);return;}pay(r.cost);r.give();
 toast(`Crafted ${r.label}`);blip(620,.1,'triangle',.07);refreshHUD();openPanel(panelTab);}

// ---------- icons: every item is photographed from its own 3D model ----------
const ICONS={},svg=n=>`<svg class="ic"><use href="#i-${n}"/></svg>`,icon=id=>ICONS[id]?`<img class="ico" src="${ICONS[id]}" alt="">`:'';
function shootIcons(){const S=112,rt=new THREE.WebGLRenderTarget(S,S,{samples:4}),sc=new THREE.Scene(),cam=new THREE.PerspectiveCamera(24,1,.01,20);sc.fog=new THREE.FogExp2(0,0);
 sc.environment=scene.environment;sc.environmentIntensity=1.1;const k=new THREE.DirectionalLight(0xfff0d8,3.4);k.position.set(-1.6,2.6,2.4);const f=new THREE.DirectionalLight(0x86b4ff,1.6);f.position.set(2,.4,-1.5);sc.add(k,f,new THREE.HemisphereLight(0xffffff,0x5a6070,1.1));
 const buf=new Uint8Array(S*S*4),cv=document.createElement('canvas');cv.width=cv.height=S;const cx=cv.getContext('2d'),box=new THREE.Box3(),c=V3(),lut=new Uint8Array(256);for(let i=0;i<256;i++)lut[i]=Math.min(255,Math.pow(i/255,1/2.2)*255);
 renderer.shadowMap.autoUpdate=false;
 const snap=(id,g,ry,rx=0,rz=0)=>{const o=new THREE.Group();g.rotation.set(rx,ry,rz);o.add(g);sc.add(o);o.updateMatrixWorld(true);box.setFromObject(o);const r=box.getSize(c).length()/2;box.getCenter(c);cam.position.set(c.x,c.y+r*.9,c.z+r*4.35);cam.lookAt(c);
  renderer.setRenderTarget(rt);renderer.setClearColor(0,0);renderer.clear();renderer.render(sc,cam);renderer.readRenderTargetPixels(rt,0,0,S,S,buf);sc.remove(o);
  const im=cx.createImageData(S,S);for(let y=0;y<S;y++)for(let x=0;x<S;x++){const a=((S-1-y)*S+x)*4,b=(y*S+x)*4,al=buf[a+3];im.data[b]=lut[buf[a]];im.data[b+1]=lut[buf[a+1]];im.data[b+2]=lut[buf[a+2]];im.data[b+3]=al;}cx.putImageData(im,0,0);ICONS[id]=cv.toDataURL();};
 for(const id of itemIds){const gun=!!GUNS[id];snap(id,itemModel(id),gun?1.45:id==='bow'?.3:.45,gun?0:.12,gun?.0:['hatchet','hammer','torch'].includes(id)?-.45:0);}
 for(const id of Object.keys(PIECE)){const g=pieceMesh(id,['metaldoor','garage'].includes(id)?'sheet':'wood');snap('p_'+id,g,.6);}
 snap('boar',boarMesh(),-.7);snap('raider',raiderMesh(2),.4);snap('barrel',barrelMesh(0xb5432f,false),.4);snap('bag',bagMesh(),.4);
 renderer.setRenderTarget(null);renderer.setClearColor(0,1);rt.dispose();}

// ---------- HUD ----------
const NAME={wood:'wood',stone:'stone',metal:'metal',sulfur:'sulfur',cloth:'cloth',food:'berries',meat:'raw meat',cooked:'cooked meat',arrows:'arrows',gunpowder:'gunpowder',pistolAmmo:'pistol ammo',rifleAmmo:'rifle ammo',rockets:'rockets',satchel:'satchel',c4:'C4',radpills:'rad pills',scrap:'scrap'};
const VDEF=[['hp','heart','#ff5d4d',100],['hunger','food','#ffb03a',100],['thirst','drop','#4db8ff',100],['temp','temp','#c79bff',40],['rad','rad','#a4ec4a',100]];
$('vitals').innerHTML=VDEF.map(([k,ic,color])=>`<div class="vbar" id="b-${k}" style="--c:${color}">${svg(ic)}<div class="track"><div class="fill" id="f-${k}"></div></div><span id="v-${k}"></span></div>`).join('');
function toast(msg,ms=2200){const t=$('toast');t.textContent=msg;t.classList.add('on');clearTimeout(t._h);t._h=setTimeout(()=>t.classList.remove('on'),ms);}
// pickup feed: repeated gains of the same item stack onto one line
const feedRows={};
function gain(id,n){n=Math.round(n);if(n<=0)return;let r=feedRows[id];if(!r){const el=document.createElement('div');el.className='gain';$('feed').append(el);r=feedRows[id]={el,n:0};}
 r.n+=n;r.el.innerHTML=`${icon(id)}<b>+${r.n}</b> ${NAME[id]||id}`;r.el.classList.remove('bump');void r.el.offsetWidth;r.el.classList.add('bump');
 clearTimeout(r.h);r.h=setTimeout(()=>{r.el.classList.add('out');delete feedRows[id];setTimeout(()=>r.el.remove(),350);},2300);}
function hitMark(kill){const h=$('hit');h.className='hud '+(kill?'kill':'');void h.offsetWidth;h.classList.add('on');}

let mapPic=null;
function drawMinimap(){const c=$('minimap'),x=c.getContext('2d'),W=c.width;mapPic=mapPic||mapImage(420);
 const span=128,s=W/span,k=mapPic.canvas.width/mapPic.span;x.save();x.fillStyle='#12466f';x.fillRect(0,0,W,W);
 x.translate(W/2,W/2);x.scale(s,s);x.translate(-player.pos.x,-player.pos.z);x.imageSmoothingQuality='high';x.drawImage(mapPic.canvas,-mapPic.span/2,-mapPic.span/2,mapPic.span,mapPic.span);
 pieces.forEach(p=>{if(p.type==='foundation'){x.fillStyle='#ffcf7a';x.fillRect(p.x-1.5,p.z-1.5,3,3);}});
 creatures.forEach(cr=>{if(cr.alive&&cr.kind==='raider'){x.fillStyle='#ff4a38';x.beginPath();x.arc(cr.x,cr.z,1.7,0,7);x.fill();}});x.restore();
 const mark=(wx,wz,col,shape)=>{let dx=(wx-player.pos.x)*s,dz=(wz-player.pos.z)*s;const d=Math.hypot(dx,dz),m=W/2-13;if(d>m){dx*=m/d;dz*=m/d;}x.save();x.translate(W/2+dx,W/2+dz);x.fillStyle=col;x.strokeStyle='#0a1418';x.lineWidth=2.5;x.beginPath();shape==='sq'?x.rect(-5,-5,10,10):x.arc(0,0,6,0,7);x.stroke();x.fill();x.restore();};
 mark(MON.x,MON.z,'#a4ec4a');mark(HEAD.x,HEAD.z,'#ff7a5c');const tc=pieces.find(p=>p.type==='tc');if(tc)mark(tc.x,tc.z,'#ffb347','sq');bags.forEach(b=>{if(b.label==='Your Loot')mark(b.x,b.z,'#ffffff');});
 x.save();x.translate(W/2,W/2);x.rotate(-player.yaw);x.fillStyle='#fff';x.strokeStyle='#0a1418';x.lineWidth=3;x.lineJoin='round';x.beginPath();x.moveTo(0,-11);x.lineTo(8,8);x.lineTo(0,4);x.lineTo(-8,8);x.closePath();x.stroke();x.fill();x.restore();}
function drawCompass(){const c=$('compass'),dpr=Math.min(2,devicePixelRatio||1),w=c.clientWidth,h=c.clientHeight;if(!w)return;if(c.width!==w*dpr|0){c.width=w*dpr|0;c.height=h*dpr|0;}
 const x=c.getContext('2d');x.setTransform(dpr,0,0,dpr,0,0);x.clearRect(0,0,w,h);const deg=((-player.yaw*180/Math.PI)%360+360)%360,pp=w/130,off=a=>((a-deg+540)%360)-180;x.textAlign='center';
 for(let a=0;a<360;a+=15){const o=off(a);if(Math.abs(o)>65)continue;const X=w/2+o*pp,al=1-Math.abs(o)/68;x.globalAlpha=al;const n={0:'N',45:'NE',90:'E',135:'SE',180:'S',225:'SW',270:'W',315:'NW'}[a];
  x.fillStyle=a===0?'#ff7a5c':'#fff';if(n){x.font=`800 ${n.length>1?11:15}px ${FONT}`;x.fillText(n,X,15);}else x.fillRect(X-.75,6,1.5,7);}
 const mk=(wx,wz,col)=>{const dx=wx-player.pos.x,dz=wz-player.pos.z,d=Math.round(Math.hypot(dx,dz)),o=clamp(off(((Math.atan2(dx,-dz)*180/Math.PI)+360)%360),-60,60),X=w/2+o*pp;x.globalAlpha=1;x.fillStyle=col;x.beginPath();x.moveTo(X,20);x.lineTo(X+4.5,25);x.lineTo(X,30);x.lineTo(X-4.5,25);x.fill();x.font=`700 10px ${FONT}`;x.fillText(d+'m',X,40);};
 mk(MON.x,MON.z,'#b6f25e');const tc=pieces.find(p=>p.type==='tc');if(tc)mk(tc.x,tc.z,'#ffb347');x.globalAlpha=1;x.fillStyle='#fff';x.fillRect(w/2-1,0,2,4);}
const FONT='"Avenir Next Condensed","Roboto Condensed","Arial Narrow",system-ui,sans-serif';
let hbKey='';
function refreshHUD(){
 for(const[k,,,max]of VDEF){const v=vit[k],p=clamp(v/max,0,1);$('v-'+k).textContent=k==='temp'?Math.round(v)+'°':Math.round(v);$('f-'+k).style.transform=`scaleX(${p})`;
  $('b-'+k).classList.toggle('warn',k==='rad'?v>40:k==='temp'?v<10:v<22);if(k==='rad')$('b-rad').style.display=v>=1?'':'none';}
 const cnt=t=>t==='bow'?inv.arrows:GUNS[t]?`${mags[t]}/${inv[GUNS[t].ammo]}`:['satchel','c4','food','cooked'].includes(t)?inv[t]:'';
 const key=hotbar.map(t=>t+':'+(t?cnt(t):'')).join()+sel;
 if(key!==hbKey){hbKey=key;$('hotbar').innerHTML=hotbar.map((t,i)=>`<div class="slot ${i===sel?'sel':''}" data-i="${i}"><i>${i+1}</i>${t?icon(t):''}${t&&cnt(t)!==''?`<span class="cnt">${cnt(t)}</span>`:''}</div>`).join('');
  document.querySelectorAll('.slot').forEach(s=>s.onclick=()=>{sel=+s.dataset.i;buildViewmodel();refreshHUD();updateActBtn();});}
 const done=objectives.filter(([,fn])=>fn()).length,next=objectives.filter(([,fn])=>!fn()).slice(0,innerWidth<700||innerHeight<500?1:3);
 $('objective').innerHTML=next.length?`<b>Survive <em>${done}/${objectives.length}</em></b>`+next.map(([l],i)=>`<span class="${i?'':'cur'}">${l}</span>`).join(''):'<b>Island mastered</b>';
 const gun=!!GUNS[hotbar[sel]],armed=hotbar[sel]==='bow'||gun;
 $('btnFire').style.display=armed?'flex':'none';$('btnAim').style.display=gun?'flex':'none';$('btnReload').style.display=gun?'flex':'none';
 $('cross').classList.toggle('gun',armed);}
let panelTab='craft';
const card=(ic,title,sub,body,btn,dim)=>`<div class="card ${dim?'dim':''}"><div class="pic">${ic}</div><div class="tx"><b>${title}</b><small>${sub}</small>${body}</div>${btn}</div>`;
function openPanel(tab='craft'){if(buildMode)setBuildMode(false);const p=$('panel'),keep=panelOpen&&panelTab===tab?p.querySelector('.body')?.scrollTop||0:0;panelTab=tab;panelOpen=true;document.exitPointerLock?.();p.style.display='flex';
 const wb=nearbyWorkbench(),tc=pieces.find(p=>p.type==='tc');let h='';
 if(tab==='bag'){h=`<div class="inv">${Object.keys(inv).map(k=>`<div class="cell ${inv[k]?'':'none'}">${icon(k)}<b>${inv[k]}</b><small>${NAME[k]}</small></div>`).join('')}</div>
  <div class="acts"><button class="pbtn" id="useFood">${icon('food')}Eat berries<small>+30 food</small></button><button class="pbtn" id="useCooked">${icon('cooked')}Eat meat<small>+60 food, +25 health</small></button><button class="pbtn" id="usePill">${icon('radpills')}Rad pill<small>-60 radiation</small></button><button class="pbtn" id="cycleArmor">${icon(armorWorn==='metal'?'metalarmor':armorWorn==='radsuit'?'radsuit':'clotharmor')}Armor<small>${{none:'nothing worn',cloth:'cloth',metal:'metal',radsuit:'rad suit'}[armorWorn]}</small></button></div>`;}
 if(tab==='craft')h=`<p class="note">${wb?`Workbench level ${wb} in reach`:'Hand crafting. Stand near a workbench for guns and explosives.'}</p><div class="grid">${RECIPES.map((r,i)=>{const lock=(r.tier||0)>wb;return card(icon({rocket:'rockets'}[r.id]||r.id),r.label,r.desc,costHTML(r.cost),`<button data-craft="${i}" ${!r.can()||!canAfford(r.cost)||lock?'disabled':''}>${lock?'Workbench L'+r.tier:r.can()?'Craft':'Owned'}</button>`,lock||!r.can());}).join('')}</div>`;
 if(tab==='build')h=`<div class="grid">${Object.entries(PIECE).map(([k,v])=>card(icon('p_'+k),v.label,'',costHTML(v.cost),`<button data-build="${k}" ${canAfford(v.cost)?'':'disabled'}>Place</button>`,false)).join('')}</div>`;
 if(tab==='tc')h=tc?`<div class="tcbox">${icon('p_tc')}<div><b>${tc.upkeep} wood stored</b><p>Your ${pieces.length} building pieces use 1 wood each every 4 seconds. When the cupboard is empty, your base decays.</p><button class="pbtn go" id="deposit">Deposit 100 wood</button></div></div>`:`<div class="tcbox">${icon('p_tc')}<div><b>No Tool Cupboard yet</b><p>Place one inside your base and keep it stocked with wood to stop decay.</p></div></div>`;
 if(tab==='settings')h=`<div class="sets"><label>Look sensitivity<input id="setSens" type="range" min="0.4" max="2" step="0.1" value="${settings.sens}"></label><label>Button size<input id="setBtn" type="range" min="0.8" max="1.4" step="0.1" value="${settings.btnScale}"></label>
  <label>Graphics<select id="setQ">${['low','medium','high'].map(q=>`<option value="${q}" ${settings.quality===q?'selected':''}>${q[0].toUpperCase()+q.slice(1)}</option>`).join('')}</select></label>
  <label>Sound<input id="setSnd" type="checkbox" ${settings.sound?'checked':''}></label><label>Aim assist<input id="setAssist" type="checkbox" ${settings.aimAssist?'checked':''}></label><label>Auto-fire<input id="setAuto" type="checkbox" ${settings.autoFire?'checked':''}></label>
  <div class="acts"><button class="pbtn go" id="saveBtn">Save now</button><button class="pbtn bad" id="wipeBtn">Wipe save and restart</button></div><p class="note">Progress saves automatically on this device.</p></div>`;
 p.innerHTML=`<header><nav>${[['bag','Bag'],['craft','Craft'],['build','Build'],['tc','Base'],['settings','Settings']].map(([k,l])=>`<button data-tab="${k}" class="${k===tab?'on':''}">${l}</button>`).join('')}</nav><button id="closePanel" aria-label="Close">${svg('x')}</button></header><div class="body">${h}</div>`;
 p.querySelector('.body').scrollTop=keep;p.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>openPanel(b.dataset.tab));$('closePanel').onclick=closePanel;
 const on=(id,fn)=>{const e=$(id);if(e)e.onclick=fn;};
 on('useFood',()=>eat('food'));on('useCooked',()=>eat('cooked'));
 on('usePill',()=>{if(inv.radpills<=0){toast('No rad pills: craft at Workbench L1');return;}inv.radpills--;vit.rad=Math.max(0,vit.rad-60);toast('Radiation reduced');refreshHUD();openPanel(panelTab);});
 on('cycleArmor',()=>{const o=['none',...(armor.cloth?['cloth']:[]),...(armor.metal?['metal']:[]),...(armor.radsuit?['radsuit']:[])];if(o.length<2)toast('Craft armor first');armorWorn=o[(o.indexOf(armorWorn)+1)%o.length];openPanel(panelTab);});
 on('saveBtn',()=>{saveGame();toast('Saved');});
 const bind=(id,fn)=>{const e=$(id);if(e)e.onchange=()=>{fn(e);saveSettings();applySettings();};};
 bind('setSens',e=>settings.sens=+e.value);bind('setBtn',e=>settings.btnScale=+e.value);bind('setQ',e=>settings.quality=e.value);bind('setAssist',e=>settings.aimAssist=e.checked);bind('setAuto',e=>settings.autoFire=e.checked);bind('setSnd',e=>settings.sound=e.checked);
 on('wipeBtn',()=>armWipe($('wipeBtn'),()=>{wiped=true;try{localStorage.removeItem(SAVE_KEY);}catch(e){}location.reload();}));
 p.querySelectorAll('[data-craft]').forEach(b=>b.onclick=()=>craft(RECIPES[+b.dataset.craft]));
 p.querySelectorAll('[data-build]').forEach(b=>b.onclick=()=>{buildPiece=b.dataset.build;closePanel();setBuildMode(true);});
 on('deposit',()=>{const a=Math.min(100,inv.wood);if(a<=0){toast('No wood to deposit');return;}inv.wood-=a;tc.upkeep+=a;toast(`Deposited ${a} wood`);refreshHUD();openPanel(panelTab);});}
let wiped=false;
// two-tap confirm: native confirm() is blocked in some embedded views
function armWipe(b,fn){if(b._armed)return fn();b._armed=true;const o=b.textContent;b.textContent='Tap again to erase';setTimeout(()=>{b._armed=false;if(b.isConnected)b.textContent=o;},3000);}
function closePanel(){panelOpen=false;$('panel').style.display='none';}
function eat(kind){if(inv[kind]<=0){toast(kind==='food'?'No food: pick berries or loot barrels':'No cooked meat: cook some at a campfire');return;}
 inv[kind]--;if(kind==='food'){vit.hunger=clamp(vit.hunger+30,0,100);vit.hp=clamp(vit.hp+5,0,100);}
 else{vit.hunger=clamp(vit.hunger+60,0,100);vit.hp=clamp(vit.hp+25,0,100);}
 toast('Delicious');blip(500,.1,'sine',.06);refreshHUD();if(panelOpen)openPanel(panelTab);}
function setBuildMode(on){buildMode=on;$('buildBar').style.display=on?'flex':'none';$('hint').style.display=on?'block':'none';document.body.classList.toggle('building',on);
 if(on){$('hint').textContent=isTouch?'Aim, then tap Place':'E place · R rotate · B exit';const sc=$('buildBar').scrollLeft;
  $('buildBar').innerHTML=`<button class="bpiece rot" id="rotBtn">${svg('reload')}<small>Rotate</small></button>`+Object.entries(PIECE).map(([k,v])=>`<button class="bpiece ${k===buildPiece?'sel':''}" data-p="${k}">${icon('p_'+k)}<small>${v.label}</small>${costHTML(v.cost)}</button>`).join('');
  $('buildBar').scrollLeft=sc;document.querySelectorAll('.bpiece[data-p]').forEach(b=>b.onclick=()=>{buildPiece=b.dataset.p;setBuildMode(true);});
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
 trees.forEach((t,i)=>{if(t.alive)consider(t.x,t.z,{kind:'tree',i,ic:'wood'},'Chop');});
 nodes.forEach((nd,i)=>{if(nd.alive)consider(nd.x,nd.z,{kind:'node',i,ic:nodeTypes[nd.type].res},'Mine');});
 bushes.forEach((b,i)=>{if(b.alive)consider(b.x,b.z,{kind:'bush',i,ic:'food'},'Pick');});
 barrels.forEach((b,i)=>{if(b.alive)consider(b.x,b.z,{kind:'barrel',i,ic:'barrel'},'Loot');});
 bags.forEach((b,i)=>consider(b.x,b.z,{kind:'bag',i,ic:'bag'},'Loot'));
 pieces.forEach((p,i)=>{if((hotbar[sel]==='satchel'||hotbar[sel]==='c4')&&BREAKABLE.includes(p.type))consider(p.x,p.z,{kind:'explosive',i,ic:hotbar[sel]},'Plant');
  else if(hotbar[sel]==='hammer'&&BREAKABLE.includes(p.type))consider(p.x,p.z,{kind:'piece',i,ic:'p_'+p.type},'Upgrade');
  else if(p.type==='campfire')consider(p.x,p.z,{kind:'campfire',i,ic:inv.meat>0?'meat':'p_campfire'},inv.meat>0?'Cook':'Warm up');
  else if(p.type==='tc')consider(p.x,p.z,{kind:'tc',i,ic:'p_tc'},'Open');
  else if(p.type.startsWith('wb'))consider(p.x,p.z,{kind:'workbench',i,ic:'p_'+p.type},'Craft');
  else if(p.type==='largebox')consider(p.x,p.z,{kind:'largebox',i,ic:'p_largebox'},'Store');
  else if(DOORS.includes(p.type))consider(p.x,p.z,{kind:'door',i,ic:'p_'+p.type},p.open?'Close':'Open');});
 creatures.forEach((c,i)=>{if(c.alive)consider(c.x,c.z,{kind:'creature',i,ic:c.kind},'Attack');});
 if(!best&&groundH(player.pos.x,player.pos.z)<.55)best={kind:'water',ic:'drop',label:'Drink',x:player.pos.x,z:player.pos.z,d:0};
 return best;}
let actCd=0,hitDone=true;
let actKey='';
function updateActBtn(){const b=$('btnAct'),held=hotbar[sel];let ic,l;
 if(buildMode){ic='p_'+buildPiece;l='Place';}
 else{const t=nearestTarget();if(t){ic=t.ic;l=t.label;}else if(GUNS[held]){ic=held;l='Fire';}else if(held==='bow'){ic='bow';l='Shoot';}else if(held==='food'||held==='cooked'){ic=held;l='Eat';}else{ic=held;l='Swing';}
  b.classList.toggle('hot',!!t);}
 if(ic+l!==actKey){actKey=ic+l;b.innerHTML=(ICONS[ic]?icon(ic):ic==='drop'?svg('drop'):'')+`<span>${l}</span>`;}}
function gatherYield(res,amt){inv[res]+=amt;gain(res,amt);}
function doAction(){if(!playing||dead||panelOpen)return;
 if(buildMode){placePiece();return;}
 if(hotbar[sel]==='food'||hotbar[sel]==='cooked'){eat(hotbar[sel]);return;}
 if(GUNS[hotbar[sel]]){fireGun();return;}
 if(hotbar[sel]==='satchel'||hotbar[sel]==='c4'){placeExplosive();return;}
 if(hotbar[sel]==='bow'){fireBow();return;}
 swingT=1;hitDone=false;const tool=hotbar[sel];const power=tool==='hatchet'?2.5:1;
 const t=nearestTarget();noiseBurst(.12,.05,1400,'bandpass',1);
 if(!t)return;const gy=groundH(t.x,t.z),nx=(player.pos.x-t.x)/(t.d||1),nz=(player.pos.z-t.z)/(t.d||1);
 if(t.kind==='tree'){const tr=trees[t.i];tr.hp-=22*power;tr.hitT=1;chopSound();shake=Math.max(shake,.12);burst(t.x+nx*.45,gy+1.35,t.z+nz*.45,10,2,2.6,'wood');burst(t.x,gy+4.4*tr.s,t.z,7,1.5,.4,'leaf');
  gatherYield('wood',Math.round(rand(8,14)*power));
  if(tr.hp<=0){tr.alive=false;tr.respawn=70;treeMatrix(t.i);noiseBurst(.7,.16,420,'bandpass',.6);fellTree(t.i,Math.atan2(-nz,-nx),(x,z)=>{noiseBurst(.5,.4,240,'lowpass',2);shake=Math.max(shake,.4);const h=groundH(x,z);burst(x,h+.3,z,26,3.4,1.6,'dust');burst(x,h+.8,z,30,3,3,'leaf');});gatherYield('wood',40);}}
 else if(t.kind==='node'){const nd=nodes[t.i];nd.hp-=20*power;nd.hitT=1;mineSound();shake=Math.max(shake,.12);burst(t.x+nx*.9,gy+.9,t.z+nz*.9,10,2.2,2.8,nd.type);burst(t.x+nx*.9,gy+.9,t.z+nz*.9,7,2.4,2.4,'spark');
  const res=nodeTypes[nd.type].res;gatherYield(res,Math.round(rand(6,11)*power));
  if(nd.hp<=0){nd.alive=false;nd.respawn=80;nodeMatrix(nd);boomSound();burst(t.x,gy+.8,t.z,34,3.2,4,nd.type);burst(t.x,gy+.4,t.z,14,2,1.2,'dust');gatherYield(res,30);}}
 else if(t.kind==='bush'){const b=bushes[t.i];b.alive=false;b.respawn=45;bushMatrix(t.i);
  gatherYield('cloth',Math.round(rand(8,16)));gatherYield('food',Math.round(rand(1,3)));noiseBurst(.2,.08,2600,'bandpass',1);burst(t.x,gy+.7,t.z,18,1.6,2,'leaf');}
 else if(t.kind==='barrel'){const b=barrels[t.i];b.alive=false;b.respawn=90;b.mesh.visible=false;looted++;
  const loot=b.rich?{metal:rand(25,55),sulfur:rand(20,45),cloth:rand(10,25),food:rand(1,3),scrap:rand(15,35),gunpowder:rand(10,30),pistolAmmo:rand(0,8),radpills:rand(0,2)}:{metal:rand(5,18),cloth:rand(5,18),food:rand(0,2),arrows:rand(0,4),scrap:rand(2,10)};
  for(const[k,v]of Object.entries(loot)){inv[k]+=Math.round(v);gain(k,v);}
  blip(760,.12,'triangle',.07);noiseBurst(.25,.25,1800,'bandpass',2);burst(t.x,gy+.7,t.z,20,2.4,3.4,'metal');burst(t.x,gy+.7,t.z,12,2.4,3,'spark');}
 else if(t.kind==='bag'){const b=bags[t.i];for(const[k,v]of Object.entries(b.contents))if(inv[k]!==undefined){inv[k]+=v;gain(k,v);}
  scene.remove(b.mesh);bags.splice(t.i,1);toast('Looted!');blip(700,.12,'triangle',.07);}
 else if(t.kind==='water'){vit.thirst=100;toast('Thirst quenched');noiseBurst(.3,.12,1300);burst(player.pos.x-Math.sin(player.yaw)*1.1,.15,player.pos.z-Math.cos(player.yaw)*1.1,16,1.2,2,'water');}
 else if(t.kind==='campfire'){if(inv.meat>0){const n=inv.meat;inv.meat=0;inv.cooked+=n;toast(`Cooked ${n} meat!`);}
  else toast('Warm and cozy. Bring raw meat to cook.');vit.temp=clamp(vit.temp+4,0,40);}
 else if(t.kind==='tc'){openPanel('tc');}
 else if(t.kind==='workbench'){openPanel('craft');}
 else if(t.kind==='largebox'){const p=pieces[t.i];const dep=Math.min(200,inv.wood+inv.stone+inv.metal);
   if(dep>0){let left=dep;for(const k of['wood','stone','metal']){const take=Math.min(left,inv[k]);inv[k]-=take;p.stored=(p.stored||0)+take;left-=take;if(!left)break;}
    toast(`Stored ${dep} resources (total ${p.stored})`);}else if(p.stored>0){inv.wood+=p.stored;toast(`Withdrew ${p.stored} as wood`);p.stored=0;}
   else toast('Large Box empty: bring resources to store');}
 else if(t.kind==='door'){const p=pieces[t.i];p.open=!p.open;noiseBurst(.3,.12,p.type==='door'?420:900,'bandpass',1);}
 else if(t.kind==='explosive'){placeExplosive(pieces[t.i]);}
 else if(t.kind==='piece'){upgradePiece(pieces[t.i]);}
 else if(t.kind==='creature'){hitCreature(creatures[t.i],tool==='hatchet'?34:20);}
 refreshHUD();updateActBtn();}
function hitCreature(c,dmg){if(!c.alive)return;c.hp-=dmg;c.hurt=1;hitMark(c.hp<=0);burst(c.x,groundH(c.x,c.z)+.95,c.z,12,1.8,2.4,'blood');blip(300,.07,'square',.05);
 if(c.kind==='boar')c.dir=Math.atan2(c.z-player.pos.z,c.x-player.pos.x);
 if(c.hp<=0){c.alive=false;c.respawn=90;c.dying=.001;kills++;
  if(c.kind==='boar'){gatherYield('meat',rand(2,4)|0);gatherYield('cloth',8);}
  else{dropBag(c.x,c.z,{metal:40,sulfur:25,cloth:20,food:2,arrows:6,scrap:15,pistolAmmo:8,rifleAmmo:10,gunpowder:15},'Raider Loot');toast('Raider down! Loot his bag');}
  blip(880,.16,'triangle',.08);refreshHUD();}}
function fireBow(){if(inv.arrows<=0){toast('No arrows: craft some in the Bag');blip(150,.1,'square');return;}
 inv.arrows--;swingT=1;const dir=V3(-Math.sin(player.yaw)*Math.cos(player.pitch),Math.sin(player.pitch)+.04,-Math.cos(player.yaw)*Math.cos(player.pitch)).normalize();
 shootArrow(player.pos.clone().add(V3(0,-.1,0)),dir,true,38);blip(240,.12,'triangle',.09);noiseBurst(.16,.08,2200,'bandpass',2);refreshHUD();}
$('btnAct').addEventListener('pointerdown',e=>{e.preventDefault();if(actCd<=0){doAction();actCd=.42;}});
const fireDown=e=>{e.preventDefault();fireHeld=true;if(actCd<=0){const t=hotbar[sel];
 if(GUNS[t]){fireGun();actCd=GUNS[t].rate;}else{fireBow();actCd=.55;}}};
$('btnFire').addEventListener('pointerdown',fireDown);
addEventListener('pointerup',()=>fireHeld=false);addEventListener('pointercancel',()=>fireHeld=false);
$('btnAim').addEventListener('pointerdown',e=>{e.preventDefault();ads=true;$('btnAim').classList.add('hot');});
$('btnAim').addEventListener('pointerup',()=>{ads=false;$('btnAim').classList.remove('hot');});
$('btnReload').addEventListener('pointerdown',e=>{e.preventDefault();reloadGun();});
$('btnJump').addEventListener('pointerdown',e=>{e.preventDefault();jump();});
function jump(){if(player.onGround&&playing){player.vel.y=6.4;player.onGround=false;}}

// ---------- firearms / explosives / raiding ----------
const tracers=[],rockets=[],charges=[];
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
 const l=new THREE.Line(g,new THREE.LineBasicMaterial({color:new THREE.Color(color).multiplyScalar(5),transparent:true,opacity:.95,blending:THREE.AdditiveBlending,depthWrite:false}));scene.add(l);
 tracers.push({mesh:l,life:.09});}
function damagePiece(piece,dmg,why=''){if(!piece||piece.hp===undefined)return;piece.hp-=dmg;
 const pk=piece.tier==='twig'||piece.tier==='wood'?'wood':piece.tier==='stone'?'stone':'spark';burst(piece.x,piece.y+1.4,piece.z,16,2.4,3,pk);burst(piece.x,piece.y+1,piece.z,6,1.6,1.2,'dust');
 if(piece.hp<=0){removePiece(piece);burst(piece.x,piece.y+1.3,piece.z,40,3.5,4,pk);burst(piece.x,piece.y+.8,piece.z,22,2.6,2,'smoke');
  toast(`${piece.type} destroyed${why?' by '+why:''}`);boomSound();}}
function explodeAt(pos,radius,maxDmg){boomSound();shake=Math.min(1,shake+.8);
 burst(pos.x,pos.y,pos.z,60,6,6,'fire');burst(pos.x,pos.y,pos.z,80,10,10,'spark');burst(pos.x,pos.y+.4,pos.z,34,3.4,4,'smoke');burst(pos.x,pos.y,pos.z,40,6,8,'stone');shockwave(pos.x,groundH(pos.x,pos.z)+.25,pos.z,radius*2);flash=1;
 muzzle.position.copy(pos);muzzle.intensity=420;
 for(const piece of[...pieces]){const d=Math.hypot(piece.x-pos.x,piece.z-pos.z);
  if(d<radius+1.6){let dmg=maxDmg*(1-d/(radius+2.2));
   if(piece.tier==='armored')dmg*=.55;else if(piece.tier==='sheet')dmg*=.75;
   damagePiece(piece,Math.max(0,dmg),'explosion');}}
 for(const c of creatures)if(c.alive&&Math.hypot(c.x-pos.x,c.z-pos.z)<radius)hitCreature(c,maxDmg*.8);
 const pd=pos.distanceTo(player.pos);if(pd<radius)damagePlayer(maxDmg*.45*(1-pd/radius),'Explosion',true);
 refreshHUD();}
const flashTex=(()=>{const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');x.translate(64,64);for(let i=0;i<11;i++){x.rotate(.571);const l=i%2?60:36,g=x.createLinearGradient(0,0,l,0);g.addColorStop(0,'rgba(255,240,200,1)');g.addColorStop(1,'rgba(255,120,20,0)');x.fillStyle=g;x.beginPath();x.moveTo(0,-9);x.lineTo(l,0);x.lineTo(0,9);x.fill();}const g=x.createRadialGradient(0,0,0,0,0,30);g.addColorStop(0,'#fff');g.addColorStop(1,'rgba(255,170,60,0)');x.fillStyle=g;x.fillRect(-64,-64,128,128);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;})();
const flashS=new THREE.Sprite(new THREE.SpriteMaterial({map:flashTex,blending:THREE.AdditiveBlending,depthWrite:false,transparent:true,color:new THREE.Color(5,3.6,2.2)}));flashS.visible=false;vm.add(flashS);let flashT=0;
function muzzleFlash(t){flashS.position.set(0,.03,t==='revolver'?-.38:t==='launcher'?-.8:-.86);flashS.scale.setScalar(rand(.24,.4)*(t==='launcher'?2:1));flashS.material.rotation=rand(0,6);flashS.visible=true;flashT=.05;}
function reloadGun(){const t=hotbar[sel],g=GUNS[t];if(!g||reloading>0)return;
 const need=g.mag-mags[t],take=Math.min(need,inv[g.ammo]);
 if(take<=0){toast(`No ${NAME[g.ammo]}: craft ammo at a workbench`);blip(150,.1,'square');return;}
 reloading=1.15;toast('Reloading…',900);blip(280,.08,'square',.05);
 setTimeout(()=>{mags[t]+=take;inv[g.ammo]-=take;reloading=0;blip(520,.08,'square',.06);refreshHUD();},1150);}
function fireGun(){const t=hotbar[sel],g=GUNS[t];if(!g||reloading>0)return;
 if(mags[t]<=0){blip(180,.06,'square',.05);reloadGun();return;}
 mags[t]--;swingT=.55;recoilKick+=g.recoil*(ads?.55:1);player.pitch=clamp(player.pitch+g.recoil*.55,-1.35,1.35);
 gunSound(t==='ak'||t==='launcher');muzzle.position.copy(player.pos).add(V3(-Math.sin(player.yaw),.1,-Math.cos(player.yaw)));muzzle.intensity=48;muzzleFlash(t);
 const from=player.pos.clone().add(V3(0,-.08,0)),dir=aimDir(g.spread);
 if(t==='launcher'){const m=rocketMesh();m.position.copy(from);scene.add(m);
  rockets.push({mesh:m,vel:dir.multiplyScalar(30),life:4});
  toast('Rocket away!',800);refreshHUD();return;}
 // hitscan: nearest creature / piece / ground along ray
 let bestT=90,bestC=null,bestP=null;
 for(const c of creatures){if(!c.alive)continue;const to=V3(c.x,groundH(c.x,c.z)+1,c.z).sub(from);
  const tt=to.dot(dir);if(tt<0||tt>bestT)continue;const perp=to.clone().addScaledVector(dir,-tt).length();
  if(perp<.85){bestT=tt;bestC=c;bestP=null;}}
 for(const piece of pieces){const to=V3(piece.x,piece.y+1.4,piece.z).sub(from);
  const tt=to.dot(dir);if(tt<0||tt>bestT)continue;const perp=to.clone().addScaledVector(dir,-tt).length();
  if(perp<1.55){bestT=tt;bestP=piece;bestC=null;}}
 for(let d=2;d<bestT;d+=1.2){const q=from.clone().addScaledVector(dir,d);if(q.y<groundH(q.x,q.z)){bestT=d;bestC=bestP=null;break;}}
 const end=from.clone().addScaledVector(dir,bestT);tracer(from.clone().add(V3(.25,-.18,0)),end);
 if(!bestC&&bestT<89){burst(end.x,end.y,end.z,8,2,2.6,'spark');burst(end.x,end.y,end.z,6,.8,1.2,'dust');}
 if(bestC)hitCreature(bestC,g.dmg);else if(bestP)damagePiece(bestP,g.dmg*.35,'gunfire');
 if(mags[t]===0)setTimeout(reloadGun,250);
 refreshHUD();}
function placeExplosive(targetPiece){const kind=hotbar[sel];
 if(inv[kind]<=0){toast(`No ${kind}: craft it at a workbench`);return;}
 let piece=targetPiece||null;
 if(!piece){let bd=3.8;for(const p of pieces){if(!['wall','doorway','door','metaldoor','garage','foundation','roof'].includes(p.type))continue;
  const d=Math.hypot(p.x-player.pos.x,p.z-player.pos.z);
  if(d<bd&&facingDot(p.x,p.z)>.2){bd=d;piece=p;}}}
 if(!piece||!['wall','doorway','door','metaldoor','garage','foundation','roof'].includes(piece.type)){
  toast('Stand facing a wall/door to place it');return;}
 inv[kind]--;const timer=kind==='c4'?8:rand(5,11);
 const m=itemModel(kind);m.scale.setScalar(1.35);
 {const s=Math.cos(piece.rot)*(player.pos.z-piece.z)+Math.sin(piece.rot)*(player.pos.x-piece.x)>=0?1:-1;m.position.set(piece.x+Math.sin(piece.rot)*.17*s,piece.y+1.3,piece.z+Math.cos(piece.rot)*.17*s);m.rotation.y=piece.rot+(s<0?Math.PI:0);}scene.add(m);
 charges.push({kind,piece,mesh:m,timer});
 toast(kind==='c4'?'C4 armed: 8 seconds. Run!':'Satchel lit. Unreliable timer, run!');
 blip(980,.12,'square',.07);refreshHUD();}
function stepCombat(dt){muzzle.intensity*=Math.exp(-dt*16);if(muzzle.intensity<.05)muzzle.intensity=0;flashT-=dt;if(flashT<=0)flashS.visible=false;
 for(let i=tracers.length-1;i>=0;i--){tracers[i].life-=dt;tracers[i].mesh.material.opacity=Math.max(0,tracers[i].life/.09);
  if(tracers[i].life<=0){scene.remove(tracers[i].mesh);tracers[i].mesh.geometry.dispose();tracers[i].mesh.material.dispose();tracers.splice(i,1);}}
 for(let i=rockets.length-1;i>=0;i--){const r=rockets[i];r.life-=dt;r.vel.y-=3.5*dt;
  r.mesh.position.addScaledVector(r.vel,dt);
  r.mesh.quaternion.setFromUnitVectors(V3(0,1,0),r.vel.clone().normalize());
  if(r.life<3.85){burst(r.mesh.position.x,r.mesh.position.y,r.mesh.position.z,2,.5,.5,'smoke');burst(r.mesh.position.x,r.mesh.position.y,r.mesh.position.z,2,.4,.4,'fire');}
  const pos=r.mesh.position;let hit=pos.y<groundH(pos.x,pos.z)||r.life<=0;
  if(!hit)for(const piece of pieces)if(Math.hypot(piece.x-pos.x,piece.z-pos.z)<1.5&&pos.y<piece.y+3.1){hit=true;break;}
  if(!hit)for(const c of creatures)if(c.alive&&Math.hypot(c.x-pos.x,c.z-pos.z)<.9){hit=true;break;}
  if(hit){explodeAt(pos.clone(),5.5,850);scene.remove(r.mesh);rockets.splice(i,1);}}
 for(let i=charges.length-1;i>=0;i--){const c=charges[i];c.timer-=dt;
  c.blink=(c.blink||0)-dt;if(c.blink<=0){c.blink=clamp(c.timer*.12,.09,.8);blip(1500,.05,'square',.04);burst(c.mesh.position.x,c.mesh.position.y+.2,c.mesh.position.z,5,.7,1.2,'spark');}
  if(c.timer<=0){const pos=c.mesh.position.clone();scene.remove(c.mesh);charges.splice(i,1);
   if(c.kind==='satchel'&&Math.random()<.18){toast('Satchel fizzled out!');blip(200,.3,'sawtooth',.06);}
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
 vit.hp-=d;hurtFx=Math.min(1,hurtFx+.35+d*.012);shake=Math.max(shake,.25);blip(140,.15,'sawtooth',.07);
 if(d>=1)toast(`${why} -${Math.round(d)}`,1100);refreshHUD();
 if(vit.hp<=0){dead=true;playing=false;document.exitPointerLock?.();
  const contents={...inv};for(const k in inv)inv[k]=0;
  dropBag(player.pos.x,player.pos.z,contents,'Your Loot');
  $('deathMsg').textContent=respawnPoint?'Your loot dropped where you fell. Respawn at your sleeping bag.':'Your loot dropped where you fell. With no sleeping bag, it is back to the beach.';
  $('death').style.display='flex';}}
$('respawnBtn').onclick=()=>{dead=false;playing=true;$('death').style.display='none';
 vit.hp=100;vit.hunger=Math.max(vit.hunger,55);vit.thirst=Math.max(vit.thirst,55);
 if(respawnPoint){player.pos.set(respawnPoint.x,0,respawnPoint.z);}else player.pos.set(spawn.x,0,spawn.z);
 player.pos.y=groundH(player.pos.x,player.pos.z)+1.7;player.vel.set(0,0,0);
 hotbar=['rock','torch',tools.ak?'ak':tools.semi?'semi':tools.revolver?'revolver':tools.bow?'bow':null,
  tools.hatchet?'hatchet':null,tools.hammer?'hammer':null,inv.satchel>0?'satchel':inv.c4>0?'c4':null];sel=0;
 buildViewmodel();refreshHUD();toast('You wake up. Go get your loot back!');};
// ---------- settings + persistence ----------
const SAVE_KEY='island-survival-save-v2';
function saveSettings(){try{localStorage.setItem('island-survival-settings',JSON.stringify(settings));}catch(e){}}
let appliedQ='';
function applySettings(){document.documentElement.style.setProperty('--btnScale',settings.btnScale);audio.on=settings.sound!==false;
 if(appliedQ!==settings.quality){appliedQ=settings.quality;setQuality(settings.quality);}}
function saveGame(){if(wiped||(!playing&&!dead))return;try{localStorage.setItem(SAVE_KEY,JSON.stringify({
 v:2,map:3,inv,tools,armor,armorWorn,hotbar,sel,vit,mags,kills,looted,dayT,respawnPoint,
 player:{x:player.pos.x,y:player.pos.y,z:player.pos.z,yaw:player.yaw,pitch:player.pitch},
 pieces:pieces.map(p=>({type:p.type,tier:p.tier,x:p.x,z:p.z,y:p.y,open:p.open,rot:p.rot,hp:p.hp,upkeep:p.upkeep||0,stored:p.stored||0}))}));}catch(e){}}
function hasSave(){try{return !!localStorage.getItem(SAVE_KEY);}catch(e){return false;}}
function loadGame(){try{const d=JSON.parse(localStorage.getItem(SAVE_KEY)||'null');if(!d)return false;
 Object.assign(inv,d.inv||{});Object.assign(tools,d.tools||{});Object.assign(armor,d.armor||{});
 armorWorn=d.armorWorn||'none';hotbar=d.hotbar||hotbar;sel=d.sel||0;Object.assign(vit,d.vit||{});
 Object.assign(mags,d.mags||{});kills=d.kills||0;looted=d.looted||0;dayT=d.dayT??.32;respawnPoint=d.respawnPoint||null;
 if(d.player){player.pos.set(d.player.x,d.player.y,d.player.z);player.yaw=d.player.yaw||0;player.pitch=d.player.pitch||0;}
 // saves from the old, smaller island: foundations first so everything re-levels on the new terrain
  const old=d.map!==3,ps=[...(d.pieces||[])].sort((a,b)=>(b.type==='foundation')-(a.type==='foundation'));
  for(const p of ps)addPiece(old?{...p,y:undefined}:p);
  if(old){if(groundH(player.pos.x,player.pos.z)<.4)player.pos.set(spawn.x,0,spawn.z);player.pos.y=groundH(player.pos.x,player.pos.z)+1.7;}
 return true;}catch(e){return false;}}
addEventListener('beforeunload',saveGame);
document.addEventListener('visibilitychange',()=>{if(document.hidden)saveGame();});
// ---------- main loop ----------
let started=false,moveMag=0,strideT=0,bobA=0,land=0,lastYaw=0,lastPitch=0,swayX=0,swayY=0,vmX=.4,vmY=-.4,last=performance.now(),t=0;
const menuFocus=V3(0,4,40);
// title screen: a slow helicopter shot around the island's landmarks
function menuCamera(t){const a=1.25+Math.sin(t*.045)*.95,r=112,x=Math.cos(a)*r,z=Math.sin(a)*r;camera.position.set(x,Math.max(groundH(x,z),0)+10+Math.sin(t*.07)*2.5,z);camera.lookAt(-14,13,-34);menuFocus.set(x*.72,3,z*.72);}
function boxPush(x,z,rot,ox,hw,hd){const c=Math.cos(rot),s=Math.sin(rot),dx=player.pos.x-x,dz=player.pos.z-z;let lx=dx*c-dz*s-ox,lz=dx*s+dz*c;
 if(Math.abs(lx)<hw&&Math.abs(lz)<hd){if(hw-Math.abs(lx)<hd-Math.abs(lz))lx=Math.sign(lx||1)*hw;else lz=Math.sign(lz||1)*hd;lx+=ox;player.pos.x=x+lx*c+lz*s;player.pos.z=z-lx*s+lz*c;}}
function stepLights(t){const c=started?player.pos:camera.position,l=[];for(const g of glows)if(!g.night||sunState.night>.3)l.push([Math.hypot(g.x-c.x,g.z-c.z)-g.d*.4,g.x,g.y,g.z,g.color,g.i,g.d]);
 for(const p of pieces){if(p.type==='campfire')l.push([Math.hypot(p.x-c.x,p.z-c.z),p.x,p.y+1,p.z,0xff9a3c,15,14]);else if(p.type.startsWith('wb'))l.push([Math.hypot(p.x-c.x,p.z-c.z)+3,p.x,p.y+1.9,p.z,0xffb45a,3.5,7]);}
 l.sort((a,b)=>a[0]-b[0]);pool.forEach((o,i)=>{const g=l[i];if(!g||g[0]>60){o.intensity=0;return;}o.position.set(g[1],g[2],g[3]);o.color.set(g[4]);o.distance=g[6];o.intensity=g[5]*(.9+Math.sin(t*11+i*4)*.07+Math.sin(t*23+i)*.05);});}
let vitT=0,upkeepT=0,fpsT=0,fpsN=0,actBtnT=0,saveT=0,raidT=150;
function animate(){requestAnimationFrame(animate);const now=performance.now(),raw=Math.min((now-last)/1000,.5),dt=Math.min(raw,.05);last=now;t+=dt;
 if(started)dayT=(dayT+dt/360)%1;
 if(!started)menuCamera(t);
 G.player.set([player.pos.x,player.pos.y,player.pos.z]);
 setTime(dayT,started?player.pos:menuFocus,t);water.zen.copy(sunState.zen);const dayF=sunState.day;
 stepLandmarks(t,dt);stepFalling(dt);stepRings(dt);stepLights(t);ambient(dt,player.pos,playing);
 pieces.forEach(p=>{const h=p.mesh.getObjectByName('hinge');if(h){p.sw=(p.sw||0)+((p.open?1:0)-(p.sw||0))*Math.min(1,dt*9);if(p.type==='garage'){h.position.y=p.sw*2.15;h.scale.y=1-p.sw*.75;}else h.rotation.y=-p.sw*1.75;}
  if(p.pop>0){p.pop=Math.max(0,p.pop-dt*4.5);p.mesh.scale.setScalar(1+Math.sin(p.pop*Math.PI)*.055);}});
 if(playing&&!dead){
  // movement
  let mx=joyVec.x,mz=joyVec.y;
  if(keys.KeyW)mz-=1;if(keys.KeyS)mz+=1;if(keys.KeyA)mx-=1;if(keys.KeyD)mx+=1;
  const mag=Math.hypot(mx,mz);const sprint=(keys.ShiftLeft||mag>.92)&&vit.hunger>2;
  const wading=groundH(player.pos.x,player.pos.z)<-.35;moveMag=Math.min(mag,1)*(sprint?1.45:1);
  const speed=(sprint?8.2:5.1)*(wading?.62:1);
  if(mag>.08){const nx=mx/Math.max(mag,1),nz=mz/Math.max(mag,1);
   const sin=Math.sin(player.yaw),cos=Math.cos(player.yaw);
   player.pos.x+=(nx*cos+nz*sin)*speed*dt*Math.min(mag,1);
   player.pos.z+=(-nx*sin+nz*cos)*speed*dt*Math.min(mag,1);}
  const dc=Math.hypot(player.pos.x,player.pos.z);if(dc>R+20){player.pos.x*=(R+20)/dc;player.pos.z*=(R+20)/dc;}
  // simple collisions: trees/nodes/pieces
  const collide=(x,z,r)=>{const dx=player.pos.x-x,dz=player.pos.z-z,d=Math.hypot(dx,dz);
   if(d<r&&d>.001){player.pos.x=x+dx/d*r;player.pos.z=z+dz/d*r;}};
  boulders.forEach(b=>{if(Math.abs(b.x-player.pos.x)<4&&Math.abs(b.z-player.pos.z)<4)collide(b.x,b.z,b.r);});
  solids.forEach(b=>collide(b.x,b.z,b.r+.35));walls.forEach(w=>{if(Math.abs(w.x-player.pos.x)<6&&Math.abs(w.z-player.pos.z)<6)boxPush(w.x,w.z,w.rot,0,w.hw+.3,w.hd+.05);});
  trees.forEach(tr=>{if(tr.alive&&Math.abs(tr.x-player.pos.x)<2&&Math.abs(tr.z-player.pos.z)<2)collide(tr.x,tr.z,.75);});
  nodes.forEach(nd=>{if(nd.alive&&Math.abs(nd.x-player.pos.x)<2.4&&Math.abs(nd.z-player.pos.z)<2.4)collide(nd.x,nd.z,1.25);});
  pieces.forEach(p=>{if(p.open||Math.abs(p.x-player.pos.x)>2.6||Math.abs(p.z-player.pos.z)>2.6||player.pos.y-1.7>p.y+2.7)return;
   if(p.type==='doorway'){boxPush(p.x,p.z,p.rot,-1.07,.72,.42);boxPush(p.x,p.z,p.rot,1.07,.72,.42);}
   else if(p.type==='door'||p.type==='metaldoor')boxPush(p.x,p.z,p.rot,0,.85,.42);
   else if(p.type==='wall'||p.type==='garage')boxPush(p.x,p.z,p.rot,0,1.6,.42);
   else if(['tc','wb1','wb2','wb3','largebox'].includes(p.type))boxPush(p.x,p.z,p.rot,0,p.type==='tc'?.85:1.25,p.type==='tc'?.65:.8);});
  // gravity / ground (foundation/roof standing)
  const gy=groundH(player.pos.x,player.pos.z);let floorY=Math.max(gy,-1.2);
  pieces.forEach(p=>{if((p.type==='foundation'||p.type==='roof')&&Math.abs(p.x-player.pos.x)<1.55&&Math.abs(p.z-player.pos.z)<1.55)
   {const fy=p.y+(p.type==='roof'?3.06:FLOOR);if(player.pos.y-1.7>fy-(p.type==='roof'?.8:1.6))floorY=Math.max(floorY,fy);}});
  player.vel.y-=17*dt;player.pos.y+=player.vel.y*dt;
  if(player.pos.y<=floorY+1.7){player.pos.y=floorY+1.7;if(player.vel.y<-7){land=Math.min(1,-player.vel.y/14);stepSound(gy<0);burst(player.pos.x,floorY+.1,player.pos.z,8,1.4,.6,gy<0?'water':'dust');}player.vel.y=0;player.onGround=true;}
  else if(floorY+1.7>player.pos.y-.45&&player.vel.y<=0&&player.onGround)player.pos.y=floorY+1.7;
  if(Math.hypot(player.pos.x-VOLC.x,player.pos.z-VOLC.z)<VOLC.crater&&player.pos.y<VOLC.lava+2.2)damagePlayer(45*dt,'Lava',true);
  if(player.onGround&&moveMag>.1){strideT+=dt*(5.4+moveMag*3.6);if(strideT>Math.PI){strideT-=Math.PI;const wet=gy<.02;stepSound(wet);if(wet)burst(player.pos.x,.08,player.pos.z,7,1.3,1.7,'water');else if(sprint)burst(player.pos.x,floorY+.06,player.pos.z,3,.6,.5,'dust');}}
  actCd-=dt;actBtnT-=dt;if(actBtnT<=0){updateActBtn();drawMinimap();actBtnT=.15;}drawCompass();
  if(buildMode)refreshGhost();
  // vitals tick
  vitT+=dt;
  if(vitT>=1){vitT=0;const active=mag>.1;
   vit.hunger=clamp(vit.hunger-(active?.16:.09),0,100);vit.thirst=clamp(vit.thirst-(active?.22:.13),0,100);
   const nearFire=pieces.some(p=>p.type==='campfire'&&Math.hypot(p.x-player.pos.x,p.z-player.pos.z)<5);
   const warmth=armorWorn==='cloth'?4:armorWorn==='metal'?3:armorWorn==='radsuit'?2:0;
   const targetTemp=nearFire?26:12+dayF*13-(player.pos.y>8?4:0)+warmth;
   vit.temp+=(targetTemp-vit.temp)*.08;
   const monDist=Math.hypot(player.pos.x-0,player.pos.z-MON.z);
   if(monDist<24){const prot=armorWorn==='radsuit'?.15:1;
    vit.rad=clamp(vit.rad+(24-monDist)*.22*prot,0,100);
    if(Math.random()<.4)for(let i=0;i<6;i++)setTimeout(()=>noiseBurst(.012,.12,5200,'highpass'),rand(0,900));if(vit.rad>8&&Math.random()<.12)toast('Radiation: wear a rad suit or take pills',1600);}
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
     if(Math.random()<.3)toast('Cupboard empty: your base is decaying',1800);
     for(let i=pieces.length-1;i>=0;i--)if(pieces[i].hp<=0&&pieces[i].type!=='tc'){removePiece(pieces[i]);toast('A building piece decayed');}}}}
 }
 saveT+=dt;if(saveT>12){saveT=0;saveGame();}
 raidT-=dt;const tcBase=pieces.find(p=>p.type==='tc');
 if(raidT<=0){raidT=rand(170,260);
  if(tcBase&&pieces.length>=4&&playing){toast('Raiders are attacking your base!',3500);boomSound();
   for(let i=0;i<2;i++){const a=rand(0,6.28),r=makeRaider(tcBase.x+Math.cos(a)*18,tcBase.z+Math.sin(a)*18);
    r.hp=120;r.baseRaid=true;creatures.push(r);}}}
 // creatures AI
 creatures.forEach(c=>{if(!c.alive){if(c.dying){c.dying+=dt;c.mesh.rotation.z=Math.min(1.5,c.dying*5)*(c.kind==='boar'?0:1);c.mesh.rotation.x=c.kind==='boar'?Math.min(1.5,c.dying*5):0;if(c.dying>2.2)c.mesh.position.y-=dt*.6;if(c.dying>4){c.dying=0;c.mesh.visible=false;}}c.respawn-=dt;if(c.respawn<=0){c.alive=true;c.hp=c.kind==='boar'?60:100;c.mesh.visible=true;c.dying=0;c.mesh.rotation.x=c.mesh.rotation.z=0;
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
     if(wall){tracer(from,V3(wall.x,wall.y+1.4,wall.z),0xff9a7a);gunSound();
      damagePiece(wall,14,'raider gunfire');}
     else{tracer(from,player.pos.clone(),0xff9a7a);gunSound();if(Math.random()<.4)damagePlayer(7,'Raider gunfire');}
     c.atkCd=rand(1.1,1.9);}}
   else if(playing&&dist<30){c.dir=Math.atan2(dz,dx);sp=dist>13?3.1:0;
     if(dist<27&&c.atkCd<=0){const from=V3(c.x,groundH(c.x,c.z)+1.5,c.z);
      const gunRaider=Math.hypot(c.x,c.z+38)<30; // monument raiders carry guns
      if(gunRaider){const end=player.pos.clone();end.x+=rand(-1.1,1.1);end.y+=rand(-.5,.5);end.z+=rand(-1.1,1.1);
       tracer(from,end,0xff9a7a);gunSound();muzzle.position.copy(from);muzzle.intensity=40;burst(from.x+Math.cos(c.dir)*.9,from.y-.1,from.z+Math.sin(c.dir)*.9,5,.8,.8,'spark');
       if(Math.random()<.38)damagePlayer(rand(6,12),'Raider gunfire');
       c.atkCd=rand(1.3,2.2);}
      else{const dir=player.pos.clone().sub(from).normalize();dir.x+=rand(-.045,.045);dir.y+=rand(0,.05);dir.z+=rand(-.045,.045);
       shootArrow(from,dir.normalize(),false,11);c.atkCd=rand(1.6,2.6);}}}
    else if(c.t<=0){c.dir=rand(0,6.28);c.t=rand(2,5);}else sp=.9;}
  const px=c.x,pz=c.z;c.x+=Math.cos(c.dir)*sp*dt;c.z+=Math.sin(c.dir)*sp*dt;
  if(Math.hypot(c.x,c.z)>R+10||groundH(c.x,c.z)<.25||slopeAt(c.x,c.z)>1.3){c.x=px;c.z=pz;c.dir+=2.2+rand(-.6,.6);c.t=rand(1,2);}
  const push=(x,z,r)=>{const dx=c.x-x,dz=c.z-z,d=Math.hypot(dx,dz);if(d<r&&d>.01){c.x=x+dx/d*r;c.z=z+dz/d*r;}};solids.forEach(b=>push(b.x,b.z,b.r+.4));boulders.forEach(b=>{if(Math.abs(b.x-c.x)<4)push(b.x,b.z,b.r+.2);});
  if(dist>95){c.mesh.visible=false;return;}c.mesh.visible=true;
  // walk cycle, smooth turning, idle breathing, flinch
  c.walk+=dt*sp*(c.kind==='boar'?3.1:2.5);const amp=Math.min(1,sp/1.6),u=c.mesh.userData,want=c.kind==='boar'?-c.dir:-c.dir+Math.PI/2;c.face+=Math.atan2(Math.sin(want-c.face),Math.cos(want-c.face))*Math.min(1,dt*7);c.hurt=Math.max(0,(c.hurt||0)-dt*4);
  if(c.kind==='boar'){u.legs.forEach((l,i)=>l.rotation.z=Math.sin(c.walk+(i===0||i===3?0:Math.PI))*.55*amp);u.head.rotation.z=Math.sin(c.walk*2)*.05*amp+(sp<1?Math.sin(t*.7+c.x)*.12-.12:0);}
  else{u.legs.forEach((l,i)=>l.rotation.x=Math.sin(c.walk+i*Math.PI)*.62*amp);const aim=playing&&dist<30;u.arms.rotation.x+=((aim?-.12:.38)-u.arms.rotation.x)*Math.min(1,dt*6);u.arms.rotation.y=Math.sin(c.walk)*.09*amp;u.head.rotation.y=aim?0:Math.sin(t*.6+c.home.x)*.5;}
  c.mesh.position.set(c.x,groundH(c.x,c.z)+Math.abs(Math.sin(c.walk))*.05*amp,c.z);c.mesh.rotation.y=c.face;c.mesh.rotation.z=c.hurt*.14;});
 // arrows
 arrows.forEach(a=>{if(!a.active)return;a.vel.y-=11*dt;a.mesh.position.addScaledVector(a.vel,dt);
  a.mesh.quaternion.setFromUnitVectors(V3(0,1,0),a.vel.clone().normalize());
  const p=a.mesh.position;
  if(p.y<groundH(p.x,p.z)){a.active=false;a.mesh.visible=false;burst(p.x,groundH(p.x,p.z)+.1,p.z,8,1,1.4,groundH(p.x,p.z)<0?'water':'dust');return;}
  if(a.friendly){for(const c of creatures){if(c.alive&&Math.hypot(c.x-p.x,c.z-p.z)<.85&&Math.abs(p.y-(groundH(c.x,c.z)+1))<1.2){
    hitCreature(c,a.dmg);a.active=false;a.mesh.visible=false;break;}}}
  else if(playing&&p.distanceTo(player.pos)<.85){damagePlayer(a.dmg,'Arrow hit');a.active=false;a.mesh.visible=false;}});
 // respawns
 trees.forEach((tr,i)=>{if(!tr.alive){tr.respawn-=dt;if(tr.respawn<=0){tr.alive=true;tr.hp=100;tr.grow=.05;treeMatrix(i);}}else if(tr.grow<1){tr.grow=Math.min(1,tr.grow+dt*.5);treeMatrix(i);}});
 nodes.forEach(nd=>{if(!nd.alive){nd.respawn-=dt;if(nd.respawn<=0){nd.alive=true;nd.hp=120;nodeMatrix(nd);}}});
 bushes.forEach((b,i)=>{if(!b.alive){b.respawn-=dt;if(b.respawn<=0){b.alive=true;bushMatrix(i);}}});
 barrels.forEach(b=>{if(!b.alive){b.respawn-=dt;if(b.respawn<=0){b.alive=true;b.mesh.visible=true;}}});
 stepParticles(dt);stepCombat(dt);
 // camera + viewmodel
 hurtFx=Math.max(0,hurtFx-dt*1.3);flash=Math.max(0,flash-dt*3.2);post.hurt.value=clamp(hurtFx+(playing&&vit.hp<30?.35+.15*Math.sin(t*5):0),0,1);post.rad.value=clamp(vit.rad/70,0,1)*(started?1:0);post.exposure.value=1.42+flash*1.8;
 if(started){camera.position.copy(player.pos);camera.rotation.y=player.yaw;camera.rotation.x=player.pitch;camera.rotation.z=0;
 const mv=player.onGround&&playing?moveMag:0;bobA+=(mv-bobA)*Math.min(1,dt*8);land=Math.max(0,land-dt*4);
 camera.position.y+=Math.abs(Math.sin(strideT))*.07*bobA-Math.sin(land*Math.PI)*.2;camera.rotation.z=Math.sin(strideT)*Math.cos(strideT)*.006*bobA;
 if(groundH(player.pos.x,player.pos.z)<-.9)camera.position.y+=Math.sin(t*1.6)*.06;
 if(shake>0){camera.rotation.z+=rand(-1,1)*shake*.022;camera.position.x+=rand(-1,1)*shake*.09;camera.position.y+=rand(-1,1)*shake*.09;shake=Math.max(0,shake-dt*2.2);}
 recoilKick=Math.max(0,recoilKick-dt*.22);camera.rotation.x+=recoilKick;
 const aiming=ads&&GUNS[hotbar[sel]],fov=(aiming?50:72)+(moveMag>1.2?4:0);if(Math.abs(camera.fov-fov)>.05){camera.fov+=(fov-camera.fov)*Math.min(1,dt*10);camera.updateProjectionMatrix();}
 // the held item stays on screen in portrait, lags behind the view, and swings in an arc
 const half=.5*camera.aspect,rx=Math.min(.42,half*.66),k=Math.min(1,dt*10);
 let dy=player.yaw-lastYaw,dp=player.pitch-lastPitch;lastYaw=player.yaw;lastPitch=player.pitch;swayX+=(clamp(dy*2.2,-.09,.09)-swayX)*k;swayY+=(clamp(-dp*2.2,-.07,.07)-swayY)*k;vmDraw=Math.max(0,vmDraw-dt*4.5);
 const low=hotbar[sel]==='launcher'?-.3:-.36;vmX+=((aiming?0:rx)-vmX)*k;vmY+=((aiming?(hotbar[sel]==='revolver'?-.1:hotbar[sel]==='launcher'?-.15:hotbar[sel]==='semi'?-.088:-.092):low)-vmY)*k;
 const b=bobA*(aiming?.25:1);vm.position.set(vmX+swayX+Math.sin(strideT)*.0+Math.cos(strideT)*.016*b,vmY+swayY-Math.abs(Math.sin(strideT))*.022*b+Math.sin(t*1.7)*.004-vmDraw*vmDraw*.5-(reloading>0?Math.sin(clamp(reloading/1.15,0,1)*Math.PI)*.2:0),(aiming?-.5:-.72)+recoilKick*1.4);
 if(reloading>0)reloading=Math.max(.01,reloading-dt);
 vm.rotation.set(recoilKick*1.2-(reloading>0?.5*Math.sin(clamp(reloading/1.15,0,1)*Math.PI):0),swayX*1.4,0);
 if(swingT>0){swingT=Math.max(0,swingT-dt*3.2);if(!GUNS[hotbar[sel]]){const q=1-swingT,wind=smooth(0,.25,q)*(1-smooth(.25,.45,q)),hit=smooth(.22,.45,q)*(1-smooth(.5,1,q));vm.rotation.x+=wind*.55-hit*1.25;vm.rotation.z=wind*-.3+hit*.55;vm.rotation.y+=hit*.35;vm.position.z-=hit*.2;vm.position.x-=hit*.14;vm.position.y+=wind*.09;}}}
 vm.visible=started&&!dead&&!buildMode;
 for(const list of[trees,nodes])for(let i=0;i<list.length;i++){const o=list[i];if(o.hitT>0){o.hitT=Math.max(0,o.hitT-dt*3.5);if(!o.alive)continue;const w=Math.sin(o.hitT*22)*o.hitT*(list===trees?.022:.04),r=o.rot,s=o.s;o.s=s*(1+w);o.rot=r+w*.4;list===trees?treeMatrix(i):nodeMatrix(o);o.s=s;o.rot=r;}}
 const torch=hotbar[sel]==='torch'&&started;torchLight.intensity=torch?(5+sunState.night*17)*(1+Math.sin(t*13)*.1+Math.sin(t*29)*.07):0;
 torchLight.position.set(player.pos.x-Math.sin(player.yaw-.35)*1.7,player.pos.y+.75,player.pos.z-Math.cos(player.yaw-.35)*1.7);
 // auto quality: ease resolution first, then drop a tier (this session only)
 fpsT+=raw;fpsN++;if(fpsT>3){const fps=fpsN/fpsT;fpsT=0;fpsN=0;if(started&&fps<28&&!document.hidden&&!window.__noAuto){if(Q.pixRatio>.85)setPixelRatio(Math.max(.8,Q.pixRatio-.25));else if(Q.tier!=='low')setQuality(Q.tier==='high'?'medium':'low');}}
 renderFrame();
}
// ---------- boot ----------
applySettings();setTime(dayT,menuFocus,0);shootIcons();buildViewmodel();refreshHUD();
renderer.compile(scene,camera);animate();
window.__ready=true;$('loading').classList.add('gone');$('start').style.display='flex';
if(hasSave()){$('continueBtn').style.display='';$('wipeStartBtn').style.display='';$('playBtn').textContent='New island';$('playBtn').classList.add('ghost');}
function begin(){playing=started=true;document.body.classList.remove('menu');$('start').style.display='none';vmDraw=1;buildViewmodel();refreshHUD();drawMinimap();}
$('playBtn').onclick=()=>{begin();blip(660,.12,'triangle',.07);toast('Washed ashore. Chop a tree to begin.',3600);};
$('continueBtn').onclick=()=>{if(loadGame()){begin();blip(660,.12,'triangle',.07);toast('Welcome back',2600);}else toast('No save found');};
$('wipeStartBtn').onclick=()=>armWipe($('wipeStartBtn'),()=>{try{localStorage.removeItem(SAVE_KEY);}catch(e){}$('continueBtn').style.display='none';$('wipeStartBtn').style.display='none';$('playBtn').textContent='Play';$('playBtn').classList.remove('ghost');});
// test hooks (validation only)
window.__game={inv,tools,armor,vit,pieces,player,trees,nodes,creatures,settings,mags,charges,
 give:(k,v)=>{inv[k]+=v;refreshHUD();},start:()=>$('playBtn').click(),continueGame:()=>$('continueBtn').click(),
 teleport:(x,z)=>{player.pos.set(x,groundH(x,z)+1.7,z);player.vel.set(0,0,0);},time:v=>{dayT=v;},groundH,bushes,barrels,spawn,renderer,setQuality,creature:(k,x,z)=>{const c=k==='boar'?makeBoar(x,z):makeRaider(x,z);creatures.push(c);return c;},look:(yaw,pitch=0)=>{player.yaw=yaw;player.pitch=pitch;},
 setBuild:(piece)=>{buildPiece=piece;setBuildMode(true);},place:placePiece,action:doAction,
 craft:id=>{const r=RECIPES.find(r=>r.id===id);if(r)craft(r);return !!r;},
 equip:item=>{assignHotbar(item);sel=hotbar.indexOf(item);buildViewmodel();refreshHUD();updateActBtn();},
 fire:fireGun,reload:reloadGun,placeExplosive,save:saveGame,load:loadGame,hasSave,nearbyWorkbench,
 openPanel,explodeAt:(x,z)=>explodeAt(V3(x,groundH(x,z)+1.2,z),4,650),
 state:()=>({playing,inv:{...inv},tools:{...tools},pieces:pieces.map(p=>({type:p.type,tier:p.tier,hp:Math.round(p.hp)})),
  hp:vit.hp,rad:vit.rad,mags:{...mags},wb:nearbyWorkbench(),hotbar:[...hotbar]})};

