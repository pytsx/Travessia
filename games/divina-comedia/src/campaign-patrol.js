// Campaign content adapter for the same typed engine behavior as the Studio.
// One existing brain supplies all observations; the ordinary campaign KCC,
// attack timings and local obstacle navigator keep their ownership of motion.
import {compileBehavior,createBehavior} from '@travessia/engine/behavior'
import {angle,dist,turn,chapterEdit} from './mundo.js'
import {limit} from './relevo.js'
const owners=new WeakMap()
function drySegment(g,a,b,r){
  if(g.obstructed(a,b,r))return false
  const n=Math.max(1,Math.ceil(dist(a,b)/.45))
  for(let k=0;k<=n;k++){
    const t=k/n,x=a.x+(b.x-a.x)*t,z=a.z+(b.z-a.z)*t
    if(Math.max(Math.abs(x),Math.abs(z))>limit-2||g.field.depth(x,z)>.08||g.field.bridge(x,z))return false
    if(Math.abs(g.field.height(x-r,z)-g.field.height(x+r,z))>r*1.3||
       Math.abs(g.field.height(x,z-r)-g.field.height(x,z+r))>r*1.3)return false
  }
  return true
}
// Deterministic authored offsets, fitted only to genuinely dry and native
// traversable ground. No teleport, new spawn, random draws or changed save.
export function bindCampaignPatrol(g,a){
  const p=g.region.guardPatrol
  if(!p||a.kind!=='guarda'||a.boss||!a.brain||chapterEdit(g.i)||g.dizimoPreview||g.dizimoBodyEnabled||g.voxelMode)return false
  if(owners.has(a))return true
  let points
  for(let i=0;i<8;i++){
    const yaw=(i+Math.abs(a.id)%4)*Math.PI/4,c=Math.cos(yaw),s=Math.sin(yaw)
    const candidate=p.offsets.map(([x,z])=>({x:a.baseX+c*x-s*z,z:a.baseZ+s*x+c*z}))
    if(candidate.every((q,j)=>drySegment(g,q,candidate[(j+1)%candidate.length],a.r+.12))&&drySegment(g,a,candidate[0],a.r+.12)){
      points=candidate;break
    }
  }
  if(!points)return false
  const plan=compileBehavior({version:1,id:'aqueronte-guard-patrol',initial:'patrol',
    senses:{range:12,halfAngle:1.68,memory:4,capacity:8},inputs:[],
    states:[{id:'patrol',action:{kind:'patrol',speed:p.speed,radius:.45,points}},
      {id:'alert',action:{kind:'alert',capabilities:['idle']}}],
    transitions:[{id:'notice',from:'patrol',to:'alert',priority:1,when:[{fact:'mode',op:'ne',value:'idle'}]},
      {id:'resume',from:'alert',to:'patrol',priority:1,when:[{fact:'mode',op:'eq',value:'idle'}]}]})
  const behavior=createBehavior(plan,{actor:'guard-'+a.id,visit:'chapter-'+g.i,home:a,seed:g.seed>>>0})
  owners.set(a,{behavior,points,intent:null})
  // Real sight, damage and semantic noise—not a synthetic encounter target.
  a.yaw=angle(a,points[1])
  return true
}
export function stepCampaignPatrol(g,a,observation,dt){
  const o=owners.get(a)
  if(!o)return false
  o.intent=o.behavior.step({self:a,observation,capabilities:['idle'],committed:a.wind>0})
  if(o.intent?.kind!=='patrol'||observation.mode!=='idle'||a.wind>0)return false
  const goal=o.intent.goal
  if(goal){
    // Keep campaign movement and collision in the original single ai() KCC
    // sweep. No second physical move or sensory sample from the typed graph.
    a.yaw+=turn(a.yaw,angle(a,goal))*Math.min(1,dt*3)
    if(dist(a,goal)>.45)g.walk(a,goal,o.intent.speed,dt)
  }
  return true
}
export function campaignPatrolState(a){
  const o=owners.get(a)
  return o?{points:o.points.map(p=>({...p})),intent:o.intent?{...o.intent}:null}:null
}
