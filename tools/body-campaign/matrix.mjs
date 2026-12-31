// Run one policy per process. C/D/E/F are historical controls injected only
// in this offline replay. No switch, privileged input or test pose ships.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'
import {pathToFileURL} from 'node:url'
import {replayPolicy} from './research-release.mjs'
import {gzipSync} from 'node:zlib'
import {resolve} from 'node:path'
import {validation,reference,prepareTrial} from './conditions.mjs'
import {replication} from './replication.mjs'
import {loadedPatch} from './centroidal.js'
import {mkdirSync,writeFileSync} from 'node:fs'
const file=path=>pathToFileURL(resolve(path)).href
const [strategy,split='reference',out='dist/support']=process.argv.slice(2)
assert.ok(['A','B','C','D','E','F','P'].includes(strategy))
assert.ok(['validation','reference','replication'].includes(split))
const mode=strategy
const motorPolicy=process.env.MOTOR?JSON.parse(readFileSync(process.env.MOTOR)):undefined
const internalOnly=process.env.INTERNAL_ONLY==='1'
if(motorPolicy||internalOnly)assert.equal(strategy,'P')
assert.ok(!process.env.SHANK||strategy==='F')
let changes=0
if(mode!=='P') registerHooks({
  load(url,context,next){
    const result=next(url,context)
    if(url!==file('engine/src/articulation/response.js'))return result
    const src=Buffer.from(result.source).toString('utf8')
    changes++
    return {...result,source:replayPolicy(src,mode,new URL('./research-policies.mjs',import.meta.url).href)}
  }
})
const {actor}=await import(file('tests/body-rig.mjs'))
const {prepareCharacters}=await import(file('engine/src/character-controller.js'))
const {rigidWorld}=await import(file('engine/src/rigid-bodies.js'))
const {relief}=await import(file('games/divina-comedia/src/relevo.js'))
await prepareCharacters()
assert.equal(changes,Number(mode!=='P'))

function run(input,index){
  const trace=[],blocked={},missed={},stages={}
  let firstReady,firstPin,seen=0
  function record(id,x){
    if(id==='release'){plan=x;return}
    if(id==='releaseGate'){
      const first=Object.keys(x.gates).find(k=>!x.gates[k])
      blocked[first??'open']=(blocked[first??'open']??0)+1
      if(first==='solePair'){
        firstReady??={tick,...x}
        if(x.pinned)firstPin??={tick,...x}
      }
      seen++
      if(process.env.TRANSFER_TRACE)trace.push({tick,...x})
    }else if(id==='transfer'){
      for(const [name,pass] of Object.entries(x.gates))if(!pass)missed[name]=(missed[name]??0)+1
      if(process.env.TRANSFER_TRACE&&trace.at(-1)?.tick===tick)trace.at(-1).extension=x.gates
    }
  }
  const nominal=split==='reference'&&!input.angle&&!input.percent
  const correction=strategy!=='A'
  const take=JSON.parse(readFileSync('tests/fixtures/bilateral-stance.json'))
  const {rig,parent}=actor()
  const {extent,resolution,recipe,bones,solids,seed,warmup,frames,id,hit,velocity,first}=take
  recipe.recovery.bilateralReplant=correction
  if(mode==='P'&&process.env.PREVIOUS!=='1')recipe.recovery.loadFeedback=true
  const field=relief(1,seed)
  const physics=rigidWorld({resolution,step:2*extent/resolution,height:prepareTrial(take,input,field.height)},
    {extent,contactHz:120,bodyLimit:120,jointLimit:115})
  function sample({parent:matrix,joints}){
    parent.matrixAutoUpdate=false
    parent.matrix.fromArray(matrix)
    for(const [i,row] of joints.entries()){
      const bone=i===0?rig.root:rig.bones[bones[i]]
      bone.position.fromArray(row)
      bone.quaternion.fromArray(row,3)
    }
    parent.updateMatrixWorld(true)
  }
  let lease,dt,tick=first,assist=0,assistCommon=0,decisionForces=null,finalState,marginMm,phase592
  const auxByOrigin={},feet={},patches=[]
  let headNs=0,headPeak=0,maxPen=0,peakEffort=0,peakSelf=0
  let events=0,plan=null,motorTicks=0,peakDelta=0
  function observeBody(recipe,members,basis,step){
    dt=step
    assert.ok(Math.abs(dt-1/60)<1e-8)
    return {
      read:record,prepare(){},contact(p,m,flip,n){loadedPatch(patches,p,m,flip,n,step)},
      issue(p,m,i,target,angle,speed,effort){peakEffort=Math.max(peakEffort,effort)},
      observe(frame){
        maxPen=Math.max(maxPen,1000*frame.penetration)
        for(const p of patches){
          if(p.role==='head'){headNs+=p.ns;headPeak=Math.max(headPeak,p.ns)}
          if(p.role!=='sole'||p.normal.y<=0)continue
          const d=feet[p.id]??={upNs:0,tangent:0}
          d.upNs+=p.ns*p.normal.y
          d.tangent+=p.slip*p.ns*p.normal.y
        }
        patches.length=0
      },
      impulse(origin,body,v,point,angular){
        if(origin==='impact'){events++;return}
        assert.ok(angular,'Impulso linear auxiliar')
        const magnitude=Math.hypot(v.x,v.y,v.z)
        if(tick<=670)assistCommon+=magnitude
        assist+=magnitude
        auxByOrigin[origin]=(auxByOrigin[origin]??0)+magnitude
      }
    }
  }
  try{
    for(const [i,solid] of solids.entries())physics.add({id:i+1,shape:'cylinder',...solid})
    sample(frames[0])
    for(let k=0;k<warmup;k++)physics.step()
    lease=physics.attachBody({observeBody,motorPolicy,internalOnly,id,rig,recipe,velocity,predictContacts:true,adaptiveReach:true,loadShapes:new Map(take.loadShapes)})
    const v=hit[1]
    const impulseNs=Math.hypot(v.x,v.y,v.z)
    lease.impact(hit[0],v)
    const sums=[]
    let firstFall=null,lastRise=null
    let highest=0,fullContact=null
    let peakContact=null,rest=0,refused=false,start,extend,controlled,peak=0,maxGap=0,decision,selected
    for(let j=first;j<1020;j++){
      tick=j
      const pose=frames[j-first+1]
      if(pose){sample(pose);lease.intent(rig)}
      if(!start&&rest>=24){
        start=j
        if(!lease.recover(true))refused=true
      }
      const prev=lease.frame
      physics.step()
      const f=lease.frame,c=f.control
      if(motorPolicy){
        assert.equal(f.motor.generation,motorPolicy.generation)
        if(f.motor.active)motorTicks++
        for(const axis of f.motor.axes){
          assert.ok(axis.target>=axis.min&&axis.target<=axis.max&&Math.abs(axis.delta)<=.12000001)
          peakDelta=Math.max(peakDelta,Math.abs(axis.delta))
        }
      }
      if(f.state==='rising')stages[c.stage]=(stages[c.stage]??0)+1
      rest=f.state==='resting'?rest+1:0
      maxGap=Math.max(maxGap,f.gap)
      if(f.penetration>highest){
        highest=f.penetration
        fullContact={tick:j,stage:c.stage,phase:f.state,...f.deepest}
      }
      if(process.env.PEAKS&&j<330&&f.penetration>.003)console.log(index,j,c.stage,(f.penetration*1000).toFixed(2),f.deepest.a,f.deepest.b)
      if(f.state==='rising'&&f.penetration>peak){
        peak=f.penetration
        peakContact={tick:j,stage:c.stage,face:c.face,...f.deepest}
      }
      if(j===592)phase592=c.stage
      finalState=f.state
      marginMm=f.margin==null?null:1000*f.margin
      if(f.state==='falling')firstFall??=j
      if(f.state==='rising')lastRise={tick:j,stage:c.stage,stand:c.stand,tilt:f.tilt,margin:f.margin}
      sums.push(assist)
      if(f.deepest?.own)peakSelf=Math.max(peakSelf,-1000*f.deepest.signed)
      if(c.lead&&!decision){
        decision=j
        selected=c.lead
        const pair=prev.deepest
        assert.ok(pair.own&&pair.signed<0)
        const feet=recipe.supports.map(p=>p.bones[2]).sort()
        if(strategy==='P'||process.env.SHANK){
          const {supports}=recipe
          assert.ok(supports.some(({bones},i)=>[pair.a,pair.b].includes(bones[2])&&
            supports[1-i].bones.slice(1).includes(pair.a===bones[2]?pair.b:pair.a)))
        }else assert.deepEqual([pair.a,pair.b].sort(),feet)
        // rise() atualiza tuck no próprio passo, antes de decidir.
        assert.equal(c.tuck,1)
        if(nominal)assert.equal(prev.control.tuck,1)
        const load=id=>prev.reactions.filter(p=>p.id===id).reduce((n,r)=>n+r.ns,0)
        assert.ok(feet.every(id=>load(id)>0))
        decisionForces=Object.fromEntries(feet.map(id=>[id,load(id)/dt]))
        const alt=load(feet.find(id=>id!==selected))
        if(mode==='D'||mode==='E')assert.equal(selected,mode==='D'?'foot_l':'foot_r')
        else if(strategy!=='F')assert.ok(mode==='C'?load(selected)>alt:load(selected)<alt)
      }
      if(nominal&&c.lead)assert.equal(c.lead,selected)
      if(c.stage==='extend'&&!extend){
        extend=j
        for(const {bones} of recipe.supports){
          assert.ok(prev.contacts.some(p=>p.id===bones[2]&&p.pad&&p.signed<=.002))
          assert.ok(prev.reactions.some(r=>r.id===bones[2]&&r.ns>0))
        }
      }
      if(f.state==='controlled'){
        assert.ok(f.margin>=-.02&&f.tilt<.18&&f.velocity.length()<.16&&f.spin<2.5)
        controlled=j
        break
      }
      if(refused||(start&&f.state==='falling'))break
    }
    assert.equal(events,1)
    if(nominal&&tick<670)assert.equal(controlled,tick,"short trace must end in actual control")
    for(const d of Object.values(feet))d.tangent/=d.upNs
    if(process.env.TRANSFER_TRACE)writeFileSync(out+'/'+split+'-'+strategy+'-'+index+'.json.gz',gzipSync(JSON.stringify(trace)))
    if(internalOnly)assert.equal(assist,0)
    return {input,...(motorPolicy?{motorTicks,peakDelta,internalOnly}:{}),diagnosis:{stages,seen,blocked,missed,firstReady,firstPin},plan,impulseNs,first,firstFall,lastRise,sums,refused,start:start??null,decision:decision??null,selected:selected??null,decisionForces,phase592,
      extend:extend??null,controlled:controlled??null,finalState,last:tick,marginMm,
      fullContact,peakContact,risePenMm:1000*peak,anchorMm:1000*maxGap,assistThrough670:tick>=670?assistCommon:null,
      assistTotal:assist,auxByOrigin,feet,maxPen,peakSelf,headNs,headPeak,peakEffort}

  }finally{
    lease?.dispose()
    assert.equal(physics.articulatedCount+physics.articulatedJoints,0)
    physics.dispose()
    rig.skeleton.dispose()
  }
}


mkdirSync(out,{recursive:true})
const cases=({validation,reference,replication})[split]
const subset=process.env.TRANSFER_CASES?.split(',').map(Number)
const rows=(subset??cases.map((_,i)=>i)).map(i=>run(cases[i],i))
writeFileSync(out+'/'+split+'-'+strategy+'.json',JSON.stringify(rows))
console.log(split,strategy,rows.filter(x=>x.controlled!=null).length,'/',rows.length)
