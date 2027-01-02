import {speak,voiceMarkers,voiceSampleRate} from '@travessia/engine/procedural-voice'

self.onmessage=({data})=>{
  if(data.init){self.postMessage({type:'ready'});return}
  const {id,text,speaker}=data
  try{
    const pcm=speak(text,speaker)
    self.postMessage({id,pcm,markers:voiceMarkers(text,pcm.length/voiceSampleRate)},[pcm.buffer])
  }catch(error){self.postMessage({id,error:String(error)})}
}
