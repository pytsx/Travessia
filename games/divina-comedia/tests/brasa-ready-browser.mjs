import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {resolve,join} from 'node:path'
import {mkdirSync,writeFileSync} from 'node:fs'
import {fresh,key} from '../src/memoria.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
const out=resolve(process.env.BRASA_OUT??'proof-brasa');mkdirSync(out,{recursive:true})
const sub=(a,b)=>a.map((x,i)=>x-b[i]),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0),len=a=>Math.hypot(...a),add=(a,b,t)=>a.map((x,i)=>x+t*b[i]),clamp=x=>Math.min(1,Math.max(0,x))
function pointSegment(p,a,b){const d=sub(b,a);return len(sub(p,add(a,d,clamp(dot(sub(p,a),d)/Math.max(1e-12,dot(d,d))))))}
function segmentSegment(a,b,c,d){const u=sub(b,a),v=sub(d,c),r=sub(a,c),A=dot(u,u),B=dot(u,v),C=dot(v,v),D=dot(u,r),E=dot(v,r),den=A*C-B*B;let s=den>1e-12?clamp((B*E-C*D)/den):0,t=clamp((B*s+E)/Math.max(C,1e-12));s=clamp((B*t-D)/Math.max(A,1e-12));t=clamp((B*s+E)/Math.max(C,1e-12));return len(sub(add(a,u,s),add(c,v,t)))}
function nativeGeometry(rows){
 let frames=0,penetration=0,crossing=0,fullGap=0
 for(const row of rows){
  const held=row.held;if(!held)continue;frames++;assert.ok(row.contact?.valid,'held contact status')
  const center=held.local,R=held.proxyRadius,segments=[]
  for(const digit of row.digits)for(let i=0;i<3;i++){
   const a=digit.points[i],b=digit.points[i+1],r=Math.max(.0055,Math.min(.010,len(sub(b,a))*.27))
   penetration=Math.max(penetration,R+r-pointSegment(center,a,b))
   for(const s of segments)if(s.name!==digit.name)crossing=Math.max(crossing,r+s.r-segmentSegment(a,b,s.a,s.b))
   if(i===2&&held.gain>=.995)fullGap=Math.max(fullGap,Math.abs(len(sub(b,center))-R-r))
   segments.push({name:digit.name,a,b,r})
  }
 }
 const receipt={frames,maxPenetrationMm:penetration*1000,maxCrossingMm:crossing*1000,maxFullTipGapMm:fullGap*1000}
 writeFileSync(join(out,'native-geometric-receipt.json'),JSON.stringify(receipt,null,2))
 assert.ok(frames>10&&penetration<=.00002&&crossing<=.00002&&fullGap<=.005,JSON.stringify(receipt))
 return receipt
}
const data={...fresh('Brasa real'),seeds:{0:234890}},browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 const p=await newNativeAudioPage(browser,{viewport:{width:960,height:640},offline:true}),errors=[],network=[]
 p.setDefaultTimeout(120000);p.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|VALIDATE_STATUS false/i.test(m.text())){errors.push(m.text());console.error(m.text().slice(0,2000))}});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await p.addInitScript(({data,k})=>{if(!localStorage.getItem(k)){localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]));localStorage.setItem('comedia.settings',JSON.stringify({quality:1,depthOfField:false,motionBlur:false,cloudDetail:0}))}
  const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(function tick(t){if(window.brasaFrozen)raf(tick);else fn(t)})
  document.addEventListener('DOMContentLoaded',()=>{document.querySelector('#world').requestPointerLock=undefined})
 },{data,k:key(data.name,false)})
 await p.goto(pathToFileURL(resolve('dist/test-index.html')).href)
 await p.getByRole('button',{name:'Campanha',exact:true}).click()
 await p.getByRole('button',{name:'Continuar · Selva Escura',exact:true}).click()
 await p.waitForFunction(()=>document.querySelector('#loading').hidden);await p.keyboard.press('Space')
 await p.waitForFunction(()=>lab.game?.mode==='play'&&!document.querySelector('#hud').hidden)
 console.log('Campanha normal loaded')
 await p.evaluate(()=>{
  window.brasaFrozen=true
  const g=lab.game,v=lab.view,d=v.display;d.adapt=()=>1;d.scale=1;d.resize(1)
  g.equip('sword');v.settings.third=false
  // Authored scene and real player aim; only the fixture weather clock is
  // advanced independently to witness dark/clear, not fake gameplay.
  const dt=1/60,rows=[],ctx=d.gl.getContext(),vm=v.cast.hero.run.viewmodel
  const clock=kind=>{g.climate.set('clear');const hour=g.climate.state.hour,goal=kind==='night'?0:12;let n=Math.round(((goal-hour+24)%24)/6)%4;for(let i=0;i<n;i++)g.climate.advance();for(let i=0;i<192;i++)g.tick(dt,{});v.draw(0,null)}
  const sample=()=>{
   const b=vm.bones.hand_r,palm=vm.root.getObjectByName('Chama suporte')
   const normal=palm.position.clone().set(-1,0,0).applyQuaternion(b.getWorldQuaternion(b.quaternion.clone()))
   const left=vm.bones.hand_l.getWorldPosition(palm.position.clone()),right=b.getWorldPosition(palm.position.clone())
   const held=v.magic.inspectBrasaReady(),shot=g.shots.find(s=>s.kind==='fire'&&s.from===g.p)
   const digits=['index','middle','ring','pinky','thumb'].map(d=>({name:d,points:[1,2,3].map(i=>vm.bones[d+'_0'+i+'_r'].getWorldPosition(palm.position.clone()).toArray()).concat([vm.bones[d+'_03_r'].children.find(x=>x.isBone&&x.name.includes('_04_')).getWorldPosition(palm.position.clone()).toArray()])}));
   return {contact:b.userData.sphereGraspContact?{...b.userData.sphereGraspContact}:null,digits,time:g.time,held,flight:shot?v.magic.inspectBrasaOrb(shot):null,shot:shot?{position:[shot.x,shot.y,shot.z],life:shot.life,heavy:shot.heavy}:null,
    mana:g.p.mana,wait:g.p.wait,charge:g.p.charge,cast:g.p.cast,spells:g.data.spells,equipped:g.p.equipped,position:[g.p.x,g.p.y,g.p.z],normal:normal.toArray(),hands:[left.toArray(),right.toArray()],
    camera:[...v.cam.position,...v.cam.quaternion],light:v.magic.brasaReadyLight.intensity,lightPosition:v.magic.brasaReadyLight.position.toArray(),flightLight:v.magic.worldLight.intensity,day:g.climate.state.day,first:vm.active,
    draw:d.gl.info.render.calls,programs:d.gl.info.programs.length,gl:ctx.getError()}
  }
  function step(n=1,input={},action=null){
   if(action)g.action(action)
   for(let k=0;k<n;k++){g.tick(dt,input);v.age+=dt;v.camera(dt,null);v.cast.draw(v.age,v.cam,v.outside);v.effects(dt);rows.push(sample())}
   return rows.at(-1)
  }
  function snap(){v.draw(0,null);return d.gl.domElement.toDataURL('image/png')}
  function sideSnap(axis){
   // Diagnostic ONLY: alternate observer of the actual settled 1P rig,
   // not a gameplay camera or modified pose. No extra simulation.
   const c=vm.camera.clone(),hand=vm.bones.hand_r,palm=vm.root.getObjectByName('Chama suporte'),at=palm.position.clone().fromArray(v.magic.inspectBrasaReady().local)
   const offset=at.clone().set(...axis).applyQuaternion(hand.getWorldQuaternion(hand.quaternion.clone()))
   c.position.copy(at).add(offset);c.lookAt(at);c.fov=45;c.updateProjectionMatrix();c.updateMatrixWorld(true)
   const old=d.gl.getRenderTarget();try{d.gl.setRenderTarget(null);d.gl.clear();d.gl.render(vm.scene,c);return d.gl.domElement.toDataURL('image/png')}finally{d.gl.setRenderTarget(old)}
  }
  window.brasaTest={step,sample,snap,rows,g,v,clock,sideSnap}
 })
 const snap=async(name)=>{const r=await p.evaluate(()=>({row:brasaTest.sample(),png:brasaTest.snap()}));writeFileSync(join(out,name+'.png'),Buffer.from(r.png.split(',')[1],'base64'));console.log(name,JSON.stringify(r.row));return r.row}
 if(process.env.BRASA_HEAVY_ONLY==='1'){
  await p.evaluate(()=>{brasaTest.clock('day');brasaTest.g.equip('fire');brasaTest.step(20);brasaTest.step(50,{secondary:true})})
  const before=await snap('heavy-before')
  await p.evaluate(()=>brasaTest.step(1,{secondary:true}));const release=await snap('heavy-release')
  await p.evaluate(()=>brasaTest.step(45,{}));const after=await snap('heavy-reinvoke')
  const rows=await p.evaluate(()=>brasaTest.rows);writeFileSync(join(out,'heavy-rows.json'),JSON.stringify(rows,null,2))
  assert.ok(before.charge>.95&&before.held?.serial);assert.equal(release.flight?.serial,before.held.serial);assert.equal(release.shot?.heavy,true)
  assert.equal(release.spells,before.spells+1);assert.ok(release.mana<before.mana&&Math.abs(release.mana-(before.mana-20+6.7/60))<1e-6)
  assert.ok(Math.hypot(...release.flight.center.map((x,i)=>x-before.held.center[i]))<1e-4)
  assert.ok(after.held?.serial!==before.held.serial&&after.light>0);console.log('Native capsule geometry',nativeGeometry(rows));assert.ok(rows.every(r=>r.gl===0));assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  console.log('Brasa paid heavy native PASS');process.exitCode=0
 }else{
 await p.evaluate(()=>{brasaTest.clock('night');brasaTest.step(6)})
 await snap('00-night-sword')
 await p.evaluate(()=>{brasaTest.g.equip('fire');brasaTest.step(1)})
 await snap('01-invoke-start')
 await p.evaluate(()=>brasaTest.step(7));await snap('02-invoke-mid')
 await p.evaluate(()=>brasaTest.step(15));const held=await snap('03-night-held')
 assert.ok(held.contact?.valid,'actual contact proxy invalid')
 for(const [label,axis] of [['palm-side',[0,0,.48]],['palm-front',[-.48,0,0]]]){const png=await p.evaluate(a=>brasaTest.sideSnap(a),axis);writeFileSync(join(out,'03-diagnostic-'+label+'.png'),Buffer.from(png.split(',')[1],'base64'))}
 await p.evaluate(()=>brasaTest.snap())
 // Camera fixed, actual native light only is toggled for diagnostic; no
 // color filter, exposure, sky or torch changes. Restore immediately.
 const lightOff=await p.evaluate(()=>{const {v}=brasaTest,l=v.magic.brasaReadyLight,i=l.intensity;l.intensity=0;v.display.present(v.scene,v.cast.hero.run.viewmodel.scene,v.cast.hero.run.viewmodel.camera);const png=v.display.gl.domElement.toDataURL('image/png');l.intensity=i;return png})
 writeFileSync(join(out,'04-night-only-world-light-off.png'),Buffer.from(lightOff.split(',')[1],'base64'))
 await p.evaluate(()=>brasaTest.step(1));await snap('05-night-held-restore')
 const rawPair=await p.evaluate(()=>{
  const {v}=brasaTest,d=v.display,vm=v.cast.hero.run.viewmodel,l=v.magic.brasaReadyLight;
  d.setPostprocessing(false);v.draw(0,null);const on=d.gl.domElement.toDataURL('image/png'),i=l.intensity;
  l.intensity=0;d.present(v.scene,vm.scene,vm.camera);const off=d.gl.domElement.toDataURL('image/png');
  l.intensity=i;d.setPostprocessing(true);v.draw(0,null);return {on,off}
 });for(const [k,png] of Object.entries(rawPair))writeFileSync(join(out,'05-raw-light-'+k+'.png'),Buffer.from(png.split(',')[1],'base64'))

 const last=await p.evaluate(()=>brasaTest.sample())
 await p.evaluate(()=>brasaTest.step(1,{},'primary'));const launch=await snap('06-launch-first')
 await p.evaluate(()=>brasaTest.step(4));await snap('07-flight')
 await p.evaluate(()=>brasaTest.step(26));await snap('08-reinvoke')
 await p.evaluate(()=>brasaTest.step(20));await snap('09-held-again')
 await p.evaluate(()=>{brasaTest.clock('day');brasaTest.step(3)});await snap('10-day-held')
 await p.evaluate(()=>brasaTest.step(18,{secondary:true}));await snap('11-charge')
 await p.evaluate(()=>{brasaTest.g.equip('sword');brasaTest.step(2)});const cancelled=await snap('12-swap-cancels')
 await p.evaluate(()=>{brasaTest.g.equip('fire');brasaTest.step(20)});await snap('13-new-equip')
 await p.evaluate(()=>brasaTest.step(50,{secondary:true}));const heavyBefore=await snap('14-heavy-ready')
 await p.evaluate(()=>brasaTest.step(1,{secondary:true}));const heavyAfter=await snap('15-heavy-release')
 await p.evaluate(()=>brasaTest.step(40,{}));await snap('16-heavy-reinvoked')
 await p.evaluate(()=>brasaTest.step(25,{z:-1,look:.2}));const moved=await snap('17-movement-turn')

 if(process.env.BRASA_VIDEO==='1'){
  const framesDir=join(out,'motion');mkdirSync(framesDir,{recursive:true})
  await p.evaluate(()=>{const b=brasaTest;b.g.equip('sword');b.step(12);b.g.equip('fire')})
  for(let i=0;i<48;i++){const png=await p.evaluate(i=>{const b=brasaTest;b.step(2,{},i===15?'primary':null);return b.snap()},i);writeFileSync(join(framesDir,String(i).padStart(3,'0')+'.png'),Buffer.from(png.split(',')[1],'base64'))}
 }
 const rows=await p.evaluate(()=>brasaTest.rows)
 writeFileSync(join(out,'rows.json'),JSON.stringify(rows,null,2))
 assert.equal(held.first,true);assert.equal(held.held?.gain,1);assert.ok(held.light>0)
 assert.equal(launch.flight?.serial,last.held?.serial);assert.ok(Math.hypot(...launch.flight.center.map((x,i)=>x-last.held.center[i]))<1e-4,'same launch center within 0.1 mm')
 assert.equal(launch.spells,last.spells+1);assert.ok(launch.mana<last.mana)
 assert.ok(cancelled.held===null&&cancelled.light===0);assert.equal(heavyAfter.flight?.serial,heavyBefore.held?.serial);assert.equal(heavyAfter.shot?.heavy,true);assert.ok(moved.held?.gain===1&&moved.light>0)
 console.log('Native capsule geometry',nativeGeometry(rows));assert.ok(rows.every(r=>r.gl===0));assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 console.log('Brasa normal native PASS')
 }
}finally{await browser.close()}
