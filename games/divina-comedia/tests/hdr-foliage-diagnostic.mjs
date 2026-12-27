// Native diagnostic only: exact actual Selva scene, one fixed camera/weather,
// toggles the existing HDR pipeline and temporarily disables individual
// existing passes. No game, material, weather policy or release code edits.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdir,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {fresh} from '../src/memoria.js'

const out=resolve('dist/hdr-foliage-diagnostic');await mkdir(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
  const page=await newNativeAudioPage(browser,{viewport:{width:1100,height:680},offline:true}),errors=[],network=[]
  page.setDefaultTimeout(120000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await page.addInitScript(()=>{const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.foliageFixtureFrozen)fn(t)})})
  await page.goto(pathToFileURL(resolve(process.env.HDR_FOLIAGE_HTML??'dist/test-index.html')).href,{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.lab)
  await page.getByRole('button',{name:'Modo livre',exact:true}).click()
  await page.evaluate(data=>{lab.settings.quality=1;void lab.begin(data)},{...fresh('Diagnóstico HDR',true),seeds:{0:234890}})
  await page.waitForFunction(()=>lab.game?.mode==='play'&&document.querySelector('#loading').hidden)
  const setup=await page.evaluate(()=>{
    window.foliageFixtureFrozen=true
    const g=lab.game,v=lab.view,cam=v.cam,display=v.display
    display.adapt=()=>1;display.scale=1;display.resize(1)
    // Real authored solar/weather APIs. Select daytime and a transitional fog
    // before freezing the clock; the conditions are identical for every draw.
    const t=g.climate.state.time
    g.climate.advance();g.climate.advance();g.climate.update(t+3.1)
    g.climate.set('fog');g.climate.update(t+4.3)
    // Find a real path viewpoint with nearby canopies on both sides. Use only
    // actual seed geometry, not an invented test tree or a game teleport.
    let chosen=null
    for(let z=-8;z<=30;z+=1){
      const x=g.field.path(z),trees=g.scenery.filter(o=>o.kind==='tree'&&o.z<z-3&&o.z>z-20&&Math.abs(o.x-x)<12)
      const left=trees.filter(o=>o.x<x-2),right=trees.filter(o=>o.x>x+2)
      if(!left.length||!right.length)continue
      const score=left.length+right.length+1/(.2+Math.min(...left.map(o=>Math.hypot(o.x-x,o.z-z))))+
        1/(.2+Math.min(...right.map(o=>Math.hypot(o.x-x,o.z-z))))
      if(!chosen||score>chosen.score)chosen={x,z,score,left:left.length,right:right.length}
    }
    if(!chosen)throw Error('No native path foliage camera')
    const {x,z}=chosen;cam.position.set(x,g.field.height(x,z)+1.72,z)
    cam.lookAt(g.field.path(z-18),g.field.height(x,z)+4.2,z-18)
    cam.fov=73;cam.updateProjectionMatrix();cam.updateMatrixWorld()
    v.animateLevel(v.age,0,cam)
    if(glState()!==0)throw Error('Native GL error before diagnostic')
    function glState(){return display.gl.getContext().getError()}
    const state=()=>JSON.stringify({seed:g.seed,chapter:g.i,time:g.time,age:v.age,climate:g.climate.state,
      fog:[v.scene.fog.density,...v.scene.fog.color.toArray()],position:cam.position.toArray(),rotation:cam.quaternion.toArray(),
      fov:cam.fov,weather:g.climate.state.mode,quality:display.quality,world:[display.gl.domElement.width,display.gl.domElement.height],
      actor:[g.p.x,g.p.y,g.p.z,g.p.hp,g.p.mana],mission:g.mission.finished})
    const initial=state()
    window.foliageProbe={state,initial,
      render(variant){
        if(variant!=='off'&&variant!=='stock'){
          display.setPostprocessing(false);display.setPostprocessing(true)
          const p=display.post
          function change(pass,from,to){
            const mat=p.passes[pass],before=mat.fragmentShader
            if(!before.includes(from))throw Error('Diagnostic shader source changed: '+pass)
            mat.fragmentShader=before.replace(from,to);mat.needsUpdate=true
          }
          if(['no-ao','no-ao-no-history','no-ao-no-tone'].includes(variant))
            change('obscurance','vec4(1.-ao,d,0.,1.)','vec4(1.,d,0.,1.)')
          if(variant==='no-ao-no-history')change('temporal','if(historyWeight>0.)','if(false)')
          if(variant==='no-ao-no-tone'){
            change('finish','c=c*(2.15*c+.19)/(c*(2.15*c+.55)+.30);','c=max(vec3(0.),texelFetch(frame,ivec2(gl_FragCoord.xy),0).rgb);')
            change('finish','c*=.88+.12*smoothstep(0.,.78,16.*p.x*p.y);','c*=1.;')
          }
          if(variant==='msaa'){
            // Diagnostic only. Potential render-target cost/compatibility;
            // never proposed as a default without evidence.
            p.world.samples=Math.min(4,display.gl.capabilities.maxSamples??0)
          }
        }
        if(variant==='off'&&display.postprocessing)throw Error('Expected HDR off via real B toggle')
        if(variant!=='off'&&!display.postprocessing)throw Error('Expected HDR on')
        display.post?.reset()
        const frames=variant==='off'?2:8
        const gl=display.gl
        gl.info.autoReset=false
        let initialError
        for(let i=0;i<frames;i++){gl.info.reset();display.render(v.scene,cam);initialError=glState();if(initialError)throw Error('Native GL '+initialError+' '+variant)}
        return {variant,enabled:display.postprocessing,settings:lab.settings.postprocessing,
          same:initial===state(),frames,world:[gl.domElement.width,gl.domElement.height],
          samples:display.post?.samples??0,targetSamples:display.post?.world.samples??null,
          calls:gl.info.render.calls,triangles:gl.info.render.triangles,memory:{...gl.info.memory},
          gl:glState(),state:JSON.parse(state())}
      }}
    return {chosen,initial:JSON.parse(initial),hdr:display.postprocessing}
  })
  console.log('Native scene ready',JSON.stringify(setup))
  if(setup.hdr)await page.keyboard.press('b')
  const cases=[]
  async function capture(name){
    const meta=await page.evaluate(name=>foliageProbe.render(name),name)
    assert.ok(meta.same&&meta.gl===0,JSON.stringify(meta))
    await page.locator('#world').screenshot({path:join(out,name+'.png')})
    cases.push(meta);console.log(name,JSON.stringify({calls:meta.calls,triangles:meta.triangles,enabled:meta.enabled,samples:meta.samples}))
  }
  await capture('off')
  await page.keyboard.press('b')
  await capture('stock')
  await capture('no-ao')
  await capture('no-ao-no-history')
  await capture('no-ao-no-tone')
  if(process.argv.includes('--msaa'))await capture('msaa')
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  await writeFile(join(out,'proof.json'),JSON.stringify({setup,cases,errors,network},null,2))
  console.log('Native diagnostic complete')
}finally{await browser.close()}
