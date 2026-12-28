// Real Divina seeded map, native controller and renderer. Height derivatives
// select candidate fixture locations ONLY; the effect always reads native
// support from the real final capsule. No field/collider substitution.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {fresh} from '../src/memoria.js'
import * as T from '@travessia/engine/three'
const out=process.env.SNAP_DIR??'dist/camera-slope-proof'
mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const traces={}
const baseline=process.env.CAMERA_SLOPE_BASELINE
const variants=[{id:0,enabled:!!baseline,html:baseline??'dist/test-index.html'},
  {id:1,enabled:true,html:'dist/test-index.html'}]
let routes
try{
 for(const {id,enabled,html} of variants){
  const page=await newNativeAudioPage(browser,{viewport:{width:768,height:432},offline:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('Unexpected network')})
  page.setDefaultTimeout(120000)
  await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.slopeFixtureFrozen)fn(t)})})
  await page.goto(pathToFileURL(resolve(html)).href+(enabled?'':'?cameraSlope=0'))
  await page.waitForFunction(()=>window.lab)
  await page.evaluate(()=>{lab.settings.quality=0;lab.settings.third=false;lab.settings.motion=true;lab.settings.vol=0;lab.settings.music=0;lab.settings.voices=false;document.querySelector('#world').requestPointerLock=undefined})
  await page.getByRole('button',{name:'Modo livre',exact:true}).click()
  await page.evaluate(data=>void lab.begin(data),{...fresh('Camera slope proof',true),chapter:0,seeds:{0:234890}})
  await page.waitForFunction(()=>lab.game?.i===0&&lab.game.mode==='play'&&document.querySelector('#loading').hidden)
  routes=await page.evaluate(({enabled,routes,halfComparison})=>{
    window.slopeFixtureFrozen=true
    const g=lab.game,v=lab.view,p=g.p,dt=1/60
    if(v.cameraSlopeEnabled!==enabled)throw Error('wrong option')
    g.mobs=[];g.friends=[];g.shots=[];g.warnings=[];g.climate.set('clear')
    for(let i=0;i<30;i++)g.tick(dt,{})
    const height=g.field.height,rad=180/Math.PI
    const gradient=(x,z)=>[(height(x+.25,z)-height(x-.25,z))*2,(height(x,z+.25)-height(x,z-.25))*2]
    if(!routes){
      // Find stable, collision-free runs in the actual authored field.
      // Exclude bridge/mount/obstacle corridors rather than modifying them.
      const candidates=[]
      for(let x=-30;x<=30;x+=.75)for(let z=-30;z<=30;z+=.75){
        if(g.field.bridge(x,z)||g.obstructed({x,z},{x,z},p.r+.7))continue
        const [gx,gz]=gradient(x,z),angle=Math.atan(Math.hypot(gx,gz))*rad
        if(Number.isFinite(angle))candidates.push({x,z,gx,gz,angle})
      }
      const specs=[['flat',0,'up'],['gentle-up',11,'up'],['steep-up',28,'up'],['steep-down',28,'down'],
         ['steep-left',28,'left'],['steep-right',28,'right'],['steep-run',28,'down'],['steep-impact',28,'down']]
      if(halfComparison)specs.push(['steep-diagonal',28,'diagonal'])
      routes=specs.map(([name,target,dir])=>{
        const sorted=candidates.slice().sort((a,b)=>Math.abs(a.angle-target)-Math.abs(b.angle-target))
        for(const c of sorted.slice(0,900)){
          const yaw=Math.atan2(c.gx,-c.gz)+(dir==='down'?Math.PI:dir==='left'?Math.PI/2:dir==='right'?-Math.PI/2:dir==='diagonal'?Math.PI/4:0)
          const sign=dir==='left'?1:dir==='right'?-1:0
          // Sideways input goes DOWN the slope on both opposite views.
          const x=sign,z=sign?0:1
          const wx=Math.sin(yaw)*z+Math.cos(yaw)*x,wz=-Math.cos(yaw)*z+Math.sin(yaw)*x
          let valid=true
          for(let k=0;k<=6;k++){
            const px=c.x+wx*k*.45,pz=c.z+wz*k*.45
            const [gx,gz]=gradient(px,pz),a=Math.atan(Math.hypot(gx,gz))*rad
            if(Math.abs(a-target)>(target===0?5:9)||g.obstructed({x:px,z:pz},{x:px,z:pz},p.r+.8)||g.field.bridge(px,pz)){valid=false;break}
          }
          if(!valid)continue
          // Test the genuine readonly KCC support and route without touching
          // the player's state; no fake terrain/normal/authority injection.
          const probe={...p,x:c.x,z:c.z,y:0,support:0,vx:wx*2,vz:wz*2,vy:0,grounded:true}
          let samples=[]
          for(let i=0;i<55;i++)g.character.step(probe,dt,{onSupport:n=>{if(n)samples.push(Math.acos(Math.min(1,n.y))*rad)}})
          if(samples.length<53||Math.abs(samples.slice(10).reduce((a,b)=>a+b,0)/(samples.length-10)-target)>(target===0?5:9))continue
          return {name,x:c.x,z:c.z,yaw,input:{x,z},fixtureAngle:c.angle,target}
        }
        throw Error('No authored path for '+name)
      })
    }
    window.slopeProof={routes,enabled}
    const actor=()=>[p.x,p.y,p.z,p.support??0,p.grounded,p.yaw,p.pitch,p.moving,p.travel,p.hp,p.mana,p.energy]
    let pose
    const original=v.cameraSlope.update
    v.cameraSlope.update=function(...args){pose=original.apply(this,args);return pose}
    slopeProof.begin=route=>{
      Object.assign(p,{x:route.x,z:route.z,y:0,support:0,vx:0,vz:0,vy:0,grounded:true,yaw:route.yaw,pitch:-.08,
        dash:0,push:null,cycle:0,energy:100,mana:100})
      g.cameraSupport=null
      g.view.free=false;g.view.yaw=g.view.pitch=0;v.settings.third=false;v.settings.motion=true
      v.follow.reset();v.cameraGait.reset();v.cameraSlope.reset();v.playerImpact.reset()
      slopeProof.route=route
    }
    slopeProof.frame=({index,capture})=>{
      const route=slopeProof.route
      const input=index<5?{}:index<13?{...route.input,run:route.name==='steep-run'||route.name==='steep-impact'}:{}
      for(let i=0;i<4;i++)g.tick(dt,input)
      // Real accepted damage once, during actual downhill sprint. The
      // synthetic source is a controlled fixture, not a fake camera impulse.
      if(route.name==='steep-impact'&&index===9){
        p.hurt=0
        const hp=p.hp
        g.hurt({x:p.x+1,z:p.z-1,hp:1},22)
        if(!(p.hp<hp&&g.playerImpacts.length))throw Error('expected real accepted damage')
      }
      const before=actor(),aimBefore=g.effectiveAim()
      v.draw(4*dt,null)
      if(JSON.stringify(before)!==JSON.stringify(actor())||JSON.stringify(aimBefore)!==JSON.stringify(g.effectiveAim()))throw Error('Presentation changed authority')
      const gl=v.gl.getContext()
      return {record:{actor:before,aim:aimBefore,support:g.cameraSupport,pose,
        impact:g.hitFocus.sample(),composed:v.playerImpact.sample(),phase:g.footfall.phase,material:g.footMaterial,position:v.cam.position.toArray(),quaternion:v.cam.quaternion.toArray(),
        projection:v.follow.presentationAim,glError:gl.getError(),contextLost:gl.isContextLost(),firstPerson:!v.outside},
        png:capture?document.querySelector('#world').toDataURL('image/png'):null}
    }
    slopeProof.finish=()=>{
      v.settings.motion=false;v.draw(dt,null);const reduced=pose
      v.settings.motion=true;v.settings.third=true;v.draw(dt,null);const third=pose
      v.settings.third=false
      return {reduced,third}
    }
    return routes
  },{enabled,routes,halfComparison:!!baseline})
  console.log('routes',routes)
  traces[id]={}
  for(const route of routes.filter(r=>!process.env.CAMERA_SLOPE_CASES||process.env.CAMERA_SLOPE_CASES.split(',').includes(r.name))){
    await page.evaluate(route=>slopeProof.begin(route),route)
    const records=[]
    for(let index=0;index<21;index++){
      const {record,png}=await page.evaluate(args=>slopeProof.frame(args),{index,capture:!process.env.CAMERA_SLOPE_COMPACT||[4,10,12,20].includes(index)})
      assert(record.firstPerson&&!record.contextLost);assert.equal(record.glError,0)
      records.push(record)
      if(png)writeFileSync(join(out,route.name+'-'+id+'-'+String(index).padStart(3,'0')+'.png'),Buffer.from(png.split(',')[1],'base64'))
    }
    const finish=await page.evaluate(()=>slopeProof.finish())
    assert.deepEqual(finish,{reduced:{pitch:0,roll:0},third:{pitch:0,roll:0}})
    traces[id][route.name]={records,finish}
    console.log(route.name,enabled,{support:records.filter(r=>r.support).length,peak:Math.max(...records.map(r=>Math.hypot(r.pose.pitch,r.pose.roll)))*180/Math.PI})
  }
  assert.deepEqual(errors,[])
  await page.close()
 }
 for(const route of routes.filter(r=>!process.env.CAMERA_SLOPE_CASES||process.env.CAMERA_SLOPE_CASES.split(',').includes(r.name))){
  const a=traces[0][route.name].records,b=traces[1][route.name].records
  for(let i=0;i<a.length;i++){
    const x=a[i],y=b[i]
    assert.deepEqual(x.actor,y.actor);assert.deepEqual(x.aim,y.aim);assert.deepEqual(x.position,y.position)
    assert.equal(x.phase,y.phase);assert.equal(x.material,y.material);assert.deepEqual(x.impact,y.impact);assert.deepEqual(x.composed,y.composed)
    if(baseline){
      assert.deepEqual(x.support,y.support)
      assert.ok(Math.abs(y.pose.pitch-x.pose.pitch)<1e-12,'terrain pitch altered')
      const tolerance=(!x.pose.roll||!y.pose.roll)?1e-7:1e-12
      assert.ok(Math.abs(y.pose.roll-x.pose.roll*.5)<tolerance,'terrain roll not half')
      const direction=r=>new T.Vector3(0,0,-1).applyQuaternion(new T.Quaternion(...r.quaternion))
      assert.ok(direction(x).distanceTo(direction(y))<1e-12,'terrain roll altered the camera forward ray')
    }
  }
  const peak=Math.max(...b.map(r=>Math.hypot(r.pose.pitch,r.pose.roll)))*180/Math.PI
  if(route.name==='steep-up'){
    // Stationary at the native edge observed in the first rollout. The
    // capsule cast initially overlaps an edge but the KCC accepts support.
    assert(b.slice(0,5).every(r=>r.actor[4]&&r.actor[7]<.01&&r.support&&r.support.y>=Math.SQRT1_2-1e-4))
    assert(b[4].pose.pitch>.1)
  }
  if(route.name==='steep-impact'){
    const hit=b[10]
    assert(hit.actor[7]>4.75&&hit.actor[9]<100&&hit.support&&Math.hypot(hit.pose.pitch,hit.pose.roll)>.1,JSON.stringify(hit))
    assert(Math.hypot(hit.composed.x,hit.composed.y,hit.composed.z)>0.01&&hit.composed.aimLock===true,JSON.stringify(hit))
    assert(hit.projection&&Number.isFinite(hit.projection.x)&&Number.isFinite(hit.projection.y))
    assert.equal(a[10].actor[9],hit.actor[9])
  }
  if(baseline&&route.name==='steep-diagonal')assert(b.some(r=>Math.abs(r.pose.pitch)>.05&&Math.abs(r.pose.roll)>.025),'native diagonal should combine both axes')
  if(route.target===0)assert(peak<5)
  else assert(peak>3,JSON.stringify({route,peak}))
 }
 writeFileSync(join(out,'report.json'),JSON.stringify({routes,traces},null,2))
}finally{await browser.close()}
