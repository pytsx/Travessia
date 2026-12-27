import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {fresh} from '../src/memoria.js'
const out=process.env.DEATH_PROOF_DIR??'dist/death-proof';mkdirSync(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-webgl','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 const page=await newNativeAudioPage(browser,{viewport:{width:920,height:640},offline:true});page.setDefaultTimeout(120000)
 const errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
 await page.goto(pathToFileURL(process.env.DEATH_HTML??'dist/test-index.html').href,{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>window.lab)
 const name='Creature native death',key='comedia.1.livre.creature native death',old={...fresh(name,true),chapter:0,seeds:{0:234890}}
 await page.evaluate(({key,old})=>{localStorage.setItem(key,JSON.stringify(old));localStorage.setItem('comedia.names',JSON.stringify([old.name]));lab.settings.quality=0;document.querySelector('#world').requestPointerLock=undefined},{key,old})
 await page.getByRole('button',{name:'Modo livre',exact:true}).click();await page.locator('#name').fill(name);await page.getByRole('button',{name:'Abrir atlas de '+name,exact:true}).click();await page.locator('.card').nth(0).click();await page.waitForFunction(()=>lab.game?.i===0&&lab.game.mode==='play'&&document.querySelector('#loading').hidden)
 console.log('native actual region ready')
 const result=await page.evaluate(()=>{
  const g=lab.game,v=lab.view,m=g.alive.find(m=>m.kind==='loba'&&m.creatureVisualKey);if(!m)throw Error('actual resident wolf missing');const p=g.p
  // Locate a naturally supported, clear outdoor point near player. No health, fall or rig injection.
  let found=false
  for(let i=0;i<16;i++) {const a=p.yaw+i*Math.PI/8,x=p.x+Math.sin(a)*3,z=p.z-Math.cos(a)*3,y=g.field.height(x,z);if(!g.canSee(p,{...m,x,z,y:0})||!Number.isFinite(y))continue;const hs=[g.field.height(x-1,z),g.field.height(x+1,z),g.field.height(x,z-1),g.field.height(x,z+1)];if(Math.max(...hs)-Math.min(...hs)>.45)continue;Object.assign(m,{x,z,y:0,vy:0,support:0,deck:0,yaw:a,stun:0,hurt:0,swing:0,wind:0});found=true;break}
  if(!found)throw Error('no clear supported wolf position')
  const slot=v.cast.pool.get(m)??v.cast.pool.acquire(m);const camera=v.cam.clone(),base=g.field.height(m.x,m.z),heading=Math.PI-m.yaw
  const sideX=Math.cos(heading),sideZ=-Math.sin(heading),forwardX=Math.sin(heading),forwardZ=Math.cos(heading)
  camera.position.set(m.x+sideX*3.3+forwardX*2.3,base+2.0,m.z+sideZ*3.3+forwardZ*2.3);camera.lookAt(m.x,base+.62,m.z);camera.fov=46;camera.updateProjectionMatrix();camera.updateMatrixWorld(true)
  const frames=[],start=v.age+1
  function render(label,t){v.cast.show(slot,m,start+t,true);v.cast.updateBatches();v.display.present(v.scene,undefined,undefined,camera);const body=slot.group.getObjectByName(m.kind);const bone=n=>slot.group.getObjectByName(n);const V=()=>camera.position.clone().set(0,0,0),pos=n=>bone(n)?.getWorldPosition(V());const l=pos('hand_l'),r=pos('hand_r');const angle=(a,b,c)=>{const x=pos(a),y=pos(b),z=pos(c);return x&&y&&z?x.sub(y).angleTo(z.sub(y))*180/Math.PI:null};frames.push({label,time:t,fall:m.fall,hp:m.hp,spread:l&&r?l.distanceTo(r):null,knees:['l','r'].map(s=>angle('thigh_'+s,'calf_'+s,'foot_'+s)),diag:body?.userData.creatureContacts,png:v.display.gl.domElement.toDataURL('image/png')})}
  render('00-alive',0);g.damage(m,m.hp*4,'espada');if(m.hp!==0||m.fall!==1.12)throw Error('real death not accepted');render('01-death-start',0)
  // Actual fixed-step AI death timer and actual Cast renderer, manually sampled to capture short life reliably under software WebGL.
  for(let i=1;i<=65;i++){g.ai(1/60);const t=i/60;if([12,32,49,60,65].includes(i))render(String(i).padStart(2,'0')+'-dead',t)}
  if(!slot.group.parent)throw Error('corpse detached prematurely');for(let i=0;i<5;i++)g.ai(1/60);v.cast.visible(m,start+70/60,camera,-1,0);const expired=!slot.group.parent
  return {frames,expired,id:m.id,kind:m.kind,hp:m.hp,fall:m.fall,glError:v.display.gl.getContext().getError()}
 })
 for(const frame of result.frames){writeFileSync(out+'/'+frame.label+'.png',Buffer.from(frame.png.split(',')[1],'base64'));delete frame.png}
 writeFileSync(out+'/metrics.json',JSON.stringify(result,null,2));console.log(JSON.stringify({kind:result.kind,id:result.id,expired:result.expired,hp:result.hp,fall:result.fall,glError:result.glError,frames:result.frames.map(({label,time,fall,hp,spread,knees,diag})=>({label,time,fall,hp,spread,knees,clearance:diag?.clearance,settled:diag?.settled}))}));assert.equal(result.hp,0);assert.equal(result.expired,true);assert.equal(result.glError,0);assert.deepEqual(errors,[])
 if(process.env.EXPECT_SIDE!=='0'){const first=result.frames[0],start=result.frames[1],last=result.frames.at(-1);assert.ok(Math.abs(first.spread-start.spread)<1e-8);assert.ok(first.knees.every((k,i)=>Math.abs(k-start.knees[i])<1e-5));assert.ok(last.spread<first.spread);assert.ok(last.spread<.6);assert.ok(last.knees.every(k=>k<115));assert.ok(last.diag?.settled);assert.ok(last.diag.clearance>=-.001)}
}finally{await browser.close()}
