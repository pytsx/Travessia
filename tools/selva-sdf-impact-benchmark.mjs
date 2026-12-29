// CPU transaction only, including Rapier registration, mesh replacement and
// invalidation. Compare the same lattice contact in fresh, identical windows.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import * as T from '@travessia/engine/three'
import {createVoxelScene} from '@travessia/engine/voxel-world'
import {prepareCharacters,characterWorld} from '@travessia/engine/character-controller'
import {bakeSelvaVoxelProof} from '../games/divina-comedia/src/selva-voxel-source.js'
import {selvaVoxelEditAdmission} from '../games/divina-comedia/src/selva-voxel-native.js'
import {previewField} from '../games/divina-comedia/src/voxel-preview.js'

await prepareCharacters()
const proof=bakeSelvaVoxelProof({fine:true,natural:true,streamed:true})
const {recipe}=proof,center=[24,7,31],count=Number(process.argv[2]??50)
assert.ok(Number.isSafeInteger(count)&&count>=1&&count<=500)
const position={x:0,y:3.45,z:0}
const results={brush:[],impact:[],lease:[],restore:[]},stats={}
const hash=voxel=>{
  const {positions,indices}=voxel.navigationInput()
  return createHash('sha256').update(positions).update(indices).digest('hex')
}
const summary=voxel=>{
  const {chunks,render,triangles,geometryBytes,remeshes,residency,farVisual}=voxel.stats
  assert.equal(residency.backlog,0)
  return {chunks,render,triangles,geometryBytes,remeshes,backlog:residency.backlog,
    workerInFlight:farVisual.workerInFlight,workerStatus:farVisual.workerStatus,
    activeLeases:voxel.activeLeases,snapshotBytes:Buffer.byteLength(JSON.stringify(voxel.snapshot()))}
}
let reference=null
async function run(kind,record){
  const physics=characterWorld(previewField(recipe),{extent:12,streamedTerrain:true,terrainOcclusion:true})
  const voxel=createVoxelScene({recipe,scene:new T.Scene(),physics,farVisual:true,
    admitEdit:selvaVoxelEditAdmission({proof,game:{p:{...position,r:.36}},props:()=>proof.objects})})
  try{
    const keys=voxel.keysForBounds({min:[-3,1,-3],max:[3,6,7]})
    for(let i=0;i<10;i++){
      voxel.updateResidency(position,keys)
      await new Promise(setImmediate)
      if(!voxel.stats.residency.backlog)break
    }
    assert.equal(voxel.stats.chunks,12)
    const before=summary(voxel),original=hash(voxel)
    const stimulus={version:1,sourceId:'fixture',eventId:'contact',tick:1,positionM:voxel.position(...center),
      direction:[0,-1,0],shape:'sphere',radiusM:.5,durationTicks:kind==='lease'?1:0,mode:'impact',energyJ:100000}
    const start=performance.now()
    const result=kind==='brush'?voxel.edit({revision:0,mode:'dig',center,radius:1,material:1,workBudget:100000}):
      voxel.impact({revision:0,stimulus})
    const elapsed=performance.now()-start
    assert.equal(result.status,'committed',JSON.stringify(result))
    assert.equal(physics.terrainCount,voxel.stats.render)
    const opened=hash(voxel)
    reference??=opened
    assert.equal(opened,reference)
    stats[kind]={before,after:summary(voxel),dirty:result.dirty,changed:result.changed}
    if(record)results[kind].push(elapsed)
    if(kind==='lease'){
      const t=performance.now(),[end]=voxel.advance(2),duration=performance.now()-t
      assert.equal(end.status,'committed')
      assert.equal(hash(voxel),original)
      stats.restore=summary(voxel)
      if(record)results.restore.push(duration)
    }
  }finally{voxel.dispose();physics.dispose()}
}
for(let i=-2;i<count;i++){
  const order=['brush','impact','lease']
  for(let j=0;j<3;j++)await run(order[(j+i+3)%3],i>=0)
}
const timing=Object.fromEntries(Object.entries(results).map(([name,a])=>{
  a.sort((x,y)=>x-y)
  const p=n=>Number(a[Math.ceil(n*a.length/100)-1].toFixed(3))
  return [name,{p50:p(50),p95:p(95),p99:p(99)}]
}))
console.log(JSON.stringify({node:process.version,platform:process.platform,seed:recipe.seed,center,count,
  warmup:2,unit:'ms',reference,timing,stats,raw:results},null,2))
