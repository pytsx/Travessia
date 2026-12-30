import {Vector3} from '@travessia/engine/three'
import {compileVfx} from '@travessia/engine/vfx'
import {masteryVisualScale} from '../gifts.js'
import authored from './brasa-terminal.json' with {type:'json'}
export const brasaTerminalRecipes=Object.freeze(Object.fromEntries(Object.entries(authored).map(([k,v])=>[k,compileVfx(v)])))
const valid=p=>p&&[p.x,p.y,p.z].every(Number.isFinite)
// The Game hands us its already resolved immutable terminal envelope. One
// visual per projectile generation and terminal phase; distinct real contacts
// in the same tick remain distinct. No sweep or hit is performed here.
export function brasaTerminalPresenter(world,height){
 if(typeof height!=='function')throw new TypeError('Brasa terminal height')
 let seen=new WeakMap(),releaseSeen=new WeakSet(),events=0,rejected=0,duplicates=0
 const owned=new Map()
 function launch(key,point,shot,seed){
  const plan=brasaTerminalRecipes[key],ground=plan.external.includes('ground')?new Vector3(point.x,height(point.x,point.z)+.018,point.z):null
  const id=world.play(plan,{position:point,sockets:ground?{ground}:undefined,seed,values:{level:masteryVisualScale(shot.rank??1,shot.sublevel??1),heavy:Number(!!shot.heavy),gain:1}})
  if(id){owned.set(id,ground);events++}else rejected++
  return true
 }
 function accept(data,player,seed){
  const receipt=data.receipt,terminal=receipt?.terminal
  if(receipt?.kind==='gift-release'&&data.presentation?.kind==='fire'&&data.presentation.heavy&&data.at===player){
   const shot=receipt.projectile
   if(!shot||shot.from!==player||shot.kind!=='fire'||!valid(shot))return false
   if(releaseSeen.has(shot)){duplicates++;return true}releaseSeen.add(shot)
   return launch('release',shot,shot,seed)
  }
  if(!terminal||terminal.type!=='terminated'||terminal.source!==player||terminal.projectile?.kind!=='fire'||!valid(terminal.point))return false
  if(!['terminal','rupture'].includes(receipt.kind)||(!Number.isInteger(terminal.generation)||terminal.generation<0))return false
  if(receipt.kind==='rupture'&&(!terminal.target||data.at!==terminal.target))return false
  const shot=terminal.projectile, key=terminal.generation+':'+receipt.kind
  let phases=seen.get(shot);if(!phases){phases=new Set();seen.set(shot,phases)}
  if(phases.has(key)){duplicates++;return true}phases.add(key)
  const variant=receipt.kind==='rupture'?'rupture':(terminal.reason==='expired'||terminal.reason==='range')?'expiry':terminal.reason==='actor'?(shot.heavy?'heavy':'normal'):'surface'
  return launch(variant,terminal.point,shot,seed)
 }
 function end(){for(const id of owned.keys())if(!world.inspect(id))owned.delete(id)}
 function reset(){for(const id of owned.keys())world.stop(id);owned.clear();seen=new WeakMap();releaseSeen=new WeakSet();events=rejected=duplicates=0}
 return {accept,end,reset,dispose:reset,rebaseZ(offset){for(const ground of owned.values())if(ground)ground.z+=offset},get stats(){return {events,rejected,duplicates,active:owned.size}}}
}
