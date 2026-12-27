// CPU time for the two performance samples only. No mixer reset, GL or IO.
import {nativeHands} from '../tests/native-hands.mjs'
import {compileHandSequence} from '@travessia/engine/hand-poses'
import example from '../engine/examples/hand-sequence.json' with {type:'json'}

for(const model of ['man','woman']){
  const {reset,bones,view,clips}=nativeHands(model)
  const plan=compileHandSequence({...example,model})
  const body=plan.bind(bones,clips), arms=plan.bind(view.bones,clips)
  const samples=[]
  for(let pass=0;pass<4;pass++)for(let i=0;i<=plan.duration*60;i++){
    reset()
    const t=performance.now()
    body.sample(i/60)
    arms.sample(i/60)
    if(pass>0)samples.push(performance.now()-t)
  }
  samples.sort((a,b)=>a-b)
  const percentile=p=>samples[Math.floor(samples.length*p)].toFixed(3)
  console.log(model,samples.length,'frames · dual sample ms · p50',percentile(.5),'p95',percentile(.95))
  view.dispose()
}
