// Opt-in host adapter only; no weather scheduling or balance default in Game.
// This pilot admits the player and ordinary *free mode* hostile actors.
// Campaign NPCs and guardians need an authored protection/credit policy first.
export function createEnvironmentalImpact(game,{session,hazard,effect,amount}){
  if(typeof session!=='string'||typeof hazard!=='string'||effect!=='electrical-contact'||!Number.isFinite(amount)||amount<=0||amount>100)
    throw new TypeError('Invalid environmental effect pilot')
  let event=0;const seen=new Set()
  return request=>{
    if(game.mode!=='play'||request.session!==session||request.hazard!==hazard||request.effect!==effect||
      !Number.isSafeInteger(request.event)||request.event<1||request.event<event||typeof request.target!=='string'||
      ![request.point?.x,request.point?.y,request.point?.z].every(Number.isFinite))return false
    if(request.event!==event){event=request.event;seen.clear()}
    if(seen.has(request.target)||seen.size>=16)return false
    seen.add(request.target)
    const origin=Object.freeze({...request.point,kind:'environment'})
    if(request.target==='player'){
      const before=game.p.hp
      game.hurt(origin,amount,true,origin,{cause:'environment',origin,point:request.point})
      return game.p.hp<before
    }
    if(!game.data.free)return false
    const actor=game.mobs.find(m=>'npc-'+m.id===request.target)
    if(!actor||actor.boss||actor.hp<=0)return false
    const before=actor.hp
    game.effects.apply('environmental-contact',actor,game.time,{amount},origin,{cause:'environment'})
    return actor.hp<before
  }
}
