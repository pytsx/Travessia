// CPU-only semantic dispatch benchmark over an instrumented mixer port.
// Counts calls/active voice reservations, not audio device latency or FPS.
import {performance} from 'node:perf_hooks'
import {createAudioCues} from '@travessia/engine'
function run(){
 let next=0,plays=0,stops=0,peak=0
 const voices=new Set(),buffer={duration:.3}
 const mixer={limit:12,get count(){return voices.size},has:id=>voices.has(id),
  play(){plays++;voices.add(++next);peak=Math.max(peak,voices.size);return next},
  stop(id){if(voices.delete(id))stops++},setSource(){return true},setGain(){return true},
  mute(v){if(v)voices.clear()}}
 const cues=createAudioCues(mixer,{
  water:{category:'effects',priority:1,asset:()=>buffer},
  signal:{category:'signal',priority:3,asset:()=>buffer},
  missing:{category:'effects',priority:0,asset:()=>null}
 },{limit:12}),times=[]
 for(let i=0;i<1200;i++){
  const event={id:'contact:'+i,cue:i%7===0?'signal':i%17===0?'missing':'water',emitter:'actor:'+i%30,position:{x:i%13,z:i%23},at:i/60}
  if(i%100===0)cues.mute(true)
  if(i%100===20)cues.mute(false)
  const t=performance.now();cues.emit(event);cues.emit(event);times.push(performance.now()-t)
  if(i%31===0)cues.stopEmitter('actor:'+i%30)
 }
 const before=cues.stats();cues.dispose()
 times.sort((a,b)=>a-b)
 return {acceptedEventIds:1200,attempts:2400,plays,stops,peak,remaining:voices.size,stats:before,p95BatchMs:+times[Math.floor(.95*(times.length-1))].toFixed(4)}
}
run();const runs=[run(),run(),run()];runs.sort((a,b)=>a.p95BatchMs-b.p95BatchMs);console.log(JSON.stringify(runs[1]))
