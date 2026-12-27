import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'

// Native clip, real extended skin, repeated fixed time, pool reset and
// uneven floor. Resetting the rig must not cause the mixer to skip writes.
test('seated creature keeps the authored pose and grounded palms on every sample and re-entry',async()=>{
 const {outputFiles:[out]}=await build({stdin:{resolveDir:process.cwd(),contents:`
  import * as T from 'three'
  import {actors,humanRig,skin,fixedClipPose} from './engine/src/humans.js'
  import {createQuadrupedPresentation,extendedCreatureProfile} from './engine/src/quadruped-presentation.js'
  import {proportionHumanoid,creatureArmProportion} from './engine/src/humanoid-proportion.js'
  const data=await actors(),s=proportionHumanoid(data.man,creatureArmProportion),checks=[]
  for(const scale of [1,1.24])for(const slope of [0,.12]){
   const actor=new T.Group();actor.scale.setScalar(scale)
   const rig=humanRig(actor,s),mesh=skin(rig.root,rig.skeleton,s.points,s.joints,s.weights,s.indices,null,new T.MeshBasicMaterial())
   const clip=data.clips['sit-idle'],floor=(x,z)=>slope*z
   const pose=createQuadrupedPresentation({rig,mesh,floor,profile:extendedCreatureProfile,sampleSeated:fixedClipPose(rig,clip,clip.duration*.25)})
   for(let i=0;i<14;i++){
    if(i===7){pose.apply({state:'patrol',speed:0});pose.reset();actor.position.set(3,floor(3,2),2);actor.rotation.y=.6;actor.updateMatrixWorld(true)}
    const state=pose.apply({state:'seated',distance:0,speed:0,progress:0,elapsed:i/60,dt:1/60})
    const points=Object.fromEntries(['hand_l','hand_r','upperarm_l','upperarm_r','Head'].map(n=>[n,actor.worldToLocal(rig.bones[n].getWorldPosition(new T.Vector3())).toArray()]))
    checks.push({scale,slope,i,state,points})
   }
  }
  export {checks}
 `},loader:{'.gz':'binary','.webp':'empty'},bundle:true,write:false,platform:'node',format:'esm'})
 const {checks}=await import('data:text/javascript;base64,'+Buffer.from(out.contents).toString('base64'))
 assert.equal(checks.length,56)
 for(const {state,points,scale} of checks){
  assert.ok(state.available)
  assert.equal(Object.keys(state.slots).length,4)
  for(const v of Object.values(state.slots)){assert.ok(v.planted);assert.ok(Math.abs(v.clearance)<.004*scale);assert.ok(v.lengthError<.002*scale)}
  assert.ok(Math.abs(points.hand_l[0])<.4&&Math.abs(points.hand_r[0])<.4,'palms beside knees, never bind-pose T')
  assert.ok(points.hand_l[1]<points.upperarm_l[1]-.3&&points.hand_r[1]<points.upperarm_r[1]-.3,'hands below shoulders')
 }
 for(let i=0;i<checks.length;i+=14){
  for(const start of [i,i+7])for(let k=start+1;k<start+7;k++)assert.deepEqual(checks[k].points,checks[start].points,'same seated pose across render ticks')
 }
})
