import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { build } from 'esbuild'
import { handInteractionPhase } from '@travessia/engine/spell-hands'
import { spellPresentations, spellPresentation, spellInteraction, spellActionHands } from '../src/spell-presentation.js'
import { spellHandEffects,pullLinkEndpoint } from '../src/spell-hand-effects.js'

test('Divina uses the approved right-dominant profiles by default, with no URL-selectable legacy mode',async()=>{
 const old=globalThis.location
 try{
   for(const query of ['', '?spellHands=legacy','?spellHands=duo']){
     globalThis.location={search:query}
     const policy=await import('../src/spell-presentation.js?test='+encodeURIComponent(query))
     assert.deepEqual(policy.spellActionHands(),{weapon:'r',magic:'r'})
     for(const id of ['fire','ice','pull'])assert.deepEqual(policy.spellPresentation(id),spellPresentations[id])
     for(const id of ['sword','heal','holy','bolt','ward','gust','drain','constructor'])assert.equal(policy.spellPresentation(id),undefined)
     for(const id of ['fire','ice','pull'])assert.equal(policy.spellInteraction(id),policy.spellPresentation(id))
     const generic=policy.spellInteraction('heal');assert.deepEqual(generic.activeHands,['r'])
     for(const id of ['holy','bolt','ward','gust','drain'])assert.equal(policy.spellInteraction(id),generic)
     assert.equal(policy.spellInteraction('sword'),undefined)
     assert.ok(!Object.hasOwn(policy,'twoHandSpellsEnabled'))
   }
   assert.deepEqual(spellActionHands(),{weapon:'r',magic:'r'})
   assert.equal(spellPresentation('fire'),spellPresentations.fire)
   assert.equal(spellInteraction('fire'),spellPresentations.fire)
 }finally{if(old===undefined)delete globalThis.location;else globalThis.location=old}
})

function sample(kind,input){
 const effects=spellHandEffects(),palms={l:new T.Vector3(.10,1.45,.45),r:new T.Vector3(-.10,1.45,.45)}
 const sockets={l:new T.Group(),r:new T.Group()},anchor=new T.Vector3(0,1.45,.45)
 const calls=[]
 const point=(p,r,c,o)=>calls.push({kind:'point',p:p.clone(),r,c:c.getHex(),o})
 const segment=(p,q,r,c,o,endRadius)=>calls.push({kind:'segment',p:p.clone(),q:q.clone(),r,c:c.getHex(),o,endRadius})
 const state=handInteractionPhase({handInteraction:spellPresentations[kind],magic:true,...input})
 assert.ok(effects.draw(kind,{state,palms,sockets,anchor,primary:'r',t:2.3,point,segment}))
 return {calls,palms,anchor}
}
test('art grammar is distinct and bounded, with no legacy giant circles in the authored hand emitters',()=>{
 const fire=sample('fire',{charge:1}),ice=sample('ice',{casting:true,castPhase:.52}),pull=sample('pull',{charge:1})
 // One compact focal Brasa orb: all emissions lie within 12 cm of the
 // actual orb or the short path along the two real palm positions.
 assert.equal(fire.calls.slice(0,3).filter(c=>c.kind==='point'&&c.p.distanceTo(fire.anchor)<1e-9).length,3)
 assert.ok(fire.calls.every(c=>c.r<.09))
 assert.ok(fire.calls.filter(c=>c.kind==='segment').every(c=>c.p.distanceTo(c.q)<.03))
 // The accepted real action owns the launch; no duplicate hand orb is
 // allowed during release/recovery, even when the pose is still active.
 assert.equal(sample('fire',{casting:true,castPhase:.20}).calls.length,0)
 assert.equal(sample('fire',{casting:true,castPhase:.50}).calls.length,0)
 // Frost shards originate on either actual palm and burst short/straight.
 assert.ok(ice.calls.some(c=>c.kind==='segment'&&c.p.distanceTo(ice.palms.l)<.13))
 assert.ok(ice.calls.some(c=>c.kind==='segment'&&c.p.distanceTo(ice.palms.r)<.13))
 assert.ok(ice.calls.every(c=>c.r<=.060))
 assert.ok(ice.calls.filter(c=>c.kind==='segment').every(c=>c.p.distanceTo(c.q)<.065))
 // Laço preparation has only local filaments; no fabricated remote target.
 assert.ok(pull.calls.every(c=>c.p.distanceTo(pull.palms.r)<.08))
 assert.equal(pull.calls.filter(c=>c.kind==='segment').length,3)
 assert.ok(new Set([fire.calls.length,ice.calls.length,pull.calls.length]).size===3)
 for(const kind of ['fire','ice','pull'])assert.equal(sample(kind,{}).calls.length,1)
})
test('pull tether is narrow, starts at actual hand and follows only accepted target event/lifetime',async()=>{
 const {outputFiles:[out]}=await build({stdin:{resolveDir:process.cwd(),contents:`
  import {Game} from './games/divina-comedia/src/jogo.js'
  const g={time:4,links:[],field:{height:()=>0}}
  Game.prototype.tether.call(g,{id:51,x:6,z:-8,hp:20})
  export const link=g.links[0]
 `},loader:{'.gz':'binary','.webp':'empty','.mp3':'empty'},bundle:true,write:false,platform:'node',format:'esm'})
 const {link}=await import('data:text/javascript;base64,'+Buffer.from(out.contents).toString('base64'))
 assert.equal(link.targetId,51);assert.equal(link.until,4.36)
 const endpoint=new T.Vector3(),mobs=[{id:1,x:2,z:2,hp:30},{id:51,x:4,z:-5,hp:10}]
 assert.ok(pullLinkEndpoint(link,mobs,()=>1.7,endpoint));assert.deepEqual(endpoint.toArray(),[4,1.48,-5])
 assert.ok(pullLinkEndpoint(link,[mobs[0]],()=>1.7,endpoint));assert.deepEqual(endpoint.toArray(),[6,1.45,-8])
 assert.equal(pullLinkEndpoint({...link,kind:'bolt'},mobs,()=>1.7,endpoint),false)
 const start=new T.Vector3(.14,1.4,0),end=new T.Vector3(4,1.48,-5),segments=[],points=[]
 const effects=spellHandEffects(),params={start,end,time:4.1,until:link.until,t:10,
  point:(p,r)=>points.push({p:p.clone(),r}),
  segment:(a,b,r)=>segments.push({a:a.clone(),b:b.clone(),r})}
 effects.tether(params)
 assert.equal(segments.length,20)
 assert.deepEqual(segments[0].a.toArray(),start.toArray())
 assert.deepEqual(segments.at(-1).b.toArray(),end.toArray())
 assert.ok(segments.every(s=>s.r<=.018))
 assert.equal(points.length,2)
 effects.tether({...params,time:4.37})
 assert.equal(segments.length,20,'expired event emits nothing')
})
