import assert from 'node:assert/strict'
import {test} from 'node:test'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {actor,data} from './body-rig.mjs'
import {rigidWorld} from '../engine/src/rigid-bodies.js'
import {fieldFluidSampler} from '../engine/src/articulation/fluid.js'
import {relief} from '../games/divina-comedia/src/relevo.js'
import {createAquaticHostEdges} from '../engine/src/articulation/aquatic-host-edges.js'
import {calibrateFluidMesh} from './calibrate-fluid-mesh.mjs'
const read=n=>JSON.parse(readFileSync(new URL('./fixtures/'+n,import.meta.url),'utf8'))
const {extent,resolution,recipe,loadShapes,bones}=read('impact-stance.json'),take=read('impact-stance-wet.json')
const field=relief(1,take.seed),nativeField={resolution,step:2*extent/resolution,height:field.height},sampleWater=fieldFluidSampler(field)
function run(mode,profile){
 const {parent,rig}=actor(),fluid=mode!=='baseline',gated=mode==='gated'||mode==='shore',shore=mode==='shore'?createAquaticHostEdges():null
 const physics=rigidWorld(nativeField,{extent,contactHz:120,bodyLimit:24,jointLimit:23,...(fluid?{articulatedFluid:{sample:sampleWater,audit:true}}:{})})
 let lease
 const sample=({parent:matrix,joints})=>{parent.matrixAutoUpdate=false;parent.matrix.fromArray(matrix);for(const [i,row] of joints.entries()){const b=i===0?rig.root:rig.bones[bones[i]];b.position.fromArray(row);b.quaternion.fromArray(row,3)}parent.updateMatrixWorld(true)}
 try{
  for(const [i,o] of take.solids.entries())physics.add({id:i+1,shape:'cylinder',...o,y:field.height(o.x,o.z)})
  for(let i=0;i<take.warmup;i++)physics.step()
  sample(take.frames[0])
  lease=physics.attachBody({id:1,rig,recipe,velocity:take.velocity,predictContacts:true,loadShapes:new Map(loadShapes),...(fluid?{fluidProfile:profile,aquaticRecovery:gated}:{})})
  lease.impact(...take.hit)
  const rows=[],attempts=[],admissions=[]
  let rest=0,attempted=false
  for(const [i,[time,swell]] of take.clock.entries()){
   if(take.frames[i+1]&&lease.frame?.state!=='falling'){sample(take.frames[i+1]);lease.intent(rig)}
   if(shore){
    const sample=lease.aquaticReceipt
    shore.observe(sample)
    if(sample?.decision!=='legacy'){
      if(shore.recover(()=>lease.recover(true))==='assisted')attempts.push(i)
    }else if(!attempted&&rest>=24){attempted=true;if(lease.recover(true))attempts.push(i)}
  }else if(gated){
    if(lease.aquaticReceipt?.decision!=='legacy'||rest>=24){if(lease.recover(true))attempts.push(i)}
   }else if(!attempted&&rest>=24){attempted=true;if(lease.recover(true))attempts.push(i)}
   physics.step(undefined,{time,swell});const f=lease.frame
   rest=f.state==='resting'?rest+1:0
   rows.push({state:f.state,center:f.center.toArray(),velocity:f.velocity.toArray(),margin:f.margin,tilt:f.tilt,gap:f.gap,spin:f.spin,penetration:f.penetration,contacts:f.contacts.map(c=>({id:c.id,signed:c.signed,point:c.point.toArray()})),reactions:f.reactions,control:f.control,water:physics.articulatedFluidReceipt})
   if(gated)admissions.push(lease.aquaticReceipt)
   // Existing native controller remains authoritative; never forcibly stand.
  }
  assert.equal(physics.articulatedJoints,recipe.segments.length-1)
  return {rows,attempts,admissions}
 }finally{lease?.dispose();assert.equal(physics.articulatedCount+physics.articulatedJoints,0);physics.dispose();rig.skeleton.dispose()}
}
test('actual 991-tick wet acquisition: native baseline digest, exact fluid gate A/B, only one witnessed supported request and no unsupported handoff',()=>{
 const {rig}=actor(),cal=calibrateFluidMesh({source:data.man,rig,recipe,cell:.0025});rig.skeleton.dispose()
 assert.ok(Math.abs(cal.total-take.sourceVolume)<1e-10)
 const profile={version:1,scale:1,segments:Object.fromEntries(recipe.segments.map(s=>[s.id,{displacedVolume:cal.volume[s.id],dragCoefficient:.8}]))}
 const base=run('baseline',profile),control=run('fluid',profile),gated=run('gated',profile),shore=run('shore',profile)
 const digest=createHash('sha256').update(JSON.stringify(base.rows.map(r=>[r.state,r.center,r.velocity,r.margin,r.tilt,r.gap]))).digest('hex')
 assert.equal(base.rows.length,991);assert.equal(digest,take.baselineDigest,'actual native captured no-fluid trajectory parity')
 assert.deepEqual(shore.rows,gated.rows);assert.deepEqual(shore.attempts,gated.attempts);assert.deepEqual(shore.admissions,gated.admissions);assert.deepEqual(gated.rows,control.rows);assert.deepEqual(gated.attempts,control.attempts);assert.deepEqual(gated.attempts,[887])
 assert.equal(gated.admissions.findIndex(r=>r.wet),52)
 assert.ok(gated.admissions.every(r=>r.adoptionDecision==='defer'||r.adoptionDecision==='legacy'))
 assert.deepEqual(gated.admissions.flatMap((r,i)=>r.decision==='existing-recover-candidate'?[i]:[]),[886])
 const end=gated.admissions.at(-1);assert.equal(end.mode,'floating');assert.equal(end.physicalFloorSupport,false);assert.equal(end.groundNs,0);assert.equal(end.decision,'defer');assert.equal(end.adoptionDecision,'defer')
 assert.ok(end.displacedMass>take.expectedMass&&end.buoyancyRatio>1.11)
 assert.ok(gated.rows.flatMap(r=>r.water).every(r=>r.dragWork<=0&&r.forceResidual<1e-5&&r.torqueResidual<1e-5))
 assert.ok(gated.rows.every(r=>r.water.reduce((sum,v)=>sum+v.wetVolume,0)<=cal.total+1e-10))
 console.log({actualBaselineDigest:digest,wetControlExact:gated.rows.length,oneSupportedAttempt:gated.attempts,endMode:end.mode,lease:'physical, no adoption claimed'})
})
