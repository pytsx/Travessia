// Native actual authored Selva player, trusted keyboard hold/release/reverse.
// Fixture positions only the starting player; all seam crossings are Game.tick
// + native Rapier acceptance. No manual event/camera/world teleport.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import {fresh} from '../src/memoria.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
const root=process.env.RIVER_PROOF_DIR??'dist/river-loop-proof'
const chapters=(process.env.RIVER_CHAPTERS??'0').split(',').map(Number)
assert.ok(chapters.length&&chapters.every(i=>Number.isInteger(i)&&i>=0&&i<8))
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 for(const chapter of chapters){
 const out=chapters.length===1?root:root+'/chapter-'+chapter;mkdirSync(out,{recursive:true})
 const page=await newNativeAudioPage(browser,{viewport:{width:960,height:640},offline:true});page.setDefaultTimeout(150000);const errors=[],network=[]
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text())){errors.push(m.text());console.error(m.text().slice(0,400))}});page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 const url=new URL(pathToFileURL('dist/test-index.html'));url.search='';await page.goto(url.href);await page.getByRole('button',{name:'Modo livre',exact:true}).click()
 await page.evaluate(data=>{lab.settings.quality=1;lab.settings.third=false;lab.settings.depthOfField=false;lab.settings.motionBlur=true;document.querySelector('#world').requestPointerLock=undefined;void lab.begin(data)},{...fresh('Prova rio circular',true),chapter,seeds:{[chapter]:234890+chapter}})
 await page.waitForFunction(i=>lab.game?.i===i&&lab.game.mode==='play'&&document.querySelector('#loading').hidden&&lab.game.riverLoop,chapter)
 await page.evaluate(()=>{
  const g=lab.game,v=lab.view,p=g.p
  // Inside native playable bounds at the mouth, normal grounded swimming/wading
  // state. Only this initial fixture placement is direct.
  // Narrow/curved downstream mouths require starting in the actual channel,
  // not a straight line from a bend onto a dry bank.
  const startX=g.i>=3?54.5:53.4
  Object.assign(p,{x:startX,z:g.field.river(startX),y:0,support:0,deck:0,vx:0,vz:0,vy:0,yaw:Math.PI/2,pitch:0,grounded:true,dash:0,swing:0,push:null})
  if(g.i===0||g.i===2)g.climate.set('storm')
  v.follow.reset();v.display.post?.reset()
  const f=g.field,before={player:p,field:f,character:g.character,level:g.level,obstacles:g.obstacles,chapter:g.data.chapter,kills:g.data.kills,dead:JSON.stringify(g.level.dead),taken:JSON.stringify(g.level.taken),stars:JSON.stringify(g.data.stars),terrainCount:g.character.terrainCount}
  const proof=window.riverLoopProof={events:[],frames:[],controls:[],time:g.time,snapshot:()=>({x:p.x,z:p.z,yaw:p.yaw,pitch:p.pitch,vx:p.vx,vz:p.vz,grounded:p.grounded,support:p.support,revision:g.riverLoop.revision,blocked:g.riverLoop.blockedSide,mist:g.riverLoop.mist(p),same:p===g.p&&f===g.field&&before.character===g.character&&before.level===g.level&&before.obstacles===g.obstacles&&before.terrainCount===g.character.terrainCount&&before.chapter===g.data.chapter&&before.kills===g.data.kills&&before.dead===JSON.stringify(g.level.dead)&&before.taken===JSON.stringify(g.level.taken)&&before.stars===JSON.stringify(g.data.stars)})}
  const send=g.send;g.send=function(type,event){if(type==='river-loop')proof.events.push({event,...proof.snapshot(),sourceMist:g.riverLoop.mist({...event.from,r:p.r}),targetMist:g.riverLoop.mist({...event.to,r:p.r}),time:g.time});return send.call(g,type,event)}
  for(const key of ['keydown','keyup'])addEventListener(key,e=>{if(['KeyW','KeyS'].includes(e.code))proof.controls.push({type:key,code:e.code,trusted:e.isTrusted,repeat:e.repeat,time:g.time})})
  const d=v.display,original=d.present.bind(d),seen=new Set()
  d.present=function(...args){
    const result=original(...args),snapshot=proof.snapshot(),rev=snapshot.revision,x=p.x
    let stage=null
    if(rev===0&&x>54.4)stage='01-east-before'
    if(rev===1&&x< -54.8)stage='02-west-after'
    if(rev===1&&x> -54.45)stage='03-west-inland'
    if(rev===1&&x< -54.4&&p.vx<-.5&&seen.has('03-west-inland'))stage='04-west-before'
    if(rev===2&&x>54.8)stage='05-east-after'
    if(rev===2&&x<54.45)stage='06-east-inland'
    if(stage&&(!seen.has(stage)||stage.includes('before'))){const frame={stage,...snapshot,camera:[...v.cam.position,...v.cam.quaternion],density:v.scene.fog.density,overlay:!!args[1],png:d.gl.domElement.toDataURL('image/png')},prior=proof.frames.findIndex(f=>f.stage===stage);if(prior<0)proof.frames.push(frame);else proof.frames[prior]=frame;seen.add(stage)}
    return result
  }
 })
 const status=()=>page.evaluate(()=>riverLoopProof.snapshot())
 const diagnostic=async(error)=>{const state=await Promise.race([page.evaluate(()=>{const g=lab.game,p=g.p,f=g.field;return {chapter:g.i,body:riverLoopProof.snapshot(),center:f.river(p.x),radius:f.radius(p.x),depth:f.depth(p.x,p.z),captures:riverLoopProof.frames.map(x=>x.stage),events:riverLoopProof.events}}).catch(()=>null),new Promise(resolve=>setTimeout(()=>resolve(null),3000))]);console.error('Native river gate failure',JSON.stringify(state));throw error}

 await page.keyboard.down('w')
 try{await page.waitForFunction(()=>riverLoopProof.snapshot().revision===1&&riverLoopProof.snapshot().blocked===0,{},{timeout:60000})}catch(error){await diagnostic(error)}finally{await page.keyboard.up('w')}
 const first=await status();assert.equal(first.revision,1);assert.ok(first.x< -52&&first.x> -54.47);assert.ok(first.same&&first.grounded);assert.ok(first.vx>0);console.log('first held W wrap and inland',first)
 await page.waitForFunction(()=>Math.abs(riverLoopProof.snapshot().vx)<.25,{},{timeout:15000})
 const stopped=await status();assert.equal(stopped.revision,1);assert.ok(stopped.same)
 await page.keyboard.down('s')
 try{await page.waitForFunction(()=>riverLoopProof.snapshot().revision===2&&riverLoopProof.snapshot().blocked===0,{},{timeout:60000})}catch(error){await diagnostic(error)}finally{await page.keyboard.up('s')}
 const second=await status();assert.equal(second.revision,2);assert.ok(second.x>52&&second.x<54.47);assert.ok(second.same&&second.grounded);assert.ok(second.vx<0);console.log('reverse held S wrap and inland',second)
 await page.waitForFunction(()=>Math.abs(riverLoopProof.snapshot().vx)<.25,{},{timeout:15000})
 const data=await page.evaluate(()=>({chapter:lab.game.i,frozen:lab.game.field.frozen,events:riverLoopProof.events,frames:riverLoopProof.frames,controls:riverLoopProof.controls,final:riverLoopProof.snapshot(),gl:lab.view.gl.getContext().getError()}))
 for(const f of data.frames){writeFileSync(out+'/'+f.stage+'.png',Buffer.from(f.png.split(',')[1],'base64'));delete f.png}
 writeFileSync(out+'/loop-metrics.json',JSON.stringify(data,null,2))
 assert.equal(data.events.length,2);assert.deepEqual(data.events.map(x=>x.event.revision),[1,2]);assert.ok(data.events.every(x=>x.grounded&&x.same&&x.yaw===Math.PI/2&&x.pitch===0));assert.ok(data.events[0].vx>0&&data.events[1].vx<0);assert.ok(data.events.every(e=>Math.abs(e.sourceMist-e.targetMist)<.003))
 assert.deepEqual(data.controls.filter(e=>!e.repeat).map(e=>[e.type,e.code,e.trusted]),[['keydown','KeyW',true],['keyup','KeyW',true],['keydown','KeyS',true],['keyup','KeyS',true]])
 assert.deepEqual(data.frames.map(f=>f.stage),['01-east-before','02-west-after','03-west-inland','04-west-before','05-east-after','06-east-inland'])
 assert.ok(data.frames.every(f=>f.same&&f.overlay));assert.ok(data.frames[0].density>.9&&data.frames[1].density>.9&&data.frames[3].density>.9&&data.frames[4].density>.9)
 for(const [a,b] of [[0,1],[3,4]]){const first=data.frames[a],last=data.frames[b],dot=Math.abs(first.camera.slice(3).reduce((s,v,i)=>s+v*last.camera[3+i],0));assert.ok(dot>.98,'camera heading jumped');assert.ok(first.mist>.8&&last.mist>.8,'mouth fog did not cover the passage')}
 assert.equal(data.gl,0);assert.deepEqual(errors,[]);assert.deepEqual(network,[]);assert.equal(data.final.revision,2);assert.ok(data.final.same)
 console.log('Native chapter '+chapter+' held W→west, stop, held S→east, two exact accepted events, no scene/quest/physics replacement; same heading and mist, six real frames PASS')
 await page.close()
 }
}finally{await browser.close()}
