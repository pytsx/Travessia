import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fresh,key} from '../src/memoria.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
// Native product fixture: fixed seed and initial placement, followed by real KCC movement.
// The regular game renderer and physical scene remain authoritative; no simulated pose.
const html=process.env.BRASA_ARM_HTML??'dist/test-index.html'
const out=resolve(process.env.BRASA_ARM_OUT??'dist/brasa-arm-contact');mkdirSync(out,{recursive:true})
const result={html,errors:[],network:[]}
const data={...fresh('Brasa madeira prova'),seeds:{0:234890}}
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,
 ignoreDefaultArgs:['--disable-dev-shm-usage'],args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-watchdog','--disable-hang-monitor','--disable-gpu-shader-disk-cache']})
try{
 const page=await newNativeAudioPage(browser,{viewport:{width:896,height:576},offline:true,isMobile:true,hasTouch:true,deviceScaleFactor:1})
 page.setDefaultTimeout(120000);page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|VALIDATE_STATUS false/i.test(m.text())){result.errors.push(m.text());console.error(m.text().slice(0,2000))}});page.on('pageerror',e=>{result.errors.push(e.message);console.error(e.message)});page.on('request',r=>{if(/^https?:/.test(r.url()))result.network.push(r.url())})
 await page.addInitScript(({data,k})=>{
  localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]));localStorage.setItem('comedia.settings',JSON.stringify({quality:1,depthOfField:false,motionBlur:false,cloudDetail:0}))
  const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=f=>raf(function tick(t){if(window.brasaFrozen)raf(tick);else f(t)})
 },{data,k:key(data.name,false)})
 await page.goto(pathToFileURL(resolve(html)).href)
 await page.getByRole('button',{name:'Campanha',exact:true}).tap()
 await page.getByRole('button',{name:'Continuar · Selva Escura',exact:true}).tap()
 await page.waitForFunction(()=>document.querySelector('#loading').hidden);await page.keyboard.press('Space')
 await page.waitForFunction(()=>lab.game?.mode==='play'&&!document.querySelector('#hud').hidden)
 console.log('Selva normal seed 234890 carregada')
 await page.evaluate(()=>{
  window.brasaFrozen=true
  const g=lab.game,v=lab.view,d=v.display,vm=v.cast.hero.run.viewmodel,dt=1/60,L=v.magic.brasaReadyLight,p=g.p
  const tree=g.obstacles.find(o=>o.kind==='tree'&&o.x===4.7134246956557035&&o.z===41.56969305127859)
  if(!tree)throw Error('Árvore exata do defeito não encontrada')
  g.climate.set('clear')
  let obstacle=tree
  const native=g.character.toolOcclusion,costFrames=[],rows=[]
  let frame=null
  g.character.toolOcclusion=(...args)=>{const t=performance.now(),hit=native(...args);if(frame){frame.count++;frame.ms+=performance.now()-t}return hit}
  const vec=()=>v.cam.position.clone()
  const worldPoint=local=>{
   const point=local.clone().applyMatrix4(vm.camera.matrixWorldInverse)
   point.x*=vm.camera.projectionMatrix.elements[0]/v.cam.projectionMatrix.elements[0]
   point.y*=vm.camera.projectionMatrix.elements[5]/v.cam.projectionMatrix.elements[5]
   return point.applyMatrix4(v.cam.matrixWorld)
  }
  const point=a=>({x:a.x,y:a.y,z:a.z}),orbPoint=a=>({x:a[0],y:a[1],z:a[2]})
  function meshProof(){
   const both=!!p.charge||(p.cast>0&&p.castKind==='fire'&&p.castVariant==='hold')
   let inside=0,visible=0,total=0,minRadial=Infinity,maxPenetration=0
   const {bottom,top}=g.motionSolid(obstacle)
   vm.root.traverse(mesh=>{
    if(!mesh.isSkinnedMesh||!mesh.visible)return
    const geo=mesh.geometry,{skinIndex,skinWeight,position}=geo.attributes,index=geo.index,{start,count}=geo.drawRange
    if(!index)return
    const measured=mesh.skeleton.bones.map(n=>(both?/(upperarm|lowerarm|hand|index|middle|ring|pinky|thumb).*_[rl]$/:/(upperarm|lowerarm|hand|index|middle|ring|pinky|thumb).*_r$/).test(n.name))
    const seen=new Set();mesh.skeleton.update()
    for(let i=start;i<Math.min(start+count,index.count);i++){
     const k=index.getX(i);if(seen.has(k))continue;seen.add(k)
     let w=0;for(let j=0;j<4;j++)if(measured[skinIndex.getComponent(k,j)])w+=skinWeight.getComponent(k,j)
     if(w<=.5)continue
     const vertex=vec().fromBufferAttribute(position,k);mesh.applyBoneTransform(k,vertex);vertex.applyMatrix4(mesh.matrixWorld)
     const q=vertex.clone().project(vm.camera),world=worldPoint(vertex),radial=Math.hypot(world.x-obstacle.x,world.z-obstacle.z)
     total++;if(q.toArray().every(v=>Math.abs(v)<1))visible++
     minRadial=Math.min(minRadial,radial)
     if(radial<obstacle.r&&world.y>=bottom&&world.y<=top){inside++;maxPenetration=Math.max(maxPenetration,obstacle.r-radial)}
    }
   })
   return {total,visible,inside,minRadial,maxPenetration}
  }
  function sample(phase,mesh=false){
   const held=v.magic.inspectBrasaReady(),shot=g.shots.find(s=>s.kind==='fire'&&s.from===p),cam=v.cam.position
   const orb=held?vec().fromArray(held.center):null
   const hand=vm.bones.hand_r,wrist=hand.getWorldPosition(vec()),light=L.position
   return {phase,time:g.time,player:point(p),grounded:p.grounded,clearance:Math.hypot(p.x-obstacle.x,p.z-obstacle.z)-obstacle.r,obstacle:obstacle.kind,
     cam:cam.toArray(),held,orbClear:orb?g.character.clearSegment(point(cam),point(orb)):null,
     orbVisible:held?vec().fromArray(held.local).project(vm.camera).toArray().every(v=>Math.abs(v)<1):null,
     light:light.toArray(),lightClear:g.character.clearSegment(point(cam),point(light)),intensity:L.intensity,
     palmValid:hand.userData.sphereGraspContact?.valid??null,wrist:wrist.toArray(),fingers:Object.entries(vm.bones).filter(([n])=>/(index|middle|ring|pinky|thumb).*_r$/.test(n)).map(([n,b])=>[n,b.quaternion.toArray()]),
     mana:p.mana,charge:p.charge,cast:p.cast,wait:p.wait,spells:g.data.spells,
     shot:shot?{x:shot.x,y:shot.y,z:shot.z,life:shot.life,heavy:shot.heavy,damage:shot.damage}:null,
     flight:shot?v.magic.inspectBrasaOrb(shot):null,mesh:mesh?meshProof():undefined}
  }
  function step(n,phase,input={},action=null){
   if(action)g.action(action)
   for(let k=0;k<n;k++){
    g.tick(dt,input);v.age+=dt;v.camera(dt,null);v.cast.draw(v.age,v.cam,v.outside);frame={phase,count:0,ms:0};const at=performance.now()
    try{v.effects(dt)}finally{frame.effectMs=performance.now()-at;costFrames.push(frame);frame=null}
    // The supporting knuckles can cross a trunk for a single charge tick.
    if(phase==='charge'||k%5===0||k===n-1)rows.push(sample(phase,true))
   }
  }
  function snap(phase){
   v.draw(0,null);const row=sample(phase,true);row.gl=d.gl.getContext().getError();rows.push(row)
   return {row,png:d.gl.domElement.toDataURL('image/png')}
  }
  // Controlled initial fixture placement, then actual KCC approach.
  if(!g.equip('fire'))throw Error('Brasa não equipada')
  const place=(target,phase)=>{obstacle=target;p.x=target.x;p.z=target.z+target.r+1.8;p.y=0;p.vx=p.vz=0;p.yaw=0;p.pitch=0;g.view.yaw=0;g.view.pitch=0;v.follow.reset();step(24,phase)}
  place(tree,'free')
  const gate=g.obstacles.find(o=>o.kind==='gate'&&o.x>0)
  if(!gate)throw Error('Portão de alvenaria real da Selva não encontrado')
  window.armProof={tree:{x:tree.x,z:tree.z,r:tree.r,y:tree.y,h:tree.h},gate:{x:gate.x,z:gate.z,r:gate.r,y:gate.y,h:gate.h},placeGate:()=>place(gate,'gate-free'),sample,step,snap,rows,costFrames,g,v,vm,restore:()=>{g.character.toolOcclusion=native}}
 })
 const snap=async name=>{
  const x=await page.evaluate(n=>armProof.snap(n),name);writeFileSync(join(out,name+'.png'),Buffer.from(x.png.split(',')[1],'base64'));console.log(name,JSON.stringify({clearance:x.row.clearance,inside:x.row.mesh?.inside,orbClear:x.row.orbClear,lightClear:x.row.lightClear,spells:x.row.spells,charge:x.row.charge}));return x.row
 }
 result.far=await snap('01-free')
 await page.evaluate(()=>{const a=armProof;for(let i=0;i<110;i++){a.step(1,'approach',{x:0,z:1});if(a.sample('approach').clearance<.64)break}a.step(22,'near')})
 result.near=await snap('02-near')
 assert.ok(result.near.grounded&&result.near.clearance>.59&&result.near.clearance<.66,'native KCC failed to stop at the trunk clearance')
 await page.evaluate(()=>armProof.step(1,'tap',{},'primary'))
 result.tap=await snap('03-tap')
 await page.evaluate(()=>armProof.step(35,'reinvoke'))
 result.reinvoke=await snap('04-reinvoke')
 await page.evaluate(()=>armProof.step(50,'charge',{secondary:true}))
 result.charge=await snap('05-charge')
 await page.evaluate(()=>armProof.step(1,'heavy-release',{secondary:true}))
 result.release=await snap('06-release')
 await page.evaluate(()=>armProof.step(55,'recover'))
 result.recover=await snap('07-recover')
 await page.evaluate(()=>armProof.placeGate())
 result.gateFree=await snap('08-gate-free')
 await page.evaluate(()=>{const a=armProof;for(let i=0;i<110;i++){a.step(1,'gate-approach',{x:0,z:1});if(a.sample('gate-approach').clearance<.42)break}a.step(15,'gate-near')})
 result.gateNear=await snap('09-gate-near')
 const evidence=await page.evaluate(()=>({tree:armProof.tree,gate:armProof.gate,rows:armProof.rows,cost:armProof.costFrames}))
 Object.assign(result,evidence)
 const assertHeld=(row,label)=>{
  assert.ok(row.grounded&&row.held&&row.held.gain>0,label+' · Brasa visível em apoio')
  assert.equal(row.palmValid,true,label+' · contato anatômico da palma')
  assert.equal(row.orbVisible,true,label+' · esfera na tela')
  assert.equal(row.orbClear,true,label+' · esfera livre')
  assert.equal(row.lightClear,true,label+' · luz livre')
  assert.ok(row.intensity>0,label+' · fonte luminosa real')
 }
 for(const phase of ['far','near','reinvoke','charge','recover','gateFree','gateNear'])assertHeld(result[phase],phase)
 assert.equal(evidence.rows.filter(r=>r.phase==='charge'&&r.mesh).length,50)
 for(const row of evidence.rows){
  if(row.mesh){assert.ok(row.mesh.total>0,row.phase+' · amostra da pele real');assert.equal(row.mesh.inside,0,row.phase+' · pele atravessou geometria física')}
  if(row.gl!==undefined)assert.equal(row.gl,0,row.phase+' · erro GL')
  assert.ok(row.fingers.every(([,q])=>q.every(Number.isFinite)),row.phase+' · dedos inválidos')
  if(row.held){assert.equal(row.orbVisible,true,row.phase+' · esfera saiu da tela');assert.equal(row.orbClear,true,row.phase+' · esfera dentro de sólido');assert.equal(row.lightClear,true,row.phase+' · luz dentro de sólido')}
 }
 assert.equal(result.far.held.serial,result.near.held.serial)
 assert.equal(result.far.intensity,result.near.intensity)
 assert.equal(result.tap.spells,result.near.spells+1);assert.equal(result.tap.shot?.heavy,false);assert.equal(result.tap.flight?.serial,result.near.held.serial);assert.ok(result.tap.mana<result.near.mana)
 assert.notEqual(result.reinvoke.held.serial,result.near.held.serial)
 assert.ok(result.charge.charge>.95)
 assert.equal(result.release.spells,result.charge.spells+1);assert.equal(result.release.shot?.heavy,true);assert.equal(result.release.flight?.serial,result.charge.held.serial);assert.ok(result.release.mana<result.charge.mana)
 assert.notEqual(result.recover.held.serial,result.charge.held.serial)
 assert.ok(result.gateNear.grounded&&result.gateNear.clearance>.3&&result.gateNear.clearance<.48,'KCC não se aproximou da estrutura de alvenaria')
 assert.equal(result.gateFree.held.serial,result.gateNear.held.serial)
 assert.deepEqual(result.errors,[]);assert.deepEqual(result.network,[]);console.log('PASS: Brasa nativa, 50 ticks de carga sem atravessamento, esfera/luz e dois lançamentos; árvore e alvenaria')
 result.pass=true
}catch(e){result.error=e.stack;console.error(e.stack);throw e}
finally{writeFileSync(join(out,'receipt.json'),JSON.stringify(result,null,2));await browser.close()}
