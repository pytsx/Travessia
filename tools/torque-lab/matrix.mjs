import {install} from './instrument.mjs'
import {readSync,writeSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
import {writeFileSync,mkdirSync} from 'node:fs'
install()
const { prototypePhysicalMaterials }=await import('../../engine/src/physical-materials.js')
const { Vector3, MeshBasicMaterial }=await import('three')
const { actor,humans,data }=await import('../../tests/body-rig.mjs')
const { humanoidBody,createArticulatedContacts }=await import('@travessia/engine/articulated-body')
const { prepareCharacters }=await import('@travessia/engine/character-controller')
const { createBodyActions,bodyClips }=await import('@travessia/engine/body-actions')
const { previewHost }=await import('../../studio/body-preview.js')
const { npcDocument,compileNpc,driveNpc,fitNpcProfile }=await import('../../studio/body-npc.js')
await prepareCharacters()
const dt=1/60
const pct=(a,q)=>a.length?a.slice().sort((x,y)=>x-y)[Math.ceil(a.length*q)-1]:null
const out=process.env.OUT||'dist/lab'
mkdirSync(out,{recursive:true})
const modes=(process.env.MODES||'current,native,off').split(',')
const filter=new RegExp(process.env.CASES||'.')
const ticks=Number(process.env.TICKS||1000)
const takes=[{name:'quiet',angle:0,force:0.001}]
for(const angle of [0,90,180,-45])for(const force of [18,37,48,95])
  takes.push({name:'push-'+angle+'-'+force,angle,force})
for(const terrain of ['flat','slope','steps'])for(const friction of [.15,.95]){
  const movement=terrain==='steps'?[{tick:1,move:1,turn:0},{tick:52,move:0,turn:0}]:[]
  takes.push({name:terrain+'-grip-'+friction,terrain,friction,commands:[...movement,
    {tick:movement.length?97:40,move:0,turn:0,force:48,angle:0}]})
}
for(const force of [20,25,30,35,40,45,50])takes.push({name:'sweep-'+force,angle:0,force})
const stairs=[{tick:1,move:1,turn:0},{tick:52,move:0,turn:0}]
for(const [name,terrain,angle,force,commands] of [
  ['walk','flat',180,110.56,[{tick:1,move:1,turn:0,speed:1.55}]],
  ['oblique','slope',150,110.56,[{tick:1,move:1,turn:0,speed:1.55}]],
  ['riser','steps',180,100,stairs],
  ['asymmetric','steps',0,37,stairs]
])takes.push({name,terrain,commands:[...commands,{tick:commands===stairs?97:40,move:0,turn:0,angle,force}]})

function solve(obs){
  writeSync(1,JSON.stringify(obs)+'\n')
  const buf=Buffer.alloc(16384)
  let n=0
  while(!n||buf[n-1]!==10){
    const b=readSync(0,buf,n,buf.length-n,null)
    if(!b)throw Error('solver disconnected')
    n+=b
  }
  return JSON.parse(buf.subarray(0,n))
}

function take({name,angle,force,friction,materials,terrain='flat',commands},mode){
  let doc
  const log=[],times=[],active=[],rows=[]
  globalThis.__torqueLab={mode,solve,detail:true,defer:process.env.DEFER==='1',record(row){
    rows.push(row)
    return process.env.SNAPSHOT==='1'&&(row.tick<3||row.tick%30===0)
  }}
  const {rig,parent,clips}=actor()
  const s=data.man
  const mesh=humans.skin(rig.root,rig.skeleton,s.points,s.joints,s.weights,s.indices,null,new MeshBasicMaterial())
  {
    doc=npcDocument(fitNpcProfile(humanoidBody(rig),rig,s),{terrain,action:'free'})
    doc.commands=commands??[{tick:40,move:0,turn:0,force,angle}]
    if(friction!=null)for(const p of doc.articulation.segments)p.friction=friction
  }
  const spec=compileNpc(doc)
  spec.preventive=true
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
  const previous=new Map(),slip=[],byOwner={kcc:[],rapier:[]}
  let returned=null,fall=null,step=null,land=null,lift=false,peak=0,peakLeg=0,native=0
  try{
    for(let t=0;t<ticks;t++){
      const count=rows.length,start=performance.now()
      sim.advance(dt,apply)
      const cost=performance.now()-start
      times.push(cost)
      const f=model.frame,b=f.balance,plan=model.state.correction
      assert.equal(sim.physics.articulatedJoints,model.dynamic?14:0)
      assert.ok(rows.length-count<=1)
      if(rows.length>count){rows.at(-1).t=t;active.push(cost)}
      if(f.state==='falling')fall??=t
      if(model.state.returns)returned??=t
      if(b)native++
      const planted=f.contacts.filter(c=>c.planted)
      if(plan?.id&&!b){
        step??=plan.id
        if(!planted.some(c=>c.id===step))lift=true
        else if(lift)land??=t
      }
      parent.updateMatrixWorld(true)
      rig.skeleton.update()
      for(const {depth,a,b} of observer.measure().contacts)if([a,b].every(n=>/^(thigh|calf)_/.test(n)))peakLeg=Math.max(peakLeg,depth)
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
        if(b&&rows.at(-1)?.t===t){
          const probes=rows.at(-1).skin??={}
          probes[c.id]=[gap,...point.toArray()]
        }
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
      log.push([t,model.state.owner,f.state||f.mode,planted.map(c=>c.id),plan?.id,model.state.impacts,model.state.returns])
    }
    assert.equal(model.state.impacts,1)
    const sum=fn=>rows.reduce((s,r)=>s+fn(r),0)
    const stats=a=>[.5,.95,.99].map(q=>pct(a,q))
    const ret={name,mode,fall,returned,owner:model.state.owner,native,step,land,
      aux:[0,1].map(i=>sum(r=>r.aux[i])),net:[0,1,2].map(i=>sum(r=>r.net[i])),
      requested:sum(r=>r.requested),slipSkin:stats(byOwner.rapier),slipKcc:stats(byOwner.kcc),
      skinN:[byOwner.rapier.length,byOwner.kcc.length],sampled:rows.length,
      qp:rows.filter(r=>r.command?.tau).length,fallback:rows.filter(r=>r.command&&!r.command.tau).length,
      peakMm:1000*peak,legMm:1000*peakLeg,ms:stats(times),nativeMs:stats(active)}
    writeFileSync(out+'/'+name+'-'+mode+'.json.gz',gzipSync(JSON.stringify({ret,log,rows}),{level:2}))
    console.error(JSON.stringify(ret))
    return ret
  }finally{
    model.dispose()
    assert.equal(sim.physics.articulatedJoints,0)
    sim.dispose();mesh.geometry.dispose();mesh.material.dispose();rig.skeleton.dispose()
    delete globalThis.__torqueLab
  }
}
const results=[]
for(const c of takes)if(filter.test(c.name))for(const mode of modes)results.push(take(c,mode))
assert.ok(results.length)
writeFileSync(out+'/'+modes.join('-')+'.json',JSON.stringify(results,null,2))
