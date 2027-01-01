import {actor,humans} from '../tests/body-rig.mjs'
const rigs=['man','woman'].map((model,i)=>{
 const {rig,parent}=actor(model)
 parent.scale.setScalar(i?1.2:.82);parent.position.set(7,2.45,-7);parent.rotation.y=.42;parent.updateMatrixWorld(true)
 return rig.bones
})
let sink=0
const series=[]
for(let batch=-30;batch<150;batch++){
  const t=performance.now()
  for(let i=0;i<160;i++)sink+=humans.footPlacement(rigs[i%2]).legs[1].rest.y
  if(batch>=0)series.push((performance.now()-t)/160)
}
series.sort((a,b)=>a-b)
console.log(JSON.stringify({batches:series.length,batch:160,p50:series[75],p95:series[142],sink}))
