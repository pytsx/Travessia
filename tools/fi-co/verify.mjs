// Independent, fail-closed audit of a paid single-hit Aqueronte visit.
// No dependency on the controller or its acceptance/recorded peak flags.
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {pathToFileURL} from 'node:url'

export const readVisit=file=>JSON.parse(gunzipSync(readFileSync(file)))
const vec=(a,n=3)=>a?.length===n&&a.every(Number.isFinite)
const dist=(a,b)=>vec(a,b?.length)&&vec(b,b?.length)?Math.hypot(...a.map((x,i)=>x-b[i])):Infinity
function force(row,match){
  return (row.reactions??[]).reduce((s,p)=>s+(match.test(p.id)&&p.ns>0?p.ns*60:0),0)
}
const both=(r,group)=>['_l','_r'].every(side=>r.reactions?.some(p=>p.id===group+side&&p.ns>0))
function feet(r){
  return both(r,'foot')&&r.reactions.every(p=>/^foot_[lr]$/.test(p.id)&&Number.isFinite(p.ns)&&p.ns>0)&&
    r.supportPatches?.length===2&&['_l','_r'].every(side=>r.supportPatches.some(p=>
      p.id==='foot'+side&&p.pad&&Number.isFinite(p.ns)&&p.ns>0&&Number.isFinite(p.friction)&&p.friction>0&&
      p.normal?.y>0&&['x','y','z'].every(k=>Number.isFinite(p.point?.[k]))))
}
// Independent geometric check for these unscaled humanoidBody visits.
// The two native sole pads have a 55 mm radius (recipe.js). No rescaling
// or clamping of negative capture margins. The line joins loaded patches.
function geometric(r){
  if(!vec(r.center)||!vec(r.velocity))return false
  const [p,q]=r.supportPatches.map(a=>a.point)
  const dx=q.x-p.x,dz=q.z-p.z,sq=dx*dx+dz*dz
  if(!(sq>1e-12))return false
  const along=(x,z)=>Math.min(1,Math.max(0,((x-p.x)*dx+(z-p.z)*dz)/sq))
  const edge=(x,z)=>.055-Math.hypot(x-p.x-along(x,z)*dx,z-p.z-along(x,z)*dz)
  const [x,y,z]=r.center
  const h=y-p.y-(q.y-p.y)*along(x,z)
  if(!(h>0))return false
  const t=Math.sqrt(h/9.81)
  const com=edge(x,z),capture=edge(x+t*r.velocity[0],z+t*r.velocity[2])
  return com>=0&&capture>=0&&Math.abs(com-r.comMargin)<1e-7&&Math.abs(capture-r.margin)<1e-7
}
function stable(r){
  return feet(r)&&geometric(r)&&Number.isFinite(r.margin)&&r.margin>=0&&Number.isFinite(r.comMargin)&&r.comMargin>=0&&
    vec(r.velocity)&&Math.hypot(...r.velocity)<.16&&Number.isFinite(r.spin)&&r.spin<2.5&&Number.isFinite(r.tilt)&&r.tilt<.18
}
export function classify({summary:s,rows:a}){
  const failures=[]
  const gate=(ok,id)=>{if(!ok)failures.push(id)}
  const hit=a.findIndex(r=>r.joints>0),back=a.findIndex(r=>r.returns>0),rise=a.findIndex(r=>r.phase==='rising')
  const active=a.filter(r=>r.joints>0),events=a.flatMap(r=>(r.actuation??[]).map(change=>[r.j,...change]))
  const peak=Math.max(0,...active.map(r=>r.penetration*1000))
  gate(a.length===1020&&a.every((r,i)=>r.j===i&&vec(r.position,2)&&Array.isArray(r.actuation)&&
    Number.isInteger(r.probes)&&Number.isInteger(r.kcc)&&r.probes>=0&&r.kcc>=0&&r.probes+r.kcc<=1),'trace')
  gate(s.shots?.length===1&&s.shots[0]===12&&s.damage?.some(d=>d.kind==='magia'&&d.amount===36&&d.before===90&&d.after===54)&&
    hit>0&&Math.abs(a[hit].acceptedNs-110.56)<1e-5,'single-paid-hit')
  gate(events.length===1&&events[0][0]===hit&&events[0][1]===a[hit]?.id+1&&events[0][2]==='pelvis'&&
    events[0][3]==='applyImpulse'&&Math.abs(events[0][4]-110.56)<1e-5&&active.every(r=>r.control?.assistNm===0),'external-actuation')
  gate(hit>0&&rise>hit&&active.length>0&&active.every(r=>r.water===0&&r.owner==='rapier'&&r.joints===14&&
    r.id===a[hit].id&&r.hosts===1&&!r.kcc&&!r.probes),'dynamic-owner')
  gate(active.length>0&&active.every(r=>Number.isFinite(r.penetration)&&r.penetration>=0&&r.penetration<=.004),'penetration')
  const hands=active.find(r=>r.phase==='rising'&&both(r,'hand')&&force(r,/^foot_/)===0&&force(r,/^hand_/)>0)
  const soles=active.find(r=>r.j>hands?.j&&feet(r)&&geometric(r)&&Number.isFinite(r.comMargin)&&r.comMargin>=0&&Number.isFinite(r.margin)&&r.margin>=0)
  gate(!!hands&&!!soles&&soles.j<back,'hands-to-feet')
  const end=back>=12?a.slice(back-12,back):[]
  gate(end.length===12&&end.every((r,i)=>stable(r)&&r.phase===(i===11?'controlled':'rising')),'supported-12')
  const native=back>rise&&rise>hit&&a.slice(hit,back).every(r=>r.joints===14)&&
    a.reduce((n,r)=>n+r.probes,0)===1&&a[back].probes===1&&a[back].phase==='handoff'&&!a[back].kcc&&
    a.slice(back).every(r=>r.owner==='kcc'&&r.joints===0&&r.returns===1&&r.id===a[hit].id&&r.hosts===1)
  gate(native,'native-return')
  const prior=a[back-1]?.pelvis,next=a[back]?.pelvis
  const jump=vec(prior?.at)&&vec(next?.at)?1000*dist(prior.at,next.at):null
  const angle=vec(prior?.q,4)&&vec(next?.q,4)?Math.min(dist(next.q,prior.q),dist(next.q,prior.q.map(x=>-x))):null
  gate(jump!==null&&jump<=.001&&angle!==null&&angle<=5e-7,'continuity')
  let streak=0,walk=0,start=null,first120=null
  if(back>0)for(let j=back+1;j<a.length;j++){
    const r=a[j]
    streak=r.kcc===1&&r.owner==='kcc'&&!r.joints&&r.moving>.1&&dist(r.position,a[j-1].position)>1e-6?streak+1:0
    if(streak===120)first120??=j-119
    if(streak>walk){walk=streak;start=j-walk+1}
  }
  gate(walk>=120,'continuous-walk')
  return {name:s.name,seed:s.seed,hit,rise,peak,events:events.length,hands:hands?.j,N:hands&&force(hands,/^hand_/),
    soles:soles?.j,capture:end.length?Math.min(...end.map(r=>r.margin*1000)):null,
    com:end.length?Math.min(...end.map(r=>r.comMargin*1000)):null,
    back:back>0?back:null,jump,start,walk,first120,ok:!failures.length,failures}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  if(process.argv.length<3)throw Error('Pass one or more game.mjs .json.gz receipts')
  for(const file of process.argv.slice(2)){
    const result=classify(readVisit(file))
    console.log(JSON.stringify(result))
    if(!result.ok)process.exitCode=1
  }
}
