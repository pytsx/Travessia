// Input is the unmodified stdout of tools/body-load-audit.mjs ... --support.
// A cadence schedules fixed ticks. Presentation observes but never steps a body.
import {episode} from './episode.mjs'
import {createHash} from 'node:crypto'
import {readFileSync,mkdirSync,writeFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {Vector3,Quaternion} from 'three'
import assert from 'node:assert/strict'
const root=process.env.OUT??'dist/physical/panel'
const historical=JSON.parse(readFileSync(process.argv[2]))
assert.equal(historical.length,46)
const takes=historical.map(({name,terrain,slopeDegrees,commands,kcc,rapier})=>({name,terrain,slopeDegrees,commands,ticks:kcc.ticks+rapier.ticks}))
function add(name,force,angle,pace=0,extra={}){
  const tick=pace>1.55?63:40
  const commands=[...(pace?[{tick:1,move:1,turn:0,speed:Math.min(pace,1.55)}]:[]),
    {tick,force,angle,move:pace?1:0,turn:0}]
  takes.push({name,terrain:'flat',commands,run:pace>1.55?pace:undefined,ticks:1000,...extra})
}
add('ankle',24,0)
add('step',60,0)
add('hands',100,180)
add('front',100,0)
add('side',100,90)
add('keep-walk',110.56,180,1.55)
add('sprint',120,180,3.1)
add('sprint-side',92,-74,3.45)
add('low',88,0,1.2,{obstacle:.19})
add('wall',112,0,1.18,{obstacle:1.2})
add('slope-return',71,165,1.12,{terrain:'slope',slopeDegrees:-12})
add('uneven-1',33,-32,.92,{seed:75137})
add('uneven-2',105,-159,1.34,{seed:98317})
add('uneven-3',117,149,3.18,{seed:207769})
// Kept separate from development. Never tune from these six cases.
if(process.env.HOLDOUT==='1'){
  takes.length=0
  for(const [seed,force,angle,pace] of [
    [405173,27,11,0],[741287,91,-83,0],[674817,58,-169,1.06],
    [541983,106,163,1.48],[964241,135,177,3.22],[800327,97,21,3.37],
  ])add('unseen-'+seed,force,angle,pace,{seed})
}
const quantile=(l,k)=>l.length?l.slice().sort((a,b)=>a-b)[Math.floor((l.length-1)*k)]:null
function trial(take,B,fps,dir){
  const e=episode(take,B),{sim,model}=e
  const rows=[],ms=[],hash=createHash('sha256')
  let frame=0,tick=0,credit=0,last,sequence=0
  const m={name:take.name,ticks:take.ticks,fps,peakMm:0,selfMm:0,gapMm:0,riseMm:0,head:0,hands:0,sole:0,knee:0,
    maxPD:0,integralPD:0,assistNm:0,returns:0,steps:0,missing:0,post:0,overlap:0,walk:0,travel:0,replans:0}
  const rootBone=e.rig.bones.pelvis
  function sample(){
    const t=performance.now()
    sim.advance(1/60,e.apply)
    const cost=performance.now()-t
    const f=model.frame,s=model.state,b=sim.body
    assert.equal(sim.ticks,tick+1)
    if(sim.physics.articulatedJoints!==(model.dynamic?14:0)||s.owner!==(model.dynamic?'rapier':'kcc'))m.overlap++
    const pos=rootBone.getWorldPosition(new Vector3()),q=rootBone.getWorldQuaternion(new Quaternion())
    const r={tick,phase:f.state??f.mode,x:b.x,z:b.z,moving:b.moving,returns:s.returns,owner:s.owner,
      root:pos.toArray(),q:q.toArray(),center:f.center.toArray(),velocity:f.velocity?.toArray(),margin:f.margin,
      event:s.event,recovery:s.recovery,planted:f.contacts.filter(c=>c.planted).map(c=>c.id)}
    if(model.dynamic){
      ms.push(cost)
      m.hit??=tick
      if(f.state==='falling')m.fall??=tick
      if(f.state==='resting')m.rest??=tick
      if(f.state==='rising'){m.rise??=tick;m.riseMm=Math.max(m.riseMm,f.penetration*1000)}
      if(f.state==='controlled')m.controlled??=tick
      const loads=f.reactions.filter(p=>p.ns>0&&f.contacts.some(c=>c.id===p.id&&c.signed<=.002))
      if(loads.some(p=>/^foot/.test(p.id))){m.sole++;m.firstSupport??=tick}
      if(loads.some(p=>/^neck/.test(p.id)))m.head++
      if(loads.some(p=>/^(hand|lowerarm)/.test(p.id))){m.hands++;m.firstHand??=tick}
      if(loads.some(p=>/^calf/.test(p.id)))m.knee++
      if(f.control.active?.step)m.steps++
      m.replans=Math.max(m.replans,f.control.active?.replans??0)
      m.maxPD=Math.max(m.maxPD,...f.joints.map(j=>j.effort))
      m.integralPD+=f.joints.reduce((a,j)=>a+j.effort/60,0)
      m.assistNm=Math.max(m.assistNm,f.control.assistNm)
      if(f.penetration*1000>m.peakMm){m.peakMm=f.penetration*1000;m.pair=f.deepest;m.peakTick=tick}
      if(f.deepest?.own)m.selfMm=Math.max(m.selfMm,1000*f.penetration)
      m.gapMm=Math.max(m.gapMm,1000*f.gap)
      Object.assign(r,{mm:f.penetration*1000,deepest:f.deepest,tilt:f.tilt,gap:f.gap,spin:f.spin,stage:f.control.stage,
        control:f.control.active,loads:loads.map(p=>[p.id,p.ns]),pd:f.joints.map(j=>[j.id,j.effort]),assist:f.control.assistNm})
    }else{
      if(!r.planted.length)m.missing++
      if(s.returns>m.returns){
        m.back=tick
        m.jumpMm=pos.distanceTo(new Vector3().fromArray(last.root))*1000
        m.yawJump=q.angleTo(new Quaternion().fromArray(last.q))
        m.residual=last.velocity&&Math.hypot(...last.velocity)
        m.speedJump=last.velocity&&new Vector3().fromArray(last.velocity).distanceTo(s.velocity)
      }
      if(s.returns&&tick>m.back){
        m.post++
        m.travel+=Math.hypot(r.x-last.x,r.z-last.z)
        m.walk=Math.max(m.walk,sequence=b.moving>.1?sequence+1:0)
      }
    }
    m.returns=s.returns
    m.impacts=s.impacts
    hash.update(JSON.stringify(r))
    rows.push({...r,ms:cost})
    last=r
  }
  try{
    while(tick<take.ticks){
      credit+=60
      while(credit>=fps&&tick<take.ticks){sample();tick++;credit-=fps}
      e.parent.updateMatrixWorld(true)
      e.rig.skeleton.update()
      frame++
    }
    assert.equal(m.overlap,0)
    if(B)assert.equal(m.assistNm,0)
    m.frames=frame
    m.digest=hash.digest('hex')
    m.dynamic=ms.length
    m.medianMs=quantile(ms,.5)
    m.p95Ms=quantile(ms,.95)
    if(dir)writeFileSync(dir+'/'+take.name+'.json.gz',gzipSync(JSON.stringify({take,m,rows}),{level:2}))
    return m
  }finally{e.dispose()}
}
for(const label of (process.env.PAIR??'AB')){
  const dir=root+'/'+label
  mkdirSync(dir,{recursive:true})
  const results=[]
  for(const t of takes){
    if(process.argv.length>3&&!process.argv.slice(3).includes(t.name))continue
    const m=trial(t,label==='B',60,dir)
    results.push(m)
    console.log(label,t.name,m.hit,m.back,m.peakMm.toFixed(3))
    if(process.env.CADENCE==='1'&&['ankle','stride-flat-180','stride-slope-150','ledge-88-90-100','uneven-2','sprint','wall'].includes(t.name)){
      m.cadence=[30,144].map(fps=>{
        const {digest,frames}=trial(t,label==='B',fps)
        return {fps,frames,digest,match:m.digest===digest}
      })
    }
    writeFileSync(dir+'/summary.json',JSON.stringify(results))
  }
}
