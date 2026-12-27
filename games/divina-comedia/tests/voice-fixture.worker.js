// TEST ONLY. Real native Worker message transport with deterministic silent
// PCM. This is not speech, a model or an approximation of voice quality.
// The independent native-voice-smoke-browser uses the real neural bundle.
const fixture='deterministic-voice-v1'
let ready=false
self.onmessage=({data})=>{
 if(data?.init){
  try{
   if(JSON.parse(data.init)?.fixture!==fixture)throw Error('Invalid test voice pack')
   ready=true
   self.postMessage({type:'ready',fixture})
  }catch(error){ready=false;self.postMessage({type:'init-error',error:String(error)})}
  return
 }
 if(!Number.isInteger(data?.id))return
 if(!ready||typeof data.text!=='string'||!Number.isInteger(data.speaker)){
  self.postMessage({id:data.id,error:'Invalid test utterance'});return
 }
 // Keep a >1s real native BufferSource so the browser journey can verify
 // playback lifecycle, without generating speech or adding music.
 const pcm=new Float32Array(27563)
 self.postMessage({id:data.id,pcm,fixture,text:data.text,speaker:data.speaker},[pcm.buffer])
}
