import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
import {resolve,join} from 'node:path'
import {mkdirSync,writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {fresh} from '../games/divina-comedia/src/memoria.js'
const [html,folder]=process.argv.slice(2);mkdirSync(folder,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--enable-webgl','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const runs=[]
try{
 for(const arm of ['legacy','continuous']){
  const page=await newNativeAudioPage(browser,{viewport:{width:840,height:560},offline:true}),errors=[]
  page.setDefaultTimeout(150000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop/.test(m.text()))errors.push(m.text().slice(0,1000))})
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  await page.addInitScript(()=>{
   const raf=requestAnimationFrame.bind(window)
   window.requestAnimationFrame=fn=>raf(t=>{if(window.still)return;fn(t);if(window.arm&&!lab.film&&lab.game?.mode==='play'&&document.querySelector('#loading').hidden)window.still=true})
   Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
  })
  const u=pathToFileURL(resolve(html));u.searchParams.set('matter','2');u.searchParams.set('rootChart',arm);u.searchParams.set('barkPeel','v3')
  await page.goto(u.href)
  await page.getByRole('button',{name:'Campanha',exact:true}).click()
  await page.evaluate(data=>{Object.assign(lab.settings,{quality:2,third:false,postprocessing:true,vol:0,music:0,voices:false,depthOfField:false,motionBlur:false});window.arm=true;void lab.begin(data)},{...fresh('Cascas'),origin:'fire',difficulty:.57,seeds:{0:234890,1:234891}})
  await page.waitForFunction(()=>lab.game&&document.querySelector('#loading').hidden,null,{polling:100})
  if(await page.evaluate(()=>!!lab.film))await page.keyboard.press('Space')
  await page.waitForFunction(()=>window.still,null,{polling:100})
  const meta=await page.evaluate(()=>{
   const game=lab.game,v=lab.view,d=v.display,ctx=d.gl.getContext()
   const index=game.scenery.findIndex(o=>['tree','cypress'].includes(o.kind)&&Math.abs(o.x-16.253918)<.0001&&Math.abs(o.z-1.124375)<.0001)
   const tree=game.scenery[index];if(!tree)throw Error('Missing actual tree')
   const owned=game.forestVisit.tree(index),[data,indices,profile]=owned.model.wood[0],ring=profile.rootUnion.inner
   const mats=new Map()
   v.scene.traverse(o=>{const ms=Array.isArray(o.material)?o.material:[o.material];for(const m of ms)if(m?.name==='PBR / forest-bark'&&!mats.has(m))mats.set(m,{prior:m.onBeforeCompile,key:m.customProgramCacheKey})})
   if(!mats.size)throw Error('Missing live PBR bark materials')
   d.adapt=()=>1;d.scale=1;d.resize(1);d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false})
   game.climate.set('clear');const phase=((12-(game.field.spec.hour??9)+24)%24)*(game.field.spec.daySeconds??360)/24
   const weather=game.climate.update(phase);game.environment.update(60,0);weather.windTravel=6;v.age=6
   const cam=v.cam;cam.fov=45;cam.updateProjectionMatrix()
   cam.position.set(16.770463586696003,3.01553568501,.5700996684533632)
   cam.quaternion.set(.0026756171356599728,.9889244051563885,-.01796263934565241,.1473048049004669)
   cam.updateMatrixWorld(true)
   for(let i=0;i<10;i++)v.animateLevel(6,0,cam,false)
   v.animateLevel.daylight.invalidate();d.post.reset();d.gl.info.autoReset=false
   window.chartShot=(mode,wide=false)=>{
    if(wide){cam.fov=58;cam.updateProjectionMatrix();cam.position.set(tree.x+tree.r+2.5,tree.y+1.1,tree.z);cam.lookAt(tree.x,tree.y+.65,tree.z);cam.updateMatrixWorld(true);for(let i=0;i<10;i++)v.animateLevel(6,0,cam,false)}
    for(const [m,{prior,key}] of mats){
     m.onBeforeCompile=mode==='lit'?prior:function(shader,renderer){
      prior.call(this,shader,renderer)
      const geometry='#include <normal_fragment_begin>',opaque='#include <opaque_fragment>'
      if(!shader.fragmentShader.includes(geometry)||!shader.fragmentShader.includes(opaque))throw Error('Missing diagnostic shader marker')
      shader.fragmentShader=shader.fragmentShader.replace(geometry,geometry+'\n vec3 chartGeomNormal=normal;')
      const value=mode==='albedo'?'diffuseColor.rgb':mode==='normal'?'normal*.5+.5':'chartGeomNormal*.5+.5'
      shader.fragmentShader=shader.fragmentShader.replace(opaque,'outgoingLight='+value+';\n'+opaque)
     }
     m.customProgramCacheKey=mode==='lit'?key:function(){return key.call(this)+'-chart-diagnostic-'+mode}
     m.needsUpdate=true
    }
    d.post.reset();d.gl.info.reset();d.render(v.scene,cam);ctx.finish()
    if(ctx.getError()!==ctx.NO_ERROR)throw Error('Native GL error')
    return {camera:[...cam.position,...cam.quaternion,cam.fov],...d.gl.info.render,shot:d.gl.domElement.toDataURL('image/png')}
   }
   return {pos:[tree.x,tree.y,tree.z,tree.r],seed:game.seed,weather:[weather.hour,weather.rain,weather.wind,weather.cloud],backend:ctx.getParameter(ctx.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),vJoin:data[ring[0]*5+4],vStructural:data[profile.rootUnion.upper[0][0]*5+4],vFirst:profile.rootOpticalV?profile.rootOpticalV[profile.rootOpticalV.indexOf(profile.rootUnion.upper[0][0])+1]:data[profile.rootUnion.upper[0][0]*5+4],materials:mats.size,triangles:owned.model.stats.triangles,rootIds:profile.bark.panels.filter(p=>p.surface==='buttress').map(p=>p.id)}
  })
  console.log(arm,meta)
  const rows=[]
  for(const mode of ['lit','albedo','normal','geometry','root-wide']){
   const {shot,...row}=await page.evaluate(mode=>chartShot(mode==='root-wide'?'lit':mode,mode==='root-wide'),mode)
   writeFileSync(join(folder,arm+'-'+mode+'.png'),Buffer.from(shot.split(',')[1],'base64'));rows.push({mode,...row});console.log(arm,mode,row.calls,row.triangles)
   assert.deepEqual(errors,[])
  }
  runs.push({arm,meta,rows});await page.close()
 }
 assert.equal(runs[0].meta.vJoin,runs[1].meta.vJoin)
 assert.ok(runs[0].meta.vFirst>runs[0].meta.vJoin&&runs[1].meta.vFirst<runs[1].meta.vJoin)
 for(const key of ['pos','seed','weather','triangles','rootIds','vStructural'])assert.deepEqual(runs[0].meta[key],runs[1].meta[key])
 for(let j=0;j<5;j++)assert.deepEqual(runs[0].rows[j].camera,runs[1].rows[j].camera)
 writeFileSync(join(folder,'receipt.json'),JSON.stringify(runs,null,2));console.log('PASS native UV diagnostic')
}finally{await browser.close()}
