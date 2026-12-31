import {actor,humans,data} from '../../tests/body-rig.mjs'
import {MeshBasicMaterial} from 'three'
import {humanoidBody,createArticulatedContacts} from '@travessia/engine/articulated-body'
import {prepareCharacters} from '@travessia/engine/character-controller'
import {createBodyActions,bodyClips} from '@travessia/engine/body-actions'
import {previewHost} from '../../studio/body-preview.js'
import {npcDocument,compileNpc,driveNpc,fitNpcProfile} from '../../studio/body-npc.js'
import {observer} from './observer.mjs'
import {writeFileSync,mkdirSync,readFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import assert from 'node:assert/strict'
await prepareCharacters()
const motorPolicy=process.env.MOTOR?JSON.parse(readFileSync(process.env.MOTOR)):undefined
const dir=process.env.OUT??'dist/series'
mkdirSync(dir,{recursive:true})
const takes=[
  ['oblique',48,-45],['obliqueHard',95,-45],['back',37,180],['front',37,0],
  ['riser',37,0,'pelvis','steps'],['steps',100,180,'pelvis','steps'],
  ['slope',100,0,'pelvis','slope'],['light',18,0],['lateral',48,90],
  ...[false,true].flatMap(walk=>['chest','shoulder_r'].flatMap(site=>
    [48,100].map(force=>[site+'-'+force+(walk?'-walk':''),force,0,site,'flat',walk]))),
  ['rearWalk',110.56,180,'pelvis','flat',true],['slantWalk',110.56,-150,'pelvis','slope',true],
  ['forward',100,0],['rear',100,180]
]
const extra=[
  ['right',48,45],['left',40,-63],['diagonal',55,57],['strong',84,-67],
  ['quarter',62,33],['rearQuarter',53,133],['rearSide',79,-118],
  ['shoulderSide',49,68,'shoulder_r'],['walkingSide',63,-74,'chest','flat',true],
  ['crossGrade',47,57,'pelvis','slope'],['crossSteps',54,-65,'pelvis','steps'],
  ['otherFoot',72,113,'pelvis','flat',true]
]
const dt=1/60
function take([name,force,angle,site='pelvis',terrain='flat',walk=false],mode){
  const anatomy=process.env.ANATOMY??'man',massScale=Number(process.env.MASS_SCALE??1)
  assert.ok(['man','woman'].includes(anatomy)&&Number.isFinite(massScale)&&massScale>0)
  const {rig,parent,clips}=actor(anatomy),s=data[anatomy]
  const mesh=humans.skin(rig.root,rig.skeleton,s.points,s.joints,s.weights,s.indices,null,new MeshBasicMaterial())
  const profile=fitNpcProfile(humanoidBody(rig),rig,s)
  for(const part of profile.segments){
    part.mass*=massScale
    if(part.inertia)part.inertia=part.inertia.map(x=>x*massScale)
  }
  const doc=npcDocument(profile,{model:anatomy,action:'free',terrain,recover:true})
  const stairs=terrain==='steps'
  doc.commands=[...((walk||stairs)?[{tick:1,move:1,turn:0,speed:1.55}]:[]),
    ...(stairs?[{tick:52,move:0,turn:0}]:[]),{tick:stairs?97:40,move:0,turn:0,force,angle,site}]
  if(stairs)delete doc.commands[0].speed
  if(mode==='integrated'||mode==='steps')doc.npc.adaptiveReach=doc.npc.bilateralReplant=true
  if(motorPolicy)doc.npc.motorPolicy=motorPolicy
  const source=reference?.find(v=>v.name===name)
  if(source)doc.commands=source.commands
  const spec=compileNpc(doc),sim=previewHost(spec,{slopeDegrees:source?.slopeDegrees??(name==='slantWalk'?19.615133305549055:10)})
  const motion=humans.groundActionMotion(rig,clips,{contextual:bodyClips,floor:sim.floor})
  const pose=createBodyActions(rig,clips,motion)
  const trace=[],changes=[],check=createArticulatedContacts({rig,mesh})
  let t=0,last,leg=0
  const measure=observer(r=>trace.push({...r,t}))
  const attach=sim.physics.attachBody
  sim.physics.attachBody=o=>{
    // The extra step policy lost two native returns. Only this explicit
    // ablation requests it. Activated only via research-steps.mjs.
    const recipe=mode==='steps'?{...o.recipe,recovery:{...o.recipe.recovery,balanceSteps:true}}:o.recipe
    return attach({...o,recipe,observeBody:measure})
  }
  const {apply,model}=driveNpc({rig,mesh,sim,person:parent,spec,resetMotion:motion.reset,
    sample(b,time,resolve,dt){pose(dt,b,spec.recipe,time,{resolve})}})
  try{
    for(;t<Number(process.env.TICKS??(source?source.kcc.ticks+source.rapier.ticks:1000));t++){
      const n=trace.length
      sim.advance(dt,apply)
      assert.ok(trace.length<=n+1)
      assert.equal(sim.physics.articulatedJoints,model.dynamic?14:0)
      const f=model.frame,flags=[model.state.owner,f?.state??f?.mode,f?.control?.stage,model.state.returns]
      const key=flags.join()
      if(key!==last)changes.push([t,...flags])
      last=key
      if(model.dynamic){
        parent.updateMatrixWorld(true)
        for(const {a,b,depth} of check.measure().contacts)
          if([a,b].every(id=>/^(thigh|calf)_/.test(id)))leg=Math.max(leg,depth)
      }
    }
    assert.equal(model.state.impacts,doc.commands.filter(c=>c.force).length)
    const max=f=>Math.max(0,...trace.map(f))
    const origins={}
    const aux=trace.flatMap(f=>f.impulses)
    for(const p of aux){
      const o=origins[p.origin]??={count:0}
      o.count++
      for(const k of ['linear','angular','direct']){
        const u=o[k]??={sum:[0,0,0],norm:0}
        for(let i=0;i<3;i++)u.sum[i]+=p[k][i]
        u.norm+=Math.hypot(...p[k])
      }
    }
    if(!process.env.REFERENCE)assert.equal(origins.impact?.count??0,trace.length?1:0)
    const peak=trace.find(f=>f.tilt>=Math.PI/3)
    const slip=trace.flatMap(f=>Object.values(f.skin).flatMap(s=>s?.slip==null?[]:[s.slip*1000])).sort((a,b)=>a-b)
    const requests=trace.filter(f=>f.decision?.balanceStep).map(f=>({tick:f.t,...f.decision.balanceStep}))
    const result={name,mode,anatomy,massScale,mass:profile.segments.reduce((sum,p)=>sum+p.mass,0),riseMm:max(f=>f.state==='rising'?f.pen:0)*1000,plan:trace.find(f=>f.plan)?.plan,active:trace.filter(f=>f.active).length,commands:doc.commands,terrain,changes,n:trace.length,requests,
      fall:trace.find(r=>r.state==='falling')?.t??null,back:changes.find(a=>a[4])?.[0]??null,
      lean:peak?Math.atan2(peak.facing.x,peak.facing.z)*180/Math.PI:null,
      hand:trace.find(f=>f.patches.some(p=>p.role==='palm'))?.t??null,
      head:trace.find(f=>f.patches.some(p=>p.role==='head'))?.t??null,
      simultaneous:trace.filter(f=>f.axes.some(a=>a.share>0)&&f.patches.some(p=>p.role==='sole')&&f.state!=='falling').length,
      stance:origins['stance-root']?.angular.norm??0,origins,
      assist:aux.reduce((a,p)=>a+Math.hypot(...p.direct),0),
      gap:max(f=>f.gap)*1000,leg:leg*1000,pen:max(f=>f.pen)*1000,energy:max(f=>f.kinetic),
      passive:trace.reduce((n,r)=>n+r.axes.filter(a=>!a.k&&!a.d).length,0),
      unsupported:trace.filter(f=>f.patches.some(p=>p.role==='sole')&&!f.support).length,
      slipN:slip.length,slip99:slip[Math.ceil(.99*slip.length)-1]??null}
    writeFileSync(dir+'/'+mode+'-'+name+'.json.gz',gzipSync(JSON.stringify({result,trace}),{level:1}))
    return result
  }finally{
    model.dispose()
    assert.equal(sim.physics.articulatedCount,0)
    assert.equal(sim.physics.articulatedJoints,0)
    sim.dispose()
    mesh.geometry.dispose();mesh.material.dispose();rig.skeleton.dispose()
  }
}
const out=[]
const reference=process.env.REFERENCE?JSON.parse(readFileSync('dist/before.json')):null
const original=reference?.filter(t=>t.rapier.ticks).map(t=>[t.name,0,0,'pelvis',t.terrain])
for(const test of (original??(process.env.EXTRA?extra:takes)))if(new RegExp(process.env.CASES??'.').test(test[0]))
  for(const mode of (process.env.MODES??'observe').split(',')){
    const s=take(test,mode)
    out.push(s)
    console.log(s.name,s.mode,...['fall','back','hand','head','stance','assist','gap','pen','energy','simultaneous','unsupported','passive'].map(k=>s[k]==null?'-':+s[k].toFixed(2)))
    writeFileSync(dir+'/body.json',JSON.stringify(out,null,2))
  }
