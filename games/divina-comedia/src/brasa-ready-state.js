import {gifts} from './gifts.js'
const states=new WeakMap()
const smooth=x=>{x=Math.max(0,Math.min(1,x));return x*x*(3-2*x)}
// Presentation uses the authoritative game clock and readiness; no extra
// cast, heat, damage, timer, input or resource is created by this state.
export function sampleBrasaReady(game){
 const p=game.p,now=game.time,rank=game.book?.rank?.('fire')??0,spec=gifts.fire.ranks[rank-1]
 const eligible=!!spec&&p.hp>0&&p.equipped==='fire'&&p.cast<=0&&p.wait<=0&&
  !game.book.remaining('fire',now)&&p.mana>=spec.cost&&!game.mount?.rider&&!(p.rankReleaseVisual&&now>=p.rankReleaseVisual.at&&now<p.rankReleaseVisual.at+p.rankReleaseVisual.duration)
 let state=states.get(p)
 if(!state){state={at:null,time:now,gain:0};states.set(p,state)}
 if(now<state.time||!eligible)state.at=null
 if(eligible&&state.at===null)state.at=now
 state.time=now;state.gain=eligible?smooth((now-state.at)/.24):0
 return state.gain
}
export function brasaReadyGain(actor){return states.get(actor)?.gain??0}
