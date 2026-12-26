import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
import {Vector3} from 'three'
import { defineHandInteraction, handInteractionPhase, handInteractionAnchor, mirrorHandInteraction, resolveActionHands, resolveRankInteraction } from '../engine/src/spell-hands.js'

const make=(activeHands=['l','r'])=>defineHandInteraction({
  activeHands,markers:{prepared:.30,released:.55,recover:.8},
  phases:[0,.3,.55,1].map(at=>({at,hands:Object.fromEntries(activeHands.map(side=>[side,{position:[side==='l'?.16:-.16,.12,.34],normal:[side==='l'?-1:1,0,0]}]))})),
})
test('generic hand slots and phase markers are data-only, bounded, immutable and consume existing clock',()=>{
 const profile=make()
 assert.ok(Object.isFrozen(profile.phases[0].hands.l.position))
 assert.equal(handInteractionPhase({handInteraction:profile,magic:true,charge:1}).phase,.3)
 const held=handInteractionPhase({handInteraction:profile,magic:true,charge:1}),released=handInteractionPhase({handInteraction:profile,magic:true,heavy:true,casting:true,castPhase:0})
 assert.equal(held.phase,released.phase);assert.equal(held.gain,released.gain)
 const anchor=new Vector3();assert.ok(handInteractionAnchor(held,{l:new Vector3(1,0,0),r:new Vector3(-1,0,0)},anchor));assert.deepEqual(anchor.toArray(),[0,0,0])
 assert.equal(handInteractionPhase({handInteraction:profile,magic:true,casting:true,castPhase:.55}).stage,'release')
 assert.equal(handInteractionPhase({handInteraction:profile,magic:true,casting:true,castPhase:1}).gain,0)
 assert.equal(handInteractionPhase({handInteraction:profile,magic:true,armed:true,charge:1}),null)
 assert.equal(handInteractionPhase({handInteraction:profile,magic:true}),null)
 assert.deepEqual(make(['r']).activeHands,['r'])
 const mirrored=mirrorHandInteraction(make(['r']));assert.deepEqual(mirrored.activeHands,['l']);assert.equal(mirrored.phases[0].hands.l.position[0],.16)
 assert.deepEqual(resolveActionHands(),{weapon:'r',magic:'l'});assert.deepEqual(resolveActionHands({weapon:'r',magic:'r'}),{weapon:'r',magic:'r'});assert.throws(()=>resolveActionHands({weapon:'x',magic:'r'}))
 const quick=defineHandInteraction({...profile,castFromPrepared:true})
 const quickState=handInteractionPhase({handInteraction:quick,magic:true,casting:true,castPhase:.10})
 assert.ok(quickState.phase>quick.markers.prepared)
 assert.equal(quickState.gain,1)
 assert.equal(mirrorHandInteraction(quick).castFromPrepared,true)
 assert.throws(()=>defineHandInteraction({...profile,castFromPrepared:'yes'}))
 const fingers=defineHandInteraction({...profile,fingerWeights:{l:{index:.15,ring:.9}}})
 assert.deepEqual(mirrorHandInteraction(fingers).fingerWeights.r,{index:.15,ring:.9})
 assert.ok(Object.isFrozen(fingers.fingerWeights.l))
 assert.throws(()=>defineHandInteraction({...profile,fingerWeights:{l:{index:1.1}}}))
 assert.throws(()=>defineHandInteraction({...profile,fingerWeights:{l:{fake:.2}}}))
 assert.equal(resolveRankInteraction({1:profile,2:{tap:fingers,hold:quick}},2,'hold'),quick)
 assert.equal(resolveRankInteraction({1:profile,2:{tap:fingers}},2,'hold'),fingers)
 assert.equal(resolveRankInteraction({1:profile},99),profile)
 assert.throws(()=>make(['l','l']))
 assert.throws(()=>defineHandInteraction({activeHands:['l'],markers:{prepared:.8,released:.2,recover:.9},phases:[]}))
})
test('native authored rigs coordinate both palms, preserve limb lengths, support single slot and stable rest',async()=>{
 const {outputFiles:[out]}=await build({
  stdin:{resolveDir:process.cwd(),contents:`
   import * as T from 'three'
   import {actors,humanRig,humanMotion} from './engine/src/humans.js'
   import {handInteractionSampler,defineHandInteraction} from './engine/src/spell-hands.js'
   import {palmOffset} from './engine/src/upper-body.js'
   import {spellPresentations} from './games/divina-comedia/src/spell-presentation.js'
   const data=await actors(), results=[]
   const q=b=>b.quaternion.toArray()
   const snapshot=rig=>Object.values(rig.bones).map(b=>[...b.position.toArray(),...b.scale.toArray(),...q(b)])
   const len=(rig,side)=>{
      const p=['upperarm_','lowerarm_','hand_'].map(n=>rig.bones[n+side].getWorldPosition(new T.Vector3()))
      return [p[0].distanceTo(p[1]),p[1].distanceTo(p[2])]
   }
   const palm=(rig,side)=>palmOffset(side).applyMatrix4(rig.bones['hand_'+side].matrixWorld)
   const generic=defineHandInteraction({activeHands:['r'],phases:[0,1].map(at=>({at,hands:{r:{position:[-.19,.1,.35],normal:[1,0,0]}}}))})
   for(const source of [data.man,data.woman]) {
     const rig=humanRig(new T.Group(),source),motion=humanMotion(rig,data.clips,{keys:['idle']})
     const apply=handInteractionSampler(rig.bones,data.clips)
     const reset=()=>{motion.sample({idle:1},0,null);rig.root.updateWorldMatrix(true,true)}
     const initial=[...len(rig,'l'),...len(rig,'r')]
     reset();const base=snapshot(rig)
     const inactive=apply({magic:true,handInteraction:generic})===false&&JSON.stringify(snapshot(rig))===JSON.stringify(base)
     apply({magic:true,handInteraction:generic,charge:1})
     const leftUnchanged=q(rig.bones.hand_l).every((v,i)=>Math.abs(v-base[Object.values(rig.bones).indexOf(rig.bones.hand_l)][6+i])<1e-8)
     for(const [name,profile] of Object.entries(spellPresentations)){
       const sample=input=>{reset();apply({magic:true,handInteraction:profile,...input});return {
         pose:snapshot(rig),palms:['l','r'].map(s=>palm(rig,s).toArray()),lengths:[...len(rig,'l'),...len(rig,'r')],
       }}
       const prep=sample({charge:1}),repeat=sample({charge:1}),release=sample({casting:true,castPhase:profile.markers.released}),recover=sample({casting:true,castPhase:.70})
       const dist=(x,a,b)=>new T.Vector3(...x.palms[a]).distanceTo(new T.Vector3(...x.palms[b]))
       const handMoves=prep.palms.map((p,i)=>new T.Vector3(...p).distanceTo(new T.Vector3(...release.palms[i])))
       const lengths=[prep,release,recover].every(p=>p.lengths.every((v,i)=>Math.abs(v-initial[i])<.0001))
       const translations=[prep,release,recover].every(p=>p.pose.every((row,i)=>row.slice(0,6).every((v,j)=>Math.abs(v-base[i][j])<1e-8)))
       results.push({name,inactive,leftUnchanged,stable:JSON.stringify(prep.pose)===JSON.stringify(repeat.pose),lengths,translations,
         convergence:dist(prep,0,1),releaseDistance:dist(release,0,1),recoverDistance:dist(recover,0,1),handMoves,
         prep:prep.palms,release:release.palms,recover:recover.palms})
     }
   }
   export {results}
  `},loader:{'.gz':'binary','.webp':'empty'},bundle:true,write:false,platform:'node',format:'esm',
 })
 const {results}=await import('data:text/javascript;base64,'+Buffer.from(out.contents).toString('base64'))
 assert.equal(results.length,6)
 for(const r of results){
  assert.ok(r.inactive&&r.leftUnchanged&&r.stable&&r.lengths&&r.translations,JSON.stringify(r))
  assert.ok(r.convergence>.10&&r.convergence<.66,JSON.stringify(r))
  assert.ok(r.handMoves.every(m=>m>.025),JSON.stringify(r))
  if(r.name==='fire'){assert.ok(r.convergence<.30&&r.releaseDistance>r.convergence,JSON.stringify(r))}
  if(r.name==='ice'){assert.ok(r.convergence>.38&&r.releaseDistance>r.convergence,JSON.stringify(r));assert.ok(r.release.every((p,i)=>p[2]>r.prep[i][2]+.04),JSON.stringify(r))}
  if(r.name==='pull'){assert.ok(r.recover[0][2]<r.release[0][2]-.06,JSON.stringify(r));assert.ok(r.recover[1][2]>r.recover[0][2]+.09,JSON.stringify(r))}
 }
})

test('camera-local native viewmodel and world rig consume the same phase but render two active palms',async()=>{
 const {outputFiles:[out]}=await build({
  stdin:{resolveDir:process.cwd(),contents:`
   import * as T from 'three'
   import {actors,humanRig,humanMotion,firstPersonViewmodel} from './engine/src/humans.js'
   import {playerGestures} from './engine/src/gestures.js'
   import {palmOffset} from './engine/src/upper-body.js'
   import {spellPresentations} from './games/divina-comedia/src/spell-presentation.js'
   const data=await actors(),rows=[]
   const gait={speed:0,move:0,run:0,phase:0,bank:0}
   for(const [name,profile] of Object.entries(spellPresentations)){
    const rig=humanRig(new T.Group(),data.man),motion=humanMotion(rig,data.clips,{keys:['idle']})
    const view=firstPersonViewmodel(rig,data.clips);view.resize(16/10)
    const world=playerGestures(rig.bones,data.clips)
    for(const phase of [0,profile.markers.prepared,profile.markers.released]){
     motion.sample({idle:1},0,null)
     const input={magic:true,armed:false,casting:true,heavy:phase===0,castPhase:phase,handInteraction:profile,actionHands:{weapon:'r',magic:'r'},pitch:0,yaw:0}
     view.capture(1/60,gait,input,false)
     world(1/60,gait,input)
     rig.root.updateWorldMatrix(true,true)
     const palms=['l','r'].map(s=>palmOffset(s).applyMatrix4(view.bones['hand_'+s].matrixWorld))
     const third=['l','r'].map(s=>palmOffset(s).applyMatrix4(rig.bones['hand_'+s].matrixWorld))
     const ndc=palms.map(p=>p.clone().project(view.camera).toArray())
     rows.push({name,phase,ndc,distance:palms[0].distanceTo(palms[1]),worldDistance:third[0].distanceTo(third[1])})
    }
    view.dispose()
   }
   export {rows}
  `},loader:{'.gz':'binary','.webp':'empty'},bundle:true,write:false,platform:'node',format:'esm',
 })
 const {rows}=await import('data:text/javascript;base64,'+Buffer.from(out.contents).toString('base64'))
 assert.equal(rows.length,9)
 for(const r of rows){
  assert.ok(r.ndc.every(p=>p.every(Number.isFinite)&&p[2]>=-1&&p[2]<=1&&Math.abs(p[0])<=1&&Math.abs(p[1])<=1),JSON.stringify(r))
  assert.ok(Math.abs(r.distance-r.worldDistance)<.08,JSON.stringify(r))
 }
})

test('configurable dominant hand moves equipped magic to the chosen slot, retaining the exact legacy sword pose',async()=>{
 const {outputFiles:[out]}=await build({
  stdin:{resolveDir:process.cwd(),contents:`
   import * as T from 'three'
   import {actors,humanRig,firstPersonViewmodel} from './engine/src/humans.js'
   import {palmOffset} from './engine/src/upper-body.js'
   const data=await actors(),gait={speed:0,move:0,run:0,phase:0,bank:0}
   const sample=input=>{
    const rig=humanRig(new T.Group(),data.man),v=firstPersonViewmodel(rig,data.clips)
    v.resize(16/10)
    v.capture(1/60,gait,{pitch:0,yaw:0,...input},false)
    const palms=['l','r'].map(s=>palmOffset(s).applyMatrix4(v.bones['hand_'+s].matrixWorld).project(v.camera).toArray())
    const pose=Object.values(v.bones).map(b=>b.quaternion.toArray())
    v.dispose()
    return {palms,pose}
   }
   export const result={
     legacyMagic:sample({magic:true}),rightMagic:sample({magic:true,actionHands:{weapon:'r',magic:'r'}}),
     legacySword:sample({armed:true,guard:true,attackPhase:.45}),
     rightSword:sample({armed:true,guard:true,attackPhase:.45,actionHands:{weapon:'r',magic:'r'}}),
     leftConfigured:sample({armed:true,attackPhase:.45,actionHands:{weapon:'l',magic:'l'}}),
   }
  `},loader:{'.gz':'binary','.webp':'empty'},bundle:true,write:false,platform:'node',format:'esm',
 })
 const {result:r}=await import('data:text/javascript;base64,'+Buffer.from(out.contents).toString('base64'))
 assert.deepEqual(r.legacySword.pose,r.rightSword.pose)
 assert.ok(r.rightMagic.palms[1][1]>r.legacyMagic.palms[1][1]+.15,JSON.stringify(r.rightMagic.palms))
 assert.ok(r.rightMagic.palms[0][1]<r.legacyMagic.palms[0][1]-.05,JSON.stringify(r.rightMagic.palms))
 assert.ok(r.leftConfigured.pose.every(q=>q.every(Number.isFinite)))
})
