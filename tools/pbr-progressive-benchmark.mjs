import {createHash} from 'node:crypto'
import {proceduralTerrainMaterial,proceduralTerrainMaterialSteps} from '../engine/src/terrain-procedural.js'
import {sceneTaskQueue} from '../engine/src/scene-transition.js'
import {regionalTerrainProfile} from '../games/divina-comedia/src/terrain-regional-profiles.js'
const options={...regionalTerrainProfile(2,234892),quality:2}
const distribution=values=>{const s=[...values].sort((a,b)=>a-b);return {n:s.length,p50:s[Math.ceil(s.length*.50)-1],p95:s[Math.ceil(s.length*.95)-1],p99:s[Math.ceil(s.length*.99)-1],max:s.at(-1)}}
const hash=m=>{const h=createHash('sha256');for(const map of m.maps)h.update(map.image.data);return h.digest('hex')}
const trials=[]
for(let trial=0;trial<3;trial++){
  const t0=performance.now(),sync=proceduralTerrainMaterial(options),syncMs=performance.now()-t0,expected=hash(sync);sync.release()
  const steps=[],frames=[],counts=[];let result
  const q=sceneTaskQueue({budget:3,maxSteps:8})
  function* build(){const iterator=proceduralTerrainMaterialSteps(options);try{while(true){const start=performance.now(),r=iterator.next();steps.push(performance.now()-start);if(r.done){result=r.value;return}yield}}finally{iterator.return()}}
  q.add('destination',build());const start=performance.now()
  while(q.pending.length){const stamp=performance.now();counts.push(q.step());frames.push(performance.now()-stamp)}
  const cpuMs=performance.now()-start,actual=hash(result)
  if(actual!==expected)throw Error('Texture bytes differ')
  result.release();q.dispose()
  trials.push({syncMs,cpuMs,hash:actual,steps:distribution(steps),frames:distribution(frames),multiStepFrames:counts.filter(c=>c>1).length,queue:q.metrics,ideal60fpsFramesMs:frames.length*1000/60})
}
console.log(JSON.stringify({caveat:'CPU host only, no wall readiness claim from back-to-back queue slices; no real GPU FPS.',trials},null,2))
