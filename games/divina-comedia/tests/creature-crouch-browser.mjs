import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync,readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {fresh} from '../src/memoria.js'
const out=process.env.CROUCH_PROOF_DIR??'dist/crouch-proof';mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 const page=await newNativeAudioPage(browser,{viewport:{width:920,height:640},offline:true});page.setDefaultTimeout(120000)
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
 await page.goto(pathToFileURL(process.env.CROUCH_HTML??'dist/test-index.html').href,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.lab)
 const name='Creature native crouch',key='comedia.1.livre.creature native crouch',old={...fresh(name,true),chapter:0,seeds:{0:234890}}
 await page.evaluate(({key,old})=>{localStorage.setItem(key,JSON.stringify(old));localStorage.setItem('comedia.names',JSON.stringify([old.name]));lab.settings.quality=0;document.querySelector('#world').requestPointerLock=undefined},{key,old})
 await page.getByRole('button',{name:'Modo livre',exact:true}).click();await page.locator('#name').fill(name);await page.getByRole('button',{name:'Abrir atlas de '+name,exact:true}).click();await page.locator('.card').nth(0).click();await page.waitForFunction(()=>lab.game?.i===0&&lab.game.mode==='play'&&document.querySelector('#loading').hidden)
 console.log('native actual region ready')
 const result=await page.evaluate(()=>{
  const g=lab.game,v=lab.view,m=g.alive.find(m=>m.kind==='loba'&&m.creatureVisualKey);if(!m)throw Error('actual resident wolf missing');const p=g.p
  // Locate a naturally supported, clear outdoor point near player. No health, fall or rig injection.
  let found=false
  for(let i=0;i<16;i++) {const a=p.yaw+i*Math.PI/8,x=p.x+Math.sin(a)*3,z=p.z-Math.cos(a)*3,y=g.field.height(x,z);if(!g.canSee(p,{...m,x,z,y:0})||!Number.isFinite(y))continue;const hs=[g.field.height(x-1,z),g.field.height(x+1,z),g.field.height(x,z-1),g.field.height(x,z+1)];if(Math.max(...hs)-Math.min(...hs)>.45)continue;Object.assign(m,{x,z,y:0,vy:0,support:0,deck:0,yaw:a,stun:0,hurt:0,swing:0,wind:0});found=true;break}
  if(!found)throw Error('no clear supported wolf position')
  // Real rest threshold on the existing postureController, not an authored
  // state injection. Move the fixture target outside detection and sample the
  // fixed AI tick after elapsed patrol duration. Then notify real alert.
  if(m.postureFrame.state!=='patrol')throw Error('fixture requires actual patrol at start')
  Object.assign(p,{x:m.x+7,z:m.z,y:0,vy:0,support:0,deck:0});m.baseX=m.x;m.baseZ=m.z
  for(const f of g.friends)Object.assign(f,{x:p.x+1,z:p.z,y:0,support:0,deck:0})
  const slot=v.cast.pool.get(m)??v.cast.pool.acquire(m);const camera=v.cam.clone(),base=g.field.height(m.x,m.z),heading=Math.PI-m.yaw
  const sideX=Math.cos(heading),sideZ=-Math.sin(heading),forwardX=Math.sin(heading),forwardZ=Math.cos(heading)
  camera.position.set(m.x-sideX*2.6+forwardX*2.0,base+1.45,m.z-sideZ*2.6+forwardZ*2.0);camera.lookAt(m.x,base+.55,m.z);camera.fov=43;camera.updateProjectionMatrix();camera.updateMatrixWorld(true)
  const frames=[],start=v.age+1,ground=base,hp=m.hp,position={x:m.x,z:m.z}
  const render=(label,t,png=true)=>{
    v.cast.show(slot,m,start+t,true);v.cast.updateBatches();if(png)v.display.present(v.scene,undefined,undefined,camera)
    const body=slot.group.getObjectByName(m.kind),bone=n=>slot.group.getObjectByName(n),V=()=>camera.position.clone().set(0,0,0),pos=n=>bone(n)?.getWorldPosition(V());
    const pelvis=pos('pelvis'),head=pos('Head'),hands=['hand_l','hand_r'].map(n=>pos(n).toArray()),feet=['foot_l','foot_r'].map(n=>pos(n).toArray());
    const frame={label,time:t,state:m.postureFrame.state,progress:m.postureFrame.progress,elapsed:m.postureFrame.elapsed,hp:m.hp,pelvis:pelvis.y-ground,head:head.y-ground,hands,feet,position:{x:m.x,z:m.z},diag:body?.userData.creatureContacts}
    if(png)frame.png=v.display.gl.domElement.toDataURL('image/png');frames.push(frame)
  }
  render('00-patrol',0)
  g.time+=14.1;g.ai(1/60);if(m.postureFrame.state!=='seated')throw Error('actual patrol did not enter rest '+m.postureFrame.state)
  render('01-enter',1)
  for(let i=1;i<=30;i++){g.time+=1/60;g.ai(1/60);render(i===30?'30-rest':'enter-'+i,1+i/60,i===30||i===12)}
  if(m.postureFrame.state!=='seated'||m.hp!==hp)throw Error('rest changed authoritative health/state')
  // Real alert condition, no animation state/marker injection. Keep target
  // nearby but out of the contact radius, so alert can transition to chase.
  Object.assign(p,{x:m.x+Math.sin(m.yaw)*2.8,z:m.z-Math.cos(m.yaw)*2.8,y:0,vy:0,support:0,deck:0});m.alerted=true
  g.time+=1/60;g.ai(1/60);if(m.postureFrame.state!=='alert')throw Error('actual alert not accepted')
  render('31-alert',1.515)
  for(let i=1;i<=30;i++){g.time+=1/60;g.ai(1/60);render('wake-'+i,1.515+i/60,[6,14,24,30].includes(i))}
  return {frames,restPosition:position,id:m.id,kind:m.kind,hp:m.hp,initialHP:hp,glError:v.display.gl.getContext().getError()}

 })
 for(const frame of result.frames){if(frame.png){writeFileSync(out+'/'+frame.label+'.png',Buffer.from(frame.png.split(',')[1],'base64'));delete frame.png}}
 writeFileSync(out+'/metrics.json',JSON.stringify(result,null,2));const rest=result.frames.find(f=>f.label==='30-rest'),alert=result.frames.find(f=>f.label==='31-alert');console.log(JSON.stringify({kind:result.kind,hp:result.hp,rest:{pelvis:rest.pelvis,state:rest.state,slots:rest.diag?.slots},alert:{pelvis:alert.pelvis,state:alert.state},last:result.frames.at(-1).state,glError:result.glError}));assert.equal(result.hp,result.initialHP);assert.equal(rest.state,'seated');assert.equal(alert.state,'alert');assert.equal(result.glError,0);assert.deepEqual(errors,[])
 if(process.env.EXPECT_CROUCH!=='0'){assert.ok(rest.pelvis>.24&&rest.pelvis<.48);assert.ok(Object.values(rest.diag.slots).every(c=>c.planted&&Math.abs(c.clearance)<.005));assert.ok(Math.abs(alert.pelvis-rest.pelvis)<.001)}
 if(process.env.CROUCH_BASELINE_METRICS){const baseline=JSON.parse(readFileSync(process.env.CROUCH_BASELINE_METRICS,'utf8')),facts=r=>r.frames.map(({label,time,state,progress,elapsed,hp,position})=>({label,time,state,progress,elapsed,hp,position}));assert.deepEqual(facts(result),facts(baseline),'presentation must not alter actual AI state, time, health or position')}
}finally{await browser.close()}
