import test from 'node:test'
import assert from 'node:assert/strict'
import {farm} from '../src/farming.js'
import {generate} from '../src/world.js'
import {riverWetAt} from '../src/land.js'
import {createMiniMapRaster,createMapWaterAuthority,terrainMapTile,paintValleyMap} from '../src/local-map.js'
const point={x:6,z:3},cell=[8,4,4],tile=(r,p=point)=>{const i=(p.z-r.oz)*r.columns+p.x-r.ox;return [r.tiles[i],r.nativeTiles?.[i]]}
for(const options of [{},{climatologyKey:'regional-v1'},{genesis:true}])test('native river map reflects terrain edit, rollback, re-entry and save; option '+JSON.stringify(options),async()=>{
 const game=await farm(generate(4172,options)),w=game.world
 let reopened
 try{
  await game.settle();let calls=0
  const authority=createMapWaterAuthority({land:w.land,active:w.active,surface(x,z){calls++;return w.surface(x,z)}}),raster=createMiniMapRaster()
  const at=()=>raster(w.land,w.player.x,w.player.z,authority),before=at(),initialCalls=calls
  assert.deepEqual(tile(before),[0,1]);assert.equal(at(),before);assert.equal(calls,initialCalls);assert(initialCalls>0&&initialCalls<300)
  const dry=w.surface(point.x,point.z).y;assert(dry>3.20)
  const saved=w.snapshot()
  const edit=()=>w.edit({center:cell,mode:'dig',revision:w.pages.revision,workBudget:1e6})
  assert.throws(()=>w.atomic(()=>{edit();assert.deepEqual(tile(at()),[3,1]);throw Error('disk failure')}),/disk failure/)
  assert.deepEqual(w.snapshot(),saved);assert.deepEqual(tile(at()),[0,1])
  const restoreQueries=calls,matter=edit(),wet=w.surface(point.x,point.z).y,changed=at()
  assert(wet<2.88&&riverWetAt(w.land,point.x,point.z,wet));assert.equal(matter.volumeM3,.421875);assert.deepEqual(tile(changed),[3,1])
  assert.equal(terrainMapTile(w.land,point.x,point.z),0,'procedural forecast remains distinct')
  const delta=calls-restoreQueries;assert(delta>0&&delta<initialCalls)
  assert.equal(at(),changed)
  const chart={};const ctx={fillRect(x,y,w,h){chart[x+','+y]=this.fillStyle},beginPath(){},arc(){},fill(){},stroke(){}}
  const player={x:3,z:3},sky={source:{sampleAt:()=>({rain:0})}},paint=()=>paintValleyMap(ctx,{land:w.land,player,sky,markers:[],authority})
  paint();assert.equal(chart['264,160'],'#368d99');const detailCalls=calls;paint();assert.equal(calls,detailCalls,'stationary chart does not recast waves')
  const updated=w.snapshot()
  reopened=await farm(JSON.parse(JSON.stringify(updated)));await reopened.settle()
  const n=reopened.world,other=createMapWaterAuthority(n);assert.equal(terrainMapTile(n.land,point.x,point.z,other),3);assert.deepEqual(n.snapshot(),updated)
  await w.settle({x:-90,z:80});const distant=at();assert.deepEqual(tile(distant),[0,0],'forecast outside native residency, not live water')
  await game.settle();assert.deepEqual(tile(at()),[3,1])
  console.log({version:w.data.version,dry,wet,initialCalls,delta,detailCalls,revision:w.pages.revision,matter:matter.massKg})
 }finally{reopened?.world.dispose();w.dispose()}
})
