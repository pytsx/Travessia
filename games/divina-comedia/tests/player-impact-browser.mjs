import { launchNativeAudioBrowser, newNativeAudioPage } from '../../../tools/native-browser-audio.mjs'
// Offline real-game cosmetic comparison using the same fixed simulation
// schedule/seed with effects disabled or enabled; effective hit aim remains gameplay. Actual Game.hurt accepts hits;
// renderer and Three camera are real. No wall-clock/FPS performance claim.
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { mkdirSync,writeFileSync } from 'node:fs'
import { join,resolve } from 'node:path'
import assert from 'node:assert/strict'
import { fresh } from '../src/memoria.js'
const out=process.env.SNAP_DIR??'camera-proof'
mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,
  args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const proofs=[]
try{
  for(const [label,query] of [['before','?cameraImpact=0&cameraWalk=0'],['after','']]){
    const page=await newNativeAudioPage(browser,{viewport:{width:860,height:520},offline:true})
    const errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(120000)
    await page.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.cameraFixtureFrozen)fn(t)})})
    await page.goto(pathToFileURL(resolve('dist/test-index.html')).href+query,{waitUntil:'domcontentloaded'})
    await page.waitForFunction(()=>window.lab)
    await page.evaluate(()=>{lab.settings.quality=0;document.querySelector('#world').requestPointerLock=undefined})
    await page.getByRole('button',{name:'Modo livre',exact:true}).click()
    await page.evaluate(data=>{void lab.begin(data)},{...fresh('Câmera',true),seeds:{0:234890}})
    await page.waitForFunction(()=>lab.game?.mode==='play'&&document.querySelector('#loading').hidden)
    await page.evaluate(()=>{
      window.cameraFixtureFrozen=true
      const g=lab.game,v=lab.view,p=g.p,dt=1/60,enemy=g.alive[0]
      g.friends=[];g.mobs=[];g.shots=[];g.warnings=[];g.equip('sword')
      let spot
      // Find a physically clear 12m corridor on actual native terrain.
      for(let x=-6;x<=6&&!spot;x+=.5)for(let z=24;z<38&&!spot;z+=.5){
        if(g.obstacles.some(o=>Math.abs(x-o.x)<(o.r||0)+1&&o.z<z+3&&o.z>z-14))continue
        if(Math.abs(g.field.height(x,z)-g.field.height(x,z-6))>1.6)continue
        spot={x,z}
      }
      if(!spot)throw Error('no actual clear corridor')
      const initial={...spot,y:0,yaw:0,pitch:0,vx:0,vz:0,vy:0,grounded:true,travel:0,moving:0,cycle:0,support:0}
      const f=window.cameraProof={records:[],tick:0}
      f.reset=third=>{Object.assign(p,initial,{hp:p.max,hurt:0,dash:0});v.settings.third=third;g.view.free=false;g.view.yaw=0;g.view.pitch=0
        v.follow.reset();v.playerImpact.reset();v.cameraGait.reset();g.playerImpacts.length=0;v.settings.motion=true
        for(let i=0;i<90;i++){g.tick(dt,{});v.age+=dt;v.camera(dt,null)}
      }
      const actorState=()=>[p.x,p.y,p.z,p.yaw,p.pitch,p.hp,p.moving,p.vx,p.vz]
      f.step=(input={},count=1)=>{for(let i=0;i<count;i++){
        g.tick(dt,input);v.age+=dt
        const before=actorState();v.camera(dt,null)
        if(actorState().some((value,i)=>value!==before[i]))throw Error('camera mutated simulation')
        f.tick++
      }}
      f.hit=(dx,dz)=>{enemy.x=p.x+dx;enemy.z=p.z+dz;const before=p.hp;g.hurt(enemy,24);if(!(p.hp<before))throw Error('not accepted hit');return before-p.hp}
      f.sample=name=>{const before=actorState();v.draw(0,null);if(actorState().some((value,i)=>value!==before[i]))throw Error('renderer mutated simulation');const r={name,third:v.settings.third,hp:p.hp,yaw:p.yaw,pitch:p.pitch,x:p.x,z:p.z,eye:g.eye(p),moving:p.moving,gaitPhase:g.footfall.phase,gait:v.cameraGait.update(0,p,{phase:g.footfall.phase,enabled:v.cinematicGait&&!v.settings.third}),position:v.cam.position.toArray(),quaternion:v.cam.quaternion.toArray(),impact:v.playerImpact.sample(),gl:v.gl.getContext().getError()};f.records.push(r);return {r,png:v.gl.domElement.toDataURL('image/png')}}
    })
    const save=async(name)=>{const {r,png}=await page.evaluate(n=>cameraProof.sample(n),name);assert.equal(r.gl,0);assert.match(png,/^data:image\/png;base64,/);writeFileSync(join(out,label+'-'+name+'.png'),Buffer.from(png.split(',')[1],'base64'));return r}
    const reset=third=>page.evaluate(t=>cameraProof.reset(t),third)
    const step=(input,count)=>page.evaluate(({input,count})=>cameraProof.step(input,count),{input,count})
    for(const third of [false,true]){
      const camera=third?'3p':'1p'
      await reset(third);await save(camera+'-00-rest')
      await page.evaluate(()=>cameraProof.hit(0,-2));await step({},4);await save(camera+'-01-front')
      await step({},12);await save(camera+'-02-return')
      // Immunity elapsed naturally; second hit overlaps the first recovery.
      await page.evaluate(()=>cameraProof.hit(-2,0));await step({},4);await save(camera+'-03-side')
      await step({},12);await save(camera+'-04-return')
      await step({},120);await save(camera+'-05-settled')
    }
    await reset(false)
    await step({z:1},30);await save('walk-00')
    await step({z:1},6);await save('walk-01')
    await step({z:1,run:true},20);await save('run-00')
    await step({z:1,run:true},4);await save('run-01')
    await step({},90);await save('walk-stop')
    const records=await page.evaluate(()=>cameraProof.records)
    assert.deepEqual(errors,[])
    proofs.push({label,records})
    writeFileSync(join(out,label+'.json'),JSON.stringify(records,null,2))
    console.log(label,JSON.stringify(records.map(r=>({name:r.name,hp:r.hp,moving:r.moving,y:r.position[1]-r.eye,impact:r.impact}))))
    await page.close()
  }
  const [a,b]=proofs.map(p=>p.records)
  for(let i=0;i<a.length;i++){
    for(const k of ['hp','yaw','pitch'])assert.equal(a[i][k],b[i][k],a[i].name+' gameplay '+k)
    // Separate WebGL/physics instances start at slightly different frame
    // times; independently assert each camera call is exactly actor read-only.
    for(const k of ['x','z'])assert.ok(Math.abs(a[i][k]-b[i][k])<.001,a[i].name+' native replay '+k)
  }
  assert.ok(b[1].impact.z>.3&&b[3].impact.x>.3)
  assert.equal(Math.hypot(b[5].impact.x,b[5].impact.y,b[5].impact.z),0)
  for(const records of [a,b]){
    const walk=records.find(r=>r.name==='walk-00'),run=records.find(r=>r.name==='run-01')
    assert.ok(walk.moving>3&&walk.moving<6&&run.moving>6&&run.moving<9,'actual resolved walk/run speeds')
  }
  const walk=b.find(r=>r.name==='walk-00'), run=b.find(r=>r.name==='run-01')
  assert.ok(run.moving>walk.moving && run.gaitPhase>walk.gaitPhase,'resolved walk/run advances actual contact phase')
  assert.ok(Math.abs(run.gait.y)>0.005,'actual run bob visible in renderer')

}finally{await browser.close()}
