import test from 'node:test'
import assert from 'node:assert/strict'
import {createRiverLoop} from '@travessia/engine/river-loop'
import {relief} from '../games/divina-comedia/src/relevo.js'
import {characterController,prepareCharacters} from '@travessia/engine/character-controller'
import {gameSpec} from '../games/divina-comedia/game.js'

await prepareCharacters()
const profile={version:1,channelInset:.28,rearmDistance:1.15,arrivalInset:.16,mistDistance:5.5,minDepth:.23}
const R=.38,gate=56-R,startX=54.4,arrivalX=-(gate-profile.arrivalInset)
function journey({chapter=0,seed,sourceDeck=false,destinationDeck=false,legacy=false}){
 const f=relief(chapter,seed),ice=f.frozen
 const loopField={...f};if(legacy)delete loopField.surface
 const loop=createRiverLoop(loopField,{...profile,minDepth:ice?.04:.23},{surface:ice?'frozen':'liquid'})
 const motion=characterController(gameSpec,f,{resolution:gameSpec.rules.collisionResolution})
 try{
  const z=f.river(startX),sourceTop=Math.max(...[54,54.4,55,gate,56].map(q=>f.surface(q)))+.45,
   destinationTop=f.surface(arrivalX)+.12,solids=[]
  if(sourceDeck)solids.push({id:'source-platform',x:55,z,halfX:2,halfZ:1.5,bottom:sourceTop-.25,top:sourceTop})
  if(destinationDeck)solids.push({id:'destination-platform',x:arrivalX,z:f.river(arrivalX),halfX:1.5,halfZ:1.5,bottom:destinationTop-.25,top:destinationTop})
  motion.sync(solids)
  const body={x:startX,z,y:sourceDeck?sourceTop-f.height(startX,z)+.03:0,support:0,vy:0,r:R,grounded:!sourceDeck,vx:3,vz:0,yaw:Math.PI/2,pitch:0}
  for(let i=0;i<60;i++)motion.step(body,1/60,{dx:0,dz:0})
  assert(body.grounded)
  let calls=0,support=null,rejected=null,accepted=null,atMouth=null
  const validate=target=>{
   calls++
   const hit=motion.surfaces.sample(target,.65,.65)
   if(!hit||hit.normal.y<.7||Math.abs(hit.point.y-target.y)>.16)return null
   const y=hit.point.y
   if(motion.toolOcclusion({x:target.x,y:y+R+.055,z:target.z},{x:target.x,y:y+1.8-R,z:target.z},R-.03))return null
   support={offset:hit.point.y-target.y,normal:hit.normal}
   return support
  }
  for(let i=0;i<50;i++){
   const previous={x:body.x,z:body.z}
   motion.step(body,1/60,{dx:.05,dz:0})
   const before={...body},priorRevision=loop.revision
   const event=loop.resolve(body,{previous,dx:.05,validate})
   if(before.x>=gate-1e-5)atMouth={before,depth:f.depth(before.x,before.z),ground:f.height(before.x,before.z),surface:f.surface(before.x),submerged:f.submerged(before,0)}
   if(event){accepted={event,body:{...body}};break}
   assert.deepEqual(body,before,'refusal changes no accepted motion state')
   assert.equal(loop.revision,priorRevision)
   if(atMouth)rejected=atMouth
  }
  return {accepted,rejected,atMouth,support,calls,revision:loop.revision}
 }finally{motion.dispose()}
}
test('real wet mouths do not wrap dry raised native support, and actual wet control is unchanged for legacy callers lacking a surface port',()=>{
 for(const seed of [234890,234891,42]){
  const dry=journey({seed,sourceDeck:true}),wet=journey({seed}),legacy=journey({seed,legacy:true})
  assert(dry.atMouth?.before.grounded&&dry.atMouth.before.y===0)
  assert(dry.atMouth.before.support>1&&dry.atMouth.ground+dry.atMouth.before.support>dry.atMouth.surface+.4&&dry.atMouth.submerged===0)
  assert(dry.rejected&&!dry.accepted&&dry.revision===0&&dry.calls===0,'dry split-support source must not wrap')
  assert(wet.accepted&&wet.revision===1)
  assert.deepEqual(wet.accepted,legacy.accepted,'native wet response exactly matches legacy aperture')
 }
})
test('native frozen mouth requires actual ice support at both ends, elevated colliders do not qualify',()=>{
 for(const seed of [234893,234894,42]){
  const source=journey({chapter:3,seed,sourceDeck:true}),destination=journey({chapter:3,seed,destinationDeck:true}),ice=journey({chapter:3,seed})
  assert(source.atMouth?.before.grounded&&source.atMouth.ground+source.atMouth.before.support>source.atMouth.surface+.4)
  assert(source.rejected&&!source.accepted&&source.revision===0&&source.calls===0)
  assert(destination.atMouth?.before.grounded&&destination.support&&Math.abs(destination.support.offset-.12)<.001&&destination.support.normal.y>.99)
  assert(destination.rejected&&!destination.accepted&&destination.revision===0&&destination.calls>0,'native target above ice must not wrap')
  assert(ice.accepted&&ice.revision===1)
 }
})
