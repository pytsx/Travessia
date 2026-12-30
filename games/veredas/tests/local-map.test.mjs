import test from 'node:test'
import assert from 'node:assert/strict'
import {landscape,riverWetAt,water} from '../src/land.js'
import {terrainMapTile,createMiniMapRaster,paintValleyMap} from '../src/local-map.js'

test('compact map samples exact terrain and river authority and reuses only overlapping resident tiles',()=>{
 const land=landscape(4172,'regional-v1'),cache=createMiniMapRaster()
 let r=cache(land,3,3);assert.equal(r.samples,2400)
 const verify=r=>{let wet=0,dry=0
  for(let j=0;j<r.rows;j++)for(let i=0;i<r.columns;i++){const x=r.ox+i,z=r.oz+j,y=land.heightAt(x,z),expected=riverWetAt(land,x,z,y)?3:land.materialAt(x,z)
   assert.equal(r.tiles[j*r.columns+i],expected)
   if(expected===3)wet++;else if(y<water)dry++
  }
  assert(wet>0||r.ox>20||r.ox< -70)
  return {wet,dry}
 }
 const first=verify(r);assert(first.wet>0&&first.dry>0)
 assert.equal(cache(land,3.2,3.2),r)
 r=cache(land,4,3);assert.equal(r.samples,40);verify(r)
 r=cache(land,4,4);assert.equal(r.samples,60);verify(r)
 r=cache(land,3,3);assert.equal(r.samples,99);verify(r)
 r=cache(land,-100,-100);assert.equal(r.samples,2400);verify(r)
 const changed=landscape(4173,'regional-v1');assert.equal(cache(changed,-100,-100).samples,2400)
 console.log({first,fullSamples:2400,xStep:40,zStep:60,diagonal:99})
})
test('existing detailed chart keeps its exact .5m sample origin and palette',()=>{
 const land=landscape(4172,'regional-v1'),player={x:3.125,z:2.725},tiles=[]
 const ctx={fillRect(x,y,w,h){tiles.push({x,y,w,h,color:this.fillStyle})},beginPath(){},arc(){},fill(){},stroke(){}}
 paintValleyMap(ctx,{land,player,sky:{source:{sampleAt:()=>({rain:0})}},markers:[]})
 assert.equal(tiles.length,9600)
 const palette=['#e4c693','#95ad69','#737965','#368d99']
 for(let i=0;i<120;i++)for(let j=0;j<80;j++)assert.deepEqual(tiles[i*80+j],{x:i*4,y:j*4,w:4,h:4,color:palette[terrainMapTile(land,player.x+(i-60)*.5,player.z+(j-40)*.5)]})
})

