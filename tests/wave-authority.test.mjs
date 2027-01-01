import test from 'node:test'
import assert from 'node:assert/strict'
import {waves,validateWorld,generateWorld,terrainGrid,shallowBasin,buoyancy} from '@travessia/engine'
import {gameSpec as divina} from '../games/divina-comedia/game.js'
import {gameSpec as titanic} from '../games/titanic/game.js'
import {riverWaves} from '../games/veredas/src/land.js'
const specFor=components=>({seed:42,size:[32,32],resolution:64,generator:'terrain',biome:'test',weather:'clear',hour:12,water:{components,sharpness:0,level:0,current:[.1,0]}})
test('wave authority rejects nonfinite packed float32 and sparse recipes before native geometry mutation',()=>{
 for(const components of [[[1e39,0,1,.01]],[[1,0,-1e39,.01]],[[1,0,1,1e39]],Array(1),[[1,,1,.01]],[[1,0,1,undefined]],[null]]){
  assert.throws(()=>waves(components),/Invalid wave/)
  const spec=specFor(components)
  assert.throws(()=>validateWorld(spec),/Invalid wave/)
  let preparations=0
  assert.throws(()=>generateWorld(spec,{prepareField:function*(){preparations++}}),/Invalid wave/)
  assert.equal(preparations,0)
  const terrain=terrainGrid(16,64,()=>0),before=terrain.heights.slice()
  assert.throws(()=>shallowBasin(terrain,{x:0,z:0,width:8,depth:.32,current:[.4,0],components}),/Invalid wave/)
  assert.deepEqual(terrain.heights,before)
 }
})
test('official spectra, wave heights, body poses and wading retain exact Float32 arithmetic',()=>{
 const fixtures=[divina.world.water,titanic.world.water,{components:[[5,3,2,.018],[0,7,-1.45,.023]],sharpness:0},{components:[new Float64Array([.38,.21,1.8,.015]),[.54,-.3,1.34,.009]],sharpness:.12},{components:[],sharpness:0}]
 for(const {components,sharpness} of fixtures){
  const a=waves(components,sharpness),old=new Float32Array(16)
  components.forEach((row,i)=>old.set(row,i*4));assert.deepEqual(a.coefficients(),old)
  const legacy=(x,z,time,swell=1)=>{let h=0;for(let i=0;i<old.length;i+=4){const s=Math.sin(x*old[i]+z*old[i+1]-time*old[i+2]);h+=old[i+3]*(s+sharpness*(s*s-.5))}return h*swell}
  const pose={x:2.125,z:-3.5,yaw:1.2},length=4,width=2,s=Math.sin(pose.yaw),c=Math.cos(pose.yaw)
  for(let i=0;i<=120;i++){
   const time=i/60,sw=1+i/400
   assert.equal(a.at(pose.x,pose.z,time,sw),legacy(pose.x,pose.z,time,sw))
   const bow=legacy(pose.x+s*length/2,pose.z-c*length/2,time,sw),stern=legacy(pose.x-s*length/2,pose.z+c*length/2,time,sw),right=legacy(pose.x+c*width/2,pose.z+s*width/2,time,sw),left=legacy(pose.x-c*width/2,pose.z-s*width/2,time,sw)
   assert.deepEqual(a.float(pose,time,length,width,sw),{height:(bow+stern+left+right)*.25,pitch:Math.atan2(bow-stern,length),roll:Math.atan2(right-left,width)})
  }
  const external=a.coefficients();external.fill(NaN);assert.deepEqual(a.coefficients(),old)
 }
 assert.deepEqual(waves(fixtures[2].components).coefficients(),riverWaves.coefficients())
 const field=terrainGrid(16,64,()=>0),basin=shallowBasin(field,{x:0,z:0,width:8,depth:.32,current:[.4,-.1],components:fixtures[3].components,sharpness:.12}),body={x:1,z:0,y:0,grounded:true}
 for(let i=0;i<=120;i++){
  const t=i/60,d=basin.submerged(body,t),f=Math.min(1,Math.max(0,d/.62))
  assert.ok(Number.isFinite(d)&&d>0)
  assert.deepEqual(basin.drift(body,t,1/60),{dx:.4*(1/60)*f*f,dz:-.1*(1/60)*f*f})
 }
 const p={height:0,pitch:0,roll:0},sea=waves(titanic.world.water.components,titanic.world.water.sharpness)
 for(let i=0;i<120;i++)buoyancy(p,sea,{x:2,z:1,yaw:.4},i/60,1/60,4,2)
 assert.ok(Object.values(p).every(Number.isFinite))
})
