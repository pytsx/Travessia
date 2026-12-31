import {gifts} from './gifts.js'
const states=new WeakMap(),releases=new WeakMap()
function stateFor(p,now){
 let state=states.get(p)
 if(!state){state={at:null,time:now,gain:0,serial:0,source:null};states.set(p,state)}
 return state
}
const nextSource=state=>state.source=Object.freeze({serial:++state.serial})
// Paid release owns the logical source even when simulation advances without
// drawing a hand. The receipt is presentation-only, visit-local and never
// serialized. It cannot mint a projectile, pay mana or admit a cast.
export function recordBrasaRelease(game,shot){
 const p=game.p
 if(shot?.from!==p||shot.kind!=='fire'||!shot.practiceToken||shot.rankBonus||releases.has(shot))return false
 const state=stateFor(p,game.time),source=state.source??nextSource(state)
 releases.set(shot,Object.freeze({source,at:game.time}))
 state.at=null;state.gain=0;state.time=game.time;nextSource(state)
 return true
}
export const brasaReleaseSource=shot=>releases.get(shot)??null
export const brasaReadySource=actor=>states.get(actor)?.source??null
const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)}
// Presentation uses the authoritative game clock and readiness; no extra
// cast, heat, damage, timer, input or resource is created by this state.
export function sampleBrasaReady(game){
 const p=game.p,now=game.time,rank=game.book?.rank?.('fire')??0,spec=gifts.fire.ranks[rank-1]
 const eligible=!!spec&&p.hp>0&&p.equipped==='fire'&&p.cast<=0&&p.wait<=0&&
  !game.book.remaining('fire',now)&&p.mana>=spec.cost&&!game.mount?.rider&&!(p.rankReleaseVisual&&now>=p.rankReleaseVisual.at&&now<p.rankReleaseVisual.at+p.rankReleaseVisual.duration)
 const state=stateFor(p,now)
 if(now<state.time){state.at=null;state.source=null}
 if(!eligible){if(state.at!==null)state.source=null;state.at=null}
 if(eligible&&state.at===null){state.at=now;if(!state.source)nextSource(state)}
 state.time=now;state.gain=eligible?smooth((now-state.at)/.24):0
 return state.gain
}
export function brasaReadyGain(actor){return states.get(actor)?.gain??0}
