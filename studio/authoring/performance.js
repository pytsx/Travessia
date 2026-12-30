import {createWorld,fixedStep} from '@travessia/engine'
import {actionRegistry,compileAction,actionRuntime} from '@travessia/engine/actions'
import {compileAttributes,attributeSession,attributePort,attributeLimits} from '@travessia/engine/attributes'

const registry=actionRegistry([
  {id:'gesture',version:1,kind:'hand',lanes:()=>['hands']},
  {id:'effect',version:1,kind:'vfx'},
  {id:'commit',version:1,kind:'port'},
])
const valid=(ok,label)=>{if(!ok)throw Error('Ação inválida · '+label)}
export function performanceDraft(){
  return {version:1,hands:'',vfx:'',tool:0,charge:36,recovery:24,cooldown:90,cost:10,
    minimum:0,seed:42,attributes:{version:1,attributes:[
      {id:'energia',type:'resource',unit:'pt',min:0,max:100,base:100,current:100,round:'none',regulation:'manual'},
      {id:'potencia',type:'number',unit:'m/s',min:1,max:250,base:18,round:'none',override:false},
    ],effects:[{id:'impulso',category:'tool',delay:0,duration:240,stack:'renew',intensity:1,
      modifier:{attribute:'potencia',op:'add',value:6}}]}}
}
// Studio exposes a constrained composer. Timing, conditions and delivery are compiled by actions.
export function compilePerformance(p,items,doc){
  const keys=Object.keys(performanceDraft())
  valid((p?.version===1||p?.version===2)&&Object.keys(p).sort().join()===(p.version===2?[...keys,'toolCharge']:keys).sort().join(),'versão')
  const hands=items.get(p.hands),vfx=items.get(p.vfx)
  valid(hands?.kind==='hands'&&vfx?.kind==='vfx','associe gesto e efeito da biblioteca')
  const inputs=vfx.plan.external??vfx.plan.components.map(c=>c.socket).filter(Boolean)
  valid(inputs.every(k=>['hand_l','hand_r','l','r','focus','projected'].includes(k)),'socket do jogador')
  valid(p.tool===0||doc.entities.some(e=>e.id===p.tool&&e.solid&&(e.kind==='ball'||e.dynamic)),'alvo dinâmico da ferramenta')
  const a=compileAttributes(p.attributes),[resource,speed]=a.recipe.attributes,[effect]=a.recipe.effects
  valid(a.recipe.attributes.length===2&&a.recipe.effects.length===1&&resource.type==='resource'&&
    resource.round==='none'&&speed.type==='number'&&speed.min>=1&&speed.max<=250&&effect.modifier.attribute===speed.id,'recurso e força')
  if(p.version===2){
    const c=p.toolCharge
    valid(Number.isSafeInteger(p.tool)&&p.tool>0&&c&&typeof c==='object'&&!Array.isArray(c)&&Object.keys(c).sort().join()==='cost,initial'&&
      Number.isFinite(c.initial)&&c.initial>=resource.min&&c.initial<=resource.max&&
      Number.isFinite(c.cost)&&c.cost>0&&c.cost<=resource.max-resource.min,'saldo do alvo dinâmico')
  }
  valid(Number.isFinite(p.cost)&&p.cost>0&&p.cost<=resource.max-resource.min&&Number.isFinite(p.minimum)&&
    p.minimum>=0&&p.minimum<=resource.max&&Number.isInteger(p.cooldown)&&p.cooldown>=0&&p.cooldown<=36000,'custo / limite / recarga')
  const make=(id,ticks)=>{
    const track=use=>({id:use+'-track',phase:'prepare',offset:0,ticks:ticks+p.recovery,use,version:1,
      params:{},mask:[],priority:1,curve:'smooth',fade:0})
    return compileAction({id,version:1,revision:1,seed:p.seed,inputs:{actor:'actor'},facts:{ready:'flag'},
      policy:{concurrency:'deny',release:0,suspend:'cancel'},
      phases:[{id:'prepare',ticks},{id:'release',ticks:p.recovery}],
      tracks:[track('gesture'),track('effect')],
      markers:[{id:'contact',phase:'release',offset:0,use:'commit',version:1,when:{fact:'ready',equals:true}}],
    },registry)
  }
  return {p,hands,vfx,resource,speed,effect,cast:make('cast',p.charge),tool:make('tool',Math.min(12,p.charge))}
}
export function playerActions(config,ports,saved){
  const {p,resource,speed,effect}=config
  const session='studio',actor='player'
  let edge=saved?.edge??0,instance,mode,availableAt=saved?.availableAt??0,committed=false,frame,shot,reason='',fault=false,transaction
  const charge=p.version===2?{...p.toolCharge}:null,targetId=charge?p.tool:null,target=charge?'entity-'+targetId:null
  const targetPresent=()=>{try{return !target||ports.targetPresent?.(targetId)===true}catch{return false}}
  const targetOp=(intent,kind)=>intent.token+':target-'+kind
  function targetAuthority(r){
    if(!transaction||r.source!==actor||r.target!==target||r.origin!=='tool-target'||r.operation!==targetOp(transaction,r.kind))return false
    if(r.kind==='reserve')return r.attribute===resource.id&&r.amount===charge.cost&&r.duration===1
    return ['settle','release'].includes(r.kind)&&r.reservation===targetOp(transaction,'reserve')
  }
  const service=attributeSession(p.attributes,{session,checkpoint:saved?.service,authorize:r=>targetAuthority(r)||r.source===actor&&r.target===actor&&(
    (r.origin==='exposure'&&r.kind==='consume'&&r.attribute===resource.id)||
    r.origin==='marker'&&
    ((r.kind==='consume'&&r.attribute===resource.id&&r.amount===p.cost)||(r.kind==='apply'&&r.effect===effect.id)))})
  if(!saved){
    service.register(actor)
    if(target)service.register(target,{[resource.id]:charge.initial})
  }
  const clock=createWorld([service])
  const snapshot=()=>service.inspect(actor).attributes
  const ready=()=>service.tick>=availableAt&&snapshot()[resource.id].available>=Math.max(p.cost,p.minimum)
  const spend=attributePort(service,intent=>({session,source:actor,target:actor,origin:'marker',operation:intent.token,
    kind:'consume',attribute:resource.id,amount:p.cost}))
  const boost=attributePort(service,intent=>({session,source:actor,target:actor,origin:'marker',operation:intent.token,
    kind:'apply',effect:effect.id}))
  const targetPort=kind=>attributePort(service,intent=>({session,source:actor,target,origin:'tool-target',
    operation:targetOp(intent,kind),kind,...(kind==='reserve'?{attribute:resource.id,amount:charge.cost,duration:1}:
      {reservation:targetOp(intent,'reserve')})}))
  const reserveTarget=target?targetPort('reserve'):null
  const settleTarget=target?targetPort('settle'):null
  const releaseTarget=target?targetPort('release'):null
  const targetReady=()=>!target||(!fault&&targetPresent()&&service.inspect(target).attributes[resource.id].available>=charge.cost&&
    service.stats().operations<=attributeLimits.operations-3)
  function failSettlement(physicalAccepted){
    // A native physical commit is not reversible here. This path is
    // impossible for the synchronous, prevalidated reserve/settle pair under
    // normal service semantics; never hide a failed settlement or retry an
    // impulse if a host violates that contract.
    fault=true;reason=physicalAccepted?'Falha de liquidação após impulso aceito · ação indisponível':'Falha na liberação da reserva · ação indisponível'
  }
  function pushTool(intent){
    if(!target)return ports.push(p.tool)
    // Reserve + settle/release + legacy boost fit the bounded service before
    // touching physics. No fixed step or external request interleaves these.
    if(!targetReady()||transaction)return false
    transaction=intent
    try{
      if(!reserveTarget.request(intent))return false
      let accepted=false
      try{accepted=ports.push(targetId)===true}catch{accepted=false}
      if(!accepted){
        if(!releaseTarget.request(intent))failSettlement(false)
        return false
      }
      if(!settleTarget.request(intent)){
        releaseTarget.request(intent)
        failSettlement(true)
        return false
      }
      return true
    }finally{transaction=undefined}
  }
  const runtime=actionRuntime({registry,session,mode:'live',host:{
    inspect:()=>true,
    request(intent){
      if(intent.port!=='commit'||committed)return false
      if(mode==='cast'){
        if(!ports.canFire()||!spend.request(intent))return false
        shot=ports.fire(snapshot()[speed.id].effective)
      }else{
        if(!pushTool(intent))return false
        boost.request(intent)
      }
      availableAt=service.tick+p.cooldown
      committed=true
      return true
    },
  },present:meta=>()=>({
    sample(f){frame={id:meta.id,mode,time:f.tick*fixedStep,tracks:meta.tracks}},
    dispose(){frame=shot=undefined},
  })})
  function cancel(){
    if(!transaction&&runtime.active&&!committed){instance.cancel();reason='Cancelada'}
  }
  return {
    expose(request,amount){
      if(transaction||request.target!==actor||request.effect!=='exposure')return false
      const available=snapshot()[resource.id].available
      if(available<=0)return false
      return service.request({session,operation:'storm:'+request.event,source:actor,target:actor,origin:'exposure',
        kind:'consume',attribute:resource.id,amount:Math.min(available,amount)}).status==='accepted'
    },
    start(kind){
      if(fault||runtime.active||!['cast','tool'].includes(kind))return false
      if(kind==='tool'&&!(target?targetId:p.tool)){reason='Sem alvo';return false}
      if(kind==='tool'&&!targetReady()){reason=targetPresent()?'Saldo insuficiente no alvo ou limite da sessão':'Alvo indisponível';return false}
      if(service.tick<availableAt||(kind==='cast'&&!ready())){reason='Aguarde ou confira o saldo';return false}
      mode=kind;committed=false;reason=''
      instance=runtime.start(config[kind],{actor},{edge:++edge,facts:{ready:true}})
      return !!instance
    },
    release(){if(mode==='cast')cancel()},cancel,
    step(){
      if(transaction)return false
      clock.step(fixedStep)
      if(runtime.active&&instance.tick(1,{ready:committed||mode==='tool'||ready()})==='cancelled'&&!fault)reason='Recusada'
    },
    checkpoint(){
      if(fault||runtime.active||transaction)throw Error('Conclua a ação para salvar.')
      return {edge,availableAt,service:service.checkpoint()}
    },
    get presentation(){return frame&&{...frame,shot}},
    inspect(){
      const values=snapshot()
      const t=target?service.inspect(target).attributes[resource.id]:null
      return {mode,active:runtime.active,phase:fault?reason:runtime.active?instance.inspect().phase:reason||'Pronto',
        resource:values[resource.id].current,speed:values[speed.id].effective,remaining:Math.max(0,availableAt-service.tick),
        ...(t?targetPresent()?{target:{id:targetId,attribute:resource.id,unit:resource.unit,current:t.current,available:t.available,reserved:t.reserved}}:{targetUnavailable:targetId}:{})}
    },
    dispose(){if(transaction)throw Error('Transação do alvo em curso');runtime.dispose();clock.dispose()},
  }
}

// Same native tool host used by the existing Lab, with no attribute authority
// in the physics adapter. Inputs are borrowed at the actual marker.
export function commitPerformanceToolPush(sim,field,body,id){
  const at=sim.interactionSocket(id)
  if(!at||!body||!sim.canPush(id))return false
  const source={x:body.x,y:field.height(body.x,body.z)+body.y+1,z:body.z}
  if(Math.hypot(source.x-at.x,source.z-at.z,source.y-at.y)>2.5||!sim.clearSegment(source,at,id))return false
  if(!sim.contextualPush(id,source))return false
  sim.acceptedPushAudio(id)
  return true
}
