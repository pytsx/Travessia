import {Vector3} from '@travessia/engine/three'
import {compileVfx} from '@travessia/engine/vfx'
const tau=Math.PI*2,v=()=>new Vector3(),phase=x=>(x%tau+tau)%tau
const strength={min:0,max:1,default:0},unit={min:0,max:1,default:1},angle={min:0,max:tau,default:0}
const bind=(field,input,curve=[0,1])=>({field,input,curve,ease:'linear'})
const common=[bind('opacity','gain'),bind('size','radius')],radius=.21
const arc=(id,r,width,opacity,segments,span,start)=>({id,type:'arc',socket:'center',basisU:'u',basisV:'v',size:r,width,color:'#39ceff',opacity,segments,arcSpan:span,arcStart:start?tau:0,duration:60,bind:[...common,bind('width','radius'),...(start?[bind('arcStart',start)]:[])]})
const parts=[arc('ring',radius*.7,radius*.035,.49,40,tau)]
for(let i=0;i<3;i++){
 parts.push(arc('arc-'+i,radius,radius*.044,.84,14,1.58,'angle'+i))
 for(const k of ['minus','plus'])parts.push({id:`ray-${i}-${k}`,type:'filament',socket:`${k}${i}`,to:`tip${i}`,color:'#fff5d4',size:radius*.04,opacity:.76,steps:2,duration:60,bind:common})
 parts.push({id:'point-'+i,type:'core',socket:'tip'+i,color:'#39ceff',size:radius*.19,opacity:1,duration:60,bind:common})
}
const guardPlan=compileVfx({version:2,id:'blade-crest',channels:{gain:strength,radius:unit,angle0:angle,angle1:angle,angle2:angle},components:parts})
const idlePlan=compileVfx({version:2,id:'ember-idle',channels:{gain:{...strength,default:1}},components:[{id:'warm',type:'core',socket:'center',color:'#ffb349',size:.012,opacity:.30,duration:60,bind:[bind('opacity','gain')]}]})
// Native blade and palm transforms supplied after pose. One mutually
// exclusive guard/idle handle; no action, shield state or contact decisions.
export function handAdornmentPresenter(world,overlay=world){
 let slot=null,seen=false,accepted=0,rejected=0
 const u=v(),up=v()
 function stop(){if(slot?.id)slot.pool.stop(slot.id);slot=null}
 function get(kind,pool,center){
  seen=true
  if(slot&&(slot.kind!==kind||slot.pool!==pool||!pool.inspect(slot.id)))stop()
  if(slot)return slot
  const plan=kind==='guard'?guardPlan:idlePlan,sockets=Object.fromEntries(plan.external.map(k=>[k,v().copy(center)])),values={gain:1,radius:1,angle0:0,angle1:0,angle2:0}
  if(kind==='guard'){sockets.u.copy(u);sockets.v.copy(up)}
  const id=pool.play(plan,{sockets,values});if(!id){rejected++;return null}
  slot={id,kind,pool,sockets,values};accepted++;return slot
 }
 function idle(center,first){const s=get('idle',first?overlay:world,center);if(s){s.sockets.center.copy(center);s.values.gain=1}return true}
 function guard(center,camera,amount,t,first){
  u.setFromMatrixColumn(camera.matrixWorld,0);up.setFromMatrixColumn(camera.matrixWorld,1)
  const s=get('guard',first?overlay:world,center);if(!s)return true
  s.sockets.center.copy(center);s.sockets.u.copy(u);s.sockets.v.copy(up);s.values.gain=.8*amount;s.values.radius=amount
  const r=radius*amount
  for(let i=0;i<3;i++){
   const a=t*.72+i*tau/3;s.values['angle'+i]=phase(a)
   s.sockets['tip'+i].copy(center).addScaledVector(u,r*1.16*Math.cos(a)).addScaledVector(up,r*1.16*Math.sin(a))
   for(const [name,sign] of [['minus',-1],['plus',1]])s.sockets[name+i].copy(center).addScaledVector(u,r*.7*Math.cos(a+sign*.45)).addScaledVector(up,r*.7*Math.sin(a+sign*.45))
  }
  return true
 }
 return {begin(){seen=false},idle,guard,end(){if(!seen)stop()},hideHand(){if(slot){seen=true;slot.values.gain=0}},
  reset(){stop();accepted=rejected=0},dispose(){stop()},rebaseZ(offset){if(slot?.pool===world)for(const [k,p] of Object.entries(slot.sockets))if(!['u','v'].includes(k))p.z+=offset},get stats(){return {accepted,rejected,active:!!slot}}}
}
