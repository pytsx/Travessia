import test from 'node:test'
import assert from 'node:assert/strict'
import { createRiverLoop } from '@travessia/engine/river-loop'
import {relief} from '../games/divina-comedia/src/relevo.js'
import {characterController} from '@travessia/engine/character-controller'
import {gameSpec} from '../games/divina-comedia/game.js'
const recipe={version:1,channelInset:.28,rearmDistance:1.15,arrivalInset:.16,mistDistance:5.5,minDepth:.23}
const support={offset:0,normal:{x:0,y:1,z:0}}
test('topology only after native clamp/outward wet motion; preserves heading and velocity, denies dry/blocked/air; reversible anti-loop',()=>{
 const f=relief(0,234890),loop=createRiverLoop(f,recipe),gate=f.bounds.x-.38
 const p={x:gate,z:f.river(gate)+.2,r:.38,y:0,grounded:true,yaw:1.57,pitch:-.03,vx:3.6,vz:.02,vy:0,hp:91,mana:81,cycle:5.3,support:0}
 const previous={x:gate-.04,z:p.z},snapshot={...p},before=loop.mist(p)
 assert.equal(loop.resolve(p,{previous,dx:-.06,validate:()=>support}),null)
 assert.equal(loop.resolve(p,{previous,dx:.06,validate:()=>null}),null);assert.deepEqual(p,snapshot)
 p.grounded=false;assert.equal(loop.resolve(p,{previous,dx:.06,validate:()=>support}),null);p.grounded=true
 p.z=f.river(gate)+f.radius(gate)+3;assert.equal(loop.resolve(p,{previous,dx:.06,validate:()=>support}),null);assert.equal(loop.mist(p),0)
 p.z=snapshot.z;const event=loop.resolve(p,{previous,dx:.06,validate:()=>support})
 assert.equal(event.revision,1);assert.ok(p.x<0);assert.ok(Math.abs((p.z-f.river(p.x))/f.radius(p.x)-event.to.lateral)<1e-7)
 assert.ok(Math.abs(loop.mist(p)-before)<.003);assert.deepEqual({...p,x:snapshot.x,z:snapshot.z},snapshot)
 p.x=-gate;assert.equal(loop.resolve(p,{previous:{x:-gate+.02,z:p.z},dx:-.06,validate:()=>support}),null)
 p.x=-gate+1.3;p.z=f.river(p.x);assert.equal(loop.resolve(p,{previous:{x:p.x-.05,z:p.z},dx:.06,validate:()=>support}),null);assert.equal(loop.blockedSide,0)
 p.x=-gate;p.z=f.river(p.x);const back=loop.resolve(p,{previous:{x:p.x+.04,z:p.z},dx:-.06,validate:()=>support});assert.equal(back.revision,2);assert.ok(p.x>0)
})
test('actual Rapier step at native edge, single movement and both transitions with valid destination support',()=>{
 const f=relief(0,234890),loop=createRiverLoop(f,recipe),motion=characterController(gameSpec,f,{resolution:gameSpec.rules.collisionResolution})
 try{
  motion.sync([]);const count=motion.terrainCount,r=.38,gate=56-r
  const body={x:54.8,z:f.river(54.8),y:0,support:0,vy:0,r,grounded:true,vx:3,vz:0,yaw:Math.PI/2,pitch:0}
  const validate=target=>{const hit=motion.surfaces.sample(target,.65,.65);if(!hit||hit.normal.y<.7||Math.abs(hit.point.y-target.y)>.16)return null;const y=hit.point.y;if(motion.toolOcclusion({x:target.x,y:y+r+.055,z:target.z},{x:target.x,y:y+1.8-r,z:target.z},r-.03))return null;return {offset:hit.point.y-target.y,normal:hit.normal}}
  let wraps=[]
  const step=dx=>{const previous={x:body.x,z:body.z};motion.step(body,1/60,{dx,dz:0});const event=loop.resolve(body,{previous,dx,validate});if(event)wraps.push(event)}
  for(let i=0;i<40&&wraps.length===0;i++)step(.075)
  assert.equal(wraps.length,1);assert.equal(wraps[0].from.x,gate);assert.ok(body.x<-55);const arrival=body.x
  for(let i=0;i<22;i++)step(.075)
  assert.ok(body.x>arrival+1.2);assert.ok(body.grounded);assert.equal(loop.blockedSide,0)
  for(let i=0;i<45&&wraps.length===1;i++)step(-.075)
  assert.equal(wraps.length,2);assert.equal(wraps[1].from.x,-gate);assert.ok(body.x>55);assert.equal(motion.terrainCount,count)
  for(let i=0;i<20;i++)step(-.075)
  assert.ok(body.x<54.5);assert.ok(body.grounded);assert.equal(wraps.length,2);assert.equal(body.yaw,Math.PI/2);assert.equal(body.vx,3)
 }finally{motion.dispose()}
})

test('actual Game tick action and one river-loop receipt per accepted passage preserve quest and actor identity',async()=>{
 const {Game}=await import('../games/divina-comedia/src/jogo.js'),{fresh}=await import('../games/divina-comedia/src/memoria.js')
 const events=[],g=new Game({...fresh('Loop test',true),seeds:{0:234890}},(type,data)=>{if(type==='river-loop')events.push(data)})
 try{
  await g.prepareMotion();g.mode='play';assert.ok(g.riverLoop,'ordinary Selva creates the approved loop without a query')
  const p=g.p,level=g.level,field=g.field,obstacles=g.obstacles
  Object.assign(p,{x:54.5,z:field.river(54.5),y:0,support:0,deck:0,vx:0,vz:0,vy:0,yaw:Math.PI/2,pitch:-.04,grounded:true,dash:0,swing:0,push:null})
  const count=g.character.terrainCount,progress=JSON.stringify([g.data.chapter,g.data.kills,g.data.stars,g.level.taken,g.level.dead])
  for(let i=0;i<100&&!events.length;i++)g.tick(1/60,{z:1})
  assert.equal(events.length,1);assert.equal(g.p,p);assert.equal(g.level,level);assert.equal(g.field,field);assert.equal(g.obstacles,obstacles)
  const arrived=p.x;for(let i=0;i<35&&g.riverLoop.blockedSide;i++)g.tick(1/60,{z:1})
  assert.ok(p.x>arrived+1);assert.equal(g.riverLoop.blockedSide,0);assert.equal(p.yaw,Math.PI/2)
  for(let i=0;i<100&&events.length===1;i++)g.tick(1/60,{z:-1})
  assert.equal(events.length,2);assert.ok(p.x>55);assert.equal(g.character.terrainCount,count);assert.equal(JSON.stringify([g.data.chapter,g.data.kills,g.data.stars,g.level.taken,g.level.dead]),progress)
 }finally{g.disposeMotion()}
})

test('default all eight actual native river/ice channels; query mode is one shared explicit legacy/visual/topology choice',async()=>{
 const {riverMode,gameRiverLoop}=await import('../games/divina-comedia/src/river-loop.js')
 const {continuationFor}=await import('../games/divina-comedia/src/paisagem.js')
 const g={i:0,field:relief(0,234890)}
 assert.equal(riverMode(g,''),'loop');assert.ok(gameRiverLoop(g));assert.ok(continuationFor(g))
 for(const search of ['?riverLoop=0','?riverContinuation=0','?riverLoop=0&riverContinuation=1'])assert.equal(riverMode(g,search),'legacy')
 assert.equal(riverMode(g,'?riverContinuation=1'),'visual');assert.equal(riverMode(g,'?riverLoop=1'),'loop')
 for(let i=1;i<8;i++){const other={i,field:relief(i,234890)};assert.equal(riverMode(other,'?riverLoop=1'),'loop');assert.ok(gameRiverLoop(other));assert.ok(continuationFor(other))}
 assert.equal(gameRiverLoop({...g,connection:{active:true}}),null)
})
