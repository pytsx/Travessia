import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene,PerspectiveCamera,Vector3,Color} from '@travessia/engine/three'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {worldFeedbackPresenter,worldFeedbackRecipes} from '../src/vfx-adoption/world-feedback.js'

const fixture=i=>{
  const g=new Game({...fresh('VFX feedback',i!==5),chapter:i,seeds:{[i]:234890+i}})
  g.mode='play';g.time=20
  const scene=new Scene(),camera=new PerspectiveCamera(70,16/9,.1,365)
  camera.position.set(1,5,8);camera.lookAt(0,3,0);camera.updateMatrixWorld(true)
  const fx=worldFeedbackPresenter(scene,2)
  return {g,scene,camera,fx}
}
const close=(a,b,epsilon=1e-5)=>assert(Math.abs(a-b)<epsilon,`${a} vs ${b}`)
const data=scene=>{
  const mesh=scene.getObjectByName('VFX 3'),g=mesh.geometry
  const array=g.attributes.startRadius.data.array
  return Array.from({length:g.instanceCount},(_,i)=>Array.from(array.slice(i*12,i*12+12)))
}
test('real NPC wind emits same radius/center/tint on native streak geometry; no cue on upright creature, death or reset',()=>{
  const {g,scene,camera,fx}=fixture(0)
  try{
    const actor=g.mobs.find(m=>!m.boss);assert(actor)
    g.mobs=[actor];actor.wind=.65;actor.tint='ice'
    const before=structuredClone({hp:actor.hp,wind:actor.wind,x:actor.x,z:actor.z,y:actor.y})
    fx.draw(g,camera,3,1/60)
    assert(fx.has(actor,'wind'));assert.equal(fx.stats.effects,1)
    assert.deepEqual({hp:actor.hp,wind:actor.wind,x:actor.x,z:actor.z,y:actor.y},before)
    const expected=new Vector3(actor.x,g.eye(actor)+.24,actor.z),tint=new Color('#39ceff'),rows=data(scene)
    assert.equal(rows.length,24)
    for(const row of rows){
      close(new Vector3(...row.slice(0,3)).distanceTo(expected),.16+actor.wind*.38)
      close(row[3],.034);close(row[8],tint.r);close(row[9],tint.g);close(row[10],tint.b);close(row[11],.88)
    }
    const firstId=fx.inspect(actor,'wind').id
    actor.wind=.2;fx.draw(g,camera,3.1,1/60);assert.equal(fx.inspect(actor,'wind').id,firstId)
    actor.postureFrame={state:'rise'};fx.draw(g,camera,3.2,1/60)
    assert.equal(fx.has(actor,'wind'),false);assert.equal(data(scene).length,0)
    actor.postureFrame={state:'patrol'};fx.draw(g,camera,3.3,1/60)
    assert(fx.has(actor,'wind'));actor.hp=0;fx.draw(g,camera,3.4,1/60)
    assert.equal(fx.stats.effects,0);assert.equal(data(scene).length,0)
    fx.reset();assert.equal(fx.stats.tracked,0)
  }finally{fx.dispose();g.disposeMotion()}
  assert.equal(scene.children.length,0)
})
test('guardian real accepted plan/exposed transitions select same current state; no duplicate or replay on cancellation',()=>{
  const {g,scene,camera,fx}=fixture(0)
  try{
    const b=g.boss;g.mobs=[b];b.duel.enter(g,b);b.duel.plan(g,b)
    assert(b.duel.cast)
    fx.draw(g,camera,4,1/60)
    assert(fx.has(b,'guardian'));const a=fx.inspect(b,'guardian')
    close(a.channels.charge,1);close(a.anchors.center[1],g.eye(b)+.95)
    assert.equal(data(scene).length,31)
    b.duel.breakGuard(g,b,'test',2.6);assert.equal(b.duel.cast,null)
    fx.draw(g,camera,4.1,1/60)
    assert(fx.has(b,'guardian'));const q=fx.inspect(b,'guardian')
    assert.notEqual(q.id,a.id);assert.equal(q.channels.charge,0);assert.equal(fx.stats.effects,1)
    g.time=b.duel.exposed+1;fx.draw(g,camera,4.2,1/60)
    assert.equal(fx.has(b,'guardian'),false);assert.equal(fx.stats.effects,0)
  }finally{fx.dispose();g.disposeMotion()}
})
test('Carcereiro actual duel nodes and warning preserve accepted visibility; scene lifecycle and rebase remain bounded',()=>{
  const {g,scene,camera,fx}=fixture(3)
  try{
    const b=g.boss,d=b.duel;g.mobs=[b];d.enter(g,b);b.phase=2;d.enter(g,b)
    assert(d.frost&&d.nodes.length)
    const node=d.nodes[0],wave={x:b.x,z:b.z,at:g.time+1,r:0};d.rings.push(wave)
    const expected=g.field.height(node.x,node.z)+.12
    fx.draw(g,camera,5,1/60)
    assert(fx.has(node,'nodeBase')&&fx.has(node,'frostLinks'));assert(fx.has(wave,'frostWarning'))
    assert(fx.has(b,'frostCrown'));assert.equal(fx.inspect(b,'frostCrown').channels.count,8)
    close(fx.inspect(node,'nodeBase').anchors.base[1],expected)
    assert.equal(fx.has(node,'nodeLink'),g.canSee(node,b))
    const before=fx.inspect(node,'nodeBase').anchors.base
    fx.rebaseZ(-40);close(fx.inspect(node,'nodeBase').anchors.base[2],before[2]-40)
    // The same real node becomes used; a frost device is hidden unless exposed.
    node.used=true;d.exposed=g.time-1;g.time=wave.at+1
    fx.draw(g,camera,6,1/60)
    assert(!fx.has(node,'nodeBase')&&!fx.has(node,'frostLinks')&&!fx.has(node,'nodeLink')&&!fx.has(wave,'frostWarning'))
    wave.r=3.2;fx.draw(g,camera,6.1,1/60)
    assert(fx.has(wave,'frostWave'));assert.equal(fx.inspect(wave,'frostWave').channels.segments,36)
    fx.reset();assert.equal(fx.stats.effects,0);assert.equal(data(scene).length,0)
  }finally{fx.dispose();g.disposeMotion()}
})
test('memory and budget rejection leave explicit fallback rather than invisible objective; persistent visual factory is bounded',()=>{
  const {g,scene,camera,fx}=fixture(5)
  try{
    assert(g.trial);g.mobs=[];g.trial.follow();const memory=g.trial.memory
    const hand=new Vector3(g.p.x,g.eye(g.p),g.p.z)
    fx.draw(g,camera,5,1/60,hand)
    assert(fx.has(memory,'memoryCore')&&fx.has(memory,'memoryArc')&&fx.has(memory,'memoryLink'))
    assert.equal(fx.stats.effects,3)
    // Duration is only a bounded factory slot lifetime, not game memory expiry.
    for(let i=0;i<62;i++)fx.draw(g,camera,6+i,1,hand)
    assert(fx.has(memory,'memoryCore')&&fx.has(memory,'memoryArc')&&fx.has(memory,'memoryLink'))
    assert.equal(fx.stats.effects,3);assert.equal(fx.stats.particles,0)
    g.p.x+=10;fx.draw(g,camera,70,1/60,hand)
    assert(fx.has(memory,'memoryCore')&&!fx.has(memory,'memoryLink'))
    const small=worldFeedbackPresenter(scene,0,{capacity:1})
    try{
      g.p.x-=10;small.draw(g,camera,71,1/60,hand)
      assert(small.has(memory,'memoryCore')&&!small.has(memory,'memoryLink'));assert.equal(small.stats.rejected,2)
    }finally{small.dispose()}
    g.trial.memory=null;fx.draw(g,camera,72,1/60,hand)
    assert.equal(fx.stats.effects,0)
    assert(Object.values(worldFeedbackRecipes).every(Boolean))
  }finally{fx.dispose();g.disposeMotion()}
})

test('NPC aegis and frozen/bound preserve exact partial arcs, phase, priority and expiry',()=>{
 const {g,scene,camera,fx}=fixture(0)
 try{
  const m=g.mobs.find(x=>!x.boss);g.mobs=[m]
  m.wind=0;m.aegis=g.time+2;m.frozenUntil=g.time+2;m.boundUntil=g.time+5
  const t=3.2
  fx.draw(g,camera,t,1/60)
  assert(fx.has(m,'aegis')&&fx.has(m,'status'))
  const rows=data(scene);assert.equal(rows.length,86)
  const origin=new Vector3(m.x,g.eye(m)-.44,m.z)
  const point=(r,angle,y)=>origin.clone().add(new Vector3(r*Math.cos(angle),y,r*Math.sin(angle)))
  close(new Vector3(...rows[0].slice(0,3)).distanceTo(point(.87,t*4,0)),0)
  close(new Vector3(...rows[21].slice(4,7)).distanceTo(point(.87,t*4+4,0)),0)
  close(rows[0][3],.05);close(rows[0][11],.86)
  const ice=new Color('#39ceff'),pull=new Color('#33edb1')
  close(rows[66][8],ice.r);close(rows[66][9],ice.g);close(rows[66][10],ice.b)
  g.time+=3
  fx.draw(g,camera,t+.1,1/60)
  assert(!fx.has(m,'aegis')&&fx.has(m,'status'));const rest=data(scene)
  assert.equal(rest.length,20);close(rest[0][8],pull.r);close(rest[0][9],pull.g);close(rest[0][10],pull.b)
  g.time+=3;fx.draw(g,camera,t+.2,1/60);assert(!fx.has(m,'status'));assert.equal(data(scene).length,0)
 }finally{fx.dispose();g.disposeMotion()}
})
