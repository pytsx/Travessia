import {attributeSession} from '@travessia/engine/attributes'
import {createWorld,fixedStep} from '@travessia/engine'

const bounded=(n,a,b)=>Number.isFinite(n)&&n>=a&&n<=b
const text=(value,max)=>typeof value==='string'&&value.trim()&&value.length<=max
export function validateEncounter(doc){
  const s=doc.spell
  if(s!==undefined&&(!text(s?.name,40)||!doc.studioRecipes?.performance||
    !bounded(s.damage,1,1000)||!bounded(s.range,1,80)))throw Error('Feitiço inválido. Confira nome, ação, dano e alcance.')
  for(const e of doc.entities){
    const a=e.character
    if(a===undefined)continue
    if(e.kind!=='actor'||!text(a?.name,48)||!['guide','enemy','ally'].includes(a.role)||
       typeof a.line!=='string'||a.line.length>180||!bounded(a.life,1,1000)||!bounded(a.strike,0,100)||
       (a.role==='enemy'&&!e.solid))throw Error('Confira nome, fala, vida e ataque. Um inimigo precisa de colisão.')
  }
}

// Health is a resource of the engine. A cast only delivers its effect after
// the projectile host resolves a real, unoccluded first contact within range.
export function encounter(doc,saved){
  const actors=doc.entities.filter(e=>e.character)
  if(!actors.length)return
  const session='studio-encounter',player='player',key=id=>'actor-'+id
  const authority=attributeSession({version:1,attributes:[
    {id:'health',type:'resource',unit:'pt',min:0,max:1000,base:1000,current:100,round:'none',regulation:'manual'}
  ],effects:[]},{session,checkpoint:saved?.authority,authorize:r=>r.origin==='contact'&&r.kind==='consume'&&r.attribute==='health'&&
    (r.source===player)!==(r.target===player)})
  if(!saved){
    authority.register(player)
    for(const e of actors)authority.register(key(e.id),{health:e.character.life})
  }
  const world=createWorld([authority]),cooldowns=new Map(saved?.cooldowns)
  const hp=id=>authority.inspect(id).attributes.health.current
  let serial=saved?.serial??0,notice='',until=0
  function consume(source,target,amount){
    const n=Math.min(amount,hp(target))
    if(!n)return false
    return authority.request({session,source,target,origin:'contact',operation:'hit-'+ ++serial,
      kind:'consume',attribute:'health',amount:n}).status==='accepted'
  }
  return {
    checkpoint:()=>({authority:authority.checkpoint(),serial,cooldowns:[...cooldowns]}),
    defeated:id=>actors.some(e=>e.id===id&&e.character.role==='enemy')&&hp(key(id))===0,
    health:id=>hp(id===player?player:key(id)),
    hit(id,distance){
      const target=actors.find(e=>e.id===id&&e.character.role==='enemy')
      if(!target||!doc.spell||distance>doc.spell.range||!consume(player,key(id),doc.spell.damage))return false
      notice=target.character.name+' · '+hp(key(id))+' PV'
      until=authority.tick+120
      return true
    },
    step(body,intents,sim,field,patrols,dormant){
      world.step(fixedStep)
      for(const e of actors){
        if(e.character.role!=='enemy'||dormant?.(e.id)||!hp(key(e.id))||!hp(player)||authority.tick<(cooldowns.get(e.id)??0))continue
        const at=sim.interactionSocket(e.id)
        const eye={x:body.x,z:body.z,y:field.height(body.x,body.z)+body.y+1}
        if(at&&Math.hypot(at.x-eye.x,at.z-eye.z,at.y-eye.y)<2.25&&(intents?.get(e.id)??patrols?.intent(e.id))?.mode==='track'&&
           sim.clearSegment(eye,at,e.id)&&consume(key(e.id),player,e.character.strike))cooldowns.set(e.id,authority.tick+75)
      }
    },
    get status(){return 'Vida '+hp(player)+(authority.tick<until?' · '+notice:'')},
    dispose(){world.dispose()}
  }
}
