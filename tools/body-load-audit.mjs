import { Vector3, MeshBasicMaterial } from 'three'
import { actor,humans,data } from '../tests/body-rig.mjs'
import { humanoidBody,createArticulatedContacts } from '@travessia/engine/articulated-body'
import { prepareCharacters } from '@travessia/engine/character-controller'
import { createBodyActions,bodyClips } from '@travessia/engine/body-actions'
import { previewHost } from '../studio/body-preview.js'
import { npcDocument,compileNpc,driveNpc,fitNpcProfile } from '../studio/body-npc.js'
import { writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
await prepareCharacters()

const dt=1/60
const round=n=>Math.round(n*1000)/1000
const mm=n=>round(n*1000)
function run({name,terrain,ticks,commands,slopeDegrees}){
  const {rig,parent,clips}=actor()
  const source=data.man
  const mesh=humans.skin(rig.root,rig.skeleton,source.points,source.joints,source.weights,source.indices,null,new MeshBasicMaterial())
  const profile=fitNpcProfile(humanoidBody(rig),rig,source)
  const doc=npcDocument(profile,{terrain,action:'free'})
  doc.commands=commands
  if(process.argv.includes('--reach'))doc.npc.adaptiveReach=doc.npc.bilateralReplant=true
  const spec=compileNpc(doc)
  const observer=createArticulatedContacts({rig,mesh})
  function overlap(contacts=observer.measure().contacts){
    return Math.max(0,...contacts.filter(c=>[c.a,c.b].every(id=>/^(thigh|calf)_/.test(id))).map(c=>mm(c.depth)))
  }
  let raw
  const sim=previewHost(spec,{slopeDegrees})
  const motion=humans.groundActionMotion(rig,clips,{contextual:bodyClips,floor:sim.floor})
  const pose=createBodyActions(rig,clips,motion)
  const {apply,model}=driveNpc({rig,mesh,sim,person:parent,spec,resetMotion:motion.reset,
    sample(b,t,resolve,dt){pose(dt,b,spec.recipe,t,{resolve});raw=overlap()}})
  const vertices={foot_l:[],foot_r:[]},v=new Vector3()
  const {position,skinIndex,skinWeight}=mesh.geometry.attributes
  for(let i=0;i<position.count;i++)for(let j=0;j<4;j++){
    const k=i*4+j,bone=rig.skeleton.bones[skinIndex.array[k]].name
    if(skinWeight.array[k]>=.6&&/^(ball|foot)_/.test(bone))vertices['foot_'+bone.at(-1)].push(i)
  }
  const at=index=>mesh.getVertexPosition(index,v).applyMatrix4(mesh.matrixWorld)
  const last={},slip=[]
  let missedHandoff=0,afterReturn=0,crossed=0
  let misses=0,loadedError=0,low=Infinity,high=-Infinity,plane=0,peak=0,both=0,phase=0,opposed=0
  const records=[]
  const up=new Vector3(0,1,0)
  function lead(bone){
    return rig.bones[bone+'_l'].getWorldPosition(new Vector3())
      .sub(rig.bones[bone+'_r'].getWorldPosition(new Vector3())).applyAxisAngle(up,-parent.rotation.y).z
  }
  try{
    for(let tick=0;tick<ticks;tick++){
      sim.advance(dt,apply)
      parent.updateMatrixWorld(true)
      rig.skeleton.update()
      const f=model.frame,owner=model.state.owner
      const load=f.contacts.filter(c=>c.planted??c.signed<=.002)
      const pairs=observer.measure().contacts
      const reactions=f.reactions?.filter(p=>load.some(c=>c.id===p.id))
      const arms=reactions?.filter(c=>/^(hand|lowerarm)_/.test(c.id))
      const row={tick,owner,state:f.state??f.mode,stage:f.control?.stage,
        com:f.center.toArray().map(mm),velocity:f.velocity?.toArray().map(round),
        margin:f.margin===null?null:mm(f.margin??f.base.margin),
        support:load.map(c=>[c.id,...c.point.toArray().map(mm)]),legs:overlap(pairs),
        other:Math.max(0,...pairs.filter(c=>![c.a,c.b].every(id=>/^(thigh|calf)_/.test(id))).map(c=>mm(c.depth))),
        reactions,armN:arms&&round(arms.reduce((s,c)=>s+c.ns/dt,0)),deepest:f.deepest,
        control:f.control,
        assistNm:round(f.control?.assistNm??0),depth:mm(f.penetration??0),events:model.state.impacts,
        drives:f.joints?.map(j=>[j.id,round(j.stiffness),round(j.damping),round(j.effort)])}
      records.push(row)
      if(owner!=='kcc'){last.foot_l=last.foot_r=null;continue}
      peak=Math.max(peak,raw)
      if(!load.length){
        misses++
        if(f.mode==='handoff')missedHandoff++
        else if(model.state.returns)afterReturn++
      }
      if(model.state.returns&&f.mode!=='handoff'&&row.legs>.01)crossed++
      if(load.length===2)both++
      if(name==='straight'&&tick>=60&&tick<215&&Math.abs(lead('foot'))>.2){
        phase++
        if(lead('foot')*lead('hand')<0)opposed++
      }
      for(const c of f.contacts){
        plane=Math.max(plane,c.plane)
        if(!c.planted){last[c.id]=null;continue}
        loadedError=Math.max(loadedError,mm(c.error))
        let min=Infinity,index
        for(const i of vertices[c.id]){
          const p=at(i)
          let y=sim.field.height(p.x,p.z)
          for(const s of sim.solids)if(Math.abs(p.x-s.x)<s.halfX&&Math.abs(p.z-s.z)<s.halfZ)y=Math.max(y,s.top)
          if(p.y-y<min){min=p.y-y;index=i}
        }
        low=Math.min(low,min)
        high=Math.max(high,min)
        // Follow the same material vertex while it remains in contact.
        // A switch from heel to toe by itself is not a slide.
        const l=last[c.id]
        if(l&&l.handle===c.handle){
          const now=at(l.index)
          const d=now.clone().sub(l.point)
          if(Math.abs(d.dot(c.normal)+l.gap)<.004&&Math.abs(l.gap)<.004)slip.push(mm(d.projectOnPlane(c.normal).length()))
        }
        last[c.id]={point:at(index).clone(),index,gap:min,handle:c.handle}
      }
    }
    if(out){
      const path=out+'/'+name
      writeFileSync(path+'.json',JSON.stringify(doc,null,2))
      writeFileSync(path+'.jsonl',records.map(r=>JSON.stringify(r)).join('\n')+'\n')
    }
    const stats=owner=>{
      let streak=0,consecutive=0,inside=0,peak=0,n=0
      for(const r of records){
        if(r.owner!==owner){streak=0;continue}
        n++
        peak=Math.max(peak,r.legs)
        if(r.legs>.01){inside++;streak++}else streak=0
        consecutive=Math.max(streak,consecutive)
      }
      return {ticks:n,legPeakMm:peak,inside,longestTicks:consecutive}
    }
    const rising=records.filter(r=>r.state==='rising')
    const loaded=rising.filter(r=>r.armN>10)
    const transferred=loaded.filter(r=>r.stage==='transfer')
    const other=records.filter(r=>r.owner==='rapier'&&r.other>.01)
    slip.sort((a,b)=>a-b)
    const pct=q=>slip[Math.ceil(q*slip.length)-1]
    return {name,terrain,slopeDegrees,commands,kcc:stats('kcc'),rapier:stats('rapier'),maxRawLegMm:peak,
      upperOverlap:{maxMm:Math.max(0,...other.map(r=>r.other)),ticks:other.length},
      rise:{ticks:rising.length,armTicks:loaded.length,transferTicks:transferred.length,
        armNs:rising.every(r=>r.armN!=null)?round(rising.reduce((s,r)=>s+r.armN*dt,0)):null,
        peakAssistNm:Math.max(0,...rising.map(r=>r.assistNm))},
      misses,missedHandoff,afterReturn,crossed,both,loadedError,skinRangeMm:[mm(low),mm(high)],maxPole:round(plane),
      slip:{n:slip.length,p95:pct(.95),p99:pct(.99),max:pct(1)},phase,opposed,
      peakContact:Math.max(...records.map(r=>r.depth)),events:model.state.impacts,returns:model.state.returns,
      returnTick:records.find((r,i)=>r.owner==='kcc'&&records[i-1]?.owner==='rapier')?.tick}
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

const out=process.argv[2]
if(out)mkdirSync(out,{recursive:true})
const cases=[]
function take(name,terrain,keys,ticks=440){
  const commands=keys.map(([tick,move=0,turn=0,force,angle,site,speed])=>({tick,move,turn,
    ...(speed?{speed}:{}),...(force?{force,angle}:{}),...(site?{site}:{})}))
  cases.push({name,terrain,ticks,commands})
}
take('straight','flat',[[10,1],[238]])
take('pivot','flat',[[5,0,1],[158,0,-1],[280]])
take('left','flat',[[1,1,1],[295]])
take('right','flat',[[1,1,-1],[295]])
take('reverse-turn','flat',[[10,1,1],[80,1,-1],[191,-1,1],[240,-1,-1],[370]])
take('curve','flat',[[20,1],[77,1,1],[201,1],[274],[340,0,0,95,22]],810)
take('stairs','steps',[[15,1],[140],[172,0,1],[262],[304,1],[450]],524)
take('back','steps',[[16,1],[141],[190,-1],[371]],448)
take('grade','slope',[[5,0,1],[50],[76,1],[188],[218,0,-1],[308],[341,1],[462]],520)
take('landing','steps',[[1,1],[96],[135,0,1],[220],[260,1],[390]])
take('zig','flat',[[8,1],[48,1,1],[128,1,-1],[202,1],[258]])
for(const terrain of ['flat','slope'])for(const angle of [0,180])for(const [a,b] of [[100,35],[172.75,107.96875]])
  take([terrain,angle,a].join('-'),terrain,[[40,0,0,a,angle],[140,0,0,b,angle]],1000)
for(const terrain of ['flat','slope']){
  // Azimuths only. These controls do not reproduce a game map or stance.
  take(terrain+'-oblique',terrain,[[40,0,0,172.75,Math.atan2(-.65844452,-.75262927)*180/Math.PI],
    [140,0,0,107.96875,Math.atan2(-.66487436,-.74695521)*180/Math.PI]],1000)
}
take('early','flat',[[1,0,0,100,180],[11,0,0,35,180]],800)
if(!process.argv.includes('--base')){
  const oblique=cases.find(c=>c.name==='slope-oblique')
  for(const slopeDegrees of [2,3,4,5]){
    cases.push({...oblique,name:'grade-'+slopeDegrees,slopeDegrees})
  }
  for(const terrain of ['flat','steps'])for(const speed of [.62,1.55])
    take(terrain+'-speed-'+speed,terrain,[[12,1,0,null,null,null,speed],[speed>1?188:250]])
  take('shoulder','flat',[[22,0,0,8,0,'shoulder_r'],[49,1],[103,1,0,12,-76,'shoulder_l'],[172]],260)
  take('cascade','flat',[[40,0,0,95,0],[68,0,0,22,64,'shoulder_r'],[78,0,0,18,-54,'shoulder_l']],900)
}
if(process.argv.includes('--support')){
  for(const terrain of ['flat','slope'])for(const angle of [180,150,-150]){
    take('stride-'+terrain+'-'+angle,terrain,[[1,1,0,null,null,null,1.55],[40,0,0,110.56,angle]],1000)
    cases.at(-1).slopeDegrees=19.615133305549055
  }
  for(const [stop,angle,force] of [[0,0,100],[0,0,145],[52,180,100],[95,180,100],
    [132,180,100],[140,0,100],[92,0,100],[88,90,100]]){
    const walk=stop?[[10,1],[stop]]:[]
    take(['ledge',stop,angle,force].join('-'),'steps',[...walk,[stop+45,0,0,force,angle]],1000)
  }
}
const reports=cases.map(run)
if(!process.argv.includes('--base')){
  for(const m of reports){
    assert.equal(m.events,m.commands.filter(c=>c.force).length,m.name)
    if(m.commands.filter(c=>c.force).length>=2&&m.name!=='shoulder')assert.equal(m.returns,1,m.name)
    if(/^(stride|ledge)-/.test(m.name)){
      // Include the acquisition tick (a read-only witness) in misses.
      // Distinguish the short blend from a persistent crossed stance.
      assert.equal(m.returns,1,m.name)
      assert.equal(m.afterReturn,0,m.name)
      assert.equal(m.crossed,0,m.name)
      assert.ok(m.missedHandoff<.32/dt,m.name)
      assert.ok(m.misses-m.missedHandoff<=2,m.name)
      continue
    }
    if(m.commands.some(c=>c.move||c.turn)){
      assert.equal(m.misses,0,m.name)
      assert.equal(m.kcc.inside,0,m.name)
      assert.ok(m.maxPole<=.221&&m.slip.p99<.05&&m.loadedError<8,m.name)
    }
  }
}
console.log(JSON.stringify(reports,null,2))
