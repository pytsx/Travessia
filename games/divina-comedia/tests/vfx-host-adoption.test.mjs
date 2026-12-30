import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Group,Object3D,PerspectiveCamera,Vector3,Color} from '@travessia/engine/three'
import {createVfx} from '@travessia/engine/vfx'
import {fixedStep,random} from '@travessia/engine'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {magicEffects} from '../src/magia.js'
import {rankPreviewActor} from '../src/rank-vignette.js'
import {receiptSeed} from '../src/vfx-adoption/receipts.js'
import {brasaTerminalPresenter,brasaTerminalRecipes} from '../src/vfx-adoption/brasa-terminal.js'
let storage=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
const v=(x=0,y=0,z=0)=>new Vector3(x,y,z)
function rig(){const root=new Group();for(const [name,x] of [['Chama',-.25],['Chama suporte',.25],['Espada do peregrino',.3]]){const o=new Object3D();o.name=name;o.position.set(x,1.3,-.45);root.add(o)}return root}
function install(){Object.defineProperty(globalThis,'localStorage',{value:{getItem:()=>null,setItem(){},removeItem(){}},configurable:true})}
function restore(){if(storage)Object.defineProperty(globalThis,'localStorage',storage);else delete globalThis.localStorage}

test('legacy receipt RNG stream consumes four exact draws per former particle, independent of drop/replay',()=>{
 const old=Math.random
 try{Math.random=random(991);const first=Math.random(),expected=Array.from({length:4*60-1},()=>Math.random()).length,next=Math.random();assert.equal(expected,239)
 Math.random=random(991);assert.equal(receiptSeed(60),Math.floor(first*0x100000000)>>>0);assert.equal(Math.random(),next)
 assert.throws(()=>receiptSeed(-1))}finally{Math.random=old}
})

test('accepted native projectile terminal: same heavy/default envelope coalesces, rupture distinct, two real terminal identities independent',()=>{
 const old=Math.random;let g;const fx=createVfx(new Scene(),{effects:20,particles:512,segments:2048,instances:128,height:(x,z)=>g?.field.height(x,z)??0}),p=brasaTerminalPresenter(fx,(x,z)=>g?.field.height(x,z)??0),receipts=[]
 try{
  install();Math.random=random(234890);g=new Game({...fresh('VFX receipt',true),seeds:{0:234890}},(type,event)=>{if(type==='sparks'&&event.receipt){receipts.push(event);p.accept(event,g.p,receiptSeed(event.n))}})
  g.mode='play';g.trial=null;g.obstacles=[];g.friends=[];g.mobs=[];g.p.yaw=0;g.p.pitch=-.1
  let target=g.enemy('guarda',g.p.x+.1,g.p.z-4,91);target.hp=target.max=500;target.stun=100;target.frozenUntil=100;g.mobs.push(target);g.equip('fire')
  for(let i=0;i<110;i++){g.tick(fixedStep,{secondary:i<52});fx.update(fixedStep,v(g.p.x,g.eye(g.p),g.p.z));p.end()}
  const heavy=receipts.filter(e=>e.receipt.kind==='terminal'&&e.receipt.terminal.projectile.kind==='fire')
  assert.equal(heavy.length,2);assert.equal(heavy[0].receipt.terminal,heavy[1].receipt.terminal);assert.equal(heavy[0].receipt.terminal.type,'terminated');assert.ok(heavy[0].receipt.terminal.point)
  assert.equal(p.stats.duplicates,1);assert.ok(receipts.some(e=>e.receipt.kind==='gift-release'));assert.ok(receipts.some(e=>e.receipt.kind==='rupture'))
  const prior=p.stats.events;assert.ok(p.accept(heavy[1],g.p,12));assert.equal(p.stats.events,prior)
  // Another accepted native tap after the heavy cooldown, not a constructed terminal.
  g.p.mana=100;g.p.wait=0;g.book.cooldowns.clear();g.action('primary')
  for(let i=0;i<60;i++){g.tick(fixedStep,{});fx.update(fixedStep,v(g.p.x,g.eye(g.p),g.p.z));p.end()}
  assert.ok(receipts.some(e=>e.receipt.kind==='terminal'&&e.receipt.terminal!==heavy[0].receipt.terminal));assert.ok(p.stats.events>prior)
 }finally{p.dispose();fx.dispose();g?.disposeMotion();restore();Math.random=old}
})

function host(kind,heavy,adopted){
 const old=Math.random;let g,magic
 try{
  install();Math.random=random(234890)
  const scene=new Scene(),hero=rig(),eye=rig(),overlay=new Scene(),camera=new PerspectiveCamera(65,1,.05,200),eyeCamera=new PerspectiveCamera(60,1,.025,5),eventFacts=[]
  scene.add(hero);overlay.add(eye);eyeCamera.position.set(0,1.6,0);eyeCamera.lookAt(0,1,-5);eyeCamera.updateMatrixWorld(true)
  const vm={active:true,root:eye,scene:overlay,camera:eyeCamera}
  g=new Game({...fresh('VFX host',true),seeds:{0:234890}},(type,data)=>{
   if(!magic)return
   if(type==='sparks'){eventFacts.push([type,data.kind,data.n,data.presentation?.kind??null,data.receipt?.kind??null]);magic.sparks(g.field,data)}
   if(type==='nova'){eventFacts.push([type,data.kind??'ice',data.radius,data.presentation?.kind??null]);magic.burst(data)}
  })
  g.mode='play';g.trial=null;g.obstacles=[];g.friends=[];g.mobs=[];g.p.yaw=0;g.p.pitch=-.1;g.p.hp=kind==='heal'?45:g.p.max;g.p.mana=100
  for(let i=0;i<3;i++){const m=g.enemy('guarda',g.p.x+(i?i*.8:0),g.p.z-4-i,80+i);m.hp=m.max=500;m.stun=100;m.wait=100;g.mobs.push(m)}
  g.book.profile.ranks[kind]=1;g.equip(kind)
  magic=magicEffects(scene,hero,1,vm,adopted?{game:g}:undefined)
  // All resources have been prepared; compare identical gameplay random
  // streams and synchronous Game→View-style accepted receipt dispatch.
  Math.random=random(2026)
  const frames=[];let peak=0
  function frame(){hero.position.set(g.p.x,g.eye(g.p)-1.5,g.p.z);hero.updateMatrixWorld(true);camera.position.set(g.p.x,g.eye(g.p)+.3,g.p.z+2);camera.lookAt(g.p.x,g.eye(g.p),g.p.z-4);camera.updateMatrixWorld(true)
   magic.draw(g,camera,g.time,fixedStep);peak=Math.max(peak,magic.presentationSegments);if(adopted){assert.equal(magic.stats.count,0,'no legacy world VFX');assert.equal(magic.legacyOverlaySegments,0,'no legacy hand VFX');assert.equal(magic.presentationDropped,0,kind+' bounded visual budget')}
   frames.push({time:g.time,hp:g.p.hp,mana:g.p.mana,energy:g.p.energy,cast:g.p.cast,spells:g.data.spells,cd:g.book.remaining(kind,g.time),mobs:g.mobs.map(m=>[m.id,m.hp,m.x,m.z,m.frozenUntil,m.boundUntil,m.stun]),links:g.links.map(l=>({...l})),shots:g.shots.map(s=>[s.x,s.y,s.z,s.life,s.damage,s.kind])})
  }
  if(!heavy){g.action('primary');frame()}
  for(let i=0;i<90;i++){if(i===30||i===58)vm.active=!vm.active;g.tick(fixedStep,{secondary:heavy&&i<52});frame()}
  const facts={frames,eventFacts,save:JSON.stringify(g.data),nextRandom:Math.random()};const stats=magic.vfxAdoptionStats
  if(adopted){assert.ok(stats);assert.ok(peak>0);assert.equal(stats.world.droppedEffects,0)}
  return {facts,stats,peak}
 }finally{magic?.dispose();g?.disposeMotion();restore();Math.random=old}
}

test('real Game dispatch through integrated magicEffects: all eight paid spells tap/automatic hold retain exact authority and RNG',()=>{
 for(const kind of ['fire','ice','pull','bolt','ward','heal','gust','drain'])for(const heavy of [false,true]){
  const a=host(kind,heavy,false),b=host(kind,heavy,true);assert.deepEqual(a.facts,b.facts,kind+'/'+heavy);assert.equal(b.facts.frames.at(-1).spells,1,kind+'/'+heavy)
 }
})


test('production host ceremony all eight: native overlay factory and exact 129-component terrain pulse, zero authority and legacy hand/world submissions',()=>{
 const old=Math.random;let g,magic
 try{
  install();Math.random=random(234890);g=new Game({...fresh('VFX ceremony',true),seeds:{0:234890}},()=>{});g.mode='play';g.mobs=[];g.friends=[];g.trial=null
  const scene=new Scene(),hero=rig(),eye=rig(),overlay=new Scene(),camera=new PerspectiveCamera(65,1,.05,200),eyeCamera=new PerspectiveCamera(60,1,.025,5)
  scene.add(hero);overlay.add(eye);hero.updateMatrixWorld();eye.updateMatrixWorld();camera.position.set(g.p.x,g.eye(g.p),g.p.z);camera.updateMatrixWorld();eyeCamera.updateMatrixWorld()
  magic=magicEffects(scene,hero,1,{active:true,root:eye,scene:overlay,camera:eyeCamera},{game:g})
  const before=JSON.stringify(g.data),time=g.time,mana=g.p.mana,hp=g.p.hp
  for(const kind of ['fire','ice','pull','heal','bolt','ward','gust','drain']){
   magic.draw(g,camera,0,0,true,{radius:3,remaining:.52,color:new Color('#d8e7ef')},true)
   assert.equal(magic.vfxAdoptionStats.rankPulse.segments,129,kind)
   const actor=rankPreviewActor(g.p,{id:kind,to:2,variant:'hold',charge:.8,lift:.62})
   const sample=magic.previewHands(actor,.68,eyeCamera)
   if(kind==='ice'){const later=magic.previewHands(actor,1.2,eyeCamera);assert.equal(later.dropped,0);assert.ok(magic.vfxAdoptionStats.rank.shared.instances>=34)}
   assert.ok(sample.adopted&&sample.count>0,kind);assert.equal(sample.dropped,0,kind)
   assert.equal(magic.stats.count,0,kind);assert.equal(magic.legacyOverlaySegments,0,kind)
   assert.equal(g.shots.length,0);assert.equal(g.time,time);assert.equal(g.p.mana,mana);assert.equal(g.p.hp,hp);assert.equal(JSON.stringify(g.data),before)
   magic.endRankPreview();assert.equal(magic.vfxAdoptionStats.rank.shared.effects,0);assert.equal(magic.vfxAdoptionStats.rank.fire.effects,0);assert.equal(magic.vfxAdoptionStats.rank.context.effects,0)
  }
 }finally{magic?.dispose();g?.disposeMotion();restore();Math.random=old}
})

test('range termination adopts only existing dissipation recipe, never surface or actor impact',()=>{
 const player={},projectile={x:1,y:30,z:4,from:player,kind:'fire',rank:3,heavy:true},plays=[]
 const world={play:(plan,options)=>{plays.push({plan,options});return 'one'},inspect:()=>null,stop:()=>{}}
 const presenter=brasaTerminalPresenter(world,()=>{throw Error('Dissipation must not query ground')})
 const terminal={type:'terminated',source:player,projectile,reason:'range',generation:0,point:{x:1,y:30,z:4},target:null,contactId:null}
 const data={receipt:{kind:'terminal',terminal}}
 assert(presenter.accept(data,player,42));assert(presenter.accept(data,player,42))
 assert.equal(plays.length,1);assert.equal(plays[0].plan,brasaTerminalRecipes.expiry);assert.equal(plays[0].options.sockets,undefined)
 presenter.end();assert.equal(presenter.stats.active,0);presenter.dispose()
})
