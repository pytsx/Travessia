import test from 'node:test'
import assert from 'node:assert/strict'
import {layout} from '../src/mundo.js'
import {campaignBridgeLayout,bridgeTerrainMesh,FIRST_LINK,CAMPAIGN_LINKS} from '../src/campaign-bridge-layout.js'
import {prepareCharacters,characterWorld} from '../../../engine/src/character-controller.js'

test('real seeded mouths retain actual landmarks/terrain and native capsule traverses both directions',async()=>{
  await prepareCharacters()
  for(const [link,seed] of [...CAMPAIGN_LINKS.map(link=>[link,234890+link.from]),[FIRST_LINK,887293]])for(const tiled of [false,true]){
    const a=layout(link.from,seed), b=layout(link.to,seed+1)
    const l=campaignBridgeLayout(a.field,b.field,link)
    for(const [map,field] of [[a,l.source],[b,l.destination]])
      for(const p of [...map.items,map.star,...map.spawns.map(([kind,x,z])=>({x,z}))])
        assert.equal(field.height(p.x,p.z),map.field.height(p.x,p.z))
    const world=characterWorld({height:l.height},{streamedTerrain:true,extent:320,bounds:{x:56,z:320},height:1.8,splitSupport:true})
    for(const [id,field,offset] of [['source',l.source,0],['arrival',l.destination,l.shift]]){
      const rows=tiled?12:288
      for(let first=0;first<288;first+=rows){const mesh=bridgeTerrainMesh(field,offset,288,first,first+rows);world.addTerrain(id+'-'+first,mesh.vertices,mesh.indices)}
    }
    const span=l.route.section(0,l.route.count);world.addTerrain('span',span.vertices,span.indices)
    const p={x:0,z:-43,y:0,r:.38,vx:0,vz:0,vy:0,grounded:true,support:0}
    const path=[{x:0,z:-43},...l.route.stations.filter((_,i)=>i%3===0||i===l.route.count).map(s=>s.point),{x:0,z:l.shift+link.arrival}]
    let maxStep=0, ticks=0
    const walk=points=>{
      for(const goal of points){
        let n=0
        while(Math.hypot(goal.x-p.x,goal.z-p.z)>.12&&n++<800){
          const x=p.x,z=p.z,d=Math.hypot(goal.x-x,goal.z-z)
          world.step(p,1/60,{dx:(goal.x-x)/d*4.2/60,dz:(goal.z-z)/d*4.2/60})
          maxStep=Math.max(maxStep,Math.hypot(p.x-x,p.z-z));ticks++
          assert.ok(p.y>-.22&&p.y<.25,`native support ${p.x},${p.z},${p.y}`)
        }
        assert.ok(n<800,`stuck at ${p.x},${p.z}, moving toward ${goal.x},${goal.z}`)
      }
    }
    try{walk(path);assert.ok(Math.abs(p.z-(l.shift+43))<.13);walk([...path].reverse());assert.ok(Math.abs(p.z+43)<.13);assert.ok(maxStep<.12);console.log({link:link.id,seed,tiled,ticks,maxStep})}
    finally{world.dispose()}
  }
})
