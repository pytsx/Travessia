// Native actual Divina test build, same seed/route/input and native KCC.
// Metrics run through the actual View.camera method; independent visual
// pass uses normal View.draw at 30Hz with two real fixed physics ticks.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {fresh} from '../src/memoria.js'
import * as T from '@travessia/engine/three'
const out=resolve(process.env.TERRAIN_NATIVE_OUT??'dist/terrain-stability-native');mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,
 args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const routes=[{name:'smooth-walk',x:-8,z:-24,yaw:0,run:false},{name:'smooth-run',x:-8,z:-24,yaw:0,run:true},
 {name:'rough-walk',x:-30,z:16,yaw:5.497787143782138,run:false},{name:'rough-run',x:-30,z:16,yaw:5.497787143782138,run:true},
 {name:'rough-impact',x:-30,z:16,yaw:5.497787143782138,run:true,impact:true}]
const results={}
try{
 for(const enabled of [false,true]){
  const name=enabled?'stable':'baseline',page=await newNativeAudioPage(browser,{viewport:{width:768,height:432},offline:true})
  const errors=[],network=[]
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())});page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  page.setDefaultTimeout(120000)
  await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.terrainFixtureFrozen)fn(t)})})
  await page.goto(pathToFileURL(resolve('dist/test-index.html')).href+'?cameraStability='+(enabled?'1':'0'))
  await page.waitForFunction(()=>window.lab)
  await page.evaluate(()=>{lab.settings.quality=0;lab.settings.third=false;lab.settings.motion=true;lab.settings.postprocessing=true;lab.settings.vol=0;lab.settings.music=0;lab.settings.voices=false;document.querySelector('#world').requestPointerLock=undefined})
  await page.getByRole('button',{name:'Modo livre',exact:true}).click()
  await page.evaluate(data=>void lab.begin(data),{...fresh('Terrain stabilization proof',true),chapter:0,seeds:{0:234890}})
  await page.waitForFunction(()=>lab.game?.i===0&&lab.game.mode==='play'&&document.querySelector('#loading').hidden)
  await page.evaluate(enabled=>{
    window.terrainFixtureFrozen=true
    const g=lab.game,v=lab.view,p=g.p,dt=1/60
    if(v.terrainStabilityEnabled!==enabled||!v.display.postprocessing)throw Error('wrong stability/HDR option')
    g.mobs=[];g.friends=[];g.shots=[];g.warnings=[];g.waves=null;g.climate.set('clear')
    for(let i=0;i<30;i++)g.tick(dt,{})
    let stableSample=null,slopeSample=null,gaitSample=null
    if(v.terrainStability){const update=v.terrainStability.update;v.terrainStability.update=function(...args){stableSample=update.apply(this,args);return stableSample}}
    const slopeUpdate=v.cameraSlope.update;v.cameraSlope.update=function(...args){slopeSample=slopeUpdate.apply(this,args);return slopeSample}
    const gaitUpdate=v.cameraGait.update;v.cameraGait.update=function(...args){gaitSample=gaitUpdate.apply(this,args);return gaitSample}
    const actor=()=>[p.x,p.y,p.z,p.support,p.grounded,p.yaw,p.pitch,p.moving,p.travel,p.hp,p.mana,p.energy,p.vy]
    window.terrainProof={
      begin(route){
        Object.assign(p,{x:route.x,z:route.z,y:0,support:0,vx:0,vz:0,vy:0,grounded:true,yaw:route.yaw,pitch:-.08,dash:0,push:null,cycle:0,energy:100,mana:100,hp:p.max,hurt:0})
        g.cameraSupport=null;g.hitFocus.reset();g.playerImpacts.length=0
        g.view.free=false;g.view.yaw=g.view.pitch=0;v.settings.third=false;v.settings.motion=true
        v.follow.reset();v.cameraGait.reset();v.cameraSlope.reset();v.playerImpact.reset();v.terrainStability?.reset();v.chargeTension.reset()
        this.route=route
      },
      frame(index,visual=false,still=false){
        const route=this.route,n=visual?2:1
        for(let i=0;i<n;i++)g.tick(dt,index<20||index>=120?{}:{x:0,z:1,run:route.run})
        if(route.impact&&index===84){p.hurt=0;const hp=p.hp;g.hurt({x:p.x+1,z:p.z-1,hp:1},22);if(!(p.hp<hp))throw Error('expected accepted impact')}
        const before=actor(),aim=g.effectiveAim(),eye=g.eye(p)
        if(visual)v.draw(n*dt,null);else v.camera(dt,null)
        if(JSON.stringify(before)!==JSON.stringify(actor())||JSON.stringify(aim)!==JSON.stringify(g.effectiveAim()))throw Error('camera changed gameplay authority')
        const gl=v.gl.getContext(),cam=v.cam.position
        return {record:{actor:before,aim,eye,support:g.cameraSupport,stable:stableSample,slope:slopeSample,gait:gaitSample,
          impact:g.hitFocus.sample(),composed:v.playerImpact.sample(),phase:g.footfall.phase,material:g.footMaterial,
          position:cam.toArray(),quaternion:v.cam.quaternion.toArray(),reticle:v.follow.presentationAim,
          clearance:cam.y-g.field.height(cam.x,cam.z),firstPerson:!v.outside,hdr:v.display.postprocessing,glError:gl.getError(),contextLost:gl.isContextLost()},
          image:visual?document.querySelector('#world').toDataURL('image/jpeg',.86):null,
          still:visual&&still?document.querySelector('#world').toDataURL('image/png'):null}
      }
    }
  },enabled)
  const traces={}
  for(const route of routes){
    await page.evaluate(route=>terrainProof.begin(route),route)
    const rows=await page.evaluate(()=>Array.from({length:150},(_,i)=>terrainProof.frame(i).record))
    assert.ok(rows.every(r=>r.firstPerson&&r.hdr&&r.glError===0&&!r.contextLost))
    traces[route.name]=rows
    console.log(name,route.name,'native camera samples',rows.length,'grounded',rows.filter(r=>r.actor[4]).length,'min clearance',Math.min(...rows.map(r=>r.clearance)))
  }
  // Separate native rendering proof, same rough sprint route, genuine 30Hz
  // camera/render clock. JPEGs for video, full PNG still in actual frame.
  const visualRoute=routes.find(r=>r.name==='rough-run')
  await page.evaluate(r=>terrainProof.begin(r),visualRoute)
  const frames=[]
  const frameDir=join(out,name);mkdirSync(frameDir,{recursive:true})
  for(let i=0;i<72;i++){
    const {record,image,still}=await page.evaluate(i=>terrainProof.frame(i*2,true,i===32),i)
    assert.ok(record.firstPerson&&record.hdr&&record.glError===0&&!record.contextLost)
    frames.push(record)
    writeFileSync(join(frameDir,String(i).padStart(4,'0')+'.jpg'),Buffer.from(image.split(',')[1],'base64'))
    if(still)writeFileSync(join(out,name+'.png'),Buffer.from(still.split(',')[1],'base64'))
  }
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  results[name]={traces,frames,errors,network}
  writeFileSync(join(out,'receipts.json'),JSON.stringify(results,null,2))
  await page.close()
 }
 const radians=r=>{const q=new T.Quaternion(...r.quaternion),e=new T.Euler().setFromQuaternion(q,'YXZ');return [r.position[1],e.x,e.z]}
 const accel=(a,i)=>{const dt=1/60,values=a.map(r=>radians(r)[i]);return Math.sqrt(values.slice(2).reduce((s,v,j)=>s+((v-2*values[j+1]+values[j])/dt**2)**2,0)/(values.length-2))}
 const summary={}
 for(const route of routes){
   const a=results.baseline.traces[route.name],b=results.stable.traces[route.name]
   for(let i=0;i<a.length;i++){
     for(const key of ['actor','aim','support','gait','impact','composed','phase','material'])assert.deepEqual(b[i][key],a[i][key],route.name+' '+i+' '+key)
     assert.ok(Math.abs(b[i].stable.eye-b[i].eye)<=.08000001)
   }
   const x=a.slice(35,110),y=b.slice(35,110)
   const from=[0,1,2].map(i=>accel(x,i)),to=[0,1,2].map(i=>accel(y,i))
   summary[route.name]={from,to,minClearance:[Math.min(...a.map(r=>r.clearance)),Math.min(...b.map(r=>r.clearance))]}
   if(route.name==='rough-walk'||route.name==='rough-run')for(let i=0;i<3;i++)assert.ok(to[i]<from[i],route.name+' terrain jitter axis '+i)
   console.log('native A/B',route.name,JSON.stringify(summary[route.name]))
 }
 for(let i=0;i<results.baseline.frames.length;i++){
   const a=results.baseline.frames[i],b=results.stable.frames[i]
   for(const key of ['actor','aim','support','gait','phase','material'])assert.deepEqual(b[key],a[key],'visual frame '+i+' '+key)
 }
 writeFileSync(join(out,'summary.json'),JSON.stringify(summary,null,2))
 console.log('actual Divina native terrain stability metrics and independent visual A/B PASS')
}finally{await browser.close()}
