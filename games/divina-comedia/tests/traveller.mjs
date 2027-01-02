import { strike } from './prova.mjs'
import assert from 'node:assert/strict'
import { Game } from '../src/jogo.js'
import { indexObstacles, steer } from '@travessia/engine'
import { angle, dist, blocked, regions, exit, treeMovementPadding } from '../src/mundo.js'
import { fresh } from '../src/memoria.js'
import { campaignFormation } from '../src/campaign-genesis.js'

// One driver for the reference journey and the Studio build.
export function travel(origin,inspect=()=>{},verbose=true,checkpoint,sample){
    const s = fresh('Flora')
    s.origin = origin
    s.seeds ??= Object.fromEntries(Array.from({ length: 8 }, (_, i) => [i, 234890 + i]))
    if(process.env.GENESIS_AGE)Object.assign(s,campaignFormation(234890,Number(process.env.GENESIS_AGE)))
    const attacks = new Set()
    const secondWaves = new Set()
    const promotions=[]
    let firstRegion
    let conversation,
      wins = 0,
      frames = 0
    const g = new Game(s, (type, data) => {
      if (type === 'dialog') conversation = data
      if(type==='abilitySublevelChanged')promotions.push({id:data.id,rank:data.rank,sublevel:data.sublevel,chapter:g.i,frame:frames,time:Math.round(g.time*10)/10})
      if(type==='abilityRankChanged')promotions.push({id:data.id,rank:data.to,chapter:g.i,frame:frames,time:Math.round(g.time*10)/10})
    },{defeatMastery:process.env.LEGACY_PRACTICE!=='1'})
    const dt = 1 / 60
    for (let i = 0; i < 8; i++) {
      assert.equal(g.i, i)
      if(process.env.GENESIS_AGE){
        assert.equal(g.field.genesis.year,Number(process.env.GENESIS_AGE))
        console.log(g.region.name,g.seed,g.field.genesis.year)
      }
      g.mode = 'play'
      // The obstacle-only driver walks directly up ravines. For the user
      // seed, follow the authored corridor when a direct leg exceeds a
      // walkable grade. Only the pilot's movement input changes.
      let route=[],destination
      function walkTo(actor,goal){
        if(!s.genesis||goal.kind!=='item')return goal
        if(destination!==goal){
          destination=goal
          route=[]
          const length=dist(actor,goal),height=g.field.height
          let prev=height(actor.x,actor.z)
          for(let d=1;d<length;d++){
            const h=height(actor.x+(goal.x-actor.x)*d/length,actor.z+(goal.z-actor.z)*d/length)
            if(h-prev>1){
              // Follow the dry side of a meander to the bridge before
              // turning towards the far waypoint. Never steer into a
              // current when a bank curves between the player and path.
              const side=Math.sign(actor.z-g.field.river(actor.x))
              const legs=Math.ceil(Math.abs(actor.x)/2)
              for(let j=1;j<=legs;j++){
                const x=actor.x*(1-j/legs)
                const bank=g.field.river(x)+side*(g.field.radius(x)+3)
                route.push({x,z:side*Math.max(side*actor.z,side*bank)})
              }
              route.push({x:g.field.path(goal.z),z:goal.z})
              console.log('Corredor',goal.id,route.length)
              break
            }
            prev=h
          }
        }
        while(route.length&&dist(actor,route[0])<1)route.shift()
        return route[0]??goal
      }
      let navigation={}
      let physicalObstacles, routeObstacles
      // Route the walking input around the same trunk clearance as the player capsule.
      function routeBlocked(a,b,r){
        if(physicalObstacles!==g.obstacles){
          physicalObstacles=g.obstacles
          routeObstacles=physicalObstacles.map(o=>{
            const padding=treeMovementPadding(o)
            return padding?{...o,r:o.r+padding}:o
          })
          indexObstacles(routeObstacles)
        }
        return blocked(routeObstacles,a,b,r)
      }
      let last = '',
        stuck = 0,
        prev = 999
      for (let tick = 0; tick < 60 * 180; tick++) {
        frames++
        sample?.(g,frames)
        const p = g.p
        const boss = g.boss
        if (boss?.duel.turn) attacks.add(boss.kind + boss.phase)
        // With earned ranks, the final phase can be defeated before its
        // second wave crosses the player. Observe the actual scheduled
        // second wave by identity (even if the earlier ring was removed).
        if(boss?.kind==='Carcereiro'&&boss.phase===3&&boss.duel.rings.length>=2)secondWaves.add(boss.duel.rings[1])
        if([...secondWaves].some(w=>w.passed))attacks.add('segunda onda')
        if (g.mode === 'outro') break
        if (g.mode === 'talk') {
          assert.ok(conversation.answers[0].choice)
          g.answer(conversation.answers[0].choice)
          g.mode = 'play'
          continue
        }
        assert.equal(g.mode, 'play', 'Caiu em ' + g.region.name)
        if (g.mount?.rider) {
          if (g.mission.itemsDone) g.action('use')
          else g.tick(dt, { z: Math.sign(g.target.x - p.x) })
          continue
        }
        const nearby=g.alive.filter(m=>dist(p,m)<6&&!blocked(g.obstacles,p,m))
        const close=g.nearest(nearby.filter(m=>!m.boss&&dist(p,m)<3.4))
        const foe=close??(g.boss&&dist(p,g.boss)<19&&!blocked(g.obstacles,p,g.boss)?g.boss:g.nearest(nearby))
        const goal = foe || g.target,
          d = dist(p, goal)
        p.yaw = angle(p, goal)
        p.pitch = foe ? Math.atan2(g.eye(foe) - 0.2 - g.eye(p), d) : 0
        const swinging=p.equipped==='sword'&&p.swing>0
        let guarding=false,retreat=false
        if (p.hp < 60&&!swinging&&g.book.rank('heal')&&!g.book.remaining('heal',g.time)) strike(g, 'heal')
        if (g.warnings.some((w) => w.life < 0.4 && w.life > 0.29 && dist(w, p) < w.r))
          g.action('jump')
        if (foe) {
          const observeWave=foe.kind==='Carcereiro'&&foe.phase===3&&!attacks.has('segunda onda')
          const threatened=foe.wind>0&&d<4 || foe.leap>0&&d<5
          if(observeWave&&!swinging){
            // Ordinary player input: leave time for the signature attack,
            // jump before the moving wave crosses and then resume damage.
            g.equip('sword');guarding=true
            if(foe.duel.rings.some(w=>!w.passed&&g.time>=w.at&&dist(w,p)-w.r<2))g.action('jump')
          }else if(threatened&&!swinging){
            g.equip('sword');guarding=true;retreat=d<1.8
          }else if(!swinging){
            if (d < 5 && p.mana > 55 && g.book.rank('ice')&&!g.book.remaining('ice',g.time)) strike(g, 'ice')
            else if (d < 3.1) strike(g, 'sword')
            else if (d < 19) strike(g, 'fire')
          }
        } else if (goal.kind === 'item' && d < 2.5) {
          const id = goal.id
          if (i === 0) strike(g, id ? origin : 'use')
          if (i === 2) strike(g, 'pull')
          if (i === 3) {
            if (goal.brittle > g.time) strike(g, 'sword')
            else strike(g, 'ice')
          }
          if (i === 4) {
            g.equip('sword')
            if ([1, 4].includes(id)) g.action('use')
            if (id === 3) g.action('dash')
            if (id === 5) g.action('jump')
          }
          if (i === 5) strike(g, id ? 'heal' : 'use')
          if (i === 6) strike(g, ['fire', 'ice', 'pull', 'ward'][id])
          g.tick(dt, {
            aim: i === 7 || (i === 4 && id === 2),
            secondary: i === 4 && [0, 6].includes(id),
          })
          continue
        } else if (d < (goal.kind === 'boat' ? 2.8 : 2.25) && g.interact()?.o === goal) {
          if(goal===exit&&checkpoint){g.save();checkpoint(g)}
          g.action('use')
          continue
        }
        if (last === goal && Math.abs(prev - d) < 0.02) stuck++
        else stuck = 0
        prev = d
        last = goal
        // New beast paths expose a direct-walk torch obstacle in chapter 4.
        // Use the existing bounded route planner solely to choose ordinary
        // player W/strafe input, preserving the combat policy and time limit.
        const heading=!foe&&d>2.25?steer(navigation,g.time,p,walkTo(p,goal),p.r,routeBlocked):p.yaw
        const relative=heading-p.yaw, forward=retreat?-.6:guarding?0:d>(foe?2.25:1.2)?1:0
        g.tick(dt, {
          z: forward*Math.cos(relative),
          x: forward*Math.sin(relative)+(stuck > 14 ? .9 : 0),
          secondary:guarding,
          walk: i === 5 && !!g.trial.memory,
        })
      }
      assert.equal(
        g.mode,
        'outro',
        'Parou em ' +
          g.region.name +
          ' / ' +
          g.goal +
          ' / ' +
          g.p.x +
          ',' +
          g.p.z +
          ' / ' +
          g.target?.x +
          ',' +
          g.target?.z,
      )
      inspect(g,frames)
      wins++
      if(i===0)firstRegion=Object.fromEntries(g.order.map(id=>[id,g.book.progress(id)]))
      g.advance()
    }
    // Sustained ordinary attacks must leave time for each signature and both waves.
    for (const { boss } of regions)
      for (const phase of [1, 2, 3]) assert.ok(attacks.has(boss + phase), boss + ' · ' + phase)
    assert.ok(attacks.has('segunda onda'))
    assert.equal(wins, 8)
    assert.ok(s.done)
    assert.ok(s.kills + s.assists > 0)
    if(!verbose)return {frames,promotions,choices:s.choices,done:s.done,stars:s.stars,defeats:s.kills,assists:s.assists}
    console.log('Prática natural '+origin,JSON.stringify({firstRegion,promotions,final:Object.fromEntries(g.order.map(id=>[id,g.book.progress(id)]))}))
    console.log(
      'Travessia',
      frames,
      'quadros ·',
      s.kills,
      'vitórias do jogador ·',
      s.assists,
      'dos guias',
    )
}
