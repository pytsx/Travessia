import { Vector3, MeshBasicMaterial } from 'three'
import { actor,humans,data } from '../tests/body-rig.mjs'
import { humanoidBody } from '@travessia/engine/articulated-body'
import { prepareCharacters } from '@travessia/engine/character-controller'
import { createBodyActions,bodyClips } from '@travessia/engine/body-actions'
import { previewHost } from '../studio/body-preview.js'
import { npcDocument,compileNpc,driveNpc,fitNpcProfile } from '../studio/body-npc.js'
import { writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
await prepareCharacters()

const dt=1/60
const round=n=>Math.round(n*1000)/1000
const mm=n=>round(n*1000)
function run(terrain,referenceOnly,options={}){
  const {rig,parent,clips}=actor()
  const source=data.man
  const mesh=humans.skin(rig.root,rig.skeleton,source.points,source.joints,source.weights,source.indices,null,new MeshBasicMaterial())
  const profile=fitNpcProfile(humanoidBody(rig),rig,source)
  const spec=compileNpc(npcDocument(profile,{terrain,...options}))
  const sim=previewHost(spec)
  const motion=humans.groundActionMotion(rig,clips,{contextual:bodyClips,floor:sim.floor})
  const pose=createBodyActions(rig,clips,motion)
  const {apply,model}=driveNpc({rig,mesh,sim,person:parent,spec,referenceOnly,resetMotion:motion.reset,
    sample:(b,t,resolve,dt)=>pose(dt,b,spec.recipe,t,{resolve})})
  const vertices={foot_l:[],foot_r:[],head:[]},v=new Vector3()
  const {position,skinIndex,skinWeight}=mesh.geometry.attributes
  for(let i=0;i<position.count;i++)for(let j=0;j<4;j++){
    const k=i*4+j,bone=rig.skeleton.bones[skinIndex.array[k]].name
    if(skinWeight.array[k]<.6)continue
    if(/^(ball|foot)_/.test(bone))vertices['foot_'+bone.at(-1)].push(i)
    if(bone==='Head')vertices.head.push(i)
  }
  function sole(indices){
    let min=Infinity
    for(const index of indices){
      mesh.getVertexPosition(index,v).applyMatrix4(mesh.matrixWorld)
      let floor=sim.field.height(v.x,v.z)
      for(const s of sim.solids)if(Math.abs(v.x-s.x)<s.halfX&&Math.abs(v.z-s.z)<s.halfZ)floor=Math.max(floor,s.top)
      min=Math.min(min,v.y-floor)
    }
    return mm(min)
  }
  let previous,prior,transferred=null,priorFeet,prevHead,states={}
  const rows=[]
  try{
    for(let i=0;i<(referenceOnly?285:spec.duration*60);i++){
      sim.advance(dt,apply)
      parent.updateMatrixWorld(true)
      rig.skeleton.update()
      const f=model.frame,phase=f?.state??f?.mode??'reference'
      const root=rig.bones.pelvis.getWorldPosition(new Vector3())
      const pads=f?.contacts.filter(c=>c.planted??c.pad)??[]
      const l=sole(vertices.foot_l),r=sole(vertices.foot_r)
      const feet=profile.supports.map(s=>new Vector3().fromArray(s.point).applyMatrix4(rig.bones[s.bones[2]].matrixWorld))
      const delta=previous?root.distanceTo(previous):0
      const owner=model.state.owner
      const head=rig.bones.Head.getWorldPosition(new Vector3())
      if(prior==='rapier'&&owner==='kcc')transferred=mm(delta)
      states[phase]=(states[phase]??0)+1
      const row={i,phase,owner,y:mm(root.y),z:mm(root.z),l,r,head:sole(vertices.head),
        dY:previous?mm(Math.abs(root.y-previous.y)):0,delta:mm(delta),
        headDelta:prevHead?mm(head.distanceTo(prevHead)):0,
        footDelta:priorFeet?mm(Math.max(...feet.map((p,j)=>p.distanceTo(priorFeet[j])))):0,
        pads:new Set(pads.map(c=>c.id)).size,margin:f?.base.margin==null?null:mm(f.margin??f.base.margin),
        penetration:mm(f?.penetration??0),self:mm(f?.self?.after.max??0),gap:mm(f?.gap??0),
        effort:round(Math.max(0,...(f?.joints??[]).map(j=>j.effort)))}
      rows.push(row)
      priorFeet=feet;previous=root;prior=owner;prevHead=head
    }
    const walk=rows.slice(33,153),stand=rows.slice(158,278)
    const max=(r,k)=>Math.max(...r.map(x=>x[k]))
    function summary(r){
      return {ticks:r.length,planted:referenceOnly?null:r.filter(x=>x.pads>0).length,
        within12:r.filter(x=>Math.min(Math.abs(x.l),Math.abs(x.r))<=12).length,
        minSole:Math.min(...r.map(x=>Math.min(x.l,x.r))),maxLowerSole:Math.max(...r.map(x=>Math.min(x.l,x.r))),
        maxPelvisY:max(r,'dY'),maxFootDelta:max(r,'footDelta'),maxSelf:referenceOnly?null:max(r,'self')}
    }
    const route=spec.npc.action==='route'
    const report={terrain,referenceOnly,options,walk:route?summary(walk):null,stop:route?summary(stand):null,states,
      minHead:Math.min(...rows.map(x=>x.head)),peakContact:max(rows,'penetration'),
      beyond20:rows.filter(r=>r.penetration>20).length,
      maxReturnDelta:Math.max(0,...rows.filter(r=>r.phase==='handoff').map(r=>r.delta)),
      peakGap:max(rows,'gap'),peakEffort:max(rows,'effort'),transferred,events:model.state.impacts,returns:model.state.returns}
    if(!referenceOnly){
      assert.equal(report.events,1)
      assert.equal(report.returns,1)
      assert.ok(transferred!==null&&transferred<.01)
      assert.ok(report.peakEffort<=161.501&&report.peakGap<10)
      assert.ok(report.peakContact<50)
      if(route){
        assert.equal(report.walk.within12,120)
        assert.equal(report.walk.planted,120)
        assert.equal(report.stop.planted,120)
        assert.ok(report.walk.minSole>=-12&&report.walk.maxPelvisY<=17.51)
        assert.ok(report.walk.maxFootDelta<(terrain==='steps'?110:85))
      }
      if(spec.npc.strength===6)assert.ok(!states.falling)
      else assert.ok(states.falling&&states.resting&&states.rising)
    }
    if(process.env.NPC_RAW)writeFileSync('dist/'+terrain+'-'+(route?Number(referenceOnly):
      options.direction+'-'+options.strength)+'.json',JSON.stringify(rows))
    return report
  }finally{
    model.dispose()
    assert.equal(sim.physics.articulatedCount,0)
    assert.equal(sim.physics.articulatedJoints,0)
    sim.dispose()
    mesh.geometry.dispose()
    mesh.material.dispose()
    rig.skeleton.dispose()
  }
}

const reports=[]
for(const terrain of ['flat','slope','steps'])for(const base of [true,false])reports.push(run(terrain,base))
if(process.argv.includes('--push'))for(const direction of ['forward','back','left','right']){
  for(const strength of [6,100])reports.push(run('flat',false,{action:'push',direction,strength}))
}
console.log(JSON.stringify(reports,null,2))
