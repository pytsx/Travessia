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

// Only test browsers use this launch/page pair. Native HTMLMediaElement
// playback also remains active, but the physical OS output device is not
// required. No console filtering, no AudioContext mock and no muted graph.
export const launchNativeAudioBrowser=(chromium,options={})=>chromium.launch({
  ...options,args:[...new Set([...(options.args??[]),'--disable-audio-output'])],
})
export async function newNativeAudioPage(browser,options){
  const page=await browser.newPage(options)
  try{await installNativeSilentSink(page);return page}
  catch(error){await page.close();throw error}
}
