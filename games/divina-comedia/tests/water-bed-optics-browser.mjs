// Native offline normal campaign, same scene/geometry/time/cameras. The
// test-only rollback toggles only optical shader define and blend; the
// negative control temporarily removes the native water, revealing the
// actual existing bed. No new product draw/pass or replacement geometry.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fresh,key} from '../src/memoria.js'
const out=resolve(process.env.WATER_OPTICS_PROOF_DIR??'dist/water-bed-optics-proof');mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const chapters=process.env.WATER_OPTICS_ONLY?[Number(process.env.WATER_OPTICS_ONLY)]:[0,1,5],results=[]
try{
 for(const i of chapters){
  const page=await newNativeAudioPage(browser,{viewport:{width:860,height:540},offline:true}),errors=[],network=[]
  page.setDefaultTimeout(150000)
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|CONTEXT_LOST_WEBGL|VALIDATE_STATUS false|feedback loop/i.test(m.text()))errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  const data={...fresh('Prova agua real'),chapter:i,origin:'fire',seeds:{[i]:234890,0:234890}}
  await page.addInitScript(({data,k})=>{
   localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]))
   localStorage.setItem('comedia.settings',JSON.stringify({quality:1,postprocessing:true,third:false,vol:0,music:0,voices:false}))
   const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(function tick(t){if(window.waterOpticsFixtureFrozen)raf(tick);else fn(t)})
   Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true})
  },{data,k:key(data.name,false)})
  await page.goto(pathToFileURL(resolve('dist/test-index.html')).href);assert.equal(new URL(page.url()).search,'')
  await page.getByRole('button',{name:'Campanha',exact:true}).click()
  await page.getByRole('button',{name:/^Continuar · /}).click()
  await page.waitForFunction(i=>lab.game?.i===i&&document.querySelector('#loading').hidden,i,{polling:50})
  await page.keyboard.press('Space')
  await page.waitForFunction(()=>lab.game?.mode==='play'&&!document.querySelector('#hud').hidden,null,{polling:50})
  const result=await page.evaluate(async()=>{
   window.waterOpticsFixtureFrozen=true
   const g=lab.game,v=lab.view,scene=v.scene,cam=v.cam,d=v.display,gl=d.gl,ctx=gl.getContext(),f=g.field,rig=v.animateLevel.daylight
   if(g.data.free)throw Error('Expected normal published campaign')
   const waters=[];scene.traverse(o=>{if(o.name==='Water')waters.push(o)})
   if(waters.length!==1)throw Error('Expected one native water surface, got '+waters.length)
   const w=waters[0],m=w.material,u=m.uniforms,profile=u.waterBedOptics?.value.clone(),scale=u.causticScale?.value
   if(!profile||!m.transparent||m.defines.WATER_BED_OPTICS!==1||!m.depthWrite||!d.post)throw Error('Default authored water optics or HDR unavailable')
   // Historical v1 regression: native campaign now authors v2. Restore
   // only the historical optical recipe and neutralize the new opaque-bed
   // receiver in this test fixture; the v2 native proof lives separately.
   if(m.defines.WATER_DEPTH_OPTICS===1){
     delete m.defines.WATER_DEPTH_OPTICS;m.needsUpdate=true
     const old=g.i===0?[.93,.68,2.25,.29]:g.i===1?[.58,1.16,2.6,.14]:[.96,.55,2.1,.31]
     profile.set(...old);scene.traverse(o=>{if(o.geometry?.attributes?.waterBedDepth)for(const mat of [o.material].flat()){
       const table=gl.properties.get(mat)?.uniforms;if(table?.bedLightOptics){table.bedLightOptics.value.x=0;table.bedLightOptics.value.y=0;table.bedLightStrength.value=0}
     }})
   }
   const uniforms=()=>({rain:u.rain.value,overcast:u.overcast.value,night:u.night.value,waterLight:u.waterLight.value,glow:u.glow.value.toArray(),starDir:u.starDir.value.toArray(),swell:u.swell.value,clock:u.clock.value,mirrorActive:u.mirrorActive.value,reflective:!!u.mirrorMap.value})
   d.adapt=()=>1;d.scale=1;d.resize(1);d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false})
   const hash=a=>{let h=2166136261;for(const b of new Uint8Array(a.buffer,a.byteOffset,a.byteLength))h=Math.imul(h^b,16777619);return h>>>0}
   const facts=()=>JSON.stringify({height:hash(f.heights),position:hash(w.geometry.attributes.position.array),depth:hash(w.geometry.attributes.depth.array),bounds:f.bounds,obstacles:g.obstacles.map(o=>[o.kind,o.x,o.y,o.z,o.r,o.h]),p:[g.p.x,g.p.y,g.p.z,g.p.hp,g.p.mana,g.data.kills,g.data.spells],count:g.character.terrainCount})
   const before=facts(),frames=[],targets=[],submissions=[],samples=[]
   const oldRender=gl.render,oldTarget=gl.setRenderTarget
   gl.setRenderTarget=function(t,...a){if(t?.texture?.name)targets.push(t.texture.name);return oldTarget.call(this,t,...a)}
   gl.render=function(root,eye){
    const target=gl.getRenderTarget(),native=root===scene&&eye===cam
    const r=oldRender.call(this,root,eye)
    if(native)submissions.push({...gl.info.render,target:target?.texture?.name??'canvas'})
    return r
   }
   // A real bank viewpoint, selected from the native layout. Water's surface
   // occupies the near half of the image while the opposite bank remains
   // visible and allows matching reflected scenery.
   function site(){
    let chosen
    for(const x of [8,12,-8,-12,18,-18,25,-25])for(const sign of [1,-1]){
     if(chosen)continue
     const z=f.river(x)+sign*(f.radius(x)+.6),y=f.height(x,z)+1.66
     if(f.depth(x,z)>0||g.obstacles.some(o=>Math.hypot(o.x-x,o.z-z)<o.r+.7))continue
     const lx=x+(x>0?2:-2),lz=f.river(lx)
     cam.position.set(x,y,z);cam.lookAt(lx,f.surface(lx)-.05,lz);cam.updateMatrixWorld(true)
     const picked=[]
     for(let a=-2.5;a<=2.5;a+=.35)for(let b=-1.6;b<=1.6;b+=.3){
      const px=lx+a,pz=f.river(px)+b,depth=f.depth(px,pz)
      if(depth<.22||depth>.85)continue
      const q=cam.position.clone().set(px,f.surface(px)+.025,pz).project(cam)
      if(Math.abs(q.x)<.86&&Math.abs(q.y)<.86&&q.z>0&&q.z<1)picked.push({x:px,z:pz,depth,screen:[q.x,q.y]})
     }
     if(picked.length>55)chosen={x,z,y,lx,lz,picked}
    }
    if(!chosen)throw Error('No suitable actual riverbank viewpoint')
    cam.position.set(chosen.x,chosen.y,chosen.z);cam.lookAt(chosen.lx,f.surface(chosen.lx)-.05,chosen.lz);cam.updateMatrixWorld(true)
    return chosen
   }
   const view=site(),camera=[...cam.position.toArray(),...cam.quaternion.toArray(),cam.fov]
   const profileMode=(mode)=>{
    const enable=mode!=='legacy'
    if(enable!==!!m.defines.WATER_BED_OPTICS){if(enable)m.defines.WATER_BED_OPTICS=1;else delete m.defines.WATER_BED_OPTICS;m.transparent=enable;m.needsUpdate=true}
    u.waterBedOptics.value.copy(profile);if(mode==='transmit')u.waterBedOptics.value.w=0
    w.visible=mode!=='bed'
   }
   function climate(name,time){
    g.climate.set(name);const state=g.climate.update(time);g.environment.update(60,state.rain);return {hour:state.hour,rain:state.rain,day:state.day,storm:state.storm}
   }
   function capture({mode,label,clock,hdr,state}){
    if(d.postprocessing!==hdr){d.setPostprocessing(hdr);d.resize(1)}
    profileMode(mode);v.age=clock;v.animateLevel(clock,0,cam)
    // The game clock stays fixed while wave/caustic phase advances; same
    // time is restored for a matched A/B/C.
    u.clock.value=clock
    rig.invalidate();d.post?.reset();targets.length=0;submissions.length=0
    ctx.finish();const t=performance.now()
    const count=hdr?4:2
    for(let j=0;j<count;j++)d.render(scene,cam)
    ctx.finish();const elapsed=performance.now()-t,png=gl.domElement.toDataURL('image/png'),width=gl.domElement.width,height=gl.domElement.height
    const rgba=new Uint8Array(width*height*4);ctx.readPixels(0,0,width,height,ctx.RGBA,ctx.UNSIGNED_BYTE,rgba)
    const points=view.picked.map(({screen})=>{
     const x=Math.round((screen[0]*.5+.5)*(width-1)),y=Math.round((screen[1]*.5+.5)*(height-1)),at=4*(y*width+x)
     return [...rgba.slice(at,at+3)]
    })
    const luma=p=>p[0]*.2126+p[1]*.7152+p[2]*.0722
    const sum=submissions.reduce((a,r)=>({calls:a.calls+r.calls,triangles:a.triangles+r.triangles}),{calls:0,triangles:0})
    const rec={mode,label,hdr,state,clock,camera,points,mean:points.reduce((s,p)=>s+luma(p),0)/points.length,elapsed,count,submissions:submissions.slice(),sum,targets:[...new Set(targets)],memory:{geometries:gl.info.memory.geometries,textures:gl.info.memory.textures},physicalUnchanged:before===facts(),uniforms:uniforms(),transparent:m.transparent,gl:ctx.getError(),png}
    frames.push(rec);return rec
   }
   // Authored 75 seconds per hour, move the native clock forward to noon.
   const noon=((12-f.spec.hour+24)%24)*75 || 1800
   const day=climate('clear',noon)
   if(day.rain!==0||Math.abs(day.hour-12)>.01)throw Error('Expected clear normal noon '+JSON.stringify(day))
   for(const mode of ['legacy','transmit','default','bed'])capture({mode,label:'clear',clock:3.15,hdr:false,state:day})
   if(g.i===0){
    // Negative control for animating caustic energy itself: remove caustics
    // at each time, not just compare two moving-water screenshots.
    for(const mode of ['transmit','default'])capture({mode,label:'animated',clock:3.92,hdr:false,state:day})
   }
   for(const mode of ['legacy','default'])capture({mode,label:'clear',clock:3.15,hdr:true,state:day})
   if(g.i===0){
    const wet=climate('storm',noon+5)
    for(const mode of ['legacy','transmit','default'])capture({mode,label:'storm',clock:3.15,hdr:false,state:wet})
    const moon=climate('clear',noon+900)
    for(const mode of ['transmit','default'])capture({mode,label:'night',clock:3.15,hdr:false,state:moon})
   }
   try{return {chapter:g.i,free:g.data.free,profile:profile.toArray(),scale,view,frames,physicalUnchanged:before===facts()}}finally{profileMode('default');gl.render=oldRender;gl.setRenderTarget=oldTarget;d.setPostprocessing(true)}
  })
  // All actual screenshots written before assertions to retain causal evidence.
  for(const f of result.frames){writeFileSync(join(out,`${i}-${f.label}-${f.hdr?'hdr':'raw'}-${f.mode}.png`),Buffer.from(f.png.split(',')[1],'base64'));delete f.png}
  results.push({...result,errors,network});writeFileSync(join(out,'receipt.json'),JSON.stringify(results,null,2))
  assert.equal(result.free,false);assert.ok(result.physicalUnchanged);assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  const frame=(label,hdr,mode)=>result.frames.find(f=>f.label===label&&f.hdr===hdr&&f.mode===mode)
  const A=frame('clear',false,'legacy'),B=frame('clear',false,'transmit'),C=frame('clear',false,'default'),bed=frame('clear',false,'bed')
  const dist=(a,b)=>Math.hypot(...a.map((x,j)=>x-b[j]))
  const error=(a,b)=>a.points.reduce((s,p,j)=>s+dist(p,b.points[j]),0)/a.points.length
  const changed=(a,b)=>a.points.filter((p,j)=>dist(p,b.points[j])>2).length
  const proof={n:A.points.length,legacyBedError:error(A,bed),transmittedBedError:error(B,bed),causticGain:C.mean-B.mean,causticChanged:changed(B,C),opticalChanged:changed(A,C)}
  console.log('Native water probe',i,proof)
  assert.ok(proof.opticalChanged>15)
  assert.ok(proof.transmittedBedError<proof.legacyBedError*.95,'actual underlying bed must become more visible')
  if(i===0||i===5)assert.ok(proof.causticChanged>12&&proof.causticGain>.15,'real near-bed light ridges must contribute')
  assert.ok(proof.causticGain<20,'no excessive luminous overlay')
  for(const f of result.frames){assert.equal(f.gl,0);assert.ok(f.physicalUnchanged);assert.deepEqual(f.camera,A.camera);assert.ok(f.uniforms.reflective);if(f.mode!=='bed')assert.equal(f.uniforms.mirrorActive,1)}
  for(const hdr of [false,true]){
   const a=frame('clear',hdr,'legacy'),c=frame('clear',hdr,'default')
   assert.deepEqual(c.targets.sort(),a.targets.sort(),'same native render targets')
   assert.deepEqual(c.sum,a.sum,'same main world draw submissions/triangles')
   assert.deepEqual(c.memory,a.memory,'no extra geometry/textures')
  }
  if(i===0){
   const nB=frame('night',false,'transmit'),nC=frame('night',false,'default'),sB=frame('storm',false,'transmit'),sC=frame('storm',false,'default'),aB=frame('animated',false,'transmit'),aC=frame('animated',false,'default')
   const luma=p=>p[0]*.2126+p[1]*.7152+p[2]*.0722
   const pattern=(a,b)=>a.points.map((p,j)=>luma(p)-luma(b.points[j]))
   const p=pattern(C,B),moved=pattern(aC,aB),delta=p.reduce((s,v,j)=>s+Math.abs(v-moved[j]),0)/p.length
   const gain={clear:C.mean-B.mean,storm:sC.mean-sB.mean,night:nC.mean-nB.mean,patternAnimation:delta}
   console.log('Native caustic weather/clock',gain)
   assert.ok(Math.abs(gain.storm)<gain.clear*.45+.15)
   assert.ok(Math.abs(gain.night)<gain.clear*.45+.15)
   assert.ok(gain.patternAnimation>.2,'caustic pattern has its own temporal movement')
  }
  await page.close()
 }
 console.log('Native campaign water actual bed / caustics / reflection / resource proof PASS')
}finally{await browser.close()}
