// Required genuine embedded Piper/ONNX voice proof, isolated from the game
// renderer and without the deterministic gameplay fixture.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {installNativeSilentSink,checkNativeSilentAudio} from './native-audio-browser.mjs'
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage','--disable-audio-output']})
try{
 const page=await browser.newPage({offline:true,viewport:{width:860,height:520}})
 page.setDefaultTimeout(90000);await installNativeSilentSink(page)
 const errors=[],network=[]
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text().slice(0,400))})
 page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await page.goto(pathToFileURL('dist/test-index.html').href,{waitUntil:'domcontentloaded'})
 await page.waitForFunction(()=>window.lab)
 const pack=await page.evaluate(()=>{
  const data=JSON.parse(document.querySelector('#neural').textContent)
  return {fixture:data.fixture??null,weights:typeof data.weights==='string'&&data.weights.length>1000,phon:typeof data.phon==='string'&&data.phon.length>1000,ort:typeof data.ort==='string'&&data.ort.length>1000}
 })
 assert.deepEqual(pack,{fixture:null,weights:true,phon:true,ort:true})
 // Actual user activation, no game level creation or GPU render. Native
 // AudioDirector start and recordings/inference are not mocked.
 await page.evaluate(()=>{
  lab.settings.voices=true;lab.settings.vol=.78;lab.settings.music=0
  const b=document.createElement('button');b.id='voice-smoke-start';b.textContent='Iniciar prova de voz nativa'
  Object.assign(b.style,{position:'fixed',top:'10px',left:'10px',zIndex:99999})
  b.addEventListener('click',()=>{lab.audio.start();lab.audio.say('v0',0);b.remove()},{once:true})
  document.body.append(b)
 })
 await page.click('#voice-smoke-start')
 try{
  await page.waitForFunction(()=>lab.audio.synthesis.worker==='ready'&&lab.audio.played.recorded>0,null,{polling:100})
 }catch(error){
  console.error('Diagnóstico inicialização voz nativa',await page.evaluate(()=>({synthesis:lab.audio.synthesis,played:lab.audio.played,context:lab.audio.ctx?.state})).catch(()=>({unavailable:true})),errors.slice(0,8));throw error
 }
 const request=await page.evaluate(()=>{
  const a=lab.audio,before=a.played.dynamic,beforeRequested=a.synthesis.requested
  a.say('Lívia, siga o farol.',0)
  return {before,beforeRequested,id:a.synthesis.lastRequest,token:a.token,requested:a.synthesis.requested,worker:a.worker instanceof Worker,idle:!lab.game}
 })
 assert.equal(request.worker,true);assert.equal(request.idle,true);assert.equal(request.id,request.token);assert.equal(request.requested,request.beforeRequested+1)
 try{
  await page.waitForFunction(r=>lab.audio.played.dynamic===r.before+1&&lab.audio.token===r.id&&lab.audio.synthesis.lastResponse===r.id,request,{polling:100})
 }catch(error){
  console.error('Diagnóstico síntese nativa isolada',await page.evaluate(()=>({synthesis:lab.audio.synthesis,played:lab.audio.played,token:lab.audio.token,context:lab.audio.ctx?.state})).catch(()=>({unavailable:true})),errors.slice(0,8));throw error
 }
 const pcm=await page.evaluate(()=>{
  const a=lab.audio,b=a.current.buffer,values=b.getChannelData(0);let power=0
  for(const v of values){if(!Number.isFinite(v))throw Error('Non-finite native PCM');power+=v*v}
  return {sampleRate:b.sampleRate,duration:b.duration,rms:Math.sqrt(power/values.length),native:a.current instanceof AudioBufferSourceNode,failed:a.synthesis.failed}
 })
 assert.equal(pcm.sampleRate,22050);assert.ok(pcm.duration>1&&pcm.rms>.001,'actual non-silent neural speech PCM');assert.equal(pcm.native,true);assert.equal(pcm.failed,0)
 await checkNativeSilentAudio(page)
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 console.log('Síntese neural real isolada + WebAudio nativo PASS',pcm)
 await page.close()
}finally{await browser.close()}
