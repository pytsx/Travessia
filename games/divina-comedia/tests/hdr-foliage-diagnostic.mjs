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
import {layerFogGLSL} from '../../../engine/src/layered-fog.js'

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
  const setup=await page.evaluate(layeredOptics=>{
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
    const marked=new Map()
    // Diagnostic only. Encode confidence in the existing HDR color alpha,
    // which current world HDR passes never consume. Set after premultiplication
    // to leave RGB/shadows/cutout/depth unchanged. Opaque built-in cutouts only;
    // ordinary transparent/additive materials are never patched.
    function markCutouts(confidence){
      const selected=new Set()
      v.scene.traverse(o=>{if(!o.isMesh)return
        for(const m of Array.isArray(o.material)?o.material:[o.material]){
          if(m?.alphaTest>0&&!m.transparent&&m.blending===1&&m.depthWrite&&m.colorWrite&&
              (m.isMeshLambertMaterial||m.isMeshPhongMaterial||m.isMeshStandardMaterial||m.isMeshBasicMaterial))selected.add(m)
        }
      })
      if(!selected.size)throw Error('No actual authored opaque cutouts')
      for(const material of selected){
        if(!marked.has(material))marked.set(material,{hook:material.onBeforeCompile,key:material.customProgramCacheKey})
        const {hook,key}=marked.get(material),priorKey=key.call(material)
        material.customProgramCacheKey=()=>priorKey+'-diagnostic-ao-confidence-'+confidence
        material.onBeforeCompile=function(shader,renderer){
          hook.call(this,shader,renderer)
          const marker='#include <dithering_fragment>'
          if(!shader.fragmentShader.includes(marker))throw Error('Missing cutout metadata output seam')
          shader.fragmentShader=shader.fragmentShader.replace(marker,marker+'\ngl_FragColor.a='+confidence.toFixed(2)+';')
        }
        material.needsUpdate=true
      }
      return [...selected].map(m=>({name:m.name,type:m.type,alphaTest:m.alphaTest,shadow:m.shadowSide}))
    }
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
          const a=data[(y*w+x)*4+3],i=((h-1-y)*w+x)*4,q=Math.round(Math.max(0,Math.min(1,a))*255)
          image.data.set([q,q,q,255],i)
          if(x<w*.45&&y>h*.4){min=Math.min(min,a);max=Math.max(max,a);sum+=a;n++;if(a<.5)marked++}
        }
        pixels.putImageData(image,0,0)
        return {png:canvas.toDataURL(),roi:{min,max,mean:sum/n,marked:marked/n},size:[w,h]}
      },
      render(variant){
        let markedMaterials=[]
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
          if(['edge-confidence','fog-confidence','layer-confidence','layer-tight'].includes(variant)){
            // Unsupported local tangent plane: a 2x2 depth quad spanning
            // surfaces beyond the actual world-space radius is not reliable AO.
            change('obscurance','gl_FragColor=vec4(1.-ao,d,0.,1.);',
              (variant==='layer-tight'?'ao*=1.-smoothstep(radius*.15,radius*.65,max(abs(gradient.x),abs(gradient.y)));':'ao*=1.-smoothstep(radius*.4,radius*1.5,max(abs(gradient.x),abs(gradient.y)));')+'\n  gl_FragColor=vec4(1.-ao,d,0.,1.);')
          }
          if(variant==='fog-confidence'){
            // Native exponential depth transmittance. Attenuate post-AO
            // contrast in proportion to the directly visible surface signal.
            // This is a diagnostic approximation for non-layered weather.
            p.u.diagnosticFogDensity={value:v.scene.fog.density}
            change('temporal','uniform vec4 layerFogBase;',
              'uniform vec4 layerFogBase;\nuniform float diagnosticFogDensity;')
            change('temporal','if(layerFogShape.x>0.)shade=mix(shade,1.,layerFogShape.x*smoothstep(layerFogShape.y,layerFogBase.y*.70,d));',
              'if(layerFogShape.x>0.)shade=mix(shade,1.,layerFogShape.x*smoothstep(layerFogShape.y,layerFogBase.y*.70,d));\n    else shade=mix(1.,shade,exp(-diagnosticFogDensity*diagnosticFogDensity*d*d));')
          }
          if(variant==='layer-confidence'||variant==='layer-tight'){
            // Reuse the exact engine optical shader, same render-scoped
            // uniforms (including world offset and height), no duplicate fog.
            p.u.diagnosticEyeWorld={value:cam.matrixWorld.clone()}
            p.u.diagnosticInverseProjection={value:cam.projectionMatrixInverse.clone()}
            p.u.diagnosticShift={value:cam.position.clone()}
            change('temporal','uniform vec4 layerFogShape;\nuniform vec4 layerFogBase;',
              layeredOptics+'\nuniform mat4 diagnosticEyeWorld,diagnosticInverseProjection;\nuniform vec3 diagnosticShift;')
            change('temporal','if(layerFogShape.x>0.)shade=mix(shade,1.,layerFogShape.x*smoothstep(layerFogShape.y,layerFogBase.y*.70,d));',
              'if(layerFogShape.x>0.){vec4 local=diagnosticInverseProjection*vec4((source-diagnosticShift.xy)*2.-1.,unpackZ(z)*2.-1.,1.);vec3 world=(diagnosticEyeWorld*vec4(local.xyz/local.w,1.)).xyz;vec3 eye=diagnosticEyeWorld[3].xyz;float opacity=layeredFogFactor(world,eye,d);shade=mix(1.,shade,1.-opacity);}')
          }
          if(variant==='alpha-confidence'||variant==='alpha-zero'){
            markedMaterials=markCutouts(variant==='alpha-confidence'?.20:0)
            // Full-resolution exact source sample. Existing half-resolution AO
            // remains untouched, preserving all ground/opaque contact shading.
            // Test both partial confidence and the selective zero oracle.
            change('temporal','shade=mix(ao.r,1.,smoothstep(.035,.17,abs(d-ao.g)/max(d,.01)));',
              'shade=mix(ao.r,1.,smoothstep(.035,.17,abs(d-ao.g)/max(d,.01)));\n    float confidence=clamp(texelFetch(frame,clamp(ivec2(source*vec2(textureSize(frame,0))),ivec2(0),textureSize(frame,0)-1),0).a,0.,1.);\n    shade=mix(1.,shade,confidence);')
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
        for(let i=0;i<frames;i++){
          if(display.post?.u.diagnosticShift){
            const steps=[[.0625,-1/6],[-.1875,1/6],[.3125,-7/18],[-.3125,-1/18],[.1875,5/18],[-.0625,-5/18],[.4375,1/18],[-.4375,7/18]]
            const [dx,dy]=steps[display.post.samples%8];display.post.u.diagnosticShift.value.set(dx/gl.domElement.width,dy/gl.domElement.height,0)
          }
          gl.info.reset();display.render(v.scene,cam);initialError=glState();if(initialError)throw Error('Native GL '+initialError+' '+variant)}
        return {variant,enabled:display.postprocessing,settings:lab.settings.postprocessing,
          same:initial===state(),frames,world:[gl.domElement.width,gl.domElement.height],
          samples:display.post?.samples??0,targetSamples:display.post?.world.samples??null,
          calls:gl.info.render.calls,triangles:gl.info.render.triangles,memory:{...gl.info.memory},
          gl:glState(),markedMaterials,state:JSON.parse(state())}
      }}
    return {chosen,initial:JSON.parse(initial),hdr:display.postprocessing}
  },layerFogGLSL)
  console.log('Native scene ready',JSON.stringify(setup))
  if(setup.hdr)await page.keyboard.press('b')
  const cases=[]
  async function capture(name){
    const meta=await page.evaluate(name=>foliageProbe.render(name),name)
    assert.ok(meta.same&&meta.gl===0,JSON.stringify(meta))
    await page.locator('#world').screenshot({path:join(out,name+'.png')})
    if(['stock','no-ao','edge-confidence','fog-confidence','layer-confidence','layer-tight'].includes(name)){
      const evidence=await page.evaluate(()=>foliageProbe.aoEvidence())
      await writeFile(join(out,name+'-ao-buffer.png'),Buffer.from(evidence.png.split(',')[1],'base64'))
      meta.aoEvidence={roi:evidence.roi,size:evidence.size}
    }
    if(process.argv.includes('--alpha')&&name!=='off'){
      const evidence=await page.evaluate(()=>foliageProbe.alphaEvidence())
      await writeFile(join(out,name+'-alpha-buffer.png'),Buffer.from(evidence.png.split(',')[1],'base64'))
      meta.alphaEvidence={roi:evidence.roi,size:evidence.size}
    }
    cases.push(meta);console.log(name,JSON.stringify({calls:meta.calls,triangles:meta.triangles,enabled:meta.enabled,samples:meta.samples}))
  }
  await capture('off')
  await page.keyboard.press('b')
  await capture('stock')
  if(process.argv.includes('--alpha')){await capture('alpha-confidence');await capture('alpha-zero')}
  else if(process.argv.includes('--layer')){await capture('layer-confidence');await capture('layer-tight')}
  else if(process.argv.includes('--candidate')){await capture('edge-confidence');await capture('fog-confidence')}
  else {await capture('no-ao');await capture('no-ao-no-history');await capture('no-ao-no-tone')}
  if(process.argv.includes('--msaa'))await capture('msaa')
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  await writeFile(join(out,'proof.json'),JSON.stringify({setup,cases,errors,network},null,2))
  console.log('Native diagnostic complete')
}finally{await browser.close()}
