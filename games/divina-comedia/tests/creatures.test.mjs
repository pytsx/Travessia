import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh} from '../src/memoria.js'
import {attachCreature,creatureIntent, mouthContact} from '../src/creatures.js'
function fixture(initial='patrol') {
 const g=new Game(fresh('Creature test',true)),a=g.mobs.find(x=>x.posture);attachCreature(g,a,initial)
 assert.ok(a);g.mobs=[a];g.friends=[];g.obstacles=[];g.field.height=()=>0;g.canSee=()=>true
 Object.assign(a,{x:0,z:0,y:0,support:0,yaw:0,baseX:0,baseZ:0,wait:0});Object.assign(g.p,{x:0,z:-8,y:0,support:0,dash:0,hurt:0,shield:false});g.mode='play'
 return{g,a,p:g.p}
}
function tick(g,a,p,t){g.time=t;creatureIntent(g,a,p,.05);return a.postureFrame.state}
test('official beasts replace all four Selva presentations, preserve IDs, stats and guardian duel; later chapters use same common archetypes',()=>{
 const g=new Game(fresh('Normal',true)), byKind=Object.fromEntries(g.mobs.map(a=>[a.kind,a]));
 for(const [kind,id,hp,speed,damage] of [['onça',0,56,3.8,11],['leão',1,92,2.55,17],['loba',2,64,4.1,12],['Fome da Loba',3,570,3.65,13]]){
  const a=byKind[kind]; assert.ok(a.creatureVisualKey);assert.deepEqual([a.id,a.hp,a.speed,a.damage],[id,hp,speed,damage]);assert.equal(!!a.posture,id!==3);
 }
 assert.ok(byKind['Fome da Loba'].duel.spec);g.load(1);assert.ok(g.mobs.filter(a=>a.kind==='loba').every(a=>a.posture));assert.ok(g.mobs.filter(a=>a.kind!=='loba').every(a=>!a.creatureVisualKey));
 const campaign=new Game(fresh('Campaign',false));const wave=campaign.enemy('onça',0,0,100);assert.ok(wave.posture);assert.equal(wave.id,100);assert.ok(campaign.enemy('Fome da Loba',0,0,campaign.mission.bossId).duel.spec);
})
test('actual intent: distant or blocked sight stays patrol; seated stays seated unless body contact',()=>{const {g,a,p}=fixture();assert.equal(tick(g,a,p,0),'patrol');p.z=-2;g.canSee=()=>false;assert.equal(tick(g,a,p,1),'patrol');g.canSee=()=>true;assert.equal(tick(g,a,p,2),'alert');assert.equal(tick(g,a,p,2.3),'chase');const s=fixture('seated');s.p.z=-.7;s.p.y=2;assert.equal(tick(s.g,s.a,s.p,1),'seated');s.p.y=0;s.p.z=-2;assert.equal(tick(s.g,s.a,s.p,2),'seated');s.p.z=-.7;assert.equal(tick(s.g,s.a,s.p,3),'alert')})
test('actual accepted bite schedules only spaced damage; no extra camera or blood; shield and missed bite no poison',()=>{
 for(const defense of ['none','shield','miss']){
 const {g,a,p}=fixture();p.z=-.82;p.yaw=Math.PI;p.guard=0;p.energy=100;p.shield=defense==='shield';let impacts=0;g.presentImpact=()=>impacts++
 tick(g,a,p,0);tick(g,a,p,.25);assert.equal(tick(g,a,p,.30),'attack');if(defense==='miss')p.z=-3
 const before=p.hp;tick(g,a,p,.62);const after=p.hp
 assert.equal(g.creaturePoison.active(p,'poison'),defense==='none');assert.equal(after<before,defense==='none');const beforeTicks=impacts
 g.creaturePoison.tick(1.41);assert.equal(p.hp,after);g.creaturePoison.tick(1.43);assert.equal(p.hp<after,defense==='none');g.creaturePoison.tick(4);assert.equal(impacts,beforeTicks);assert.equal(g.creaturePoison.active(p,'poison'),false)
 }
})
