// Real normal campaign A/B/C. A is exact baseline test bundle; B compiles
// original collimated V9 from the same C bundle; C uses analytic finite
// optical column and integrated airlight. ID pass samples exact native city
// geometry, not a synthetic castle. It is separate from normal frames.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {resolve,join} from 'node:path'
import {mkdirSync,writeFileSync} from 'node:fs'
import {fresh,key} from '../src/memoria.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
const out=resolve(process.env.FOG_CASTLE_DIR??'proof-castle');mkdirSync(out,{recursive:true})
const cloudDetail=Number(process.env.FOG_CLOUD_DETAIL??0);assert([0,1,2,3].includes(cloudDetail))
const chapter=Number(process.env.FOG_CASTLE_CHAPTER??0),candidate=resolve('dist/test-index.html')
const input=path=>path?resolve(path):null
const assets={A:input(process.env.FOG_BASELINE_HTML),B:input(process.env.FOG_V9_HTML),C2:input(process.env.FOG_C2_HTML),C6:candidate}
const data={...fresh('Atmosfera real'),chapter,origin:'fire',seeds:{0:234890,1:234890}}
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const receipts=[]
const arms=(process.env.FOG_CASTLE_ARMS??'C6').split(',');assert(arms.every(a=>assets[a]),'Provide exact test HTML paths for requested comparison arms')
try{for(const label of arms){const file=assets[label]
 const p=await newNativeAudioPage(browser,{viewport:{width:960,height:640},offline:true}),errors=[],network=[]
 p.setDefaultTimeout(120000);p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text())){errors.push(m.text());console.error(m.text().slice(0,1600))}});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await p.addInitScript(({data,k,old,cloudDetail})=>{window.__fogAirlightOriginal=old;if(!localStorage.getItem(k)){localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]));localStorage.setItem('comedia.settings',JSON.stringify({quality:1,depthOfField:false,motionBlur:false,cloudDetail,postprocessing:true,vol:0,music:0,voices:false}))}const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(function tick(t){if(window.castleFrozen)raf(tick);else fn(t)});Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})},{data,k:key(data.name,false),old:label==='B',cloudDetail})
 const startup=Date.now();await p.goto(pathToFileURL(file).href);await p.getByRole('button',{name:'Campanha',exact:true}).click();await p.getByRole('button',{name:/Continuar ·/}).click()
 await p.waitForFunction(()=>document.querySelector('#loading').hidden)
 for(let i=0;i<5;i++){if(await p.evaluate(()=>lab.game?.mode==='play'&&!document.querySelector('#hud').hidden))break;await p.keyboard.press('Space');await p.waitForTimeout(500)}
 await p.waitForFunction(()=>lab.game?.mode==='play'&&!document.querySelector('#hud').hidden)
 const setup=await p.evaluate(chapter=>{
  window.castleFrozen=true;const g=lab.game,v=lab.view,d=v.display,s=v.scene,gl=d.gl,cam=v.cam,rig=v.animateLevel.daylight,sky=s.getObjectByName('Firmamento'),ctx=gl.getContext()
  if(g.data.free||g.i!==chapter||!d.post)throw Error('Expected normal campaign HDR')
  d.adapt=()=>1;d.scale=1;d.resize(1);d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false})
  const z=-23,x=g.field.path(z),h=g.field.height(x,z)+1.72;cam.position.set(x,h,z);cam.lookAt(x,h+2,z-12);cam.fov=73;cam.updateProjectionMatrix();cam.updateMatrixWorld(true);v.age=3.1
  const city=s.children.filter(o=>o.name==='Cidadela');if(city.length!==2||!city.every(o=>o.isInstancedMesh&&o.material.isMeshBasicMaterial&&o.material.fog&&!o.material.transparent&&o.material.opacity===1&&o.material.depthWrite&&o.material.depthTest))throw Error('City is not the expected opaque native instance geometry')
  const original=JSON.stringify(g.scenery.map(o=>[o.kind,o.x,o.y,o.z,o.h,o.r]))
  const materials=city.map(o=>({name:o.name,count:o.count,triangles:o.geometry.index.count/3,depthWrite:o.material.depthWrite,depthTest:o.material.depthTest,transparent:o.material.transparent,opacity:o.material.opacity,material:o.material.type}))
  let q
  function weather(mode,start){g.climate.set(mode);q=g.climate.update(start+3.5,g.p.x,g.p.z,g.weatherEpoch+start+3.5);for(let t=start+4;t<start+18;t+=.1){q=g.climate.update(t,g.p.x,g.p.z,g.weatherEpoch+t);if(q.flash<.001&&(mode==='clear'?q.rain<.01:mode==='storm'?q.storm>.95:mode==='fog'?q.fog>.95:q.rain>.38&&q.storm<.1))break}g.environment.update(60,q.rain);v.animateLevel(v.age,0,cam);return chapter===1?[q.hour,q.rain,q.storm,q.flash,q.fog]:[q.hour,q.rain,q.storm,q.flash]}
  let drawTrace=[],traceFn=gl.render;gl.render=function(...args){const rt=this.getRenderTarget(),name=rt?.texture?.name??'screen',before=performance.now(),res=traceFn.apply(this,args);const trace={name,ms:performance.now()-before,draws:this.info.render.calls,triangles:this.info.render.triangles,layerHeight:sky.material.uniforms.layerFogShape?.value.w??null,optics:sky.material.uniforms.layerFogOptics?.value.toArray()??null}
    if(rt?.width===1&&rt?.height===1&&name.startsWith('Atmosphere ')){
      // Read the already-bound source in its actual implementation type.
      const type=ctx.getParameter(ctx.IMPLEMENTATION_COLOR_READ_TYPE),format=ctx.getParameter(ctx.IMPLEMENTATION_COLOR_READ_FORMAT)
      if(format===ctx.RGBA&&(type===ctx.FLOAT||type===ctx.HALF_FLOAT||type===ctx.UNSIGNED_BYTE)){
        const a=type===ctx.FLOAT?new Float32Array(4):type===ctx.HALF_FLOAT?new Uint16Array(4):new Uint8Array(4)
        ctx.readPixels(0,0,1,1,format,type,a)
        const half=x=>{let s=(x&32768)?-1:1,e=(x>>10)&31,m=x&1023;return e===0?s*2**-14*m/1024:e===31?Infinity:s*2**(e-15)*(1+m/1024)}
        trace.angularSource=Array.from(a,v=>type===ctx.HALF_FLOAT?half(v):type===ctx.UNSIGNED_BYTE?((v/255)**2/Math.max(.00001,1-(v/255)**2)):v)
        trace.sourceType=type;trace.sourceSize=[rt.width,rt.height]
      }
    }
    drawTrace.push(trace);return res}
  function capture(hdr){d.setPostprocessing(hdr);rig.invalidate();d.post?.reset();drawTrace=[];d.render(s,cam);ctx.finish();return {png:gl.domElement.toDataURL('image/png'),trace:structuredClone(drawTrace),gl:ctx.getError(),textures:gl.info.memory.textures,geometries:gl.info.memory.geometries}}
  function isolation(kind){
   const hidden=s.children.filter(o=>o!==sky&&!city.includes(o)&&!o.isLight).map(o=>[o,o.visible]),oldSky=sky.visible,old=s.background,savedCity=city.map(o=>[o,o.visible,o.material,o.instanceColor]),prepare=rig.prepare
   const diagnostic=[]
   try{rig.prepare=()=>rig.uniforms.solarPixel.value.set(0,0);for(const [o] of hidden)o.visible=false;sky.visible=kind!=='mask'
    if(kind==='sky')for(const o of city)o.visible=false
    if(kind==='mask'){s.background=old?.clone?.().setRGB(0,0,0)??new city[0].material.color.constructor(0);for(const o of city){const m=new o.material.constructor({color:0xffffff,fog:false,transparent:false,depthWrite:true});diagnostic.push(m);o.material=m;o.instanceColor=null}}
    return capture(false)
   }finally{for(const [o,visible] of hidden)o.visible=visible;for(const [o,visible,m,c] of savedCity){o.visible=visible;o.material=m;o.instanceColor=c}sky.visible=oldSky;s.background=old;rig.prepare=prepare;for(const m of diagnostic)m.dispose()}
  }
  window.castleProbe={weather,capture,isolation,world:()=>JSON.stringify(g.scenery.map(o=>[o.kind,o.x,o.y,o.z,o.h,o.r]))===original,metrics:()=>({fog:s.fog.color.toArray(),fogAmount:q?.fog,density:s.fog.density,camera:[...cam.position,...cam.quaternion,cam.fov]})}
  return {materials,camera:[...cam.position,...cam.quaternion,cam.fov]}
 },chapter)
 const rows=[]
 for(const [mode,start] of (chapter===1?[['fog',1080],['storm',1160]]:[['clear',1080],['rain',1120],['storm',1160]])){
  if(process.env.FOG_CASTLE_CLEAR_ONLY==='1'&&mode!=='clear')continue
  const row=await p.evaluate(({mode,start,chapter})=>{const f=castleProbe,state=f.weather(mode,start),metrics=f.metrics(),hdr=f.capture(true),raw=f.capture(false),isolated=chapter===0?{city:f.isolation('city'),sky:f.isolation('sky'),mask:f.isolation('mask')}:null;return {state,metrics,hdr,raw,isolated,world:f.world()}},{mode,start,chapter})
  for(const [name,value] of [['hdr',row.hdr],['raw',row.raw],...Object.entries(row.isolated??{})]){assert.equal(value.gl,0);writeFileSync(join(out,label+'-'+mode+'-'+name+'.png'),Buffer.from(value.png.split(',')[1],'base64'));delete value.png}
  assert(row.world);rows.push({mode,...row});console.log(label,mode,row.state,row.metrics.density)
 }
 assert.deepEqual(errors,[]);assert.deepEqual(network,[]);receipts.push({label,chapter,startup:Date.now()-startup,setup,rows});writeFileSync(join(out,'proof.json'),JSON.stringify(receipts,null,2));await p.close()
}
for(const r of receipts.slice(1)){assert.deepEqual(r.setup,receipts[0].setup);for(let i=0;i<r.rows.length;i++)for(const k of ['mode','state','metrics','world'])assert.deepEqual(r.rows[i][k],receipts[0].rows[i][k],k)}
console.log('ACTUAL OPAQUE CASTLE A/B/C PASS')
}finally{await browser.close()}
