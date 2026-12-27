import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
test('opt-in actual Game environmental damage respects ward/dash and awards no progression or player/guide rewards',async()=>{
  const {outputFiles}=await build({
    stdin:{resolveDir:'games/divina-comedia/src',contents:`
      import {Game} from './jogo.js'
      import {fresh} from './memoria.js'
      import {createEnvironmentalImpact} from './environmental-impact.js'
      import {environmentalHazards} from '@travessia/engine/environmental-hazards'
      export function check(){
        const data={...fresh('Teste',true),chapter:2},g=new Game(data)
        const campaign=new Game({...fresh('Campanha'),chapter:2})
        try{
          g.mode='play';campaign.mode='play'
          const p=g.p,ordinary=g.mobs.find(m=>!m.boss),boss=g.mobs.find(m=>m.boss)
          if(!ordinary||!boss)throw Error('missing actual roster')
          Object.assign(p,{hp:90,energy:41,mana:23,hurt:0,dash:0,wardUntil:0})
          data.blessing=1
          ordinary.hp=30
          let learned=0,progressed=0,credited=0,connected=0
          g.learn=()=>learned++;g.creditDefeat=()=>credited++;g.progress=()=>progressed++
          g.connection={onDefeat(){connected++},recordCheckpoint(){}}
          const apply=createEnvironmentalImpact(g,{session:'visit',hazard:'strike',effect:'electrical-contact',amount:21})
          const request=(event,target)=>({session:'visit',hazard:'strike',effect:'electrical-contact',event,target,point:{x:p.x,y:g.eye(p)+3,z:p.z}})
          const stats=()=>({kills:data.kills,assists:data.assists,mana:p.mana,energy:p.energy,learned,progressed,credited,connected})
          const original=stats(),bossHp=boss.hp
          g.damage(ordinary,99,'environment')
          if(ordinary.hp!==30)throw Error('source attribution bypass')
          // Actual damage authority, first via the generic scheduler to two
          // target IDs (host admits them after the spatial query).
          const where={x:p.x,y:g.eye(p)+3,z:p.z}
          const h=environmentalHazards({version:1,id:'strike',effect:'electrical-contact',threshold:.5,interval:[60,60],warningTicks:6,radius:1,maxTargets:2,
            bounds:{minX:where.x-.1,maxX:where.x+.1,minZ:where.z-.1,maxZ:where.z+.1}},
            {session:'visit',seed:1,impactAt:q=>({...q,y:where.y}),contacts:()=>[{id:'player',distance:0,exposed:true},{id:'npc-'+ordinary.id,distance:0,exposed:true}],apply})
          let strike
          for(let i=1;i<=66;i++)for(const e of h.advance(i,1))if(e.phase==='impact')strike=e
          const hits={hp:p.hp,mob:ordinary.hp,impact:strike.targets,stats:stats(),camera:g.playerImpacts.length,replay:apply(request(1,'player'))}
          p.hurt=0;p.wardUntil=g.time+10
          const ward=apply(request(2,'player')),wardHp=p.hp
          p.hurt=0;p.dash=1;p.wardUntil=0
          const previousCamera=g.playerImpacts.length,dash=apply(request(3,'player')),dashHp=p.hp,dashCamera=g.playerImpacts.length-previousCamera
          const kill=apply(request(4,'npc-'+ordinary.id)),dead=ordinary.hp
          const protectedBoss=apply(request(5,'npc-'+boss.id)),bossAfter=boss.hp
          const campaignTarget=campaign.enemy('guarda',0,0,999);campaign.mobs.push(campaignTarget)
          const campaignApply=createEnvironmentalImpact(campaign,{session:'visit',hazard:'strike',effect:'electrical-contact',amount:21})
          const protectedCampaign=campaignApply(request(1,'npc-'+campaignTarget.id))
          return {original,hits,ward,wardHp,dash,dashHp,dashCamera,kill,dead,protectedBoss,bossHp,bossAfter,protectedCampaign,campaignHp:campaignTarget.hp,final:stats(),saved:g.level.dead.includes(ordinary.id)}
        }finally{g.disposeMotion();campaign.disposeMotion()}
      }`},
      loader:{'.gz':'binary','.webp':'dataurl','.mp3':'dataurl'},bundle:true,write:false,platform:'node',format:'esm'
  })
  const mod=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'))
  let r;try{r=mod.check()}catch(e){throw Error(e.message)}
  assert.equal(r.hits.hp,69);assert.equal(r.hits.mob,9)
  assert(r.hits.impact.every(x=>x.accepted));assert.equal(r.hits.replay,false);assert.equal(r.hits.camera,1)
  assert.deepEqual(r.hits.stats,r.original)
  assert(r.ward);assert(Math.abs(r.wardHp-64.8)<1e-9)
  assert.equal(r.dash,false);assert.equal(r.dashHp,r.wardHp);assert.equal(r.dashCamera,0)
  assert(r.kill);assert.equal(r.dead,0);assert(r.saved)
  assert.equal(r.protectedBoss,false);assert.equal(r.bossHp,r.bossAfter)
  assert.equal(r.protectedCampaign,false);assert.equal(r.campaignHp,90)
  assert.deepEqual(r.final,r.original)
})
