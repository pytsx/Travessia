import test from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'esbuild'

test('Guardas, arautos e seis guardiões articulados usam recursos preparados', async () => {
  const { outputFiles } = await build({
    stdin: {
      resolveDir: 'games/divina-comedia/src',
      contents: `
      import { Cast } from './elenco.js'
      import { View } from './render.js'
      import { createCameraSlope } from '@travessia/engine/graphics'
      import { Game } from './jogo.js'
      import { Art } from './arte.js'
      import { fresh } from './memoria.js'
      import { actors } from './corpo.js'
      import * as T from '@travessia/engine/three'
      export async function check() {
        const g = new Game({...fresh('Teste'), chapter: 1, seeds:{1:42}})
        const tiles = Array.from({length:7}, () => new T.Texture())
        const art = new Art({tiles, actors:await actors(), armor:tiles, light:tiles[0], cast:tiles})
        const cast = new Cast(new T.Scene(), art, g)
        if(cast.hero.group.getObjectByName('Sinal de combate')) return false
        for (const job of cast.preparation()) job()
        const cam = new T.PerspectiveCamera(75,1,.1,100)
        cam.position.set(0,1,6)
        cam.updateMatrixWorld()
        const capacity=cast.pool.stats().creates
        const initial=cast.slots.map(s=>s.group.uuid)
        cast.create = () => {throw Error('Construção durante o desenho')}
        for(const kind of ['guarda','arauto','guarda']){
          g.mobs = Array.from({length:7}, (_,i)=>g.enemy(kind,0,0,i))
          cast.draw(1,cam,true,-1,0)
          const active = cast.slots.filter(s=>s.actor?.kind===kind && s.group.parent)
          if(active.length!==7) return false
          // The original enemy windup/hit telegraph remains in the real rig.
          const signal=active[0].group.getObjectByName('Sinal de combate')
          if(!signal) return false
          active[0].actor.wind=.5
          cast.show(active[0],active[0].actor,1.01,true)
          if(!signal.visible) return false
          const bodies = active.map(s=>s.group.getObjectByProperty('isSkinnedMesh',true))
          if(new Set(bodies.map(o=>o.geometry)).size!==1 ||
             new Set(bodies.map(o=>o.skeleton)).size!==7) return false
        }
        if(cast.pool.stats().creates!==capacity||!cast.slots.every((s,i)=>s.group.uuid===initial[i]))return false
        const old=g.mobs[0],slot=cast.pool.get(old)
        old.hp=0;old.fall=0;cast.show(slot,old,2,true)
        g.mobs=[];cast.draw(2.1,cam,true,-1,0)
        if(Object.keys(slot.pose).some(k=>k!=='kind'&&k!=='creatureVisualKey'))return false
        const next=g.enemy('guarda',0,0,old.id)
        g.mobs=[next];cast.draw(2.2,cam,true,-1,0)
        if(cast.pool.get(next)!==slot||slot.group.children[0].visible===false||cast.pool.get(old))return false
        if(cast.pool.stats().creates!==capacity)return false
        let rejected=false;try{cast.pool.acquire({...next,kind:'unreserved'})}catch(e){rejected=/Unreserved actor/.test(e.message)}
        if(!rejected)return false
        // Same-chapter retry replaces the player and friends with fresh native
        // simulation objects while retaining the rendered world and rig slots.
        const oldHero=g.p,oldFriends=[...g.friends],friendSlots=[...cast.friends],oldField=g.field
        g.load(g.i)
        if(g.p===oldHero||g.field!==oldField||g.friends.some((f,i)=>f===oldFriends[i]))return false
        const cameraSlope=createCameraSlope()
        const tilted=cameraSlope.update(1,{grounded:true,moving:4.75,yaw:0},{support:{x:.6,y:.8,z:0}})
        if(!tilted.roll)return false
        g.cameraSupport={x:.6,y:.8,z:0}
        const stub={game:g,builtField:oldField,builtQuality:1,builtCloudDetail:2,settings:{quality:1,cloudDetail:2},cast,cameraSlope,cameraSlopeEnabled:true,
          endRankVignette(){},playerImpact:{reset(){}},chargeTension:{reset(){}},cameraGait:{reset(){}},
          magic:{reset(){}},follow:{reset(){}}}
        // Invoke the production resident scene path, not a simulated rebind.
        View.prototype.build.call(stub,g)
        const neutral=cameraSlope.update(0,g.p,{support:g.cameraSupport})
        if(g.cameraSupport!==null||!g.cameraSlopeEnabled||neutral.pitch!==0||neutral.roll!==0)return false
        if(cast.pool.get(oldHero)||oldFriends.some(f=>cast.pool.get(f)))return false
        if(cast.pool.get(g.p)!==cast.hero||g.friends.some((f,i)=>cast.pool.get(f)!==friendSlots[i]))return false
        cast.draw(3,cam,true,-1,0)
        if(cast.pool.stats().creates!==capacity||!cast.slots.every((s,i)=>s.group.uuid===initial[i]))return false

        for(const chapter of [0,1,2,4,5,7]){
          const world=new Game({...fresh('Eva',true),chapter,seeds:{[chapter]:42}})
          const boss=world.boss
          const models=new Cast(new T.Scene(),art,world)
          for(const prepare of models.preparation())prepare()
          models.create=cast.create
          world.mobs=[boss]
          Object.assign(boss,{x:0,z:0})
          boss.duel.enter(world,boss)
          models.draw(1,cam,true,-1,0)
          const slot=models.slots.find(s=>s.actor===boss)
          if(!slot?.group.getObjectByName(boss.kind))return false
          const matrices=slot.parts.map(({o})=>o.matrixWorld.clone())
          boss.duel.plan(world,boss)
          // The new humanoid guardian telegraph is sampled from the
          // authoritative duel clock, not the presentation wall clock.
          if(boss.kind==='Fome da Loba')world.time+=.5
          models.draw(1.5,cam,true,-1,0)
          if(!slot.parts.some(({o},i)=>!o.matrixWorld.equals(matrices[i])))return false
          if(slot.parts.some(({o})=>!o.matrixWorld.elements.every(Number.isFinite)))return false
        }
        return true
      }`,
    },
    loader: { '.gz': 'binary', '.webp': 'dataurl', '.mp3': 'dataurl' },
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
  })
  const result = await import(
    'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
  )
  assert.equal(await result.check(), true)
})
