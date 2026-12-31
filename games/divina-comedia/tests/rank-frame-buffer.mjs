// Self-contained browser-side proof helper. Install via page.evaluate.
// Preserve the real renderer's synchronous pixel readback/PNG encoding at
// the original frame boundary. Separate the submitted frame (native draw
// already returned) from synchronous GPU readback/PNG encode and transport.
// Only the post-encode marker can authorize subsequent trusted input.
export function installRankFrameBuffer({binding,names,id,scope=globalThis}){
 if(scope.__rankFrameBuffer)throw Error('rank frame buffer already installed')
 const entries=[],now=()=>scope.performance.now()
 function capture(name,canvas,elapsed){
  if(names[entries.length]!==name)throw Error('unexpected rank capture '+name)
  const captureStart=now()
  // Diagnostic only: the draw wrapper has returned, but GPU readback can
  // still block inside toDataURL. This marker MUST NOT unblock input.
  scope.console.info('rank-preview-rendered:'+id+':'+name+':'+String(elapsed)+':'+captureStart)
  const png=canvas.toDataURL('image/png')
  const encodeDone=now()
  if(typeof png!=='string'||!png.startsWith('data:image/png;base64,')||png.length<=8000)throw Error('nonempty rendered scene capture')
  const entry={name,captureStart,encodeDone,markerEmit:now(),transportStart:null,transportAck:null,promise:null}
  entries.push(entry)
  // Not an early sentinel: the actual PNG already exists in this browser.
  scope.console.info('rank-preview-stage:'+id+':'+name+':'+String(elapsed)+':'+captureStart+':'+encodeDone+':'+entry.markerEmit)
  entry.transportStart=now()
  const telemetry={name,captureStart,encodeDone,markerEmit:entry.markerEmit,transportStart:entry.transportStart}
  entry.promise=Promise.resolve(scope[binding](name,png,telemetry)).then(()=>{entry.transportAck=now()})
 }
 async function flush(){await Promise.all(entries.map(entry=>entry.promise))}
 function timings(){return entries.map(({name,captureStart,encodeDone,markerEmit,transportStart,transportAck})=>({name,captureStart,encodeDone,markerEmit,transportStart,transportAck}))}
 scope.__rankFrameBuffer={capture,flush,timings,dispose(){delete scope.__rankFrameBuffer}}
}
