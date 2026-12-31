import test from 'node:test'
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {defineSphericalGrasp,sphericalGraspSample,defineHandInteraction,mirrorHandInteraction} from '../engine/src/spell-hands.js'
import {Vector3} from 'three'
test('sphere proxy is immutable, bounded, mirrored and shares exact interpolation with effect',()=>{
 const profile=defineSphericalGrasp({center:[-.085,.118,.004],radius:.052,chargeCenter:[-.095,.118,.004],chargeRadius:.064})
 const p=new Vector3();assert.ok(Math.abs(sphericalGraspSample(profile,'r',.5,p)-.058)<1e-12)
 assert.ok(Math.abs(p.x+.09)<1e-12);sphericalGraspSample(profile,'l',.5,p);assert.ok(Math.abs(p.x-.09)<1e-12)
 assert.throws(()=>defineSphericalGrasp({center:[0,0,0],radius:2}))
 const hand=defineHandInteraction({activeHands:['r'],sphereGrasps:{r:profile},phases:[0,1].map(at=>({at,hands:{r:{position:[0,0,0],normal:[0,1,0]}}}))})
 assert.equal(mirrorHandInteraction(hand).sphereGrasps.l,profile);assert.ok(Object.isFrozen(profile.center))
})
test('actual male/female native hands: bounded collision proxy, digits conform without crossing throughout invocation and charging',async()=>{
 const {outputFiles:[out]}=await build({stdin:{resolveDir:process.cwd(),contents:`
 import * as T from 'three';import {actors,humanRig,humanMotion,firstPersonViewmodel} from './engine/src/humans.js';
 import {sphericalGraspSolver,defineSphericalGrasp} from './engine/src/spell-hands.js';import {brasaSphereGrasp,brasaReadyInteraction,brasaGameplayInteraction} from './games/divina-comedia/src/spell-presentation.js';
 const data=await actors(),gait={speed:0,move:0,run:0,phase:0,bank:0},rows=[];
 for(const [name,model] of [['man',data.man],['woman',data.woman]]){
  const rig=humanRig(new T.Group(),model),motion=humanMotion(rig,data.clips,{keys:['idle']})
  const view=firstPersonViewmodel(rig,data.clips);view.resize(1.5)
  const measure=sphericalGraspSolver(view.bones,'r',brasaSphereGrasp)
  const geometry=[]
  for(let i=0;i<=10;i++)geometry.push(measure.receipt(i/10))
  const left=sphericalGraspSolver(view.bones,'l',brasaSphereGrasp);const leftGeometry=[left.receipt(0),left.receipt(1)];
  const impossible=sphericalGraspSolver(view.bones,'r',defineSphericalGrasp({center:[-.3,.3,.3],radius:.03}));rows.push({name,mode:'invalid',rejected:impossible.enforce(0,1).unresolved===true});
  rows.push({name,mode:'geometry',geometry:leftGeometry})
  for(let i=0;i<=20;i++){
   const gain=i/20;motion.sample({idle:1},i/60,null);rig.root.updateWorldMatrix(true,true)
   view.capture(1/60,gait,{magic:true,armed:false,readyHandInteraction:brasaReadyInteraction,readyHandGain:gain,actionHands:{weapon:'r',magic:'r'}},false)
   const m=measure.measure(0,gain);rows.push({name,mode:'invoke',gain,...m})
  }
  for(let i=1;i<=20;i++){
   const charge=i/20;motion.sample({idle:1},i/60,null);rig.root.updateWorldMatrix(true,true)
   view.capture(1/60,gait,{magic:true,armed:false,readyHandInteraction:brasaReadyInteraction,readyHandGain:1,handInteraction:brasaGameplayInteraction('fire',1,'hold'),charge,actionHands:{weapon:'r',magic:'r'}},false)
   const m=measure.measure(charge,1);rows.push({name,mode:'hold',charge,...m})
  }
  for(let i=0;i<25;i++){
   const gaitMove={...gait,speed:2.1,move:1,run:0,phase:i/25},body={moving:2.1,x:0,z:i*.035,yaw:0,travel:0}
   motion.sample({idle:1},i/60,null);rig.root.updateWorldMatrix(true,true)
   view.capture(1/60,gaitMove,{magic:true,armed:false,readyHandInteraction:brasaReadyInteraction,readyHandGain:1,actionHands:{weapon:'r',magic:'r'}},false,body)
   rows.push({name,mode:'walk',gain:1,...measure.measure(0,1)})
  }
  rows.push({name,mode:'geometry',geometry})
  view.dispose()
 }
 export {rows}
 `},loader:{'.gz':'binary','.webp':'empty'},bundle:true,write:false,platform:'node',format:'esm'})
 const {rows}=await import('data:text/javascript;base64,'+Buffer.from(out.contents).toString('base64'))
 for(const r of rows){
  if(r.mode==='invalid'){assert.ok(r.rejected)}else if(r.mode==='geometry'){
   for(const g of r.geometry)for(const d of g.poses){assert.ok(d.penetration<=.00015&&d.crossing<=.00015,JSON.stringify({r:r.name,charge:g.radius,d}));assert.ok(Math.abs(d.tipGap)<=.005,JSON.stringify(d))}
  }else if(r.gain!==0)assert.ok(r.penetration<=.00002&&r.crossing<=.00002&&(r.gain!==1&&r.mode!=='hold'||r.tipGap<=.005),JSON.stringify(r))
 }
 console.log('Full contact tip gap mm',Math.max(...rows.filter(r=>r.mode==='walk'||r.mode==='hold'||r.gain===1).map(r=>r.tipGap??0))*1000)
 console.log('Sphere contact native rigs',JSON.stringify(rows.filter(r=>r.mode!=='geometry'&&r.mode!=='invalid'&&r.gain!==0).reduce((m,r)=>({penetration:Math.max(m.penetration,r.penetration),crossing:Math.max(m.crossing,r.crossing)}),{penetration:0,crossing:0})))
})
