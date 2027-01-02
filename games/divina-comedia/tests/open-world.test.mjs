import test from 'node:test'
import assert from 'node:assert/strict'
import {Game} from '../src/jogo.js'
import {fresh,key} from '../src/memoria.js'
import {edge,span,spawn,origin,arena,altar,north,east,prepareNextSector} from '../src/open-field.js'
import {createCampaignForestVisit} from '../src/campaign-forest-visit.js'
import {limit} from '../src/relevo.js'
import {castGift} from '../src/dons.js'
import {layout,exit} from '../src/mundo.js'

const data=()=>({...fresh('Dante',false,true),seeds:Array(8).fill(234890)})
function start(t,profile=data(),send){
  const g=new Game(profile,send)
  t.after(()=>g.disposeMotion())
  return g
}
function step(g,n=1,input){
  for(let j=0;j<n;j++)g.tick(1/60,input)
}
function visit(g,{x,z}){
  Object.assign(g.p,{x,z,y:0,support:0,vx:0,vy:0,vz:0,yaw:0})
  step(g,2)
}
function defeat(g){
  for(let n=0;n<9&&g.boss;n++)g.damage(g.boss,9999,'espada')
  assert.ok(g.open.completed)
}
function practice(g,id){
  const receipt=g.book.castTracked(id,g.time,100,()=>true)
  assert.ok(receipt)
  g.learn(receipt.token)
  assert.equal(g.learn(receipt.token),false)
  g.time+=10
}

test('a real Selva shrub underfoot uses a valid local reaction ID and advances the next frames',t=>{
  const g=start(t),tile=g.field.tiles.get('0,66')
  const forest=createCampaignForestVisit({i:g.i,seed:g.seed,field:{...g.field,cover:tile},
    scenery:tile.props,obstacles:tile.props,climate:g.climate})
  t.after(()=>forest.dispose())
  const bush=tile.bushes.find(b=>!g.obstacles.some(o=>Math.hypot(b.x-o.x,b.z-o.z)<o.r+.8))
  assert.match(bush.id,/,/)
  g.vegetationResponse=forest.reaction
  visit(g,bush)
  step(g,8)
  assert.equal(forest.reaction.stats.tick,10)
  assert.ok(forest.reaction.stats.contactCount>0)
  assert.ok(forest.reaction.inspectPressure().some(c=>c.profile==='bush'&&/^b:\d+$/.test(c.id)))
})

test('the approaching strip is reusable, bounded and invisible to physics before crossing',t=>{
  const g=start(t)
  step(g,2)
  for(let i=0;i<100&&!g.field.next;i++)prepareNextSector(g)
  const staged=g.field.next.tile
  assert.ok(!g.field.tiles.has(staged.id))
  assert.equal(g.field.queued.size,3)
  visit(g,{x:0,z:5230})
  assert.equal(g.field.tiles.get(staged.id),staged)
  prepareNextSector(g)
  assert.equal(g.field.tiles.size,9)
  assert.ok(g.character.terrainCount<=4)
})

test('four walking seams preserve the dimension, motion and bounded terrain residency',t=>{
  const g=start(t)
  assert.equal(edge,limit*100)
  for(const [x,z,dx,dz] of [[edge-.06,640,1,0],[.06-edge,640,-1,0],[640,origin+edge-.06,0,1],[640,origin+.06-edge,0,-1]]){
    visit(g,{x,z})
    const before=g.field.height(x,z)
    step(g,12,{x:dx,z:-dz})
    assert.equal(g.i,0)
    assert.ok(Math.abs(g.p.x-x+dx*span)<1&&Math.abs(g.p.z-z+dz*span)<1)
    assert.ok(g.p.grounded&&Math.abs(before-g.field.height(g.p.x,g.p.z))<.5)
    assert.equal(g.field.tiles.size,9)
    assert.ok(g.character.terrainCount<=4)
  }
  assert.equal(g.boss,undefined)
})

test('the authored valley is at the northern gate, with continuous banks, heights and native trees elsewhere',t=>{
  const g=start(t),f=g.field,map=layout(0,g.seed)
  assert.ok(Math.hypot(g.p.x-exit.x,g.p.z-exit.z)>5000)
  assert.ok(north.z<exit.z&&exit.z-north.z<15)
  assert.ok(g.open.nodes.every(o=>['tree','rock','bush'].includes(o.kind)))
  assert.ok(g.open.nodes.some(o=>o.kind==='tree'&&o.h>12))
  visit(g,{x:0,z:12})
  assert.deepEqual(g.items.map(o=>[o.x,o.z]),map.items.map(o=>[o.x,o.z]))
  for(const o of map.scenery.filter(o=>o.kind==='tree')){
    assert.ok(g.obstacles.some(p=>p.x===o.x&&p.z===o.z&&p.r===o.r&&p.h===o.h&&p.spin===o.spin))
  }
  for(let x=-44;x<=44;x+=2)for(let z=-44;z<=44;z+=2)
    assert.ok(Math.abs(f.bed(x,z)-map.field.bed(x,z))<1e-5)
  for(const x of [40,48,56,64,edge])for(let z=-50;z<50;z+=2){
    assert.ok(Math.abs(f.bed(x-.001,z)-f.bed(x+.001,z))<.03)
    assert.equal(f.sample(x,z),f.sample(x-span,z+span))
  }
})

test('a sword blow damages the aimed trunk once per swing and leaves nearby plants alone',t=>{
  const g=start(t),w=g.open
  const tree=w.nodes.find(o=>o.kind==='tree'&&Math.hypot(o.x,o.z-spawn.z)<25)
  visit(g,{x:tree.x,z:tree.z+1.4})
  step(g,45,{z:1})
  const clearance=Math.hypot(g.p.x-tree.x,g.p.z-tree.z)-tree.r
  assert.ok(clearance>.59&&clearance<.66,`Player stopped ${clearance} m from the trunk`)
  assert.ok(w.reachable(tree))
  const y=g.field.height(tree.x,tree.z)+1
  const from={x:tree.x,y,z:g.p.z},to={x:tree.x,y,z:tree.z+tree.r+.04}
  assert.equal(g.character.clearSegment(from,to),true)
  assert.equal(g.character.toolOcclusion(from,to,.01),null)
  assert.ok(g.character.toolOcclusion(from,{x:tree.x,y,z:tree.z},.01))
  for(let i=1;i<=3;i++){
    g.action('primary');step(g,39)
    assert.equal(w.state.wood,i===3?2:0)
    assert.equal(g.obstacles.includes(tree),i!==3)
  }
  assert.ok(w.falling.has(tree))
  step(g,8,{z:1})
  assert.ok(Math.hypot(g.p.x-tree.x,g.p.z-tree.z)-tree.r<.55)
  step(g,80)
  assert.equal(w.falling.size,0)
  assert.equal(w.state.herb,0)
  assert.equal(w.state.ore[0],0)
})

test('mine the physical rock and pick the actual authored shrub only once',t=>{
  const g=start(t),w=g.open
  for(const kind of ['rock','bush']){
    const o=w.nodes.find(n=>n.kind===kind&&Math.hypot(n.x,n.z-spawn.z)<26)
    visit(g,{x:o.x,z:o.z+(o.r??.38)+.58})
    assert.equal(g.interact()?.o,o)
    if(kind==='rock'){
      assert.ok(g.obstacles.includes(o))
      g.action('use')
      assert.equal(w.state.ore[0],0)
    }else assert.ok([...g.field.tiles.values()].some(t=>t.bushes.includes(o)))
    g.action('use')
    assert.ok(!g.obstacles.includes(o))
    assert.equal(w.available(o),false)
    assert.equal(w.harvest(o),false)
  }
  assert.equal(w.state.ore[0],1)
  assert.equal(w.state.herb,1)
})

test('existing saves keep their depleted objects and partial work across travel and time',t=>{
  const g=start(t),w=g.open
  const rock=w.nodes.find(n=>n.kind==='rock'&&Math.hypot(n.x,n.z-spawn.z)<26)
  visit(g,{x:rock.x,z:rock.z+rock.r+.58})
  g.action('use')
  const copy=start(t,JSON.parse(JSON.stringify(g.data)))
  step(copy,2)
  assert.equal(copy.open.level.damage[rock.id],1)
  copy.action('use')
  assert.equal(copy.open.state.ore[0],1)
  copy.open.level.picked[rock.id]=180
  copy.open.state.time+=100000
  copy.save()
  const restored=start(t,JSON.parse(JSON.stringify(copy.data)))
  step(restored,2)
  assert.equal(restored.open.level.picked[rock.id],true)
  assert.ok(!restored.obstacles.some(o=>o.id===rock.id))
})

test('a planted tree grows in simulation time while unloaded and stays cut after harvesting',t=>{
  const g=start(t),w=g.open
  step(g,2)
  assert.equal(w.plant(),false)
  w.state.saplings=2
  assert.ok(w.plant())
  assert.equal(w.plant(),false)
  assert.equal(w.state.saplings,1)
  const young=w.growing[0],height=young.h
  assert.match(g.interact().text,/Muda/)
  for(let i=0;i<3;i++)g.action('use')
  assert.equal(w.state.wood,0)
  visit(g,{x:400,z:spawn.z})
  assert.equal(w.growing.length,0)
  w.state.time+=g.field.spec.daySeconds/2
  visit(g,spawn)
  const older=w.growing[0]
  assert.ok(older.h>height&&older.h<older.mature.h)
  assert.match(w.plantStatus(older.plant),/50%/)
  g.save()
  const copy=start(t,JSON.parse(JSON.stringify(g.data)))
  step(copy,2)
  assert.equal(copy.open.growing[0].id,young.id)
  copy.open.state.time+=copy.field.spec.daySeconds
  step(copy)
  assert.equal(copy.open.growing.length,0)
  const adult=copy.interact().o
  assert.equal(adult.h,adult.mature.h)
  assert.equal(adult.r,adult.mature.r)
  for(let i=0;i<3;i++)copy.action('use')
  assert.equal(copy.open.state.wood,2)
  assert.equal(copy.open.state.saplings,2)
  assert.equal(copy.open.level.plants.length,0)
  const after=start(t,JSON.parse(JSON.stringify(copy.data)))
  assert.ok(!after.obstacles.some(o=>o.id===young.id))
})

test('gather through E, keep permanent cuts, build, recover at night and exit by the doorway',t=>{
  const g=start(t),w=g.open
  const wood=w.nodeRange.filter(o=>o.material==='wood'&&Math.hypot(o.x,o.z-spawn.z)<29).slice(0,3)
  for(const o of wood){
    visit(g,{x:o.x,z:o.z+o.r+.5})
    assert.ok(g.obstacles.includes(o))
    assert.equal(g.interact()?.o.id,o.id)
    for(let i=0;i<3;i++)g.action('use')
    assert.ok(!g.obstacles.includes(o))
    assert.equal(w.available(o),false)
  }
  assert.equal(w.state.wood,6)
  assert.equal(w.state.saplings,3)
  visit(g,spawn)
  const proposal=w.homestead.preview({kind:'room',from:{x:1,z:5241}})
  assert.equal(w.homestead.commit(proposal),true)
  assert.equal(w.homestead.commit(proposal),false)
  assert.equal(w.state.wood,0)
  visit(g,{x:1.25,z:5244})
  step(g,40,{z:1})
  assert.ok(g.p.support>.08&&w.sheltered)
  g.save()
  const copy=start(t,JSON.parse(JSON.stringify(g.data)))
  step(copy)
  assert.equal(copy.open.available(wood[0]),false)
  assert.ok(!copy.obstacles.some(o=>o.id===wood[0].id))
  assert.ok(copy.open.sheltered)
  copy.p.hp=40
  copy.hurt({x:3,z:spawn.z+1},50,true)
  assert.equal(copy.p.hp,40)
  copy.open.state.time=950;step(copy)
  assert.ok(copy.open.night&&copy.open.rest())
  assert.equal(copy.p.hp,copy.p.max)
  assert.equal(copy.open.night,false)
  assert.ok(!copy.open.available(wood[0]))
  assert.ok(!copy.obstacles.some(o=>o.id===wood[0].id))
  step(copy,100,{z:1})
  assert.ok(copy.open.sheltered&&copy.p.z>5240)
  step(copy,110,{z:-1})
  assert.ok(!copy.open.sheltered&&copy.p.z>spawn.z+3)
  copy.hurt({x:3,z:spawn.z+1},9999,true)
  const reborn=start(t,JSON.parse(JSON.stringify(copy.data)))
  assert.ok(reborn.open.sheltered&&reborn.p.hp===reborn.p.max)
})

test('construction previews, costs, openings, finishes and history use one persistent plan',t=>{
  const g=start(t),w=g.open,h=w.homestead
  step(g,2)
  const from={x:1,z:5241}
  const room={kind:'room',from}
  assert.ok(h.preview(room).reason.includes('Faltam'))
  w.state.wood=6
  assert.ok(h.preview({kind:'floor',from:spawn}).reason)
  assert.ok(h.preview({kind:'wall',from}).reason)
  const edit=cmd=>{const proposal=h.preview(cmd);assert.equal(proposal.reason,undefined);assert.ok(h.commit(proposal))}
  edit(room)
  assert.equal(h.camps.length,1)
  edit({kind:'wall',from:{x:1,z:5242.4}})
  assert.equal(h.camps.length,0)
  edit({kind:'undo'})
  assert.equal(h.camps.length,1)
  const key=h.pieces.find(p=>p.kind==='roof').key
  edit({kind:'erase',from,key,level:0})
  assert.equal(w.state.wood,1)
  assert.equal(h.camps.length,0)
  edit({kind:'undo'});edit({kind:'redo'});edit({kind:'undo'})
  assert.equal(w.state.wood,0)
  edit({kind:'finish',from,key,level:0,recipe:{version:1,preset:'stone'},slot:'tile'})
  const copy=start(t,JSON.parse(JSON.stringify(g.data)))
  assert.equal(copy.open.homestead.pieces.find(p=>p.key===key).finishRecipes.tile.preset,'stone')
  assert.equal(copy.open.homestead.camps.length,1)
  assert.equal(copy.open.state.wood,0)
})

test('a paid effect improves efficiency, only a qualified resident unlocks the charged form and vignette',t=>{
  const events=[],g=start(t,data(),type=>events.push(type)),w=g.open
  const alba=w.homes.find(h=>h.school.name==='Alba')
  const other=w.homes.find(h=>h.school.name==='Íris')
  assert.equal(g.book.rank('heal'),0)
  g.equip('fire')
  castGift(g,'fire',true)
  assert.equal(g.shots.length,0)
  const cost=g.book.current('fire').cost
  for(let i=0;i<10;i++)practice(g,'fire')
  assert.equal(g.book.rank('fire'),1)
  assert.equal(g.book.sublevel('fire'),3)
  assert.equal(g.book.current('fire').cost,cost-2)
  assert.equal(events.includes('abilityRankChanged'),false)
  w.state.ore[0]=3
  visit(g,other)
  assert.equal(w.learn(w.witches[0],'fire'),false)
  assert.equal(w.state.ore[0],3)
  visit(g,alba)
  const witch=w.witches[0]
  assert.equal(w.learn(witch,'fire'),true)
  assert.equal(w.learn(witch,'fire'),false)
  assert.equal(g.book.sublevel('fire'),1)
  assert.equal(g.book.rank('fire'),2)
  assert.equal(g.p.equippedRank,2)
  assert.equal(w.state.ore[0],1)
  assert.deepEqual(events.filter(x=>x==='abilityRankChanged'),['abilityRankChanged'])
  castGift(g,'fire',true)
  assert.equal(g.shots.at(-1)?.heavy,true)
  assert.equal(w.learn(witch,'heal'),false)
  w.state.ore[1]=1
  assert.equal(w.learn(witch,'heal'),true)
  assert.equal(g.book.rank('heal'),1)
  const resumed=start(t,JSON.parse(JSON.stringify(g.data)))
  assert.equal(resumed.book.rank('fire'),2)
  assert.equal(resumed.book.rank('heal'),1)
  assert.equal(resumed.rankReleases.size,0)
})

test('forest residents gather, return home, defend it and leave simulation beyond range',t=>{
  const g=start(t),w=g.open,h=w.homes.find(h=>h.school.name==='Alba')
  assert.equal(w.witches.length,0)
  visit(g,{x:h.x,z:h.z+13})
  step(g,760)
  const witch=w.witches[0]
  assert.ok(witch.balm)
  assert.ok(Math.hypot(witch.x-h.x,witch.z-h.z)<1.5)
  const enemy=g.enemy('loba',h.x,h.z+5,117)
  g.mobs.push(enemy);step(g)
  assert.ok(g.shots.some(s=>s.from===witch))
  visit(g,spawn)
  assert.equal(w.witches.length,0)
  assert.equal(w.learn(witch,'fire'),false)
})

test('guardian and local seal gate all seven spans, return is free and the Empyrean stays playable',t=>{
  const g=start(t)
  assert.equal(g.advance(),false)
  for(let i=0;i<8;i++){
    assert.equal(g.i,i)
    assert.equal(g.boss,undefined)
    assert.equal(g.book.rank('ice'),0)
    assert.equal(g.open.forge(),false)
    visit(g,arena)
    if([1,3,6].includes(i)){
      assert.equal(g.boss,undefined)
      visit(g,altar)
      assert.equal(g.interact().o.kind,'altar')
      g.action('use')
    }
    assert.equal(g.boss.kind,g.region.boss)
    if(i<7){
      visit(g,north)
      g.action('use')
      assert.equal(g.i,i)
      assert.ok(g.boss)
    }
    defeat(g)
    assert.equal(g.level.taken.length,0)
    if(i===7)break
    g.action('use');assert.equal(g.i,i)
    g.open.state.ore[i]=4
    assert.equal(g.open.forge(),true)
    assert.equal(g.open.forge(),false)
    g.action('use')
  }
  assert.equal(g.advance(),false)
  assert.equal(g.data.done,false)
  assert.equal(g.mode,'play')
  assert.equal(g.open.passes.length,1)
  for(let i=7;i>0;i--){
    visit(g,east)
    g.action('use')
    assert.equal(g.i,i-1)
    assert.ok(g.open.completed&&g.open.sealed)
    assert.equal(g.boss,undefined)
  }
  assert.equal(g.p.max,142)
  assert.equal(g.open.passes.length,1)
})

test('the story can end in any order while waves and play continue, with an independent save',t=>{
  const g=start(t)
  assert.equal(new Set([key('Dante',false),key('Dante',true),key('Dante',false,true)]).size,3)
  for(const i of [7,6,5,4,3,2,1,0]){
    g.load(i)
    for(const o of g.items)o.taken=true
    g.level.heard=true
    g.level.dead.push(g.mission.bossId)
    g.progress()
  }
  assert.ok(g.data.journey.epilogue)
  assert.equal(g.mode,'play')
  assert.equal(g.data.done,false)
  const day=g.open.pressure.cap
  g.open.state.time=950
  step(g,2)
  assert.ok(g.open.night&&g.open.pressure.cap>day)
  g.waves.tick(g,20)
  assert.ok(g.alive.length>0)
})
