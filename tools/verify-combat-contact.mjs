// Exact before/after trace on the same runtime, seed and tick partition.
// Run with: node --import ./tools/test-physics.mjs tools/verify-combat-contact.mjs
// For a baseline, copy this test-only fixture into the baseline checkout;
// no production module is replaced or mocked. RNG is fixed only in this CLI.
import { Game } from '../games/divina-comedia/src/jogo.js'
import { fresh } from '../games/divina-comedia/src/memoria.js'
import {blank,makeWorld,simulate} from '../studio/world.js'
Math.random=()=>.42
const dt=1/60
const div=[]
for(const [id,physicalBrasa,heavy] of [['sword',false,false],['fire',false,false],['fire',true,false],['fire',false,true]]){
 const visuals=[],events=[]
 const g=new Game({...fresh('Contato',true),seeds:{0:234890}},(type,data)=>{
   if(type==='sparks') visuals.push([type,data.kind,data.n,[data.at.x,data.at.y??null,data.at.z]])
   if(type==='sound') visuals.push([type,...(Array.isArray(data)?data:[data])])
 },{physicalBrasa})
 try{
   g.mode='play';g.obstacles=[];g.friends=[];g.mobs=[]
   const p=g.p;p.yaw=0;p.pitch=-.12
   const m=g.enemy('guarda',p.x+.15,p.z-(id==='sword'?2:4),99);m.hp=m.max=500;m.stun=5;g.mobs.push(m)
   g.onCombatEffect=e=>events.push([e.type,e.action,e.actionId,e.command,e.time,e.target.id??null,e.detail?.amount??null])
   g.equip(id);visuals.length=0
   if(heavy)for(let i=0;i<51;i++)g.tick(dt,{secondary:true})
   else g.action('primary')
   const frames=[]
   for(let i=0;i<60;i++){g.tick(dt,{});frames.push([p.x,p.y,p.z,p.hp,p.mana,p.energy,m.x,m.y,m.z,m.hp,m.stun,g.shots.length,p.cast,p.wait,g.data.spells])}
   div.push({id,physicalBrasa,heavy,frames,visuals,events,profile:g.book.profile})
 }finally{g.disposeMotion()}
}
const obj=(id,kind,extra={})=>({id,kind,x:0,y:0,z:0,scale:1,yaw:0,solid:true,...extra})
const studio=[]
for(const scenario of ['ball','wall','ground']){
 const entities=scenario==='ball'?[obj(1,'ball',{y:2})]:scenario==='wall'?[obj(1,'block',{x:-1}),obj(2,'ball',{x:1})]:[]
 const doc={...blank(),entities},sim=simulate(doc,makeWorld(doc))
 const trace=[]
 try{
  for(let i=0;i<60;i++)sim.step(dt)
  const start=scenario==='ground'?{x:-3,y:1,z:0}:{x:-3,y:.5,z:0},dir=scenario==='ground'?{x:0,y:-1,z:0}:{x:1,y:0,z:0}
  sim.fire(start,dir,250,0)
  for(let i=0;i<120;i++){sim.step(dt);trace.push({pos:sim.positions(),hits:sim.stats.hits,contacts:sim.stats.contacts,last:sim.stats.lastHit,shots:sim.shots.length,impacts:sim.impacts.map(x=>[x.x,x.y,x.z,x.life])})}
  studio.push({scenario,trace,doc})
 }finally{sim.dispose()}
}
console.log(JSON.stringify({div,studio}))
