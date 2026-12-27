// Native Web Audio offline DSP proof; not an audible/physical device test.
// No external requests or application changes are needed.
import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import assert from 'node:assert/strict'
const bundle=await build({entryPoints:['studio/audio-scene.js'],bundle:true,write:false,format:'iife',globalName:'audioSceneTest'})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined})
try{
  const page=await browser.newPage({offline:true}),errors=[],requests=[]
  page.on('pageerror',e=>errors.push(String(e)))
  page.on('request',r=>requests.push(r.url()))
  await page.addScriptTag({content:bundle.outputFiles[0].text})
  const result=await page.evaluate(async()=>{
    const origin={x:0,y:0,z:0},position={x:2,y:0,z:0}
    const listener={position:origin,quaternion:{x:0,y:0,z:0,w:1}}
    const recipe={version:1,cues:[{id:'knock',asset:'noise',category:'effects',priority:2,gain:.5,rate:1,
      reference:2,cutoff:12000,loop:false,anchor:'world',offset:0,duration:.3}],
      emitters:[{id:'crate',cue:'knock',trigger:'contact',target:'box-1',position}]}
    async function render(mode){
      const ctx=new OfflineAudioContext(2,48000,48000)
      const scene=audioSceneTest.createStudioAudioScene(ctx.destination,JSON.parse(JSON.stringify(recipe)),{blocked:()=>mode==='wall'})
      scene.update(listener,0)
      if(mode==='mute')scene.mute(true)
      if(mode==='pause')scene.suspend(true)
      const fact={id:'accepted:1',trigger:'contact',target:'box-1',at:0,position}
      const first=scene.accepted(mode==='far'?{...fact,position:{x:40,y:0,z:0}}:fact)[0].status
      const duplicate=scene.accepted(fact)[0].status
      if(mode==='rebase')scene.translate(-4,0,0)
      const out=await ctx.startRendering()
      const energy=i=>out.getChannelData(i).subarray(2000,13000).reduce((sum,x)=>sum+x*x,0)
      const levels=[energy(0),energy(1)]
      scene.dispose()
      return {first,duplicate,levels,active:scene.stats().active}
    }
    const cases={}
    for(const mode of ['normal','far','wall','mute','pause','rebase'])cases[mode]=await render(mode)
    return cases
  })
  const {normal,far,wall,mute,pause,rebase}=result
  assert.equal(normal.first,'played')
  assert.equal(mute.first,'muted');assert.equal(pause.first,'suspended')
  for(const v of Object.values(result)){assert.equal(v.duplicate,'duplicate');assert.equal(v.active,0)}
  assert.ok(normal.levels[1]>.001&&normal.levels[1]>10*normal.levels[0],JSON.stringify(result))
  assert.ok(far.levels[1]<normal.levels[1]*.05&&wall.levels[1]<normal.levels[1]*.1,JSON.stringify(result))
  assert.ok(rebase.levels[0]>10*rebase.levels[1])
  assert.deepEqual(mute.levels,[0,0]);assert.deepEqual(pause.levels,[0,0])
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
  console.log('Studio audio native offline DSP PASS',JSON.stringify(result))
}finally{await browser.close()}
