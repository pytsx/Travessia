import {install} from './instrument.mjs'
import {readSync,writeSync} from 'node:fs'
import assert from 'node:assert/strict'
import {writeFileSync,mkdirSync} from 'node:fs'
install()
const { Vector3, MeshBasicMaterial }=await import('three')
const { actor,humans,data }=await import('../../tests/body-rig.mjs')
const { humanoidBody }=await import('@travessia/engine/articulated-body')
const { prepareCharacters }=await import('@travessia/engine/character-controller')
const { createBodyActions,bodyClips }=await import('@travessia/engine/body-actions')
const { previewHost }=await import('../../studio/body-preview.js')
const { npcDocument,compileNpc,driveNpc,fitNpcProfile }=await import('../../studio/body-npc.js')
await prepareCharacters()
const dt=1/60
const pct=(a,q)=>a.length?a.slice().sort((x,y)=>x-y)[Math.ceil(a.length*q)-1]:null
const {rigidWorld}=await import('@travessia/engine/rigid-bodies')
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

// Sample the exact #347 acquisition, outside the timed region. Recreate
// the same links translated to different lanes BEFORE lease acquisition.
function seed(){
  const {rig,parent,clips}=actor()
  const s=data.man
  const mesh=humans.skin(rig.root,rig.skeleton,s.points,s.joints,s.weights,s.indices,null,new MeshBasicMaterial())
  const doc=npcDocument(fitNpcProfile(humanoidBody(rig),rig,s),{terrain:'flat',action:'free'})
  doc.commands=[{tick:40,move:0,turn:0,force:.001,angle:0}]
  const spec=compileNpc(doc)
  spec.preventive=true
  const sim=previewHost(spec)
  const motion=humans.groundActionMotion(rig,clips,{contextual:bodyClips,floor:sim.floor})
  const pose=createBodyActions(rig,clips,motion)
  const {apply,model}=driveNpc({rig,mesh,sim,person:parent,spec,resetMotion:motion.reset,
    sample(b,t,resolve,dt){pose(dt,b,spec.recipe,t,{resolve})}})
  const original=sim.physics.attachBody
  let config
  sim.physics.attachBody=args=>{
    const {rig:next,parent:group}=actor()
    group.position.copy(parent.position)
    group.quaternion.copy(parent.quaternion)
    group.scale.copy(parent.scale)
    for(const [a,b] of [[next.root,rig.root],...Object.keys(rig.bones).map(n=>[next.bones[n],rig.bones[n]])]){
      a.position.copy(b.position);a.quaternion.copy(b.quaternion);a.scale.copy(b.scale)
    }
    group.updateMatrixWorld(true)
    config={args:{...args,rig:next,velocity:{x:0,y:0,z:0}},group}
    return original(args)
  }
  try{
    for(let i=0;i<42&&!config;i++)sim.advance(dt,apply)
    assert.ok(config)
    return config
  }finally{model.dispose();sim.dispose();mesh.geometry.dispose();mesh.material.dispose();rig.skeleton.dispose()}
}

const mode=process.env.MODES||'native'
const duration=Number(process.env.DURATION||180)
const counts=(process.env.COUNTS||'1,4,8').split(',').map(Number)
const stats=values=>[.50,.95,.99].map(p=>pct(values,p))
const results=[]
for(const count of counts){
  let q=0,fall=null,aux=0,projected=0,real=0
  const times=[],warm=24,models=[],hqps=[],log=[]
  const leases=[],samples=[]
  globalThis.__torqueLab={mode,solve,record(row){
    log.push(row)
    if(row.command?.tau){q++;models.push(row.command.modelMs);hqps.push(row.command.hqpMs)}
    return false
  }}
  const w=rigidWorld({step:1,resolution:64,height:()=>0},{contactHz:120})
  try{
    for(let i=0;i<20;i++)w.step()
    for(let i=0;i<count;i++){
      const {args,group}=seed()
      group.position.x+=4*(i-Math.floor(count/2))
      group.updateMatrixWorld(true)
      samples.push(args.rig)
      leases.push(w.attachBody({...args,id:i+1}))
    }
    assert.equal(w.articulatedCount,15*count)
    assert.equal(w.articulatedJoints,14*count)
    if(count===8)assert.ok(!w.canAttachBody(15))
    for(let i=0;i<warm+duration;i++){
      log.length=0
      const begin=performance.now()
      w.step()
      const end=performance.now()
      if(i>=warm)times.push(end-begin)
      for(const row of log){
        if(row.state==='falling')fall??=i
        aux+=row.aux[0]+row.aux[1]
        if(i>=warm)real+=Object.values(row.byId).reduce((tot,v)=>tot+v[1],0)
      }
      if(i>=warm)projected+=leases.reduce((s,l)=>s+l.frame.mass*9.81*dt,0)
    }
  }finally{
    for(const l of leases)l.dispose()
    assert.equal(w.articulatedCount,0)
    assert.equal(w.articulatedJoints,0)
    w.dispose()
    for(const s of samples)s.skeleton.dispose()
    delete globalThis.__torqueLab
  }
  const result={mode,count,warm,duration,fall,solves:q,aux,loadRatio:real/projected,
    ms:stats(times),averagePerActor:stats(times.map(t=>t/count)),hq:stats(hqps),model:stats(models),released:true}
  console.error(JSON.stringify(result))
  results.push(result)
  writeFileSync('dist/scaling-'+mode+'.json',JSON.stringify(results,null,2))
}
