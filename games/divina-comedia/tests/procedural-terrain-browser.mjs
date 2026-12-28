// Opt-in real Selva material A/B. Same world/seed/camera/climate and actual
// renderer. The extra low-angle camera is a diagnostic, not gameplay policy.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {fresh} from '../src/memoria.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
const out=process.env.TERRAIN_OUTPUT??'dist/procedural-terrain-proof'
mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const results=[]
const chapter=Number(process.env.TERRAIN_CHAPTER??0),samples=Number(process.env.TERRAIN_SAMPLES??3)
assert.ok(Number.isInteger(chapter)&&chapter>=0&&chapter<8);assert.ok(Number.isInteger(samples)&&samples>=1&&samples<=3)
try{
 for(const mode of (process.env.TERRAIN_MODES??'legacy,mapped,default').split(',')){
  const page=await newNativeAudioPage(browser,{viewport:{width:768,height:512},offline:true})
  page.setDefaultTimeout(150000)
  const errors=[],network=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL/.test(m.text()))errors.push(m.text().slice(0,800))})
  page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await page.addInitScript(()=>{let s=0x6f4d2c1;Math.random=()=>{s^=s<<13;s^=s>>>17;s^=s<<5;return (s>>>0)/4294967296};const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=f=>raf(t=>{if(!window.terrainFixtureFrozen){f(t);if(window.terrainFixtureFreezeOnReady&&window.lab?.game?.mode==='play'&&document.querySelector('#loading')?.hidden)window.terrainFixtureFrozen=true}})})
  const url=new URL(pathToFileURL('dist/test-index.html'))
  if(mode==='legacy')url.search='proceduralTerrain=0'
  else if(mode==='procedural')url.search='proceduralTerrain=1&terrainFinish=both'
  else if(mode==='mapped')url.search='terrainFinish=both'
  await page.goto(url.href)
  await page.getByRole('button',{name:'Modo livre',exact:true}).click()
  const loaded=performance.now()
  await page.evaluate(data=>{window.terrainFixtureFreezeOnReady=true;Object.assign(lab.settings,{quality:1,depthOfField:false,motionBlur:false,postprocessing:true,vol:0,music:0,voices:false});document.querySelector('#world').requestPointerLock=undefined;void lab.begin(data)},{...fresh('Prova terreno procedural',true),chapter,seeds:{[chapter]:234890+chapter}})
  await page.waitForFunction(chapter=>lab.game?.i===chapter&&lab.game.mode==='play'&&document.querySelector('#loading').hidden,chapter,{polling:100})
  const startupMs=performance.now()-loaded
  console.log('native',mode,'ready',Math.round(startupMs))
  const frames=await page.evaluate(async({mode,samples,chapter})=>{
    window.terrainFixtureFrozen=true
    const g=lab.game,v=lab.view,d=v.display,cam=v.cam,gl=d.gl,ctx=gl.getContext()
    d.adapt=()=>1;d.scale=1;d.resize(1);d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false})
    if(!d.postprocessing)throw Error('HDR required')
    let terrain
    v.scene.traverse(o=>{if(o.isMesh&&o.geometry.attributes.position?.count===193**2&&o.geometry.attributes.color)terrain=o})
    if(!terrain)throw Error('Actual terrain missing')
    const mat=Array.isArray(terrain.material)?terrain.material[0]:terrain.material
    if((mat.name==='Procedural terrain · mineral layers')!==(['procedural','default'].includes(mode)))throw Error('Incorrect material')
    if(!!mat.userData.terrainWet!==(mode==='mapped'))throw Error('Photo finish must be exclusive to mapped mode')
    const geometry=terrain.geometry,hash=a=>{let h=2166136261;const bytes=new Uint8Array(a.buffer,a.byteOffset,a.byteLength);for(const x of bytes)h=Math.imul(h^x,16777619);return h>>>0}
    const geometryHashes=[geometry.attributes.position,geometry.attributes.normal,geometry.attributes.uv,geometry.attributes.color].map(a=>hash(a.array))
    const facts=()=>JSON.stringify([g.seed,g.p.x,g.p.y,g.p.z,g.p.hp,g.p.mana,g.data.kills,g.mobs.map(m=>[m.id,m.x,m.z,m.hp])])
    const before=facts(),out=[],extension=ctx.getExtension('EXT_disjoint_timer_query_webgl2')
    const original=gl.render,oldAutoReset=gl.info.autoReset
    let shaderMaps=null
    // The actual material hook was compiled by the real renderer. Inspect the
    // native program uniforms without mutating its maps or pass selection.
    const properties=gl.properties?.get(mat)?.uniforms
    if(properties)shaderMaps=Object.entries(properties).filter(([k,u])=>['map','normalMap','roughnessMap','terrainTrailColor','terrainRockColor','terrainTrailNormal','terrainRockNormal','terrainTrailRoughness','terrainRockRoughness'].includes(k)&&u?.value?.isTexture).map(([k,u])=>({name:k,data:!!u.value.isDataTexture,width:u.value.image.width,height:u.value.image.height}))
    const hours=[23,17,16,2,7,11,21,10]
    const time=((12-hours[chapter]+24)%24)*75
    const frames=[{weather:'dry',rain:0,time},{weather:'wet',rain:.58,time:time+3}]
    try{
      const lowZ=chapter===0?10:([16,22,28,34,10,-12,-18,-24].find(z=>{const x=g.field.path(z);return g.field.depth(x,z)<.03&&!g.field.bridge(x,z)&&!g.field.bridge(x,z-3)})??10)
      for(const condition of frames){
        g.climate.set(condition.weather==='dry'?'clear':'rain')
        g.climate.update(condition.time)
        g.environment.update(60,g.climate.state.rain)
        v.age=3.1
        for(const [label,z,offset,h,look] of (samples===1?[['path-low',lowZ,.15,.8,4],['scene',10,-.7,1.65,12]]:[['path-low',lowZ,.15,.8,4],['edge-low',7,1.65,.9,5],['scene',10,-.7,1.65,12]])){
          const x=g.field.path(z)+offset,tx=g.field.path(z-look)+offset*.25
          cam.position.set(x,g.field.height(x,z)+h,z)
          cam.lookAt(tx,g.field.height(tx,z-look)+.12,z-look)
          cam.updateMatrixWorld(true)
          v.cast.draw(3.1,cam,true,-1,0)
          v.animateLevel(3.1,0,cam)
          d.post.reset();d.present(v.scene,undefined,undefined,cam);d.present(v.scene,undefined,undefined,cam)
          // Daylight prepares the actual sun transform during present. Read
          // after that draw, not the previous frame's stale light position.
          const light=[];v.scene.traverse(o=>{if(o.isLight)light.push([o.type,o.position.toArray(),o.intensity,o.color.getHex()])})
          const cpu=[],gpu=[],draws=[],passes=[];let png
          for(let sample=0;sample<samples;sample++){
            // Reflection refresh cadence depends on prior display frames.
            // Admit an identical full reflection and shadow refresh on both
            // measured variants instead of comparing a refresh to a skip.
            v.scene.traverse(o=>{if(o.material?.uniforms?.mirrorActive)o.material.uniforms.mirrorActive.value=0})
            v.animateLevel.daylight?.invalidate()
            let query=null
            if(extension&&!ctx.getQuery(extension.TIME_ELAPSED_EXT,ctx.CURRENT_QUERY)){query=ctx.createQuery();ctx.beginQuery(extension.TIME_ELAPSED_EXT,query)}
            gl.info.autoReset=false;gl.info.reset()
            const pass=[]
            gl.render=function(root,eye){
              const before={...gl.info.render},target=gl.getRenderTarget(),name=target?.texture?.name||'canvas'
              const result=original.call(gl,root,eye)
              pass.push({name,calls:gl.info.render.calls-before.calls,triangles:gl.info.render.triangles-before.triangles})
              return result
            }
            const begin=performance.now()
            try{d.present(v.scene,undefined,undefined,cam)}finally{gl.render=original;if(query)ctx.endQuery(extension.TIME_ELAPSED_EXT)}
            cpu.push(performance.now()-begin);draws.push({...gl.info.render});passes.push(pass)
            // Read an actual frame after the measured draw, then collect the
            // asynchronous timer only if the backend advertises a valid one.
            const pixel=new Uint8Array(4);ctx.readPixels(384,256,1,1,ctx.RGBA,ctx.UNSIGNED_BYTE,pixel)
            if(sample===samples-1)png=gl.domElement.toDataURL('image/png')
            if(query){const end=performance.now()+3000;while(!ctx.getQueryParameter(query,ctx.QUERY_RESULT_AVAILABLE)&&performance.now()<end)await new Promise(r=>setTimeout(r,25));if(!ctx.getParameter(extension.GPU_DISJOINT_EXT)&&ctx.getQueryParameter(query,ctx.QUERY_RESULT_AVAILABLE))gpu.push(ctx.getQueryParameter(query,ctx.QUERY_RESULT)/1e6);ctx.deleteQuery(query)}
          }
          out.push({weather:condition.weather,label,png,cpu,gpu,draws,passes,textureCount:gl.info.memory.textures,geometries:gl.info.memory.geometries,
            programs:gl.info.programs.length,weatherState:{hour:g.climate.state.hour,rain:g.climate.state.rain,wet:g.environment.wet,day:g.climate.state.day},camera:[...cam.position.toArray(),...cam.quaternion.toArray()],light,geometryHashes,gameplaySame:facts()===before,
            material:mat.type,materialName:mat.name,shaderMaps,authority:before,glError:ctx.getError()})
        }
      }
    }finally{gl.render=original;gl.info.autoReset=oldAutoReset}
    return out
  },{mode,samples,chapter})
  for(const f of frames){assert.equal(f.glError,0);assert.ok(f.gameplaySame);writeFileSync(out+'/'+mode+'-'+f.weather+'-'+f.label+'.png',Buffer.from(f.png.split(',')[1],'base64'));delete f.png}
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  results.push({mode,startupMs,frames})
  writeFileSync(out+'/metrics.json',JSON.stringify(results,null,2))
  console.log(mode,frames.map(({weather,label,cpu,gpu,textureCount})=>({weather,label,cpu,gpu,textureCount})))
  await page.close()
 }
 if(results.length>1)for(const {frames} of results.slice(1))for(let i=0;i<results[0].frames.length;i++){
  const a=results[0].frames[i],b=frames[i]
  for(const key of ['camera','geometryHashes','weatherState','light','authority'])assert.deepEqual(a[key],b[key],key)
  assert.deepEqual(a.draws.map(x=>[x.calls,x.triangles]),b.draws.map(x=>[x.calls,x.triangles]))
 }
}finally{await browser.close()}
