// Replay the same measured KCC track on a neutral floor, isolating heel
// phase from horizontal speed, vertical velocity, camera and the action.
// No simulation or render time enters this CPU measurement.
import assert from 'node:assert/strict'
import {build} from 'esbuild'
import {readFileSync} from 'node:fs'
const controls=JSON.parse(readFileSync(process.argv[2]??'dist/fi-co/flight.json')).rows
assert.equal(controls.length,132)
assert.deepEqual(controls.filter(r=>!r.state[9]).map(r=>r.tick),Array.from({length:41},(_,i)=>i+46))
const res=await build({stdin:{resolveDir:process.cwd(),contents:`
import {actors,humanCharacter,bodyMesh,firstPersonViewmodel} from './engine/src/humans.js'
import {gameSpec} from './games/divina-comedia/game.js'
import * as T from 'three'
const data=await actors(),rows=${JSON.stringify(controls.map(x=>x.state))}
const summary=[],cost=[]
for(const source of ['man','woman'])for(const held of [true,false]){
 const actor=new T.Group(),rig=humanCharacter(actor,data,gameSpec,{model:source})
 bodyMesh(rig.root,rig.skeleton,data[source],{color:()=>new T.Color(0x997766)})
 const view=firstPersonViewmodel(rig,data.clips);view.resize(880/496)
 const motion=rig.motion({player:true,floor:()=>0})
 const input={magic:!held,armed:held,actionHands:{weapon:'r',magic:'r'},pitch:-.1,yaw:0}
 const samples=[]
 for(let i=0;i<8;i++){
   motion.reset()
   const series=[]
   for(let t=-60;t<112;t++){
     const [x,y,z,yaw,pitch,vx,vy,vz,support,grounded,moving]=rows[Math.max(0,t)]
     const body={x,y,z,grounded,moving,yaw,travel:0,vy}
     if(t===0)body.plantPhase=i/8
     actor.position.set(x,y+support,z);actor.rotation.y=Math.PI-yaw;actor.updateMatrixWorld(true)
     const start=performance.now()
     motion(1/60,body,{action:moving>.1?'run':'idle',walking:moving>.1,grounded,flying:!grounded,gesture:input,grip:held,presentPose:view.capture,gaze:{yaw:0,pitch}})
     if(t>=0&&i>0)cost.push(performance.now()-start)
     if(t>=0)series.push(['l','r'].map(k=>view.bones['hand_'+k].getWorldPosition(new T.Vector3())))
   }
   samples.push(series)
 }
 for(const h of [0,1]){
 const peak=(i,lo,hi)=>Math.max(...samples[i].slice(lo,hi).map((v,j)=>v[h].distanceTo(samples[i][lo+j-1][h])*1000))
 const range=t=>Math.max(...samples.flatMap(s=>samples.map(o=>s[t][h].distanceTo(o[t][h])*1000)))
 const row={source,held,h,up:samples.map((s,i)=>peak(i,46,65)),air:[range(67),range(80)],land:samples.map((s,i)=>peak(i,87,98))}
 summary.push(row)
 }
 view.dispose()
}
export {summary,cost}
`},bundle:true,platform:'node',format:'esm',loader:{'.gz':'binary','.webp':'empty'},write:false})
const {summary,cost}=await import('data:text/javascript;base64,'+Buffer.from(res.outputFiles[0].contents).toString('base64'))
cost.sort((a,b)=>a-b)
const quantile=p=>cost[Math.floor(p*cost.length)]
console.log(JSON.stringify({summary,poseMs:{n:cost.length,p50:quantile(.5),p95:quantile(.95),p99:quantile(.99)}}))
if(!process.argv.includes('--baseline')){
  for(const s of summary){
    assert.ok(Math.max(...s.air)<40,'Residual wrist variation with frozen takeoff phase')
    assert.ok(Math.max(...s.land)<55,'Wrist discontinuity at contact')
  }
}
