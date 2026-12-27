import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,Group,Object3D,PerspectiveCamera,Vector3} from '@travessia/engine/three'
import {fixedStep,random} from '@travessia/engine'
import {brasaFlightPresenter,brasaFlightRecipe} from '../src/brasa-flight.js'
import {magicEffects} from '../src/magia.js'
import {masteryVisualScale} from '../src/gifts.js'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'

const v=(x=0,y=0,z=0)=>new Vector3(x,y,z)
test('Brasa C flight: bounded per-shot identity, pause, rebase, simultaneous and terminal disposal',()=>{
  const scene=new Scene(),p=brasaFlightPresenter(scene,1)
  const shot={},other={heavy:true}
  const a=v(1,2,3),b=v(1,2,2)
  p.begin(1);assert.ok(p.sample(shot,a,b,1,1));p.end(v(0,0,20))
  const id=p.inspect(shot).id
  assert.equal(p.stats.accepted,1);assert.ok(p.stats.segments>0)
  p.begin(1);p.sample(shot,a,b,1,1);p.end(v(0,0,20))
  assert.equal(p.inspect(shot).id,id);assert.equal(p.inspect(shot).time,0);assert.equal(p.stats.accepted,1)
  p.begin(1+fixedStep);p.sample(shot,a,b,1,1);p.sample(other,v(4,2,3),v(4,2,2),1.9,.8);p.end(v(0,0,20))
  assert.equal(p.stats.active,2);assert.notEqual(p.inspect(other).id,id);assert.equal(p.inspect(other).heavy,1)
  p.rebaseZ(-120)
  assert.deepEqual(p.inspect(shot).launch,[1,2,-117]);assert.deepEqual(p.inspect(other).tail,[4,2,-118])
  p.begin(1+fixedStep*2);p.sample(other,v(4,2,-116),v(4,2,-117),1.9,.8);p.end(v(0,0,-100))
  assert.equal(p.inspect(shot),null);assert.equal(p.stats.active,1);assert.equal(p.stats.effects,1)
  p.begin(1+fixedStep*3);p.end(v(0,0,-100));assert.equal(p.stats.active,0)
  assert.equal(p.stats.effects,0);assert.equal(p.stats.particles,0)
  assert.ok(brasaFlightRecipe.duration>3.5)
  p.dispose();p.dispose();assert.equal(scene.children.length,0)
})
test('Bounded saturation declines one visual exactly once; no replay or legacy fallback',()=>{
  const scene=new Scene(),p=brasaFlightPresenter(scene,0),shots=Array.from({length:17},()=>({}))
  for(let i=0;i<2;i++){
    p.begin(i*fixedStep)
    shots.forEach((s,j)=>assert.equal(p.sample(s,v(j,2,2),v(j,2,1),1,1),j<16))
    p.end(v(0,4,40))
  }
  assert.equal(p.stats.accepted,16);assert.equal(p.stats.rejected,1);assert.equal(p.stats.effects,16)
  assert.equal(p.stats.droppedEffects,1)
  p.begin(3*fixedStep);p.sample(shots[16],v(1,2,3),v(),1,1);p.end(v(0,4,40))
  assert.equal(p.stats.effects,0);assert.equal(p.stats.rejected,1)
  p.reset();assert.equal(p.stats.accepted,0);p.dispose()
})
function rig(){
  const root=new Group()
  for(const [name,x] of [['Chama',-.25],['Chama suporte',.25],['Espada do peregrino',.3]]){
    const o=new Object3D();o.name=name;o.position.set(x,1.3,-.45);root.add(o)
  }
  root.updateMatrixWorld(true)
  return root
}
test('real magicEffects replaces own flight exclusively in first/third view; enemy keeps native stock',()=>{
  const scene=new Scene(),hero=rig(),eye=rig(),overlay=new Scene(),cam=new PerspectiveCamera(65,1,.05,200),eyeCam=new PerspectiveCamera(60,1,.05,100)
  scene.add(hero);overlay.add(eye)
  const viewmodel={active:false,root:eye,scene:overlay,camera:eyeCam}
  cam.position.set(0,1.6,2);cam.lookAt(0,1,-5);cam.updateMatrixWorld()
  eyeCam.position.set(0,1.6,0);eyeCam.lookAt(0,1,-5);eyeCam.updateMatrixWorld()
  const magic=magicEffects(scene,hero,1,viewmodel),p={hp:100,equipped:'sword',shield:false,swing:0,charge:0,cast:0,wardUntil:0}
  const shot={kind:'fire',from:p,x:0,y:1,z:-3,vx:0,vy:0,vz:-23,life:3.5,rank:1,sublevel:1}
  const g={p,time:1,links:[],mobs:[],shots:[shot],field:{height:()=>0}}
  magic.draw(g,cam,1,fixedStep)
  assert.equal(magic.stats.count,0,'no legacy own projectile capsules')
  assert.ok(magic.brasaFlightStats.segments>0)
  const first=magic.inspectBrasaFlight(shot)
  assert.ok(first&&first.launch.some((x,i)=>x!==[shot.x,shot.y,shot.z][i]))
  viewmodel.active=true;g.time+=fixedStep;shot.life-=fixedStep
  magic.draw(g,cam,g.time,fixedStep)
  assert.equal(magic.stats.count,0);assert.equal(magic.inspectBrasaFlight(shot).id,first.id)
  assert.notDeepEqual(magic.inspectBrasaFlight(shot).launch,first.launch)
  shot.life=3.2;g.time+=fixedStep
  magic.draw(g,cam,g.time,fixedStep)
  assert.deepEqual(magic.inspectBrasaFlight(shot).launch,[shot.x,shot.y,shot.z])
  g.shots=[{...shot,kind:'enemy',from:{tint:'fire'}}];g.time+=fixedStep
  magic.draw(g,cam,g.time,fixedStep)
  assert.equal(magic.brasaFlightStats.active,0)
  assert.ok(magic.stats.count>0,'unchanged enemy renderer')
  magic.reset();magic.dispose()
})
function trace(enhanced){
  const beforeRandom=Math.random,beforeStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  const visual=enhanced?brasaFlightPresenter(new Scene(),1):null
  let g
  try{
    Object.defineProperty(globalThis,'localStorage',{value:{getItem:()=>null,setItem(){},removeItem(){}},configurable:true})
    Math.random=random(234890)
    g=new Game({...fresh('Brasa flight',true),seeds:{0:234890}},()=>{})
    g.mode='play';g.obstacles=[];g.mobs=[];g.friends=[];g.p.yaw=0;g.p.pitch=-.12
    const m=g.enemy('guarda',g.p.x+.15,g.p.z-4,99);m.hp=m.max=500;m.stun=5;g.mobs.push(m)
    g.equip('fire');const frames=[],before=g.p.mana,casts=g.data.spells
    g.action('primary')
    assert.equal(g.data.spells,casts+1)
    function snapshot(){
      if(visual){
        visual.begin(g.time)
        for(const s of g.shots)if(s.kind==='fire'&&s.from===g.p)
          visual.sample(s,v(s.x,s.y,s.z),v(s.x-s.vx*.03,s.y-s.vy*.03,s.z-s.vz*.03),masteryVisualScale(s.rank,s.sublevel),1)
        visual.end(v(g.p.x,g.eye(g.p),g.p.z))
      }
      frames.push({time:g.time,mana:g.p.mana,hp:g.p.hp,cd:g.book.remaining('fire',g.time),target:m.hp,
        shots:g.shots.map(s=>[s.x,s.y,s.z,s.vx,s.vy,s.vz,s.life,s.damage])})
    }
    snapshot()
    const cost=before-g.p.mana
    for(let i=0;i<60;i++){g.tick(fixedStep,{});snapshot()}
    if(visual){assert.equal(visual.stats.accepted,1);assert.equal(visual.stats.effects,0)}
    return {cost,damage:500-m.hp,frames,casts:g.data.spells}
  }finally{
    visual?.dispose();g?.disposeMotion();Math.random=beforeRandom
    if(beforeStorage)Object.defineProperty(globalThis,'localStorage',beforeStorage);else delete globalThis.localStorage
  }
}
test('actual seeded Game: new visual flight does not modify accepted cost, cooldown, hit, damage or shot path',()=>{
  const a=trace(false),b=trace(true);assert.deepEqual(a,b);assert.equal(b.cost,12);assert.equal(b.damage,36)
})

test('two own terminal shots in the same tick retire independently; redisplay does not replay',()=>{
  const scene=new Scene(),p=brasaFlightPresenter(scene,1),a={},b={}
  p.begin(0);p.sample(a,v(1,2,3),v(1,2,2),1,1);p.sample(b,v(2,2,3),v(2,2,2),1.1,1);p.end(v(0,0,20))
  assert.notEqual(p.inspect(a).id,p.inspect(b).id);assert.equal(p.stats.effects,2)
  p.begin(fixedStep);p.end(v(0,0,20))
  assert.equal(p.inspect(a),null);assert.equal(p.inspect(b),null);assert.equal(p.stats.effects,0)
  p.begin(fixedStep);p.end(v(0,0,20))
  assert.equal(p.stats.accepted,2);assert.equal(p.stats.effects,0);assert.equal(p.stats.particles,0)
  p.dispose()
})
test('historical lab A is an explicit trusted caller, no replacement pool; no live query state',()=>{
 const scene=new Scene(),hero=rig(),camera=new PerspectiveCamera(65,1,.05,200)
 scene.add(hero);camera.position.set(0,1.6,2);camera.lookAt(0,1,-4);camera.updateMatrixWorld()
 const a=magicEffects(scene,hero,1,undefined,{historicalFlight:true}),p={hp:100,equipped:'sword',shield:false,swing:0,charge:0,cast:0,wardUntil:0}
 const shot={kind:'fire',from:p,x:0,y:1,z:-3,vx:0,vy:0,vz:-23,life:3.2,rank:1,sublevel:1}
 a.draw({p,time:1,links:[],mobs:[],shots:[shot],field:{height:()=>0}},camera,1,fixedStep)
 assert.ok(a.stats.count>0);assert.equal(a.brasaFlightStats,null);a.dispose()
})

test('same bounded graph handle and elapsed clock survives exact accepted heavy charge→flight, cancellation and rebase',()=>{
 const p=brasaFlightPresenter(new Scene(),1), focus=v(0,1,-.5), args={focus,l:v(-.2,1,-.5),r:v(.2,1,-.5),tip:v(0,1.1,-.5),tip2:v(.03,1.06,-.5),level:1,gain:1,phase:1,projection:1}
 for(let i=0;i<51;i++){p.begin(i*fixedStep);p.charge(args);p.end(v());assert.equal(p.stats.effects,1)}
 const prepared=p.inspectCharge();assert.ok(prepared.time>.8);assert.equal(prepared.flight,0)
 const shot={heavy:true,practiceToken:{accepted:true},life:3.5}
 p.begin(51*fixedStep);p.sample(shot,v(.2,1,-.6),v(.2,1,-.6),1,1);p.end(v())
 let launched=p.inspect(shot);assert.equal(launched.id,prepared.id);assert.equal(launched.flight,0);assert.deepEqual(launched.launch,prepared.launch);assert.equal(launched.headScale,prepared.headScale);assert.ok(launched.time>prepared.time);assert.equal(p.stats.handoffs,1);assert.equal(p.stats.effects,1)
 p.rebaseZ(-120);assert.equal(p.inspect(shot).launch[2],-120.5)
 for(let i=1;i<=10;i++){shot.life-=fixedStep;p.begin((51+i)*fixedStep);p.sample(shot,v(0,1,-121-i*.2),v(0,1,-120.5),1,1);p.end(v(0,1,-120))}
 launched=p.inspect(shot);assert.equal(launched.id,prepared.id);assert.equal(launched.flight,1);assert.equal(launched.headScale,1);assert.equal(p.stats.lostAnchors,0);assert.equal(p.stats.droppedEffects,0)
 p.begin(62*fixedStep);p.end(v());assert.equal(p.stats.effects,0)
 p.begin(63*fixedStep);p.charge(args);p.end(v());const cancelled=p.inspectCharge().id
 p.begin(64*fixedStep);p.end(v());assert.equal(p.inspectCharge(),null);assert.equal(p.stats.effects,0)
 const bonus={heavy:true,practiceToken:{accepted:true},rankBonus:true,life:3.5}
 p.begin(65*fixedStep);p.sample(bonus,v(),v(),1,1);p.end(v());assert.notEqual(p.inspect(bonus).id,cancelled);assert.equal(p.stats.handoffs,1)
 p.dispose()
})

test('actual Game automatic hold creates one accepted heavy shot and magicEffects preserves earlier charge handle through V; early release cancels without spending',()=>{
 const beforeRandom=Math.random,beforeStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage'),scene=new Scene(),hero=rig(),eye=rig(),overlay=new Scene()
 const cam=new PerspectiveCamera(65,1,.05,200),eyeCam=new PerspectiveCamera(60,1,.025,5)
 scene.add(hero);overlay.add(eye);cam.position.set(0,1.6,2);cam.lookAt(0,1,-5);cam.updateMatrixWorld()
 eyeCam.position.set(0,1.6,0);eyeCam.lookAt(0,1,-5);eyeCam.updateMatrixWorld()
 const vm={active:true,root:eye,scene:overlay,camera:eyeCam},magic=magicEffects(scene,hero,1,vm)
 let g
 try{
  Object.defineProperty(globalThis,'localStorage',{value:{getItem:()=>null,setItem(){},removeItem(){}},configurable:true});Math.random=random(234890)
  g=new Game({...fresh('Brasa continuity',true),seeds:{0:234890}},()=>{});g.mode='play';g.obstacles=[];g.mobs=[];g.friends=[];g.equip('fire')
  const frame=down=>{g.tick(fixedStep,{secondary:down});magic.draw(g,cam,g.time,fixedStep)}
  const base=g.data.spells, initialMana=g.p.mana
  for(let i=0;i<12;i++)frame(true)
  const cancelled=magic.inspectBrasaCharge();assert.ok(cancelled);assert.equal(magic.brasaFlightStats.effects,1)
  frame(false);assert.equal(magic.inspectBrasaCharge(),null);assert.equal(g.data.spells,base);assert.equal(g.p.mana,initialMana);assert.equal(magic.brasaFlightStats.effects,0)
  let id,shot
  for(let i=0;i<54;i++){
   if(i===24)vm.active=false
   frame(true)
   const charge=magic.inspectBrasaCharge()
   if(charge){id??=charge.id;assert.equal(charge.id,id);assert.equal(magic.brasaFlightStats.effects,1);assert.equal(magic.stats.count,0);assert.equal(magic.legacyOverlaySegments,0)}
   shot??=g.shots.find(s=>s.from===g.p&&s.kind==='fire')
   if(shot)break
  }
  assert.ok(shot?.heavy&&shot.practiceToken);assert.notEqual(id,cancelled.id);assert.equal(g.data.spells,base+1)
  assert.equal(magic.inspectBrasaFlight(shot).id,id);assert.equal(magic.brasaFlightStats.handoffs,1);assert.equal(magic.brasaFlightStats.effects,1);assert.equal(magic.inspectBrasaCharge(),null)
  vm.active=true;frame(false);assert.equal(magic.inspectBrasaFlight(shot).id,id);assert.equal(magic.brasaFlightStats.lostAnchors,0)
  magic.reset();assert.equal(magic.brasaFlightStats.effects,0)
 }finally{
  magic.dispose();g?.disposeMotion();Math.random=beforeRandom
  if(beforeStorage)Object.defineProperty(globalThis,'localStorage',beforeStorage);else delete globalThis.localStorage
 }
})
