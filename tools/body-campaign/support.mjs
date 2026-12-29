import {actor,humans,data} from '../../tests/body-rig.mjs'
import {MeshBasicMaterial} from 'three'
import {humanoidBody} from '@travessia/engine/articulated-body'
import {prepareCharacters} from '@travessia/engine/character-controller'
import {createBodyActions,bodyClips} from '@travessia/engine/body-actions'
import {previewHost} from '../../studio/body-preview.js'
import {npcDocument,compileNpc,driveNpc,fitNpcProfile} from '../../studio/body-npc.js'
import {writeFileSync,mkdirSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
await prepareCharacters()
const dir=process.env.OUT??'dist/support'
mkdirSync(dir,{recursive:true})
const takes=[
  ...(process.env.EXTRA?[['right',48,45],['rearSide',79,-118]]:[]),
  ...[40,65,80,101].map(t=>['edge-'+t,48,0,'pelvis','steps',false,t]),
  ['oblique',48,-45],['obliqueHard',95,-45],['back',37,180],['front',37,0],
  ['riser',37,0,'pelvis','steps'],['steps',100,180,'pelvis','steps'],
  ['slope',100,0,'pelvis','slope'],['light',18,0],['lateral',48,90],
  ...[false,true].flatMap(walk=>['chest','shoulder_r'].flatMap(site=>
    [48,100].map(force=>[site+'-'+force+(walk?'-walk':''),force,0,site,'flat',walk]))),
  ['rearWalk',110.56,180,'pelvis','flat',true],['slantWalk',110.56,-150,'pelvis','slope',true],
  ['forward',100,0],['rear',100,180]
]
const dt=1/60
function take([name,force,angle,site='pelvis',terrain='flat',walk=false,stop=52],sensor){
  const {rig,parent,clips}=actor(),s=data.man
  const mesh=humans.skin(rig.root,rig.skeleton,s.points,s.joints,s.weights,s.indices,null,new MeshBasicMaterial())
  const doc=npcDocument(fitNpcProfile(humanoidBody(rig),rig,s),{action:'free',terrain,recover:true})
  if(process.env.REACH)doc.npc.adaptiveReach=true
  const stairs=terrain==='steps'
  doc.commands=[...((walk||stairs)?[{tick:1,move:1,turn:0,speed:1.55}]:[]),
    ...(stairs?[{tick:stop,move:0,turn:0}]:[]),{tick:stairs?stop+45:40,move:0,turn:0,force,angle,site}]
  if(stairs)delete doc.commands[0].speed
  const spec=compileNpc(doc),sim=previewHost(spec,{slopeDegrees:name==='slantWalk'?19.615133305549055:10})
  const motion=humans.groundActionMotion(rig,clips,{contextual:bodyClips,floor:sim.floor})
  const pose=createBodyActions(rig,clips,motion)
  const attach=sim.physics.attachBody
  sim.physics.attachBody=options=>attach({...options,auditSupport:sensor})
  const {apply,model}=driveNpc({rig,mesh,sim,person:parent,spec,resetMotion:motion.reset,
    sample(b,time,resolve,dt){pose(dt,b,spec.recipe,time,{resolve})}})
  const trace=[],frames=[],segments=[]
  try{
    for(let t=0;t<1000;t++){
      sim.advance(dt,apply)
      const f=model.frame
      frames.push([t,model.state.owner,f?.state,model.state.returns,f?.tilt,f?.margin,f?.gap,
        f?.penetration,f?.velocity,f?.center,f?.control?.stage,rig.bones.pelvis.position.toArray()])
      if(f?.supportAudit&&model.dynamic){
        const loads=Object.create(null)
        for(const r of f.reactions)loads[r.id]=(loads[r.id]??0)+r.ns/dt
        segments.push({t,state:f.state,phase:f.control?.stage,mass:f.mass,plan:f.armPlan,
          positions:Object.fromEntries(f.volumes.map(v=>[v.id,v.center.toArray()])),loads})
      }
      if(f?.supportAudit?.points.length)trace.push({t,state:f.state,phase:f.control?.stage,contacts:f.supportAudit.points,patches:f.supportAudit.patches})
    }
    assert.equal(model.state.impacts,1)
    if(sensor){
      const rows=trace.flatMap(x=>x.contacts)
      const sum=rows.filter(r=>r.bears)
      console.log(name,rows.length,sum.length,rows.filter(r=>r.loaded&&!r.finite).length,
        sum.filter(r=>r.skin?.aligned).length,frames.find(f=>f[3])?.[0])
      assert.ok(rows.length&&sum.length)
      writeFileSync(dir+'/'+name+'.json.gz',gzipSync(JSON.stringify({frames,trace,segments})))
    }
    return frames
  }finally{
    model.dispose();sim.dispose();mesh.geometry.dispose();mesh.material.dispose();rig.skeleton.dispose()
  }
}
for(const trial of takes){
  if(!(new RegExp(process.env.CASES??'.')).test(trial[0]))continue
  const plain=process.env.PROBE_ONLY?null:take(trial,false),audit=take(trial,true)
  if(plain)assert.deepEqual(audit,plain)
}
