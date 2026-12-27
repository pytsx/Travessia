import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'
test('actual Vendaval world clock, native terrain/capsule, warning, impact, camera, weather and saved dedup',async()=>{
  const {outputFiles}=await build({stdin:{resolveDir:'games/divina-comedia/src',contents:`
    import {Game} from './jogo.js'
    import {fresh} from './memoria.js'
    import {stormPilot,stormPilotDamage} from './storm-hazard.js'
    import {createStormVisuals} from './storm-visuals.js'
    import * as T from '@travessia/engine/three'
    const step=1/60
    export async function check(){
      const data={...fresh('Piloto',true),chapter:2,seeds:{2:234892}}
      let latestSave
      const g=new Game(data,(type,d)=>{if(type==='save')latestSave=structuredClone(d)},{stormHazard:true})
      const normal=new Game(structuredClone(data))
      const scene=new T.Scene(),visual=createStormVisuals(scene)
      let reload
      try{
        await g.prepareMotion();await normal.prepareMotion()
        for(const game of [g,normal]){
          game.mode='play';game.mobs=[];game.friends=[];game.climate.set('storm')
        }
        const look=()=>({position:new T.Vector3(g.p.x,g.eye(g.p),g.p.z)})
        let warning
        for(let i=0;i<1200&&!warning;i++){
          g.tick(step);normal.tick(step)
          warning=g.stormPresentation?.warning
          visual.update(g,look())
        }
        if(!warning)throw Error('No authored native ground warning')
        const tick=g.stormPresentation.tick, warnCount=visual.warningCount
        const before=g.p.hp
        const stats={kills:data.kills,assists:data.assists,chapter:data.chapter,stars:[...data.stars],dead:[...g.level.dead]}
        // Real physical capsule is placed on warned terrain for the stationary
        // hit test. The native world still resolves the last active ticks.
        while(g.stormPresentation.tick<warning.impactTick-1){g.tick(step);visual.update(g,look())}
        const noEarly=g.p.hp===before&&visual.warningCount===1
        Object.assign(g.p,{x:warning.point.x,z:warning.point.z,y:0,support:0,deck:0,vx:0,vz:0,vy:0,
          grounded:true,hurt:0,dash:0,wardUntil:0})
        g.tick(step);visual.update(g,look())
        const impact=g.stormPresentation.impact
        const hit={hp:g.p.hp,at:impact?.tick,point:impact?.point,targets:impact?.targets,flash:g.climate.state.flash,
          thunder:g.climate.state.thunder,warningCount:visual.warningCount,segments:visual.stats.segments,camera:g.playerImpacts.length}
        g.save();const saved=structuredClone(latestSave)
        const savedClock=saved.levels[2].stormHazard
        // Fresh visit restores next deterministic local event, never a
        // previously consumed strike. Climate itself is a fresh visit.
        reload=new Game(saved,()=>{},{stormHazard:true});await reload.prepareMotion()
        reload.mode='play';reload.mobs=[];reload.friends=[];reload.climate.set('storm')
        reload.tick(step)
        const restored={tick:reload.stormPresentation.tick,warning:reload.stormPresentation.warning,impact:reload.stormPresentation.impact}
        // Pause and bridge active block the local hazard clock. A pending
        // warning during an actual bridge handoff is explicitly cancelled.
        const pausedTick=g.stormPresentation.tick;g.mode='talk'
        for(let i=0;i<60;i++)g.tick(step)
        const pauseExact=g.stormPresentation.tick===pausedTick;g.mode='play'
        for(let i=0;i<2;i++)g.tick(step)
        const rumble=g.climate.state.thunder
        let pending
        for(let i=0;i<1200&&!pending;i++){g.tick(step);pending=g.stormPresentation.warning}
        if(!pending)throw Error('No second valid warning')
        g.connection={recordCheckpoint(){}}
        g.tick(step);visual.update(g,look())
        const suspended={clock:g.stormRuntime.scheduler.tick,warning:g.stormPresentation,markers:visual.warningCount}
        for(let i=0;i<24;i++)g.tick(step)
        const bridgeExact=g.stormRuntime.scheduler.tick===suspended.clock
        g.connection=null
        g.tick(step)
        const resumed={tick:g.stormPresentation.tick,warning:g.stormPresentation.warning}
        return {tick,warning,warnCount,before,noEarly,hit,savedClock,restored,pauseExact,rumble,suspended,bridgeExact,resumed,
          defaultRuntime:!!normal.stormRuntime,stats,afterStats:{kills:data.kills,assists:data.assists,chapter:data.chapter,stars:data.stars,dead:g.level.dead},damage:stormPilotDamage}
      }finally{visual.dispose();g.disposeMotion();normal.disposeMotion();reload?.disposeMotion()}
    }`},loader:{'.gz':'binary','.webp':'dataurl','.mp3':'dataurl'},bundle:true,write:false,platform:'node',format:'esm'})
  const mod=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].contents).toString('base64'))
  let r;try{r=await mod.check()}catch(e){throw Error(e.message)}
  console.log('Vendaval pilot native',JSON.stringify({tick:r.tick,warning:r.warning,hit:r.hit,restored:r.restored,suspended:r.suspended,rumble:r.rumble}))
  assert.equal(r.warnCount,1);assert(r.noEarly);assert.equal(r.hit.hp,r.before-r.damage)
  assert.equal(r.hit.at,r.warning.impactTick);assert.deepEqual(r.hit.point,r.warning.point)
  assert.deepEqual(r.hit.targets,[{id:'player',accepted:true}])
  assert.equal(r.hit.flash,1);assert.equal(r.hit.warningCount,0);assert(r.hit.segments>0);assert.equal(r.hit.camera,1)
  assert(r.rumble>.8);assert(r.pauseExact);assert(r.bridgeExact)
  assert.equal(r.savedClock.pending,null);assert.equal(r.restored.tick,r.savedClock.tick+1);assert.equal(r.restored.impact,null)
  assert.equal(r.suspended.warning,null);assert.equal(r.suspended.markers,0)
  assert.equal(r.resumed.tick,r.suspended.clock+1);assert.equal(r.resumed.warning,null)
  assert.equal(r.defaultRuntime,false);assert.deepEqual(r.afterStats,r.stats)
})
