// Real normal campaign A/B with native controls. Only read-only game diagnostics;
// same real saved noon checkpoint, not a renderer-only pose or voxel map.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync,readFileSync,copyFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {Game} from '../games/divina-comedia/src/jogo.js'
import {fresh,key} from '../games/divina-comedia/src/memoria.js'
import {generateWorld} from '@travessia/engine'
import {gameSpec} from '../games/divina-comedia/game.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
const out=resolve(process.env.SNAP_DIR??'dist/material-relief-campaign'),[beforeHtml,afterHtml]=process.argv.slice(2);mkdirSync(out,{recursive:true});assert(beforeHtml&&afterHtml)
const data={...fresh('Relevo da Selva'),origin:'fire',difficulty:.57,seeds:{0:234890,1:234891}}
const fixture=new Game(data);fixture.mode='play';fixture.time=975;fixture.climate.update(975,fixture.p.x,fixture.p.z,975);fixture.save();fixture.disposeMotion()
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const results=[]
// Resume only a fully completed native baseline if a later output write failed.
// This does not reuse a partial candidate or change the real matched inputs.
const resume=process.env.RELIEF_REUSE_BASELINE
if(resume){const saved=JSON.parse(readFileSync(join(resume,'proof.json')));assert(saved.length===1&&saved[0].id==='before'&&saved[0].initial.seed===234890&&saved[0].returned.p.grounded);assert.deepEqual(saved[0].errors,[]);assert.deepEqual(saved[0].requests,[]);results.push(saved[0]);for(const name of ['before-01-approach.png','before-02-contact.png'])copyFileSync(join(resume,name),join(out,name))}
try{
 for(const [id,html] of [...(!resume?[['before',beforeHtml]]:[]),['after',afterHtml]]){
  const p=await newNativeAudioPage(browser,{viewport:{width:960,height:600},offline:true,...(id==='after'&&process.env.RELIEF_VIDEO==='1'?{recordVideo:{dir:join(out,'video'),size:{width:768,height:480}}}:{})});p.setDefaultTimeout(90000)
  const errors=[],requests=[];p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop/i.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
  await p.addInitScript(({data,k})=>{if(!localStorage.getItem(k)){localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]))}localStorage.setItem('comedia.settings',JSON.stringify({quality:1,vol:0,music:0,voices:false,third:false,postprocessing:true,depthOfField:false,motionBlur:false}));Object.defineProperty(HTMLCanvasElement.prototype,'requestPointerLock',{value:undefined,configurable:true});window.trusted=0;for(const type of ['keydown','keyup','pointerdown','pointerup','pointermove'])document.addEventListener(type,e=>{if(e.isTrusted)window.trusted++},true)},{data,k:key(data.name,false)})
  await p.goto(pathToFileURL(resolve(html)).href);assert.equal(new URL(p.url()).search,'');await p.getByRole('button',{name:'Campanha',exact:true}).click();await p.getByRole('button',{name:'Continuar · Selva Escura',exact:true}).click();await p.waitForFunction(()=>document.querySelector('#loading').hidden&&lab.game);if(await p.evaluate(()=>!!lab.film))await p.keyboard.press('Space');await p.waitForFunction(()=>lab.game.mode==='play'&&!document.querySelector('#hud').hidden)
  const snap=()=>p.evaluate(()=>{const g=lab.game,a=g.p,f=g.field,v=lab.view,d=v.display,meshes=[];v.scene.traverse(m=>{if(m.isMesh&&m.geometry?.attributes?.position?.count===37249)meshes.push({vertices:m.geometry.attributes.position.count,indices:m.geometry.index.count,vertex:m.geometry.attributes.position.getY(92*193+108),mask:m.geometry.attributes.color.getX(92*193+108)})});return {mode:g.mode,chapter:g.i,seed:g.seed,voxel:g.voxelSelva,p:{x:a.x,z:a.z,y:a.y,grounded:a.grounded,support:a.support,yaw:a.yaw,pitch:a.pitch,hp:a.hp,vx:a.vx,vz:a.vz},bed:f.bed(a.x,a.z),height:f.height(a.x,a.z),camera:v.cam.position.toArray(),rain:g.climate.state.rain,hour:g.climate.state.hour,spells:g.data.spells,kills:g.data.kills,seedState:g.data.seeds,geom:meshes,draws:d.gl.info.render.calls,triangles:d.gl.info.render.triangles,geometryCount:d.gl.info.memory.geometries,textureCount:d.gl.info.memory.textures,trusted:window.trusted,rockRelief:f.spec.valley.rockRelief??0,groundVertex:f.heights[92*193+108],physicalAt:f.height(9,-3),blend:f.materialBlendAtVertex?.(92*193+108)??null}})
  const initial=await snap();assert.equal(initial.seed,234890);assert.equal(initial.chapter,0);assert.ok(!initial.voxel);assert.equal(initial.rockRelief,id==='before'?0:.14);assert.equal(initial.p.x,0);assert.equal(initial.p.z,43);console.log(id,'normal loaded',initial.hour,initial.p)
  // Real side movement, then face the mineral outcrop from the same west side.
  const route=[];const move=async(key,field,target,direction)=>{await p.keyboard.down(key);try{await p.waitForFunction(({field,target,direction})=>direction*(lab.game.p[field]-target)>=0,{field,target,direction},{timeout:120000})}finally{await p.keyboard.up(key)}await p.waitForFunction(()=>Math.hypot(lab.game.p.vx,lab.game.p.vz)<.035);const row=await snap();route.push(row);console.log(id,key,target,row.p,row.height);return row}
  await p.keyboard.down('ShiftLeft');try{await move('KeyW','z',-2.8,-1)}finally{await p.keyboard.up('ShiftLeft')}
  await move('KeyD','x',5.75,1)
  let mouse={x:480,y:300};await p.mouse.move(mouse.x,mouse.y)
  const axis=async(field,target,negative,positive)=>{const read=()=>p.evaluate(f=>lab.game.p[f],field);let v=await read();if(Math.abs(target-v)>.08){const dir=target>v?1:-1,k=dir>0?positive:negative;await p.keyboard.down(k);try{await p.waitForFunction(({field,target,dir})=>dir*(lab.game.p[field]-target)>=-.04,{field,target,dir})}finally{await p.keyboard.up(k)}await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))}for(let i=0;i<20;i++){const delta=target-await read();if(Math.abs(delta)<.008)return;const n=Math.sign(delta)*Math.min(30,Math.max(1,Math.round(Math.abs(delta)/.0023)));if(field==='yaw')mouse.x+=n;else mouse.y-=n;await p.mouse.move(mouse.x,mouse.y);await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))}assert(Math.abs(target-await read())<.025)}
  await axis('yaw',Math.PI/2,'ArrowLeft','ArrowRight');await axis('pitch',-.45,'ArrowDown','ArrowUp')
  const approach=await snap();assert(approach.p.grounded);await p.screenshot({path:join(out,id+'-01-approach.png')})
  await move('KeyW','x',8.8,1)
  const contact=await snap();assert(contact.p.grounded);assert(contact.p.y<.12);assert(contact.p.hp===initial.p.hp);assert.equal(contact.kills,initial.kills);assert.equal(contact.spells,initial.spells);assert(contact.trusted>4);await p.screenshot({path:join(out,id+'-02-contact.png')})
  await move('KeyS','x',5.75,-1);const returned=await snap();assert(returned.p.grounded)
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);results.push({id,initial,route,approach,contact,returned,errors,requests});writeFileSync(join(out,'proof.json'),JSON.stringify(results,null,2));const video=p.video();await p.close();if(video)console.log('native recording',await video.path())
 }
 const [a,b]=results;assert.equal(a.initial.height,b.initial.height);assert.equal(a.initial.seed,b.initial.seed);assert.equal(a.initial.groundVertex,a.initial.geom[0]?.vertex);assert.equal(b.initial.groundVertex,b.initial.geom[0]?.vertex);assert(b.initial.physicalAt>a.initial.physicalAt+.10);assert(b.initial.blend>=.95);assert.equal(b.initial.geom[0].mask,b.initial.blend);assert.equal(a.initial.geom[0].indices,b.initial.geom[0].indices);assert(Math.abs(a.contact.p.x-b.contact.p.x)<1);assert(Math.abs(a.contact.p.z-b.contact.p.z)<1);assert(Math.abs(a.approach.p.yaw-b.approach.p.yaw)<.04);assert(Math.abs(a.approach.p.pitch-b.approach.p.pitch)<.04);console.log('Native terrain relief PASS')
}finally{await browser.close()}
