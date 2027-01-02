// Paid Brasa, original guard, live world & render. Preserve the isolated
// free-play visits alongside the full-roster campaign observation.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../native-browser-audio.mjs'
import {fresh} from '../../games/divina-comedia/src/memoria.js'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const tests={campaign:[234903,0,21],drySame:[234891,-4,4],drySeed:[234898,4,4],lateDrySame:[234891,-4,5]}
const name=process.env.CASE??'drySeed'
const campaign=name==='campaign'
const prior=process.env.PRIOR==='1'
const [seed,dz,prep]=tests[name]
const count=Number(process.env.TICKS??(campaign?1020:1000)),every=Number(process.env.EVERY??4)
const fps=Number(process.env.PRESENT??0)
assert.ok([0,30,60,144].includes(fps)&&every>0&&count>0)
const out=resolve(process.env.OUT??'dist/physical/browser',name)
try{
 for(const version of (process.env.PAIR??'AB')){
  const dir=resolve(out,version)
  mkdirSync(dir,{recursive:true})
  const page=await newNativeAudioPage(browser,{viewport:{width:640,height:540},offline:true})
  page.setDefaultTimeout(150000)
  const errors=[],requests=[]
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
  await page.addInitScript(()=>{
    const raf=requestAnimationFrame.bind(window)
    window.requestAnimationFrame=cb=>raf(t=>{
      if(window.frozen)return
      cb(t)
      if(window.lab?.game?.i===1&&lab.film&&document.querySelector('#loading')?.hidden)lab.endFilm()
      if(window.lab?.game?.i===1&&lab.game.mode==='play'&&document.querySelector('#loading')?.hidden)window.frozen=true
    })
  })
  await page.goto(pathToFileURL(resolve(process.env.BUILD??'dist/test-index.html')).href+'?dizimo-body=1&active-control='+((version==='B'||prior)?1:0))
  await page.waitForFunction(()=>window.lab,null,{polling:100})
  await page.evaluate(()=>{Object.assign(lab.settings,{quality:1,music:0,voices:false,third:false})
    document.querySelector('#world').requestPointerLock=undefined})
  await page.getByRole('button',{name:'Modo livre',exact:true}).click()
  await page.evaluate(data=>void lab.begin(data),{...fresh('Dízimo · prova Brasa',!campaign),chapter:1,seeds:{1:seed}})
  await page.waitForFunction(()=>lab.game?.i===1&&lab.game.mode==='play'&&document.querySelector('#loading').hidden&&window.frozen,null,{polling:100})
  const shot=await page.evaluate(({dz,prep,campaign})=>{
    const g=lab.game,v=lab.view,p=g.p
    const guard=()=>g.mobs.find(m=>m.kind==='guarda'&&(campaign?!m.boss:m.id===0))
    for(let j=0;campaign&&j<599&&!guard();j++)g.tick(1/60,{})
    const a=guard()
    Object.assign(p,{x:a.x+(campaign?5.65:3.5),z:a.z+dz,y:0,support:0,vx:0,vz:0,vy:0,grounded:true})
    const aim=()=>{p.yaw=Math.atan2(a.x-p.x,p.z-a.z);p.pitch=Math.atan2(g.eye(a)-g.eye(p),Math.hypot(a.x-p.x,a.z-p.z))}
    aim();g.equip('fire');g.view.free=false;g.view.yaw=g.view.pitch=0;v.follow.reset()
    if(!campaign){
      for(let j=0;j<16;j++)g.tick(1/60,{})
      g.mobs=g.mobs.filter(m=>m===a);g.friends=[];g.shots=[];g.warnings=[]
    }
    for(let j=0;j<prep;j++)g.tick(1/60,{})
    aim()
    const before=p.mana,initial=g.shots.length
    g.action('primary')
    if(campaign)v.draw(0,null)
    const s=window.proof={a,campaign,t:0,rows:[],frames:0,credit:0,moves:0,probes:0,slot:v.cast.pool.get(a)}
    for(const [method,key] of [['step','moves'],['probeAdoption','probes']]){
      const original=g.character[method].bind(g.character)
      g.character[method]=(b,...args)=>{
        if(b.id===a.id&&b.kind===a.kind)s[key]++
        return original(b,...args)
      }
    }
    const at=campaign?[-9.25,2.18,38.1,-8.94,1.64,34.84]:dz===4?[-3.18,2.22,9.74,-6.23,1.30,10.68]:[-4.4,2.07,9.02,-6.98,1.17,7.89]
    v.camera=()=>{
      v.outside=true;v.cam.position.set(...at.slice(0,3));v.cam.lookAt(...at.slice(3))
      if(campaign&&s.walking){
        const dx=a.x-s.walking.x,dz=a.z-s.walking.z
        v.cam.position.x+=dx;v.cam.position.z+=dz;v.cam.lookAt(at[3]+dx,at[4],at[5]+dz)
      }
      v.cam.fov=54;v.cam.updateProjectionMatrix();v.cam.updateMatrixWorld()
    }
    return {mana:before-p.mana,count:g.shots.length-initial,life:a.hp,at,start:[a.x,a.z],tick:g.time}
  },{dz,prep,campaign})
  assert.equal(shot.mana,12);assert.equal(shot.count,1);assert.equal(shot.life,90)
  console.log(name,version,shot)
  for(let t=0;t<count;t+=every){
    const img=await page.evaluate(({n,capture,fps})=>{
      const g=lab.game,v=lab.view,s=window.proof,a=s.a
      for(let j=0;j<n;j++){
        s.moves=s.probes=0
        g.tick(1/60,s.campaign&&s.t>=30&&s.t<240?{z:-1,run:true}:{})
        // A virtual refresh calls the real Cast, including its frustum,
        // mesh and pose ownership. Full WebGL draws are captured separately.
        s.credit+=fps
        while(s.credit>=60){
          s.credit-=60
          v.camera()
          v.cast.draw(g.time-s.credit/(60*fps),v.cam,true,-1,0)
          s.frames++
          if(v.cast.pool.get(a)!==s.slot)throw Error('Actor slot changed')
        }
        const r=s.campaign?g.dizimoPilot.receipts.find(r=>r.id===a.id):g.dizimoPilot.receipt
        if(r?.returns&&!s.walking)s.walking={x:a.x,z:a.z}
        let pelvis
        if(s.campaign&&r&&(r.joints||r.returns)){
          const bone=s.slot.run.articulated.rig.bones.pelvis
          pelvis={at:bone.getWorldPosition(bone.position.clone()).toArray(),
            q:bone.getWorldQuaternion(bone.quaternion.clone()).normalize().toArray()}
        }
        s.rows.push({pelvis,tick:s.t++,moves:s.moves,probes:s.probes,hp:a.hp,x:a.x,z:a.z,yaw:a.yaw,
          moving:a.moving,water:g.field.depth(a.x,a.z),phase:r?.phase,owner:r?.owner,accepted:r?.acceptedNs,
          joints:r?.joints,returns:r?.returns,peak:r?.penetration,pair:r?.deepest,stage:r?.control?.stage,
          mode:r?.control?.active?.mode,active:r?.control?.active,tilt:r?.tilt,spin:r?.spin,assist:r?.control?.assistNm,margin:r?.margin,ms:r?.stepMs,
          position:r?.center,velocity:r?.velocity,telemetry:r?.physical})
      }
      if(!capture)return null
      v.draw(n/60,null)
      const gl=v.display.gl.getContext()
      if(gl.isContextLost()||gl.getError()||v.cast.pool.get(a)!==s.slot)throw Error('Lost renderer or actor slot')
      return document.querySelector('#world').toDataURL('image/jpeg',.93).split(',')[1]
    },{n:Math.min(count-t,every),fps,capture:!fps&&t<Number(process.env.FILM??600)})
    if(img)writeFileSync(resolve(dir,String(t/every).padStart(4,'0')+'.jpg'),Buffer.from(img,'base64'))
    if(t%120===0)console.log(version,t,Date.now())
  }
  const {rows,frames}=await page.evaluate(()=>({rows:proof.rows,frames:proof.frames}))
  assert.equal(frames,Math.floor(count*fps/60))
  const hit=rows.find(r=>r.joints),back=rows.find(r=>r.returns),peak=Math.max(...rows.map(r=>r.peak??0))
  writeFileSync(resolve(dir,'trace.json'),JSON.stringify({seed,prep,dz,shot,every,rows,errors,requests,fps,frames,prior}))
  console.log({hit:hit?.tick,back:back?.tick,peak,errors,requests})
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[])
  if(count>40){
    assert.ok(hit&&hit.hp===54&&!!hit.mode===(version==='B'||prior))
    assert.ok(rows.every(r=>r.moves+r.probes<=1&&(!r.joints||!r.moves&&r.owner==='rapier')))
  }
  await page.close()
 }
}finally{await browser.close()}
