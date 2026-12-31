// The message boundary is a whole fixed-budget rollout. Pause/checkpoint
// between rollouts; never serialize Rapier handles or block the editor.
import {prepare,episode} from './episode.js'
const ready=prepare()
self.onmessage=async({data})=>{
  const {id,scenario,policy,record,trace}=data
  try{
    const result=episode(await ready,scenario,policy,{record,trace})
    self.postMessage({id,result},record?[result.poses.buffer]:[])
  }catch(e){self.postMessage({id,error:e.message})}
}
