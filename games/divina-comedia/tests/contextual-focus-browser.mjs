// Actual Selva, same-buffer lens A/B. No synthetic scene or shader replacement.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {fresh} from '../src/memoria.js'
const out=process.env.FOCUS_PROOF_DIR??'dist/contextual-focus-proof';mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 const page=await newNativeAudioPage(browser,{viewport:{width:920,height:640},offline:true});page.setDefaultTimeout(120000)
 const errors=[],network=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.text().startsWith('focus-case'))console.log(m.text());if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await page.addInitScript(()=>{const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.focusFixtureFrozen)fn(t)})})
 await page.goto(pathToFileURL(process.env.FOCUS_HTML??'dist/test-index.html').href)
 await page.getByRole('button',{name:'Modo livre',exact:true}).click()
 await page.evaluate(data=>{lab.settings.quality=0;document.querySelector('#world').requestPointerLock=undefined;void lab.begin(data)},{...fresh('Prova foco contextual',true),seeds:{0:234890}})
 await page.waitForFunction(()=>lab.game?.mode==='play'&&document.querySelector('#loading').hidden);console.log('Actual Selva ready')
 const result=await page.evaluate(async()=>{
  window.focusFixtureFrozen=true
  const g=lab.game,v=lab.view,d=v.display,p=g.p,cam=v.cam,gl=d.gl,ctx=gl.getContext(),cases=[]
  d.adapt=()=>1;d.scale=1;d.resize(0);lab.settings.focusMode='dynamic';lab.settings.depthOfField=true;lab.settings.motionBlur=false
  d.setOpticalPreferences({focusMode:'dynamic',depthOfField:true,motionBlur:false,reducedMotion:false,paused:false})
  g.climate.advance();g.climate.advance()
  const resolver=d.opticalTargetResolver,original=resolver.sample;let selected
  const realRender=gl.render,passes=[];gl.render=function(root,eye){if(root===d.post?.triangle)passes.push(root.material.name);return realRender.call(this,root,eye)}
  const timer=ctx.getExtension('EXT_disjoint_timer_query_webgl2'),queries=[]
  resolver.sample=function(...args){selected=original.apply(this,args);return selected}
  const place=(x,z)=>{Object.assign(p,{x,z,y:0,vy:0,vx:0,vz:0,support:0,deck:0,moving:0});g.view.reset();v.follow.reset()}
  const facts=()=>JSON.stringify([g.time,p.x,p.z,p.yaw,p.pitch,p.hp,p.mana,g.data.spells])
  const render=()=>{passes.length=0;const before=facts();v.draw(1/60,null);if(before!==facts())throw Error('optics changed aim/gameplay')}
  const targetPoint=actor=>{
   const slot=v.cast.pool.get(actor);if(!slot?.group.parent)throw Error('missing resident rig')
   let best=null
   slot.group.traverse(mesh=>{
    if(!mesh.isMesh||!mesh.visible)return
    const mat=Array.isArray(mesh.material)?mesh.material[0]:mesh.material
    if(!mat?.visible||mat.transparent||mat.depthWrite===false)return
    if(mesh.isSkinnedMesh)mesh.computeBoundingBox();else if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox()
    const box=mesh.isSkinnedMesh?mesh.boundingBox:mesh.geometry.boundingBox;if(!box)return
    const center=box.getCenter(cam.position.clone()).applyMatrix4(mesh.matrixWorld),dims=box.getSize(cam.position.clone()),scale=mesh.getWorldScale(cam.position.clone()),volume=Math.abs(dims.x*dims.y*dims.z*scale.x*scale.y*scale.z)
    if(volume>0&&(!best||volume>best.volume))best={mesh,center,volume,height:Math.abs(dims.y*scale.y)}
   })
   if(!best)throw Error('target has no native mesh')
   const mesh=best.mesh,geometry=mesh.geometry,index=geometry.index,count=Math.floor((index?.count??geometry.attributes.position.count)/3)
   const a=cam.position.clone(),b=a.clone(),c=a.clone(),normal=a.clone(),edge=a.clone(),toward=a.clone(),mid=a.clone()
   let surface=null,score=Infinity
   for(let face=0;face<count;face+=Math.max(1,Math.floor(count/1024))){
    const vertex=(j,out)=>mesh.getVertexPosition(index?index.getX(face*3+j):face*3+j,out).applyMatrix4(mesh.matrixWorld)
    vertex(0,a);vertex(1,b);vertex(2,c);mid.copy(a).add(b).add(c).multiplyScalar(1/3)
    normal.copy(b).sub(a).cross(edge.copy(c).sub(a));toward.copy(cam.position).sub(mid)
    if(normal.dot(toward)<=0||mid.y<best.center.y+best.height*.08)continue
    const cost=Math.abs(mid.x-best.center.x)*2.5+Math.abs(mid.y-best.center.y-best.height*.30)*1.8+toward.length()*.12
    if(cost<score){score=cost;surface=mid.clone()}
   }
   if(!surface)throw Error('no facing native body triangle');return surface
  }
  const lookPoint=(point,offset=0)=>{
   // Explicit fixture gaze input, then the ordinary native follow camera.
   const o=cam.position
   p.yaw=Math.atan2(point.x-o.x,o.z-point.z)+offset
   p.pitch=Math.atan2(point.y-o.y,Math.hypot(point.x-o.x,point.z-o.z))
   g.view.reset();v.follow.reset()
  }
  const lookActor=(actor,offset=0)=>{
   p.yaw=Math.atan2(actor.x-p.x,p.z-actor.z)
   p.pitch=Math.atan2(g.field.height(actor.x,actor.z)+(actor.beast?.55:1.35)-g.eye(p),Math.hypot(actor.x-p.x,actor.z-p.z))
   g.view.reset();v.follow.reset();render()
   const point=targetPoint(actor);lookPoint(point,offset);render();return point
  }
  function read(target,w,h){
   const old=gl.getRenderTarget(),data=new Float32Array(w*h*4)
   try{gl.setRenderTarget(target);ctx.readPixels(0,0,w,h,ctx.RGBA,ctx.FLOAT,data)}finally{gl.setRenderTarget(old)}
   return data
  }
  function evidence(label,compare=true,point=null){
   const post=d.post,index=1-post.index,history=post.history[index],w=history.width,h=history.height
   const meter=read(post.meters[index],1,1),focus=meter[1]>0?1/meter[1]:null
   const png=gl.domElement.toDataURL('image/png'),record={label,focus,activation:meter[2],hostile:meter[3],
    semantic:post.u.semanticFocus.value.toArray(),relation:selected?.relation??null,third:lab.settings.third,
    prompt:g.interact()?.text??null,passes:passes.slice(),spells:g.data.spells,shots:g.shots.length,cast:p.cast,projection:point?.clone().project(cam).toArray()??null,charge:p.charge,formation:!!v.magic.inspectBrasaCharge(),png}
   if(compare){
    const raw=read(history,w,h),world=read(post.world,w,h),old=gl.getRenderTarget(),on=post.u.optics.value.clone()
    const off=new Uint8Array(w*h*4),yes=new Uint8Array(w*h*4)
    const draw=(enabled,buffer)=>{
     post.u.optics.value.copy(on);if(!enabled)post.u.optics.value.x=post.u.optics.value.z=0
     gl.setRenderTarget(null);gl.render(post.triangle,cam);ctx.readPixels(0,0,w,h,ctx.RGBA,ctx.UNSIGNED_BYTE,buffer)
     return gl.domElement.toDataURL('image/png')
    }
    try{
     record.baseline=draw(false,off);record.candidate=draw(true,yes)
     if(timer&&['guide-close','guide-away'].includes(label)){
      for(let sample=0;sample<6;sample++)for(const enabled of sample%2?[true,false]:[false,true]){
       post.u.optics.value.copy(on);if(!enabled)post.u.optics.value.x=post.u.optics.value.z=0
       gl.setRenderTarget(null);const q=ctx.createQuery();ctx.beginQuery(timer.TIME_ELAPSED_EXT,q);realRender.call(gl,post.triangle,cam);ctx.endQuery(timer.TIME_ELAPSED_EXT)
       queries.push({label,enabled,q})
      }
      post.u.optics.value.copy(on)
     }
     const stats={hand:0,handChanged:0,foreground:0,foregroundChanged:0,additive:0,additiveChanged:0,background:0,backgroundChanged:0,eligibleBackground:0,totalChanged:0}
     for(let i=0;i<raw.length;i+=4){
      const changed=yes[i]!==off[i]||yes[i+1]!==off[i+1]||yes[i+2]!==off[i+2]
      if(changed)stats.totalChanged++
      if(raw[i+3]<0){stats.hand++;if(changed)stats.handChanged++}
      else if(focus&&raw[i+3]<=focus/.80){stats.foreground++;if(changed)stats.foregroundChanged++}
      else {stats.background++;if(changed)stats.backgroundChanged++
       const coc=focus?Math.min(on.y,on.x*meter[2]*(1+.18*meter[3])*h*.025*Math.max(0,.8/focus-1/Math.max(raw[i+3],.2))):0
       if(coc>.65&&world[i+3]<=1.025)stats.eligibleBackground++
      }
      if(world[i+3]>1.025){stats.additive++;if(changed)stats.additiveChanged++}
     }
     record.stats=stats
    }finally{post.u.optics.value.copy(on);gl.setRenderTarget(old)}
   }
   record.gl=ctx.getError();cases.push(record);console.log('focus-case',label,record.relation,record.activation,record.focus,record.semantic)
   return record
  }
  const reset=()=>{d.post.reset();resolver.reset()}
  const guide=g.guide,hostile=g.mobs.find(m=>m.hp>0&&!m.boss&&m.beast)??g.mobs.find(m=>m.hp>0&&!m.boss)
  if(!guide||!hostile)throw Error('native Selva actors unavailable')
  const x=g.field.path(34),z=34;place(x,z);Object.assign(guide,{x,z:z-1.45,y:0,vy:0,support:0,deck:0,moving:0})
  lab.settings.third=false;let point=lookActor(guide);reset();render();evidence('guide-close',true,point)
  point=lookActor(guide,.04);reset();render();evidence('guide-region',true,point)
  // Still close enough for actual E prompt, but guide outside attention ROI.
  p.yaw+=.60;g.view.reset();v.follow.reset();reset();render();evidence('guide-away',true,point)
  // Empty sky and ground are never eligible; no general blur even when DoF
  // enabled. Reset only to compare exact established idle state.
  p.pitch=1.15;reset();render();evidence('free-sky')
  p.pitch=-1.10;reset();render();evidence('free-ground')
  // Real hostile on the same authored route, not a synthetic test actor.
  Object.assign(guide,{x:x-4,z:z+1,y:0});Object.assign(hostile,{x,z:z-3,y:0,vy:0,support:0,deck:0,moving:0,stun:0,wait:10,awake:false})
  point=lookActor(hostile,.035);reset();render();evidence('hostile-region',true,point)
  // A real registered batched torch, using its existing authored position.
  const torch=g.scenery.find(o=>o.kind==='torch'&&Math.abs(o.z)<35)
  if(!torch)throw Error('no native torch')
  place(torch.x,torch.z+2)
  p.yaw=0;p.pitch=0;render()
  point=cam.position.clone().set(torch.x,torch.y+.90,torch.z)
  lookPoint(point,.095);reset();render();evidence('torch-region',true,point)
  // 3P genuine view mode and real actor: iterate explicit gaze correction for
  // native shoulder offset, never force or replace the presentation camera.
  lab.settings.third=true;place(x,z);Object.assign(hostile,{x,z:z-1.9,y:0})
  point=lookActor(hostile);for(let i=0;i<2;i++){lookPoint(point);render()}
  reset();render();evidence('hostile-third',true,point)
  // Actual paid charge through the fixed input loop, then native release.
  lab.settings.third=false;place(x,z);Object.assign(guide,{x,z:z-1.6,y:0,vy:0,support:0,deck:0,moving:0})
  g.loadout.reset();g.book.cooldowns.delete('fire');g.equip('fire');p.mana=100;p.wait=0;p.cast=0;p.charge=0
  for(const m of g.mobs){m.stun=20;m.wait=20}
  for(let i=0;i<48;i++)g.tick(1/60,{secondary:true})
  point=lookActor(guide);reset();render();evidence('brasa-charge',true,point)
  for(let i=0;i<4;i++)g.tick(1/60,{secondary:true});render();evidence('brasa-release',true,point)
  // Browser-reported GPU execution times only, if the actual renderer
  // exposes a valid, non-disjoint asynchronous timer extension.
  const gpu={supported:!!timer,measurements:[]}
  if(timer){
   const until=performance.now()+1000
   while(queries.some(x=>!ctx.getQueryParameter(x.q,ctx.QUERY_RESULT_AVAILABLE))&&performance.now()<until)await new Promise(r=>setTimeout(r,20))
   const disjoint=ctx.getParameter(timer.GPU_DISJOINT_EXT)
   gpu.disjoint=disjoint
   for(const x of queries){if(!disjoint&&ctx.getQueryParameter(x.q,ctx.QUERY_RESULT_AVAILABLE))gpu.measurements.push({label:x.label,enabled:x.enabled,ms:ctx.getQueryParameter(x.q,ctx.QUERY_RESULT)/1e6});ctx.deleteQuery(x.q)}
  }
  return {cases,gpu,gl:ctx.getError()}
 })
 for(const c of result.cases){for(const k of ['png','baseline','candidate'])if(c[k]){writeFileSync(out+'/'+c.label+'-'+k+'.png',Buffer.from(c[k].split(',')[1],'base64'));delete c[k]}}
 writeFileSync(out+'/metrics.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result))
 assert.equal(result.gl,0);assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 const by=Object.fromEntries(result.cases.map(c=>[c.label,c]))
 for(const key of ['guide-close','guide-region','hostile-region','torch-region','hostile-third']){
  const c=by[key];assert.ok(c.activation>.5,key+' no semantic activation');assert.ok(c.stats.foreground>100,key+' missing foreground');assert.equal(c.stats.foregroundChanged,0,key+' blurred foreground subject');assert.equal(c.stats.handChanged,0,key+' blurred hands');if(c.stats.eligibleBackground>100)assert.ok(c.stats.backgroundChanged>100,key+' no subtle background blur')
  else {assert.equal(key,'hostile-third','Expected visible distant background');assert.equal(c.stats.totalChanged,0,'Subpixel background must remain sharp')}
 }
 assert.equal(by['guide-close'].relation,'neutral');assert.equal(by['guide-region'].relation,'neutral')
 assert.equal(by['hostile-region'].relation,'hostile');assert.equal(by['torch-region'].relation,'object')
 for(const key of ['guide-away','free-sky','free-ground']){assert.equal(by[key].activation,0,key+' unwanted general focus');assert.equal(by[key].stats.totalChanged,0,key+' altered idle world')}
 assert.ok(by['guide-away'].prompt?.includes('Falar'), 'native talk prompt missing when gaze off')
 assert.ok(by['brasa-charge'].formation&&by['brasa-charge'].charge>.8,'real charged formation missing')
 assert.equal(by['brasa-release'].spells,by['brasa-charge'].spells+1,'native automatic release must be accepted exactly once');assert.ok(by['brasa-release'].cast>0)
 assert.ok(Math.abs(by['torch-region'].semantic[2]-.5)>.02,'actual off-center attention ray not observed')
 for(const c of result.cases)assert.deepEqual(c.passes,['obscurance','meter','highlight','blur','blur','temporal','finish'].map(n=>'Travessia · '+n))
 for(const key of ['brasa-charge','brasa-release']){assert.ok(by[key].stats.additive>100,key+' missing actual HDR additive coverage');assert.equal(by[key].stats.additiveChanged,0,key+' additive VFX blurred');assert.equal(by[key].stats.handChanged,0)}
}finally{await browser.close()}
