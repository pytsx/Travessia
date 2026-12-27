import {createWorld,fixedStep} from '@travessia/engine'
import {actionRegistry,compileAction,actionRuntime} from '@travessia/engine/actions'
import {compileAttributes,attributeSession,attributePort} from '@travessia/engine/attributes'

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
  valid(p?.version===1&&Object.keys(p).sort().join()===Object.keys(performanceDraft()).sort().join(),'versão')
  const hands=items.get(p.hands),vfx=items.get(p.vfx)
  valid(hands?.kind==='hands'&&vfx?.kind==='vfx','associe gesto e efeito da biblioteca')
  const inputs=vfx.plan.external??vfx.plan.components.map(c=>c.socket).filter(Boolean)
  valid(inputs.every(k=>['hand_l','hand_r','l','r','focus','projected'].includes(k)),'socket do jogador')
  valid(p.tool===0||doc.entities.some(e=>e.id===p.tool&&e.solid&&(e.kind==='ball'||e.dynamic)),'alvo dinâmico da ferramenta')
  const a=compileAttributes(p.attributes),[resource,speed]=a.recipe.attributes,[effect]=a.recipe.effects
  valid(a.recipe.attributes.length===2&&a.recipe.effects.length===1&&resource.type==='resource'&&
    resource.round==='none'&&speed.type==='number'&&speed.min>=1&&speed.max<=250&&effect.modifier.attribute===speed.id,'recurso e força')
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
export function playerActions(config,ports){
  const {p,resource,speed,effect}=config
  const session='studio',actor='player'
  let edge=0,instance,mode,availableAt=0,committed=false,frame,shot,reason=''
  const service=attributeSession(p.attributes,{session,authorize:r=>r.source===actor&&r.target===actor&&(
    (r.origin==='exposure'&&r.kind==='consume'&&r.attribute===resource.id)||
    r.origin==='marker'&&
    ((r.kind==='consume'&&r.attribute===resource.id&&r.amount===p.cost)||(r.kind==='apply'&&r.effect===effect.id)))})
  service.register(actor)
  const clock=createWorld([service])
  const snapshot=()=>service.inspect(actor).attributes
  const ready=()=>service.tick>=availableAt&&snapshot()[resource.id].available>=Math.max(p.cost,p.minimum)
  const spend=attributePort(service,intent=>({session,source:actor,target:actor,origin:'marker',operation:intent.token,
    kind:'consume',attribute:resource.id,amount:p.cost}))
  const boost=attributePort(service,intent=>({session,source:actor,target:actor,origin:'marker',operation:intent.token,
    kind:'apply',effect:effect.id}))
  const runtime=actionRuntime({registry,session,mode:'live',host:{
    inspect:()=>true,
    request(intent){
      if(intent.port!=='commit'||committed)return false
      if(mode==='cast'){
        if(!ports.canFire()||!spend.request(intent))return false
        shot=ports.fire(snapshot()[speed.id].effective)
      }else{
        if(!ports.push(p.tool))return false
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
    if(runtime.active&&!committed){instance.cancel();reason='Cancelada'}
  }
  return {
    expose(request,amount){
      if(request.target!==actor||request.effect!=='exposure')return false
      const available=snapshot()[resource.id].available
      if(available<=0)return false
      return service.request({session,operation:'storm:'+request.event,source:actor,target:actor,origin:'exposure',
        kind:'consume',attribute:resource.id,amount:Math.min(available,amount)}).status==='accepted'
    },
    start(kind){
      if(runtime.active||!['cast','tool'].includes(kind))return false
      if(kind==='tool'&&!p.tool){reason='Sem alvo';return false}
      if(service.tick<availableAt||(kind==='cast'&&!ready())){reason='Aguarde ou confira o saldo';return false}
      mode=kind;committed=false;reason=''
      instance=runtime.start(config[kind],{actor},{edge:++edge,facts:{ready:true}})
      return !!instance
    },
    release(){if(mode==='cast')cancel()},cancel,
    step(){
      clock.step(fixedStep)
      if(runtime.active&&instance.tick(1,{ready:committed||mode==='tool'||ready()})==='cancelled')reason='Recusada'
    },
    get presentation(){return frame&&{...frame,shot}},
    inspect(){
      const values=snapshot()
      return {mode,active:runtime.active,phase:runtime.active?instance.inspect().phase:reason||'Pronto',
        resource:values[resource.id].current,speed:values[speed.id].effective,remaining:Math.max(0,availableAt-service.tick)}
    },
    dispose(){runtime.dispose();clock.dispose()},
  }
}
