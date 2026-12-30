// Run one policy per process. C/D/E are negative controls injected only
// in this offline replay. No switch, privileged input or test pose ships.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {registerHooks} from 'node:module'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {validation,reference,prepareTrial} from './conditions.mjs'
import {replication} from './replication.mjs'
import {loadedPatch} from './centroidal.js'
import {mkdirSync,writeFileSync} from 'node:fs'
const file=path=>pathToFileURL(resolve(path)).href
const [strategy,split='reference',out='dist/support']=process.argv.slice(2)
assert.ok(['A','B','C','D','E','F'].includes(strategy))
assert.ok(['validation','reference','replication'].includes(split))
const mode=['A','F'].includes(strategy)?null:strategy
const policy={B:'lead=a.normal<b.normal?a:b',C:'lead=a.normal>b.normal?a:b',D:"lead=a.s.id==='foot_l'?a:b",E:"lead=a.s.id==='foot_r'?a:b"}
if(mode)assert.ok(['B','C','D','E'].includes(mode))
let changes=0
if(mode) registerHooks({
  load(url,context,next){
    const result=next(url,context)
    if(url!==file('engine/src/articulation/response.js'))return result
    const src=Buffer.from(result.source).toString('utf8')
    const pick='lead=chooseRelease(f,groups.sole,parts,surfaces,gravity,scale,split,probe)'
    assert.equal(src.split(pick).length,2,'Revisão diferente da esperada')
    changes++
    return {...result,source:src.replace(pick,policy[mode])}
  }
})
const {actor}=await import(file('tests/body-rig.mjs'))
const {prepareCharacters}=await import(file('engine/src/character-controller.js'))
const {rigidWorld}=await import(file('engine/src/rigid-bodies.js'))
const {relief}=await import(file('games/divina-comedia/src/relevo.js'))
await prepareCharacters()
assert.equal(changes,Number(Boolean(mode)))

function run(input){
  const nominal=split==='reference'&&!input.angle&&!input.percent
  const correction=strategy!=='A'
  const take=JSON.parse(readFileSync('tests/fixtures/bilateral-stance.json'))
  const {rig,parent}=actor()
  const {extent,resolution,recipe,bones,solids,seed,warmup,frames,id,hit,velocity,first}=take
  recipe.recovery.bilateralReplant=correction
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
  let events=0,plan=null
  function observeBody(recipe,members,basis,step){
    dt=step
    assert.ok(Math.abs(dt-1/60)<1e-8)
    return {
      read(id,x){if(id==='release')plan=x},prepare(){},contact(p,m,flip,n){loadedPatch(patches,p,m,flip,n,step)},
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
    lease=physics.attachBody({observeBody,id,rig,recipe,velocity,predictContacts:true,adaptiveReach:true,loadShapes:new Map(take.loadShapes)})
    const v=hit[1]
    const impulseNs=Math.hypot(v.x,v.y,v.z)
    lease.impact(hit[0],v)
    const sums=[]
    let firstFall=null,lastRise=null
    let rest=0,refused=false,start,extend,controlled,peak=0,maxGap=0,decision,selected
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
      rest=f.state==='resting'?rest+1:0
      maxGap=Math.max(maxGap,f.gap)
      if(f.state==='rising')peak=Math.max(peak,f.penetration)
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
        assert.deepEqual([pair.a,pair.b].sort(),feet)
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
    if(nominal)assert.ok(tick>=670)
    for(const d of Object.values(feet))d.tangent/=d.upNs
    return {input,plan,impulseNs,first,firstFall,lastRise,sums,refused,start:start??null,decision:decision??null,selected:selected??null,decisionForces,phase592,
      extend:extend??null,controlled:controlled??null,finalState,last:tick,marginMm,
      risePenMm:1000*peak,anchorMm:1000*maxGap,assistThrough670:tick>=670?assistCommon:null,
      assistTotal:assist,auxByOrigin,feet,maxPen,peakSelf,headNs,headPeak,peakEffort}

  }finally{
    lease?.dispose()
    assert.equal(physics.articulatedCount+physics.articulatedJoints,0)
    physics.dispose()
    rig.skeleton.dispose()
  }
}


mkdirSync(out,{recursive:true})
const rows=({validation,reference,replication})[split].map(run)
writeFileSync(out+'/'+split+'-'+strategy+'.json',JSON.stringify(rows))
console.log(split,strategy,rows.filter(x=>x.controlled!=null).length,'/',rows.length)
