// Isolated native DOM/Web Audio host harness. No claim of full Studio wiring
// or physical sound device. Only real keyboard/pointer events activate audio.
import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import assert from 'node:assert/strict'
const bundle=await build({stdin:{contents:`
  import {mountStudioAudioPanel} from './studio/audio-panel-ui.js'
  import {createStudioAudioScene} from './studio/audio-scene.js'
  window.fixture={mountStudioAudioPanel,createStudioAudioScene}
`,resolveDir:process.cwd()},bundle:true,write:false,format:'iife'})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--disable-audio-output']})
try{
  const page=await browser.newPage({offline:true}),errors=[],requests=[]
  page.on('pageerror',e=>errors.push(String(e)));page.on('request',r=>requests.push(r.url()))
  await page.setContent('<main></main>')
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  await page.evaluate(()=>{
    let doc={},context,scene,muted=false,activations=0,edits=0,generation=0
    const position=()=>({x:125,y:1,z:-125})
    const stop=()=>{generation++;scene?.dispose();scene=undefined}
    async function activate({recipe,emitter}){
      stop();const token=generation
      activations++
      context??=new AudioContext({sinkId:{type:'none'}})
      await context.resume()
      if(token!==generation)return {status:'stopped'}
      scene=fixture.createStudioAudioScene(context.destination,recipe)
      scene.mute(muted)
      scene.update({position:position(),quaternion:{x:0,y:0,z:0,w:1}},0)
      return emitter?scene.preview(emitter,0):{status:'ready'}
    }
    const panel=fixture.mountStudioAudioPanel(document.querySelector('main'),{
      document:()=>doc,edit:fn=>{fn(doc);edits++},bindings:()=>({staticOnly:true,targets:[]}),position,
      listen:activate,preview:activate,stop,mute:v=>{muted=v;scene?.mute(v)},
      diagnostics:()=>({...scene?.stats(),isMuted:muted})})
    window.audit=()=>({doc:structuredClone(doc),activations,edits,state:context?.state,stats:scene?.stats()})
    window.reopen=()=>{doc=JSON.parse(JSON.stringify(doc));panel.invalidate()}
    window.closeAudio=async()=>{panel.dispose();await context?.close()}
  })
  await page.getByText('Áudio espacial',{exact:true}).click()
  await page.locator('#lab-audio-add-cue').click()
  await page.locator('#lab-audio-add-emitter').click()
  assert.deepEqual(await page.locator('#lab-audio-trigger option').allTextContents(),['Manual'])
  await page.locator('#lab-audio-preview').evaluate(b=>b.click())
  assert.equal((await page.evaluate(()=>audit())).activations,0)
  await page.locator('#lab-audio-preview').focus()
  await page.keyboard.press('Enter')
  await page.waitForFunction(()=>document.querySelector('#lab-audio-status').dataset.state==='played')
  const first=await page.evaluate(()=>audit())
  assert.equal(first.state,'running');assert.equal(first.activations,1)
  assert.equal(first.stats.emitted,1)
  await page.locator('#lab-audio-add-zone-cue').click()
  await page.locator('#lab-audio-add-emitter').click()
  await page.locator('#lab-audio-radius').fill('12')
  await page.locator('#lab-audio-radius').press('Tab')
  const authored=(await page.evaluate(()=>audit())).doc
  assert.equal(authored.audio.emitters[1].radius,12)
  await page.evaluate(()=>reopen())
  assert.deepEqual((await page.evaluate(()=>audit())).doc,authored)
  await page.locator('#lab-audio-listen').focus()
  await page.keyboard.press('Enter')
  await page.waitForFunction(()=>document.querySelector('#lab-audio-status').dataset.state==='ready')
  assert.equal((await page.evaluate(()=>audit())).stats.active,1)
  await page.locator('#lab-audio-mute').check()
  assert.equal((await page.evaluate(()=>audit())).stats.active,0)
  await page.locator('#lab-audio-stop').click()
  await page.evaluate(()=>closeAudio())
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
  console.log('Studio audio modular native DOM/keyboard/AudioContext proof PASS',JSON.stringify({recipe:authored.audio,first: first.stats}))
}finally{await browser.close()}
