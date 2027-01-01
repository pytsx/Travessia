// Same chapter, Cast, gait, roster, input and Rapier as the direct visits.
// No renderer or audio here. The browser suite checks the final presentation.
import * as runtime from '../../games/divina-comedia/src/motor-training-runtime.js'
import {Game} from '../../games/divina-comedia/src/jogo.js'
import {fresh} from '../../games/divina-comedia/src/memoria.js'
import {Cast} from '../../games/divina-comedia/src/elenco.js'
import {Art} from '../../games/divina-comedia/src/arte.js'
import {actors} from '@travessia/engine/humans'
import {Scene,Texture} from '@travessia/engine/three'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
import {gzipSync} from 'node:zlib'
const library=await actors()
const policy=JSON.parse(readFileSync(process.env.MOTOR??'docs/articulated/neural/recovery.json'))
// Neutral readout to measure the same experimental contact-transfer rig.
const motorPolicy=process.env.MOTOR?policy:{...policy,generation:0,weights:policy.weights.map(()=>0)}
const motorSession=process.env.PILOT?null:runtime.motorTrainingDomain.preview(motorPolicy)
async function visit(data){
 const g=new Game(data,()=>{},{dizimoBodyEnabled:true,motorSession})
 g.researchRuntime=runtime
 await g.prepareMotion()
 const texture=new Texture()
 const cast=new Cast(new Scene(),new Art({actors:library,armor:Array(4).fill(texture),tiles:Array(7).fill(texture),light:texture}),g)
 for(const job of cast.preparation())job()
 g.mode='play'
 return {g,cast}
}
// Frozen after training. Never use these visits for optimizer input.
const visits=[
  ['diagonal',234891,2.15,3.6,13],['margem',237802,-2.15,3.45,5],
  ['outra-rota',234898,4.9,.6,12],
  ['frente',234891,5.65,0,20],['lateral',234891,0,3.2,1],
  ['degrau',237802,-1.95,3.65,7],['segundo',234891,5.65,0,20,true],
  ['duplo-lateral',234891,0,3.2,1,true],['borda',237802,-2.5,3.05,7]
]

const root=process.env.OUT??'dist/r5/visits'
mkdirSync(root,{recursive:true})
for(const [name,seed,x,z,prep,again] of visits){
 if(process.argv.length>2&&!process.argv.slice(2).includes(name))continue
 const {g,cast}=await visit({...fresh('Dízimo · corpo',false),chapter:1,seeds:{1:seed}})

 try{
  const p=g.p,dt=1/60
  let a
  for(let j=0;j<600&&!a;j++){g.tick(dt,{});a=g.mobs.find(m=>m.kind==='guarda'&&!m.boss)}
  assert.ok(a)
  Object.assign(p,{x:a.x+x,z:a.z+z,y:0,support:0,vx:0,vz:0,vy:0,grounded:true})
  function aim(){
    p.yaw=Math.atan2(a.x-p.x,p.z-a.z)
    p.pitch=Math.atan2(g.eye(a)-g.eye(p),Math.hypot(a.x-p.x,a.z-p.z))
  }
  aim();g.equip('fire')
  for(let j=0;j<prep;j++)g.tick(dt,{})
  aim()
  let kcc=0
  const step=g.character.step.bind(g.character)
  g.character.step=(b,...args)=>{if(b.kind===a.kind&&b.id===a.id)kcc++;return step(b,...args)}
  const shots=[],rows=[],damage=[],deal=g.damage.bind(g)
  g.damage=(victim,amount,kind,...rest)=>{
   const before=victim.hp
   const result=deal(victim,amount,kind,...rest)
   if(victim===a&&victim.hp!==before)damage.push({j:rows.length,kind,amount,before,after:victim.hp})
   return result
  }
  for(let j=0;j<1020;j++){
   if(!j||again&&j===36){
    const mana=p.mana
    g.action('primary')
    shots.push(mana-p.mana)
   }
   kcc=0
   const movement={z:-1,run:true}
   g.tick(dt,j>=(again?66:30)&&j<240?movement:{})
   const r=g.dizimoPilot.receipts.find(r=>r.id===a.id)
   if(r){
    assert.equal(r.policy,motorSession?.fingerprint)
    if(r.motor){
      const {axes=[],...flags}=r.motor
      r.motor={...flags,maxDelta:Math.max(0,...axes.map(axis=>Math.abs(axis.delta)))}
    }
   }
   rows.push({j,kcc,hp:a.hp,moving:a.moving,position:[a.x,a.z],...r})
  }
  const up=rows.filter(r=>r.phase==='rising'),peak=up.slice().sort((a,b)=>b.penetration-a.penetration)[0]
  const back=rows.find(r=>r.returns===1)
  const summary={name,seed,policy:motorSession?.fingerprint??null,shots,damage,hit:rows.find(r=>r.joints)?.j,rise:up[0]?.j,peak:peak?.j,mm:peak?peak.penetration*1000:null,pair:peak?.deepest,
    last:up.at(-1)?.control.stage,back:back?.j,death:rows.find(r=>r.hp<=0)?.j,walking:rows.filter(r=>r.j>back?.j&&r.owner==='kcc'&&r.moving>.1&&r.kcc===1).length}
  if(motorSession){
    summary.motorTicks=rows.filter(r=>r.motor?.active).length
    summary.maxDelta=Math.max(...rows.map(r=>r.motor?.maxDelta??0))
    assert.ok(rows.some(r=>r.motor?.generation===motorPolicy.generation)&&!rows.some(r=>r.motor?.fallback))
  }
  summary.accepted=!!back&&summary.mm!=null&&summary.mm<=4&&summary.walking>=120
  summary.fullMm=1000*Math.max(...rows.map(r=>r.penetration??0))
  summary.strict=summary.accepted&&summary.fullMm<=4
  summary.strides=rows.filter(r=>r.cadence?.delta).length
  summary.maxUnilateral=Math.max(...rows.map(r=>r.control?.unsupported??0))
  console.log(JSON.stringify(summary))
  writeFileSync(root+'/'+name+'.json.gz',gzipSync(JSON.stringify({summary,rows})))
  assert.equal(damage.filter(r=>r.kind!=='guia').length,shots.length)
  assert.deepEqual(shots,again?[12,12]:[12])
  assert.ok(rows.every(r=>r.kcc<=1&&(!r.joints||!r.kcc&&r.owner==='rapier')))
  assert.equal(Math.max(...rows.map(r=>r.impacts??0)),shots.length)
  assert.ok(rows.every((r,i)=>!r.returns||rows[i-1]?.returns||r.hp>0&&r.owner==='kcc'&&!r.joints&&!r.kcc))
  assert.ok(rows.every((r,i)=>i===0||rows[i-1].hp>0||!r.kcc&&!r.returns))
 }finally{cast.restore();g.disposeMotion()}
}
