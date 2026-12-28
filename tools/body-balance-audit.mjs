import { prototypePhysicalMaterials } from '../engine/src/physical-materials.js'
import { Vector3, MeshBasicMaterial } from 'three'
import { actor,humans,data } from '../tests/body-rig.mjs'
import { humanoidBody,createArticulatedContacts } from '@travessia/engine/articulated-body'
import { prepareCharacters } from '@travessia/engine/character-controller'
import { createBodyActions,bodyClips } from '@travessia/engine/body-actions'
import { previewHost } from '../studio/body-preview.js'
import { npcDocument,compileNpc,driveNpc,fitNpcProfile } from '../studio/body-npc.js'
import { writeFileSync, readFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
await prepareCharacters()


const dt=1/60
const pct=(values,q)=>values.length?values.slice().sort((a,b)=>a-b)[Math.ceil(values.length*q)-1]:null
const out=process.argv[2]
if(out)mkdirSync(out,{recursive:true})
const takes=[]
for(const angle of [0,90,180,-45])for(const force of [18,37,48,95])
  takes.push({name:'push-'+angle+'-'+force,angle,force})
for(const terrain of ['flat','slope','steps'])for(const friction of [.15,.95]){
  const movement=terrain==='steps'?[{tick:1,move:1,turn:0},{tick:52,move:0,turn:0}]:[]
  takes.push({name:terrain+'-grip-'+friction,terrain,friction,commands:[...movement,
    {tick:movement.length?97:40,move:0,turn:0,force:48,angle:0}]})
}
for(const materials of [['river-sand','fractured-scree'],['fractured-scree','river-sand']]){
  takes.push({name:'mixed-'+materials[0],terrain:'steps',materials,
    commands:[{tick:1,move:1,turn:0},{tick:52,move:0,turn:0},{tick:97,move:0,turn:0,force:48,angle:0}]})
}
for(const [segment,limit,x,z] of [['spine_02',75,0,1],['upperarm_l',160,1,0],['hand_r',300,-1,-1]])
  takes.push({name:'drag-'+segment,pull:{segment,limit,x,z}})
if(process.argv[3])takes.push({name:'local',doc:JSON.parse(readFileSync(process.argv[3],'utf8'))})

function take({name,angle,force,friction,materials,terrain='flat',commands,pull,doc},pilot){
  const {rig,parent,clips}=actor(doc?.npc?.model)
  const s=data[doc?.npc?.model??'man']
  const mesh=humans.skin(rig.root,rig.skeleton,s.points,s.joints,s.weights,s.indices,null,new MeshBasicMaterial())
  if(!doc){
    doc=npcDocument(fitNpcProfile(humanoidBody(rig),rig,s),{terrain,action:'free'})
    doc.commands=commands??(pull?[]:[{tick:40,move:0,turn:0,force,angle}])
    if(friction!=null)for(const p of doc.articulation.segments)p.friction=friction
  }
  const spec=compileNpc(doc)
  spec.preventive=pilot||'observe'
  const sim=previewHost(spec,{treadMaterials:materials?.map(id=>prototypePhysicalMaterials[id])})
  const motion=humans.groundActionMotion(rig,clips,{contextual:bodyClips,floor:sim.floor})
  const pose=createBodyActions(rig,clips,motion)
  const {apply,model}=driveNpc({rig,mesh,sim,person:parent,spec,resetMotion:motion.reset,
    sample(b,t,resolve,dt){pose(dt,b,spec.recipe,t,{resolve})}})
  const observer=createArticulatedContacts({rig,mesh})
  const {position,skinWeight,skinIndex}=mesh.geometry.attributes
  const soles=new Map(spec.articulation.supports.map(p=>[p.bones[2],[]]))
  const visible=new Set(mesh.geometry.index?.array??Array.from({length:position.count},(_,i)=>i))
  for(const i of visible)for(let j=0;j<4;j++){
    const k=i*4+j
    if(skinWeight.array[k]<.6)continue
    const id=rig.skeleton.bones[skinIndex.array[k]].name.replace(/^ball_/,'foot_')
    soles.get(id)?.push(i)
  }
  const vertex=(i,v)=>mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld)
  const times=[],native=[],records=[],slip=[],byOwner={kcc:[],rapier:[]},previous=new Map()
  let grabbed,fall=null,returned=null,actualStep=0,lift=false,landing=null
  let misses=0,afterImpact=0,legs=0,peak=0,peakPull=0,abort=null,assist=0,stance=0,motor=0,kinetic=0,spin=0
  const ticks=name==='local'?1200:1000
  try{
    for(let t=0;t<ticks;t++){
      if(pull&&t===40){
        const {a,b}=model.frame.volumes.find(p=>p.id===pull.segment)
        grabbed=a.clone().lerp(b,.5)
        assert.ok(model.pull({segment:pull.segment,point:grabbed,target:grabbed,limit:pull.limit}))
      }
      if(pull&&t>=40&&t<64){
        const target=new Vector3(pull.x,0,pull.z).normalize().multiplyScalar((t-39)/24).add(grabbed)
        assert.ok(model.pull({segment:pull.segment,target,limit:pull.limit}))
      }
      if(pull&&t===64)model.pull(null)
      const start=performance.now()
      sim.advance(dt,apply)
      times.push(performance.now()-start)
      const f=model.frame,b=f.balance,plan=model.state.correction
      if(b)native.push(times.at(-1))
      assert.equal(sim.physics.articulatedJoints,model.dynamic?14:0)
      if(f.state==='falling')fall??=t
      if(model.state.returns)returned??=t
      if(b?.abort)abort??=[t,b.abort]
      if(pull&&t>=64)assert.equal(b?.pullN??0,0)
      const planted=f.contacts.filter(c=>c.planted)
      if(!b&&!planted.length)misses++
      if(plan?.id&&!b){
        const contact=planted.find(p=>p.id===plan.id)
        if(!contact)lift=true
        if(lift&&contact&&landing==null){landing=t;actualStep=1}
      }
      parent.updateMatrixWorld(true)
      rig.skeleton.update()
      for(const {depth,a,b} of observer.measure().contacts)if([a,b].every(n=>/^(thigh|calf)_/.test(n))){
        legs=Math.max(legs,depth)
        if(model.state.impacts||grabbed)afterImpact=Math.max(afterImpact,depth)
      }
      const loaded=b?b.patches.filter(c=>c.role==='sole'&&c.normal.y>0):planted
      const seen=new Set()
      for(const c of loaded){
        if(seen.has(c.id))continue
        seen.add(c.id)
        const point=new Vector3()
        let index,gap=Infinity
        const probe=new Vector3()
        for(const i of soles.get(c.id)??[]){
          const d=vertex(i,probe).sub(c.point).dot(c.normal)
          if(d<gap){index=i;gap=d}
        }
        if(index!=null)vertex(index,point)
        if(index==null)continue
        const before=previous.get(c.id)
        if(before?.tick===t-1&&before.owner===model.state.owner){
          const v=new Vector3()
          vertex(before.index,v)
          // Same weighted vertex and tangent plane on adjacent ticks only.
          if(Math.abs(v.clone().sub(c.point).dot(c.normal))<.004&&Math.abs(before.gap)<.004)
            {
              const mm=v.sub(before.point).projectOnPlane(c.normal).length()*1000
              slip.push(mm)
              byOwner[model.state.owner].push(mm)
            }
        }
        previous.set(c.id,{owner:model.state.owner,tick:t,index,point,gap:point.clone().sub(c.point).dot(c.normal)})
      }
      peak=Math.max(peak,f.penetration??0)
      peakPull=Math.max(peakPull,b?.pullN??0)
      const command=f.joints?.reduce((a,p)=>a+p.effort,0)??0
      motor=Math.max(motor,command)
      assist+=(f.control?.assistNm??0)*dt
      stance+=(b?.stanceNm??0)*dt
      kinetic=Math.max(kinetic,b?.kinetic??0)
      spin=Math.max(spin,b?.angular.length()??0)
      if(out)records.push(JSON.stringify({t,owner:model.state.owner,state:f.state??f.mode,stage:f.control?.stage,
        center:f.center,margin:f.margin===undefined?f.base.margin:f.margin,planted:planted.map(p=>p.id),plan,
        jointDemand:command,assistNm:f.control?.assistNm,penetration:f.penetration,balance:b}))
    }
    if(out)writeFileSync(out+'/'+name+(pilot?'-B':'-A')+'.jsonl',records.join('\n')+'\n')
    assert.equal(model.state.impacts,spec.commands.filter(c=>c.force).length)
    if(pull)assert.ok(peakPull>0&&peakPull<=pull.limit+1e-6)
    return {name,pilot,fall,returned,abort,owner:model.state.owner,margin:model.frame.margin??model.frame.base.margin,
      strategy:model.state.correction?.strategy,actualStep,landing,misses,legPeakMm:legs*1000,afterImpactMm:afterImpact*1000,
      nativeTicks:native.length,nativeP95:pct(native,.95),nativeP99:pct(native,.99),penetrationMm:native.length?peak*1000:null,
      kccSlip:pct(byOwner.kcc,.99),rapierSlip:pct(byOwner.rapier,.99),
      skinSamples:slip.length,skinP99mm:pct(slip,.99),peakPull,peakKineticJ:native.length?kinetic:null,peakAngular:native.length?spin:null,
      peakSumJointNm:native.length?motor:null,assistNms:assist,stanceNms:stance,p50:pct(times,.5),p95:pct(times,.95),p99:pct(times,.99)}
  }finally{
    model.dispose()
    assert.equal(sim.physics.articulatedJoints+sim.physics.articulatedCount,0)
    sim.dispose();mesh.geometry.dispose();mesh.material.dispose();rig.skeleton.dispose()
  }
}
for(const row of takes)for(const pilot of [false,true])console.log(JSON.stringify(take(row,pilot)))
