// Deterministic actual Game/projectile/Studio native physics A/B.
// Copy this test-only fixture into each checkout's tools/ (relative imports).
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {blank,makeWorld,simulate} from '../studio/world.js'
Math.random=()=>.42
const dt=1/60,divina=[]
for(const scenario of ['nearest','wall','expiry','ground','return','covered-return','late-guard','splash-rank3','splash-charged']){
 const visuals=[],g=new Game({...fresh('Projétil',true),seeds:{0:234890}},(type,data)=>{
   if(type==='sparks')visuals.push([type,data.kind,data.n,data.at.x,data.at.y??null,data.at.z])
   if(type==='sound')visuals.push([type,...(Array.isArray(data)?data:[data])])
 })
 try{
   g.mode='play';g.field={height:()=>0};g.mobs=[];g.friends=[];g.obstacles=[]
   Object.assign(g.p,{x:0,y:0,z:0,yaw:0,pitch:0})
   const actors=[]
   const add=(x,z,kind='guarda')=>{const a=g.enemy(kind,x,z,actors.length+10);a.hp=a.max=500;a.stun=5;actors.push(a);g.mobs.push(a);return a}
   const frames=[]
   const trace=()=>frames.push({
     player:[g.p.hp,g.p.mana,g.p.energy,g.p.guard,g.p.shield,g.data.parries,g.data.kills,g.data.spells],
     actors:actors.map(a=>[a.x,a.y,a.z,a.hp,a.stun,a.frozenUntil,a.hurt]),
     shots:g.shots.map(s=>[s.x,s.y,s.z,s.vx,s.vy,s.vz,s.life,s.kind,s.damage,s.from===g.p?'player':s.from?.id??null]),
     visuals:structuredClone(visuals),
   })
   if(['nearest','wall','expiry','ground'].includes(scenario)){
     add(0,4);add(0,2)
     if(scenario==='wall')g.obstacles=[{x:0,z:1,r:.2}]
     if(scenario==='ground')g.field={height:()=>2}
     g.shots=[{x:0,y:1,z:0,vx:0,vy:0,vz:360,life:scenario==='expiry'?dt/2:1,damage:10,kind:'fire'}]
     g.projectiles(dt);trace()
   }else if(['return','covered-return','late-guard'].includes(scenario)){
     const attacker=add(0,-5,'arauto')
     Object.assign(g.p,{shield:true,guard:scenario==='late-guard'?.4:.1})
     g.shoot(attacker,g.p,'enemy',10)
     g.projectiles(.6);trace()
     if(scenario==='covered-return')g.obstacles=[{x:0,z:-3,r:.4}]
     g.projectiles(.3);trace()
   }else{
     const victim=add(0,-4),heavy=scenario==='splash-charged',reach=heavy?5:3.5
     add(reach-.2,-4);add(reach,-4);add(-2,-4)
     g.obstacles=[{x:-1,z:-4,r:.35,h:2}]
     g.shoot(g.p,victim,'fire',60);Object.assign(g.shots.at(-1),{rank:3,heavy})
     g.projectiles(.4);trace()
   }
   divina.push({scenario,frames})
 }finally{g.disposeMotion()}
}
const studio=[]
for(const scenario of ['ballistic','expiry','extent']){
 const doc={...blank(),entities:scenario==='ballistic'?[{id:1,kind:'target',x:0,y:1.5,z:0,yaw:0,scale:1,solid:true}]:[]}
 const sim=simulate(doc,makeWorld(doc)),trace=[]
 try{
   const params=scenario==='ballistic'?[{x:-3,y:2,z:0},{x:1,y:0,z:0},55,9.81]:
     scenario==='expiry'?[{x:0,y:10,z:0},{x:0,y:1,z:0},1,0]:
     [{x:31.8,y:2,z:0},{x:1,y:0,z:0},55,0]
   sim.fire(...params)
   for(let i=0;i<(scenario==='expiry'?305:90);i++){
     sim.step(dt);trace.push({shots:sim.shots.map(s=>[s.x,s.y,s.z,s.vx,s.vy,s.vz,s.age]),poses:sim.positions(),stats:sim.stats,
       impacts:sim.impacts.map(s=>[s.x,s.y,s.z,s.life])})
   }
   studio.push({scenario,trace,doc})
 }finally{sim.dispose()}
}
console.log(JSON.stringify({divina,studio}))
