// Actual Selva fixed-frame HDR foliage regression. The baseline bypasses
// only surface confidence, while candidate uses unmodified release shaders.
// No game, weather, output grading or geometry changes.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdir,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {fresh} from '../src/memoria.js'

const out=resolve(process.env.HDR_FOLIAGE_OUT??'dist/hdr-foliage-diagnostic');await mkdir(out,{recursive:true})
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
      aoEvidence(){
        const post=display.post;if(!post)return null
        const renderer=display.gl,ctx=renderer.getContext(),old=renderer.getRenderTarget(),target=post.ao
        const {width:w,height:h}=target,data=new Float32Array(w*h*4)
        let error
        try{renderer.setRenderTarget(target);ctx.readPixels(0,0,w,h,ctx.RGBA,ctx.FLOAT,data);error=ctx.getError()}
        finally{renderer.setRenderTarget(old)}
        if(error)throw Error('AO evidence read failed '+error)
        const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h
        const pixels=canvas.getContext('2d'),image=pixels.createImageData(w,h)
        let min=1,max=0,total=0,count=0,shaded=0
        for(let y=0;y<h;y++)for(let x=0;x<w;x++){
          const value=data[(y*w+x)*4],i=((h-1-y)*w+x)*4,g=Math.round(Math.max(0,Math.min(1,value))*255)
          image.data.set([g,g,g,255],i)
          if(x<w*.45&&y>h*.4){min=Math.min(min,value);max=Math.max(max,value);total+=value;count++;if(value<.97)shaded++}
        }
        pixels.putImageData(image,0,0)
        return {png:canvas.toDataURL(),roi:{min,max,mean:total/count,shaded:shaded/count},size:[w,h]}
      },
      alphaEvidence(){
        const post=display.post,renderer=display.gl,ctx=renderer.getContext(),old=renderer.getRenderTarget(),target=post.world
        const {width:w,height:h}=target,data=new Float32Array(w*h*4)
        let error
        try{renderer.setRenderTarget(target);ctx.readPixels(0,0,w,h,ctx.RGBA,ctx.FLOAT,data);error=ctx.getError()}
        finally{renderer.setRenderTarget(old)}
        if(error)throw Error('HDR alpha evidence read failed '+error)
        const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h
        const pixels=canvas.getContext('2d'),image=pixels.createImageData(w,h)
        let min=1,max=0,sum=0,marked=0,n=0
        for(let y=0;y<h;y++)for(let x=0;x<w;x++){
          const a=data[(y*w+x)*4+3],i=((h-1-y)*w+x)*4,q=Math.round(Math.max(0,Math.min(1,a<0?1+a:1))*255)
          image.data.set([q,q,q,255],i)
          if(x<w*.45&&y>h*.4){min=Math.min(min,a);max=Math.max(max,a);sum+=a;n++;if(a<0)marked++}
        }
        pixels.putImageData(image,0,0)
        return {png:canvas.toDataURL(),roi:{min,max,mean:sum/n,marked:marked/n},size:[w,h]}
      },
      render(variant){
        if(variant!=='off'){
          display.setPostprocessing(false);display.setPostprocessing(true)
          if(variant==='before'){
            const mat=display.post.passes.temporal,source=mat.fragmentShader
            const marker='shade=mix(1.,shade,clamp(1.+metadata,0.,1.));'
            if(!source.includes(marker))throw Error('Missing production confidence shader seam')
            mat.fragmentShader=source.replace(marker,'');mat.needsUpdate=true
          }
        }
        if(variant==='off'&&display.postprocessing)throw Error('Expected HDR off via real B toggle')
        if(variant!=='off'&&!display.postprocessing)throw Error('Expected HDR on')
        display.post?.reset()
        const frames=variant==='off'?2:8
        const gl=display.gl
        gl.info.autoReset=false
        let initialError
        for(let i=0;i<frames;i++){
          gl.info.reset();display.render(v.scene,cam);initialError=glState();if(initialError)throw Error('Native GL '+initialError+' '+variant)}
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
    if(name!=='off'){
      const evidence=await page.evaluate(()=>foliageProbe.aoEvidence())
      await writeFile(join(out,name+'-ao-buffer.png'),Buffer.from(evidence.png.split(',')[1],'base64'))
      meta.aoEvidence={roi:evidence.roi,size:evidence.size}
    }
    if(name!=='off'){
      const evidence=await page.evaluate(()=>foliageProbe.alphaEvidence())
      await writeFile(join(out,name+'-alpha-buffer.png'),Buffer.from(evidence.png.split(',')[1],'base64'))
      meta.alphaEvidence={roi:evidence.roi,size:evidence.size}
    }
    cases.push(meta);console.log(name,JSON.stringify({calls:meta.calls,triangles:meta.triangles,enabled:meta.enabled,samples:meta.samples}))
  }
  await capture('off')
  await page.keyboard.press('b')
  await capture('before')
  await capture('after')
  const before=cases[1],after=cases[2]
  assert.deepEqual(before.aoEvidence,after.aoEvidence,'Raw AO changed')
  assert.deepEqual(before.alphaEvidence,after.alphaEvidence,'Surface confidence mask changed')
  assert(before.alphaEvidence.roi.min<0&&before.alphaEvidence.roi.marked>.1,'Actual canopy mask missing')
  assert.equal(before.calls,after.calls);assert.equal(before.triangles,after.triangles)
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  await writeFile(join(out,'proof.json'),JSON.stringify({setup,cases,errors,network},null,2))
  console.log('Native diagnostic complete')
}finally{await browser.close()}
