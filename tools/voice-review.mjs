// node tools/build.mjs --test divina-comedia && node tools/voice-review.mjs
// The retired formant synthesizer is imported only for the A side of this test.
import {chromium} from 'playwright-core'
import {execFileSync} from 'node:child_process'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {speak} from '../engine/src/procedural-voice.js'
import {recordings} from '../games/divina-comedia/src/falas.js'
import {installNativeSilentSink} from './native-browser-audio.mjs'

const output='output/playwright/faber/'
mkdirSync(output,{recursive:true})
const texts=[
  ['mapa',0,'Mapa, bolo, pipa.'],
  ['fabio',1,'Fábio viu a lua.'],
  ['v0',0],['b6',1],['v11',0],['v1',0],
  ['nomes',0,'Lívia, siga o farol. Virgílio e Beatriz esperam por você.'],
  ['longa',1,'Leve os nomes, Lívia. Há coisas que sobrevivem porque alguém se lembra. Diga o seu nome. Quero ouvir a sua voz.'],
]
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--disable-audio-output','--autoplay-policy=no-user-gesture-required']})
const cdp=await browser.newBrowserCDPSession()
async function memory(){
  if(process.platform!=='win32')return null
  const ids=(await cdp.send('SystemInfo.getProcessInfo')).processInfo.map(p=>p.id)
  return +execFileSync('pwsh.exe',['-NoProfile','-Command',
    '(Get-Process -Id '+ids.join(',')+' -ErrorAction SilentlyContinue | Measure-Object WorkingSet64 -Sum).Sum'],{encoding:'utf8'})
}
const report={clips:[]}
try{
  const page=await browser.newPage({offline:true})
  await installNativeSilentSink(page)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  await page.goto(pathToFileURL('dist/test-index.html').href)
  report.browser=browser.version()
  report.initialWorkingSet=await memory()
  for(const [key,speaker,dynamic] of texts){
    const text=dynamic??recordings[key][3]
    const before=speak(text,speaker,recordings[key]?.[2])
    const {waves,frames,...clip}=await page.evaluate(async({key,speaker,dynamic,old})=>{
      const a=lab.audio
      Object.assign(lab.settings,{voices:true,vol:1,music:0})
      const start=performance.now()
      if(!a.ctx)a.start()
      let markers
      const listen=({data})=>{if(data.id===a.token)markers=data.markers}
      a.worker.addEventListener('message',listen)
      await a.say(dynamic??key,speaker)
      const latencyMs=performance.now()-start
      const {buffer,playbackRate}=a.current, rate=playbackRate.value
      const expected=buffer.duration/rate, begin=a.voiceFrame.start
      const {sample}=a.voiceFrame
      const seen=[]
      const ended=await new Promise(resolve=>{
        function sample(){
          const frame=a.speech()
          if(frame&&seen.at(-1)?.[1]!==frame.viseme)seen.push([(a.ctx.currentTime-begin)*rate,frame.viseme])
        }
        const timer=setInterval(sample,5)
        a.current.addEventListener('ended',()=>{clearInterval(timer);resolve(a.ctx.currentTime-begin)},{once:true})
      })
      a.worker.removeEventListener('message',listen)
      const encoded=atob(old)
      const baseline=a.ctx.createBuffer(1,encoded.length/4,22050)
      baseline.copyToChannel(new Float32Array(Uint8Array.from(encoded,c=>c.charCodeAt(0)).buffer),0)
      async function mix(source){
        const ctx=new OfflineAudioContext(1,Math.ceil((source.duration/rate+(dynamic?0:.086))*22050),22050)
        a.play.call({ctx,bus:ctx.destination},source,0,source.duration,dynamic?.96:1.5,rate,!dynamic,0)
        const samples=(await ctx.startRendering()).getChannelData(0)
        const bytes=new Uint8Array(samples.buffer)
        let data='',peak=0
        for(let j=0;j<bytes.length;j+=16384)data+=String.fromCharCode(...bytes.subarray(j,j+16384))
        for(const x of samples)peak=Math.max(peak,Math.abs(x))
        return {data:btoa(data),peak}
      }
      const frames=Array.from({length:Math.ceil(expected*30)},(_,i)=>structuredClone(sample(i*rate/30)))
      const contacts={}
      for(const fps of [24,30,60,144]){
        const events=[]
        for(let i=0;i<expected*fps;i++){
          const pose=sample(i*rate/fps)?.articulation
          const shape=pose?.press===1&&pose.jaw===0?'MBP':pose?.bite===1?'FV':null
          if(events.at(-1)!==shape)events.push(shape)
        }
        contacts[fps]=events.filter(Boolean)
      }
      const waves=[await mix(baseline),await mix(buffer)]
      const cached=performance.now()
      await a.say(dynamic??key,speaker)
      const cacheMs=performance.now()-cached
      if(a.current.buffer!==buffer)throw Error('Cache miss')
      a.silence()
      return {rate,expected,ended,latencyMs,cacheMs,markers,seen,contacts,frames,waves,peaks:waves.map(w=>w.peak),samples:buffer.length}
    },{key,speaker,dynamic,old:Buffer.from(before.buffer).toString('base64')})
    writeFileSync(output+key+'-frames.json',JSON.stringify(frames))
    const saved={key,text,speaker,...clip,workingSet:await memory()}
    for(const [i,label] of ['A-formantes','B-faber'].entries()){
      const pcm=Buffer.from(waves[i].data,'base64')
      execFileSync('ffmpeg',['-loglevel','error','-y','-f','f32le','-ar','22050','-ac','1','-i','pipe:0',output+key+'-'+label+'.wav'],{input:pcm})
    }
    report.clips.push(saved)
    writeFileSync(output+'voz.json',JSON.stringify(report,null,2))
    console.log(key,clip.latencyMs,clip.expected,clip.ended,clip.peaks,clip.markers.map(m=>m[1]).join(' '))
    assert.ok(Math.abs(clip.expected-clip.ended)<.1,'native source ended at the expected time')
    assert.ok(clip.peaks[1]>0&&clip.peaks[1]<1,'neural output below full scale')
    if(key==='mapa'){
      assert.equal(clip.markers.filter(m=>m[1]==='MBP').length,5)
      for(const fps of [30,60,144])assert.equal(clip.contacts[fps].length,5)
    }
    if(key==='fabio')assert.equal(clip.markers.filter(m=>m[1]==='FV').length,2)
  }
  assert.deepEqual(errors,[])
}finally{await browser.close()}
