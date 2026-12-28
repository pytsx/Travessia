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
function run(terrain,referenceOnly,options={},take){
  const {rig,parent,clips}=actor()
  const source=data.man
  const mesh=humans.skin(rig.root,rig.skeleton,source.points,source.joints,source.weights,source.indices,null,new MeshBasicMaterial())
  const profile=fitNpcProfile(humanoidBody(rig),rig,source)
  const doc=npcDocument(profile,{terrain,...options})
  if(take)doc.commands=take.commands
  const spec=compileNpc(doc)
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
    for(let i=0;i<(take?.ticks??(referenceOnly?285:spec.duration*60));i++){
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
      const contacts=(f?.contacts??[]).filter(c=>c.planted??(c.signed<=.002))
      row.contacts=[...new Set(contacts.map(c=>c.id))]
      row.stage=f?.control?.stage
      row.assistNm=f?.control?.assistNm??0
      row.spin=round(f?.spin??0)
      row.deepest=f?.deepest?.a
      row.k=f?.joints?.filter(j=>j.role).map(j=>[j.id,round(j.stiffness),round(j.damping)])
      row.centerMm=f?.center.toArray().map(mm)
      row.solesMm=feet.map(p=>p.toArray().map(mm))
      if(take)row.event=model.state.event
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
      const first=id=>rows.find(r=>r.owner==='rapier'&&r.contacts.includes(id))?.i??null
      const worst=rows.find(r=>r.penetration===report.peakContact)
      const rise=rows.filter(r=>r.phase==='rising')
      Object.assign(report,{
        firstContact:{leftHand:first('hand_l'),rightHand:first('hand_r'),head:first('neck_01')},
        deepest:[worst.i,worst.deepest],peakSpin:max(rows,'spin'),maxSelf:max(rows,'self'),
        airTicksDuringRise:rise.filter(r=>!r.contacts.length).length,
        minFoot:Math.min(...rows.map(r=>Math.min(r.l,r.r))),
        phaseChanges:rows.flatMap((r,i)=>i&&r.phase===rows[i-1].phase?[]:[[r.i,r.phase]]),
      })
      if(rows.some(r=>r.stage))Object.assign(report,{peakAssistNm:max(rows,'assistNm'),
        stages:rows.flatMap((r,i)=>!r.stage||r.stage===rows[i-1]?.stage?[]:[[r.i,r.stage]])})
      if(take){
        const stance=rows.filter(r=>r.owner==='kcc')
        const edges=take.commands.filter(c=>c.force)
        report.take=take
        report.eventsAtTick=edges.map(c=>[c.tick,rows[c.tick].event])
        report.stance=summary(stance)
        report.last=rows.at(-1).phase
        report.recovery=model.state.recovery
        report.discontinuities=rows.filter((r,i)=>r.owner==='kcc'&&rows[i-1]?.owner==='rapier'&&r.delta>.01).length
        assert.equal(report.discontinuities,0)
        assert.equal(report.events,edges.length)
        assert.equal(report.stance.within12,stance.length)
        assert.ok(report.minHead>0&&report.minFoot>=-12&&report.peakContact<20)
        assert.ok(report.maxReturnDelta<24)
        if(take.name!=='series')assert.equal(report.last,'supported')
        return report
      }
      assert.equal(report.events,1)
      assert.equal(report.returns,1)
      assert.ok(transferred!==null&&transferred<.01)
      assert.ok(report.peakEffort<=161.501&&report.peakGap<10)
      assert.ok(report.peakContact<50)
      if(report.stages){
        assert.ok(report.peakContact<20&&report.peakSpin<25&&report.peakGap<3)
        assert.ok(report.minHead>=0&&report.peakAssistNm<270&&report.maxReturnDelta<5)
        assert.ok(report.minFoot>=-18)
        if(spec.npc.direction==='right')assert.ok(report.minFoot>=-8)
        if(route)assert.ok(report.walk.minSole>=0&&report.walk.maxFootDelta<75)
        if(spec.npc.strength===100&&spec.npc.direction==='forward'){
          const {leftHand,rightHand,head}=report.firstContact
          assert.ok(leftHand!==null&&rightHand!==null&&(head==null||Math.max(leftHand,rightHand)<head))
        }
        assert.equal(report.airTicksDuringRise,0)
      }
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
if(process.argv.includes('--free')){
  const {takes}=await import('./body-npc-takes.mjs')
  for(const take of takes)reports.push(run(take.terrain,false,{action:'free'},take))
}
console.log(JSON.stringify(reports,null,2))
