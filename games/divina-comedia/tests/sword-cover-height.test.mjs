import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {bladeOrigin} from '../src/sword-lunge.js'
import {blocked} from '../src/mundo.js'
import {prepareCharacters} from '@travessia/engine/character-controller'
await prepareCharacters()

function run({variant='diagonal',d=2,x=0,coverZ=41.52,r=.25,h=.2,coverX=0,open=false,cancel=false}){
 const g=new Game({...fresh('Cover',true),seeds:{0:234890},blades:variant==='low'?1:0});g.mode='play';g.obstacles=open?[]:[{x:coverX,z:coverZ,r,h,kind:'rock'}];g.friends=[];g.mobs=[];
 const p=g.p;Object.assign(p,{x:0,z:43,y:0,vy:0,vx:0,vz:0,yaw:0,pitch:0,grounded:true,support:0,wait:0,swing:0,combo:0});
 const m=g.enemy('guarda',x,43-d,100);Object.assign(m,{hp:500,max:500,r:.43,stun:10,wait:10,beast:false,wind:0,y:0,support:0});g.mobs=[m];const reads=[],events=[],obstructions=[];g.createMotion();const native=g.character.toolOcclusion.bind(g.character);let inStrike=false;g.character.toolOcclusion=(...args)=>{const q=native(...args);if(inStrike&&q)obstructions.push({time:g.time,fraction:q.fraction,...args.slice(0,2).map(v=>({x:v.x,y:v.y,z:v.z}))});return q};g.onCombatEffect=e=>{if(e.action==='sword'&&e.type==='effect')events.push({time:e.time,id:e.target?.id,point:e.contact?.point})};
 const original=g.swordContact.bind(g);g.swordContact=()=>{if(g.pendingStrike&&g.character){const from=bladeOrigin(g.field,p),to=bladeOrigin(g.field,m);from.y+=1.35;to.y+=1;reads.push({t:g.time,pz:p.z,blocked:blocked(g.obstacles,p,m),clear:g.character.clearSegment(from,to)})}inStrike=true;try{return original()}finally{inStrike=false}}
 try{g.action('primary');for(let i=0;i<28;i++){if(cancel&&i===5)g.cancelStrike();g.tick(1/60)};return {variant,d,x,coverZ,r,h,coverX,hp:m.hp,advance:43-p.z,events,obstructions,active:reads.filter(e=>e.t>=.14625&&e.t<=.24375)}}finally{g.disposeMotion()}
}

test('finite low scenery does not deny an actual blade contact above it',()=>{
 for(const variant of ['diagonal','low']){
   const flat=run({variant,open:true})
   assert.equal(flat.hp,466)
   for(const h of [.2,.65]){
     const q=run({variant,h,coverZ:41.5})
     assert.ok(q.active.length&&q.active.every(v=>v.blocked&&v.clear))
     assert.equal(q.hp,466,variant+' / '+h)
     assert.equal(q.events.length,1)
     assert.ok(q.events[0].time>=.14625&&q.events[0].time<=.24375)
     assert.equal(q.advance,flat.advance)
   }
 }
})
test('native tall cover and thick swept-blade obstruction deny damage',()=>{
 for(const variant of ['diagonal','low'])for(const h of [1.25,2.5]){
   const q=run({variant,h,coverZ:41.5})
   assert.equal(q.hp,500);assert.equal(q.events.length,0)
   assert.ok(q.active.some(v=>!v.clear))
 }
 const q=run({variant:'diagonal',h:1.3,r:.24,coverX:.6,coverZ:41.25})
 assert.ok(q.active.length&&q.active.every(v=>v.clear&&!v.blocked))
 assert.ok(q.obstructions.some(v=>v.fraction>=0&&v.fraction<=1))
 assert.equal(q.hp,500);assert.equal(q.events.length,0)
})
test('cancelled windup cannot contact past low scenery',()=>{
 for(const variant of ['diagonal','low']){
   const q=run({variant,cancel:true,coverZ:41.5,h:.2})
   assert.equal(q.hp,500);assert.equal(q.events.length,0)
 }
})
