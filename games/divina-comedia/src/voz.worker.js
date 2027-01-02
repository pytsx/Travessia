import {speak} from '@travessia/engine/procedural-voice'

self.onmessage=({data})=>{
  if(data.init){self.postMessage({type:'ready'});return}
  const {id,text,speaker}=data
  try{
    const pcm=speak(text,speaker)
    self.postMessage({id,pcm},[pcm.buffer])
  }catch(error){self.postMessage({id,error:String(error)})}
}
