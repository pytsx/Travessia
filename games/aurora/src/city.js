import { characterWorld, prepareCharacters } from '@travessia/engine/character-controller'
import { cityNavigation, insideCityNavigation } from './navigation.js'
import {
  approachPoint,
  humanoidBody,
  drive,
  slide,
  dist,
  random,
  monitor,
} from '@travessia/engine'

export const district = (x, z) =>
  z < 0 ? (x < 0 ? 'Mirante' : 'Estação') : x < 0 ? 'Jardins' : 'Cais Sul'
export const green = (horizontal, t) =>
  (t % 12 < 5.5 && horizontal) || (t % 12 >= 6 && t % 12 < 11.5 && !horizontal)
export const grid = (x) => Math.round(x / 100) * 100
export const barriers = Array.from({ length: 9 }, (_, i) => ({
  x: (i - 4) * 100 + 6.8,
  z: i % 2 ? 55 : -55,
}))
export function wall(x, z, r, map) {
  return (
    Math.max(Math.abs(x), Math.abs(z)) + r > 500 ||
    (map
      ? map.occupied(x, z, r)
      : Math.abs(x - grid(x)) + r > 12 && Math.abs(z - grid(z)) + r > 12) ||
    barriers.some((b) => Math.abs(b.x - x) < 1.6 + r && Math.abs(b.z - z) < 0.5 + r)
  )
}
export function simulation(map, {navigation: enableNavigation=true}={}) {
  let character, permanent, fixed, navigation
  const navStats={status:map&&enableNavigation?'pending':'disabled',queries:0,routes:0,detours:0,fallbacks:0}
  let navigationBudget=0, motionGeneration=0
  const surface = map || { height: () => 0, lots: new Map() }
  async function prepareMotion() {
    const generation=++motionGeneration
    await prepareCharacters()
    if(generation!==motionGeneration)return
    createMotion()
    navigation?.dispose()
    navigation=undefined
    for(const actor of s.people){actor.navigation=null;actor.plan=null}
    if(map&&enableNavigation){
      navStats.status='pending'
      // Build once before the simulation clock starts. No rasterization or
      // WASM initialization inside a frame or on NPC spawn.
      let prepared
      try { prepared=await cityNavigation(surface,permanent) }
      catch {/* Local steering remains available. */}
      if(generation!==motionGeneration){prepared?.dispose();return}
      navigation=prepared
      navStats.status=navigation?'ready':'unavailable'
    }
  }
  function createMotion() {
    character?.dispose()
    character = characterWorld(surface,{extent:500,resolution:map?500:2,splitSupport:true})
    permanent=[]
    for(const lots of surface.lots.values())
      for(const {footing:f,floors} of lots)
        permanent.push({id:f,x:f.x,z:f.z,halfX:f.width/2,halfZ:f.depth/2,bottom:f.y-f.height/2,top:f.level+floors*3})
    for(const b of barriers) {
      const bottom=surface.height(b.x,b.z)
      permanent.push({id:b,...b,halfX:1.6,halfZ:0.5,bottom,top:bottom+1.4})
    }
    character.sync(permanent)
    fixed=new Set(permanent.map(o=>o.id))
  }
  function syncTraffic() {
    const traffic=[car,...s.cars].map(c=>{
      const bottom=surface.height(c.x,c.z)
      return {id:c,x:c.x,z:c.z,r:1.8,bottom,top:bottom+1.65}
    })
    character.sync(traffic,{retain:fixed})
  }
  const blocked = (x, z, r) => wall(x, z, r, map)
  const player = humanoidBody({ x: 6, z: 34, yaw: Math.PI }),
    car = { x: 3, z: 31, r: 1.95, yaw: Math.PI, speed: 0 }
  const s = {
    player,
    blocked,
    car,
    driving: false,
    time: 0,
    people: [],
    cars: [],
    level: 0,
    traffic: 0,
    night: false,
    rain: false,
    get hero() {
      return s.driving ? car : player
    },
    score: 0,
  }
  const parcel = {
    kind: 'parcel',
    use() {
      s.score++
      mission(1)
    },
  }
  function mission(i) {
    if (i === 0) player.items.equip('r', parcel)
    else player.items.release('r')
    s.job = i
    s.phase = 0
    s.label = [
      'Entrega • Leve a encomenda à estação',
      'Perseguição • Alcance o carro violeta',
      'Resgate • Busque a passageira de carro',
    ][i]
    s.goal = [{ x: 3, z: -109 }, { x: 3, z: -165, yaw: Math.PI }, humanoidBody({ x: -91, z: 9 })][i]
  }
  mission(0)
  function objective(dt) {
    const g = s.goal
    if (s.job === 1) {
      const route = [
        { x: 3, z: -203 },
        { x: -203, z: -203 },
        { x: -203, z: 3 },
        { x: 3, z: 3 },
      ]
      if (approachPoint(g, route[s.phase], dt * 11)) s.phase = (s.phase + 1) % 4
    }
    if (dist(s.hero, g) > (s.job === 1 ? 9 : 6) || (s.job !== 0 && !s.driving)) return
    if (s.job === 0) {
      player.items.use('r')
      return
    }
    if (s.job === 2 && !s.phase) {
      s.phase = 1
      s.label = 'Resgate • Leve a passageira ao hospital'
      s.goal = { x: 9, z: 105 }
    } else {
      s.score++
      mission((s.job + 1) % 3)
    }
  }
  function interact() {
    if (!s.driving) {
      if (dist(player, car) < 5) s.driving = true
    } else if (Math.abs(car.speed) < 2) {
      for (const side of [1, -1, 2, -2]) {
        const x = car.x + Math.cos(car.yaw) * side * 2.5,
          z = car.z - Math.sin(car.yaw) * side * 2.5
        if (blocked(x, z, player.r) || s.cars.some((c) => Math.hypot(c.x - x, c.z - z) < 2.5))
          continue
        Object.assign(player, { x, z, yaw: car.yaw, moving: 0, vx: 0, vz: 0, y: 0, support: 0, vy: 0, grounded: undefined, travel: car.yaw })
        car.speed = 0
        s.driving = false
        break
      }
    }
  }
  const rng = random(241)
  function populate(world) {
    const count = [20, 100, 500][s.level],
      traffic = [8, 32, 90][s.traffic]
    for (const [list, n] of [
      [s.people, count],
      [s.cars, traffic],
    ]) {
      while (list.length > n) world.remove(list.pop().id)
      while (list.length < n) {
        const i = list.length,
          h = !!(i % 2),
          sign = i % 4 < 2 ? -1 : 1
        const lane = [0, 1, -1, 2, -2, 3, -3, 4, -4][Math.floor(i / 4) % 9] * 100
        let a
        if (list === s.people) {
          const x = (Math.floor(rng() * 10) - 5) * 100,
            z = (Math.floor(rng() * 10) - 5) * 100
          const ox = i < 6 ? (i % 2 ? -100 : 0) : x,
            oz = i < 6 ? 0 : z
          const path = [
            [9, 9],
            [91, 9],
            [91, 91],
            [9, 91],
          ].map(([u, v]) => ({ x: ox + u, z: oz + v }))
          a = {
            ...humanoidBody({ x: ox + 9, z: oz + 9 + rng() * 82, yaw: Math.PI }),
            path,
            next: 0,
            speed: 1 + rng(),
            alert: 0,
          }
        } else {
          const along = i === 0 ? 65 : ((i * 137) % 920) - 460
          const cross = lane + (h ? sign : -sign) * 3
          a = {
            x: h ? along : cross,
            z: h ? cross : along,
            h,
            sign,
            yaw: h ? (sign * Math.PI) / 2 : sign < 0 ? Math.PI : 0,
            speed: 0,
          }
        }
        a.id = world.create(a)
        list.push(a)
      }
    }
  }
  const clearance = car.r + 1.8
  function traffic(dt) {
    const vx = Math.sin(car.yaw) * car.speed
    const vz = Math.cos(car.yaw) * car.speed
    for (const c of s.cars) {
      const axis = c.h ? 'x' : 'z',
        other = c.h ? 'z' : 'x'
      const ahead = (b) =>
        Math.abs(c[other] - b[other]) < (b === car ? clearance : 2.7) &&
        (b[axis] - c[axis]) * c.sign > 0 &&
        (b[axis] - c[axis]) * c.sign < 6
      const toLight = (grid(c[axis]) - c[axis]) * c.sign
      const stop = toLight >= 9 && toLight < 14 && !green(c.h, s.time)
      // Yield before entering a fast driver's path. Waiting until the two
      // collision discs touch leaves neither vehicle room to cross.
      const distance = (car[axis] - c[axis]) * c.sign
      const across = c.h ? vz : vx
      const time = Math.abs(across) > 1 ? (c[other] - car[other]) / across : Infinity
      const yieldToDriver =
        s.driving &&
        distance >= clearance &&
        distance < 6 &&
        time > 0 &&
        time < 1.25 &&
        Math.abs(distance + (c.h ? vx : vz) * c.sign * time) < 6
      c.speed =
        stop || yieldToDriver || ahead(car) || (!s.driving && ahead(player)) || s.cars.some(ahead)
          ? 0
          : Math.min(14, c.speed + dt * 7)
      c[axis] += c.sign * c.speed * dt
      if (Math.abs(c[axis]) > 497) c[axis] = -496 * c.sign
    }
  }
  function pedestrianGoal(a, target, index) {
    // Only six central pedestrians in this bounded pilot. Other actors and
    // unavailable/off-mesh routes keep exactly the existing local steering.
    if(!navigation||index>=6||!insideCityNavigation(a)||!insideCityNavigation(target)){
      if(a.navigation)a.navigation=null
      return target
    }
    if(a.navigation?.target!==target){
      if(navigationBudget<=0)return target
      navigationBudget--
      navStats.queries++
      let points=null
      try{
        points=navigation.path({x:a.x,y:surface.height(a.x,a.z),z:a.z},
          {x:target.x,y:surface.height(target.x,target.z),z:target.z})
      }catch{/* Optional guidance never replaces local motion. */}
      if(points){navStats.routes++;if(points.length>2)navStats.detours++}
      else navStats.fallbacks++
      a.navigation={target,points:points||[],index:0}
    }
    const route=a.navigation
    // The authored final goal remains authoritative. Passing a waypoint never
    // advances a patrol leg or teleports the actor.
    while(route.index<route.points.length&&dist(a,route.points[route.index])<0.08)route.index++
    return route.points[route.index]||target
  }
  function step(dt, world, input) {
    s.time += dt
    populate(world)
    const p = s.hero
    const occupied = (x, z, r) =>
      blocked(x, z, r) ||
      (!s.driving && Math.hypot(x - car.x, z - car.z) < 1.6) ||
      s.cars.some((c) => {
        const dx = x - c.x,
          dz = z - c.z
        const radius = r + 1.8
        if (dx * dx + dz * dz < radius * radius) return true
        // A vehicle already in the crossing must have space to clear it.
        // Only block motion into its lane, never a retreat.
        if (!s.driving) return false
        const along = (c.h ? dx : dz) * c.sign
        const across = Math.abs(c.h ? dz : dx)
        return (
          along > 0 &&
          along < clearance &&
          across < clearance &&
          across < Math.abs(c.h ? car.z - c.z : car.x - c.x)
        )
      })
    if (!character) createMotion()
    syncTraffic()
    if (s.driving) {
      const d = drive(car, input.forward, -input.side, input.brake, dt, {
        maxSpeed: input.fast ? 68 : 38,
      })
      if (slide(car, d.x, d.z, occupied)) car.speed = 0
    } else {
        const speed = (input.fast ? 8 : 4) / Math.max(1, Math.hypot(input.forward, input.side))
        const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw)
        const dx = speed * (input.forward * sin - input.side * cos)
        const dz = speed * (input.forward * cos + input.side * sin)
        const blend = 1 - Math.exp(-dt * (dx || dz ? 10 : 14))
        p.vx += (dx - p.vx) * blend
        p.vz += (dz - p.vz) * blend

        const x = p.x, z = p.z
        character.step(p, dt)
        if (p.moving > 0.01) p.travel = Math.atan2(p.x - x, p.z - z)
    }
    objective(dt)
    monitor.mark('controle e missão')
    traffic(dt)
    monitor.mark('trânsito')
    navigationBudget=2
    for (const [index,a] of s.people.entries()) {
      if (dist(a, car) < 7 && a.alert <= 0 && Math.abs(car.speed) > 1) {
        a.alert = 1.6
        a.next = (a.next + (a.reverse ? 1 : 3)) % 4
        a.reverse = !a.reverse
      }
      a.alert = Math.max(0, a.alert - dt)
      const goal=a.path[a.next], steering=pedestrianGoal(a,goal,index), distance=dist(a,steering)
      const range=dist(a,s.hero)
      const batch=range<32 || a.alert || a.grounded===false ? 1 : range<105 ? 3 : 10
      const plan=(a.plan??={remaining:0})
      if (plan.remaining<=0 || batch===1 || plan.goal!==steering || plan.remaining>batch*dt+0.001) {
        // Offset first sample per actor. Advance visual positions continuously
        // along the swept segment, including for off-screen pedestrians.
        const ticks=plan.goal?batch:1+index%batch
        const duration=Math.max(dt,Math.min(ticks*dt,0.18))
        const amount=Math.min(1,(a.alert?4:a.speed)*duration/Math.max(distance,1e-6))
        const dx=(steering.x-a.x)*amount, dz=(steering.z-a.z)*amount
        a.yaw=Math.atan2(dx,dz)
        Object.assign(plan,{x:a.x,z:a.z,y:a.y,vy:a.vy,support:a.support,r:a.r,grounded:a.grounded,goal:steering,remaining:duration})
        character.step(plan,duration,{dx,dz})
        a.moving=plan.moving
        if(a.moving>0.01) a.travel=Math.PI-plan.travel
      }
      const fraction=Math.min(1,dt/plan.remaining)
      a.x+=(plan.x-a.x)*fraction
      a.z+=(plan.z-a.z)*fraction
      a.y+=(plan.y-a.y)*fraction
      a.support=(a.support||0)+(plan.support-(a.support||0))*fraction
      a.grounded=plan.grounded
      a.vy=plan.vy
      plan.remaining=Math.max(0,plan.remaining-dt-1e-10)
      if (dist(a,goal)<0.035)
        a.next = (a.next + (a.reverse ? 3 : 1)) % 4
    }
    monitor.mark('pedestres')
  }
  function disposeMotion(){
    motionGeneration++
    navigation?.dispose()
    navigation=undefined
    character?.dispose()
    character=undefined
    for(const actor of s.people){actor.navigation=null;actor.plan=null}
    navStats.status='disabled'
  }
  return Object.assign(s, { step, interact, mission, prepareMotion, disposeMotion,
    navigationStats:()=>({...navStats}) })
}
