// Full native campaign ticks. Optical frames use a separately matched camera
// so different contact distances cannot masquerade as a performance gain.
import {sweepSolidContact} from '@travessia/engine/character-controller'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {prepareOutcrops} from '../games/divina-comedia/src/rock-study.js'
import {rockTypes} from '@travessia/engine/rock-formation'
import {rockSurfaceSteps} from '@travessia/engine/rock-surface'
import {surfaceBakeCache} from '@travessia/engine/pbr-surfaces'
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const [project,out]=process.argv.slice(2)
const history=JSON.parse(readFileSync(project))
const report={runs:[],bakes:[]}
for(const type of ['reference','shale','tuff']){
 const data={...fresh('Expedição'),seeds:{0:history.seed},rockStudy:{chapter:0,type,weather:'clear',history}}
 const game=new Game(data,()=>{},{prepareOutcrops})
 const p=game.p,o=game.inspection
 const measure=()=>({x:p.x,y:game.field.height(p.x,p.z)+p.y,z:p.z,range:Math.hypot(p.x-o.x,p.z-o.z)})
 const start=measure(),rows=[]
 try{
  const t=performance.now()
  await game.prepareMotion()
  const motionMs=performance.now()-t
  game.prepareForestVisit()
  game.mode='play'
  const identity=game.outcrops?.rocks.get(o)
  for(let i=0;i<90;i++){
   const then=performance.now()
   game.tick(1/60,{z:1,run:true})
   rows.push({tick:i+1,ms:performance.now()-then,...measure(),speed:p.moving})
   if(identity){
    assert.equal(game.motionSolid(o),identity.solid)
    assert.equal(game.projectileSolid(o).mesh.vertices,identity.formation.vertices)
   }
  }
  const last=rows.at(-1)
  assert.ok(last.range>0&&last.range<start.range-1)
  const trace=distance=>{
   const a=-1.09,r=1.23+distance/Math.hypot(1,.32)
   const to={x:o.x,y:o.y+.55*o.h,z:o.z}
   const from={x:o.x+Math.cos(a)*r,y:to.y+.32*r,z:o.z+Math.sin(a)*r}
   return sweepSolidContact(from,to,[o],0,q=>game.projectileSolid(q)).fraction*r*Math.hypot(1,.32)
  }
  report.runs.push({type,start,motionMs,rows,centerRay:[.35,1,1.85,6].map(trace)})
  console.log(type,start.range,last.range,Math.max(...rows.map(r=>r.speed)))
 }finally{game.disposeMotion();game.disposeForestVisit()}
}
for(const type of Object.keys(rockTypes)){
 const bakeCache=surfaceBakeCache({budgetBytes:8*1024*1024})
 for(let i=0;i<4;i++){
  const t=performance.now()
  const it=rockSurfaceSteps({types:[type],bakeCache,quality:2})
  let r;do r=it.next();while(!r.done)
  report.bakes.push({type,i,ms:performance.now()-t,...bakeCache.stats,palette:r.value.stats})
  r.value.dispose()
 }
 bakeCache.dispose()
}
writeFileSync(out,JSON.stringify(report,null,2))
