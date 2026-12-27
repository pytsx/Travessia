// Native production-default A/B. Real Game tick, authored terrain classifier, actual
// environment wetness and contact clock, real View/Three renderer. No
// replacement surface callback, no changes to executable game authority.
// Build test-index.html first; captures only to SNAP_DIR.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {fresh} from '../src/memoria.js'
const out=process.env.SNAP_DIR??'dist/camera-surface-proof'
mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const cases=[['stone',6,'clear'],['soil',0,'clear'],['mud',0,'storm']].filter(([material])=>!process.env.CAMERA_SURFACE_CASES||process.env.CAMERA_SURFACE_CASES.split(',').includes(material))
const traces={}
try{
 for(const enabled of [false,true]){
  const page=await newNativeAudioPage(browser,{viewport:{width:768,height:432},offline:true})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('Unexpected network')})
  page.setDefaultTimeout(120000)
  await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.surfaceFixtureFrozen)fn(t)})})
  await page.goto(pathToFileURL(resolve('dist/test-index.html')).href+(enabled?'':'?cameraSurface=0'))
  await page.waitForFunction(()=>window.lab)
  await page.evaluate(()=>{lab.settings.quality=0;lab.settings.third=false;lab.settings.motion=true;lab.settings.vol=0;lab.settings.music=0;lab.settings.voices=false;document.querySelector('#world').requestPointerLock=undefined})
  await page.getByRole('button',{name:'Modo livre',exact:true}).click()
  for(const [material,chapter,weather] of cases){
   await page.evaluate(data=>{window.surfaceFixtureFrozen=false;void lab.begin(data)},{...fresh('Camera surface proof',true),chapter,seeds:{[chapter]:234890+chapter}})
   await page.waitForFunction(ch=>lab.game?.i===ch&&lab.game.mode==='play'&&document.querySelector('#loading').hidden,chapter)
   await page.evaluate(({weather,material,enabled})=>{
    window.surfaceFixtureFrozen=true
    const g=lab.game,v=lab.view,p=g.p,dt=1/60
    if(v.surfaceCameraEnabled!==enabled)throw Error('wrong profile default/baseline branch')
    // Isolated locomotion fixture: remove unrelated combat actors only;
    // retain terrain/obstacles and the actual authored surface classifier.
    g.mobs=[];g.friends=[];g.shots=[];g.warnings=[]
    g.climate.set(weather)
    for(let i=0;i<480;i++)g.tick(dt,{})
    Object.assign(p,{yaw:0,pitch:-.08,vx:0,vz:0})
    v.settings.third=false;v.settings.motion=true;g.view.free=false;g.view.yaw=g.view.pitch=0
    v.follow.reset();v.playerImpact.reset();v.cameraGait.reset()
    const actor=()=>[p.x,p.y,p.z,p.yaw,p.pitch,p.moving,p.travel,p.hp,p.mana,p.energy]
    const start=actor(),geometry=v.cameraGait.update
    const proof=window.surfaceProof={start,material,records:[]}
    v.cameraGait.update=function(...args){const got=geometry.apply(this,args);proof.gait=got;return got}
    proof.frame=(index)=>{
      const input=index<36?{z:1}:{}
      for(let i=0;i<2;i++)g.tick(dt,input)
      const before=actor();v.draw(2*dt,null)
      if(actor().some((x,i)=>x!==before[i]))throw Error('Presentation mutated body')
      const gl=v.gl.getContext()
      const record={actor:before,phase:g.footfall.phase,material:g.footMaterial,gait:proof.gait,
        position:v.cam.position.toArray(),quaternion:v.cam.quaternion.toArray(),firstPerson:!v.outside,glError:gl.getError(),contextLost:gl.isContextLost()}
      proof.records.push(record)
      return {record,png:document.querySelector('#world').toDataURL('image/png')}
    }
    proof.finish=()=>{
      v.settings.motion=false
      v.draw(dt,null)
      const reduced=proof.gait
      v.settings.motion=true;v.settings.third=true
      v.draw(dt,null)
      const third=proof.gait
      v.settings.third=false
      v.cameraGait.update=geometry
      return {start,wet:g.environment.wet,reduced,third}
    }
   },{weather,material,enabled})
   const records=[]
   for(let index=0;index<48;index++){
    const {record,png}=await page.evaluate(i=>surfaceProof.frame(i),index)
    assert(record.firstPerson&&!record.contextLost);assert.equal(record.glError,0)
    records.push(record)
    writeFileSync(join(out,material+'-'+Number(enabled)+'-'+String(index).padStart(3,'0')+'.png'),Buffer.from(png.split(',')[1],'base64'))
   }
   const finish=await page.evaluate(()=>surfaceProof.finish())
   assert.deepEqual(finish.reduced,{x:0,y:0,z:0,pitch:0,roll:0})
   assert.deepEqual(finish.third,{x:0,y:0,z:0,pitch:0,roll:0})
   assert(records.some(r=>r.material===material),JSON.stringify({material,actual:records.map(r=>r.material),finish}))
   assert(records.filter(r=>r.material!=null).every(r=>r.material===material))
   traces[material]??={}
   traces[material][Number(enabled)]={finish,records}
   writeFileSync(join(out,material+'-'+Number(enabled)+'.json'),JSON.stringify({finish,records},null,2))
   console.log(material,enabled,{wet:finish.wet,start:finish.start,final:records.at(-1).actor,peakBob:Math.max(...records.map(r=>Math.abs(r.gait.y)))})
  }
  assert.deepEqual(errors,[])
  await page.close()
 }
 const report={}
 for(const [material] of cases){
  const a=traces[material][0],b=traces[material][1]
  let bodyDelta=0,cameraDelta=0,aimDelta=0
  const peak=r=>Math.max(...r.records.map(v=>Math.abs(v.gait.y)))
  for(let i=0;i<a.records.length;i++){
   const x=a.records[i],y=b.records[i]
   const diff=(l,r)=>Math.hypot(...l.map((v,k)=>v-r[k]))
   bodyDelta=Math.max(bodyDelta,diff(x.actor.slice(0,3),y.actor.slice(0,3)))
   aimDelta=Math.max(aimDelta,diff(x.actor.slice(3,5),y.actor.slice(3,5)))
   cameraDelta=Math.max(cameraDelta,diff(x.position,y.position))
   assert.equal(x.phase,y.phase);assert.equal(x.material,y.material)
  }
  assert(bodyDelta<.002&&aimDelta<1e-10,JSON.stringify({material,bodyDelta,aimDelta}))
  if(material==='soil')assert(Math.abs(peak(a)-peak(b))<1e-10)
  if(material==='stone')assert(peak(b)>peak(a)*1.1)
  if(material==='mud')assert(peak(b)<peak(a)*.9)
  report[material]={bodyDelta,cameraDelta,aimDelta,baseline:peak(a),profile:peak(b)}
 }
 writeFileSync(join(out,'report.json'),JSON.stringify({report,traces},null,2))
 console.log('Native surface camera A/B',report)
}finally{await browser.close()}
