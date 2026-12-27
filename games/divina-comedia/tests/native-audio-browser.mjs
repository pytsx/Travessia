import assert from 'node:assert/strict'

/** Chromium's renderer-native silent sink renders the original WebAudio
 * graph without depending on an OS audio device/service. The browser launch
 * still disables physical audio output for native HTMLMediaElement tracks.
 * This is a test-only constructor option, not a simulated WebAudio API.
 * https://developer.chrome.com/blog/audiocontext-setsinkid
 */
export async function installNativeSilentSink(page) {
  await page.addInitScript(() => {
    const Native=globalThis.AudioContext
    if(typeof Native?.prototype.setSinkId!=='function')throw Error('Native silent WebAudio sink is required for this browser proof')
    const descriptor=Object.getOwnPropertyDescriptor(globalThis,'AudioContext')
    const configured=new Proxy(Native,{
      construct(target,args,newTarget){
        return Reflect.construct(target,[{...args[0],sinkId:{type:'none'}},...args.slice(1)],newTarget)
      },
    })
    Object.defineProperty(globalThis,'AudioContext',{...descriptor,value:configured})
  })
}

/** Exercise the game's actual running context with a short independent native
 * buffer/analyser probe. No application playback counters or graph rewiring.
 * Physical speaker fidelity is not measurable on a headless hosted runner.
 */
export async function checkNativeSilentAudio(page) {
  const result=await page.evaluate(async()=>{
    const audio=lab.audio,ctx=audio.ctx
    if(!(ctx instanceof AudioContext)||Object.getPrototypeOf(ctx)!==AudioContext.prototype||ctx.state!=='running'||ctx.sinkId?.type!=='none')throw Error('Expected the actual running native silent AudioContext')
    if(!(ctx.destination instanceof AudioDestinationNode)||!(audio.current instanceof AudioBufferSourceNode))throw Error('Expected native destination and voice source')
    if(!audio.tracks.every(track=>track instanceof HTMLAudioElement))throw Error('Expected native HTML audio tracks')
    const before=ctx.currentTime,source=ctx.createBufferSource(),meter=ctx.createAnalyser(),samples=new Float32Array(meter.fftSize)
    const buffer=ctx.createBuffer(1,22050,22050),signal=buffer.getChannelData(0)
    for(let i=0;i<signal.length;i++)signal[i]=i%50<25?.2:-.2
    source.buffer=buffer;source.loop=true;source.connect(meter).connect(ctx.destination)
    let ended=false;source.onended=()=>{ended=true}
    const sleep=()=>new Promise(resolve=>setTimeout(resolve,25))
    let rms=0,clock=0
    try{
      source.start()
      const deadline=performance.now()+10000
      do{
        await sleep();meter.getFloatTimeDomainData(samples)
        rms=Math.sqrt(samples.reduce((sum,x)=>sum+x*x,0)/samples.length)
        clock=ctx.currentTime-before
      }while((rms<.05||clock<.05)&&performance.now()<deadline)
      source.stop()
      const endDeadline=performance.now()+10000
      while(!ended&&performance.now()<endDeadline)await sleep()
      return {sink:ctx.sinkId.type,state:ctx.state,clock,rms,ended,trackCount:audio.tracks.length,recorded:audio.played.recorded,dynamic:audio.played.dynamic}
    }finally{if(!ended)try{source.stop()}catch{};source.disconnect();meter.disconnect()}
  })
  assert.equal(result.sink,'none');assert.equal(result.state,'running')
  assert.ok(result.clock>=.05&&result.rms>=.05&&result.ended,'native callback/graph/ended event: '+JSON.stringify(result))
  assert.ok(result.trackCount>0&&result.recorded>0&&result.dynamic>0,'original recorded and dynamic sources remain active')
  console.log('WebAudio nativo com saída silenciosa:',result)
}
