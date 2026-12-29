// Actual campaign checkpoint and shared meteorological field; A/B toggles
// only the optional low-cloud volume in sky and water at the same clock.
// No weather mutation, player teleport, replacement renderer or geometry.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {Game} from '../src/jogo.js'
import {fresh,key} from '../src/memoria.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
const out=resolve(process.env.SKY_PROOF_DIR??'dist/cloud-composition-ui-proof');mkdirSync(out,{recursive:true})
const seed=42,frontTime=70,data={...fresh('Céu regional'),origin:'fire',difficulty:.57,seeds:{0:seed,1:seed+1}},fixture=new Game(data)
fixture.mode='play'
const solar=process.env.SKY_PROOF_SOLAR??'night'
assert.ok(['day','night'].includes(solar))
if(solar==='day'){fixture.climate.update(frontTime-4,fixture.p.x,fixture.p.z,frontTime-4);fixture.climate.advance();fixture.climate.advance()}
const fixedWeather=process.env.SKY_PROOF_WEATHER??'';if(fixedWeather)fixture.climate.set(fixedWeather);fixture.time=frontTime;fixture.climate.update(frontTime,fixture.p.x,fixture.p.z,frontTime);fixture.save();fixture.disposeMotion()
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 const p=await newNativeAudioPage(browser,{viewport:{width:960,height:600},offline:true}),errors=[],network=[];p.setDefaultTimeout(120000)
 p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY|feedback loop|VALIDATE_STATUS false/i.test(m.text()))errors.push(m.text())});p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
 await p.addInitScript(({data,k})=>{if(!localStorage.getItem(k)){localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]));localStorage.setItem('comedia.settings',JSON.stringify({quality:1,cloudDetail:3}))}document.addEventListener('DOMContentLoaded',()=>{document.querySelector('#world').requestPointerLock=undefined});const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.skyFixtureFrozen)fn(t)})},{data,k:key(data.name,false)})
 await p.goto(pathToFileURL(resolve('dist/test-index.html')).href);await p.getByRole('button',{name:'Campanha',exact:true}).click();await p.getByRole('button',{name:'Continuar · Selva Escura',exact:true}).click();await p.waitForFunction(()=>document.querySelector('#loading').hidden,null,{polling:50});await p.keyboard.press('Space');await p.waitForFunction(()=>lab.game?.mode==='play'&&!document.querySelector('#hud').hidden)

 const temporal=await p.evaluate(()=>{
  window.skyFixtureFrozen=true;
  const g=lab.game,v=lab.view,s=v.scene,d=v.display,cam=v.cam,gl=d.gl,u=s.getObjectByName('Firmamento').material.uniforms
  d.adapt=()=>1;d.scale=1;d.resize(1)
  if(u.spatialSkyComposition.value!==1||u.spatialSkyCumulusDetail.value!==3)throw Error('Expected actual high composition')
  const origin=cam.position.clone().set(g.p.x,g.p.y+1.6,g.p.z)
  cam.position.copy(origin);cam.lookAt(origin.clone().add(cam.position.clone().set(.631,.45,-.631).multiplyScalar(100)));cam.updateMatrixWorld(true)
  const start=g.time-g.arrival,globalStart=g.weatherEpoch+g.time,initialRain=g.climate.state.rain,rows=[]
  for(let i=0;i<=16;i++){
   const time=start+i*.5,globalTime=globalStart+i*.5
   g.climate.update(time,g.p.x,g.p.z,globalTime)
   v.animateLevel(v.age+i*.5,.5,cam);d.render(s,cam);gl.getContext().finish()
   const local=g.climate.state,f=g.climate.skyField().field,q=g.climate.sampleAt(45.465591,-2.465591),q2=g.climate.sampleAt(64.298056,43)
   if(i===0&&Math.abs(local.rain-initialRain)>.03)throw Error('Actual local clock mismatch: '+JSON.stringify({start,globalStart,initialRain,rain:local.rain,time:g.time,arrival:g.arrival,epoch:g.weatherEpoch}))
   const row={i,time,globalTime,fieldTime:f.fieldTime,revision:f.revision,localRain:local.rain,wetRain:q.rain,dryRain:q2.rain,gl:gl.getContext().getError()}
   if([0,8,16].includes(i))row.png=gl.domElement.toDataURL('image/png')
   rows.push(row)
  }
  return {initialRain,rows}
 })
 for(const r of temporal.rows)if(r.png){writeFileSync(join(out,'time-'+r.i+'.png'),Buffer.from(r.png.split(',')[1],'base64'));delete r.png}
 // Restore the application clock to the final controlled step before
 // resuming, rather than stepping the meteorological owner backwards.
 await p.evaluate(()=>{lab.game.time+=8;window.skyFixtureFrozen=false})
 assert.ok(temporal.rows.every((r,i)=>r.gl===0&&(!i||r.fieldTime>=temporal.rows[i-1].fieldTime&&r.revision>=temporal.rows[i-1].revision)))
 writeFileSync(join(out,'temporal.json'),JSON.stringify({temporal,errors,network},null,2))
 await p.keyboard.press('Escape');await p.getByRole('button',{name:'Opções',exact:true}).click()
 const label=p.locator('label').filter({hasText:'Detalhe das nuvens'}),detail=label.locator('select')
 const options=await detail.locator('option').allTextContents();assert.equal(options.length,4)
 const receipt=[]
 for(const [choice,tier] of [[0,0],[1,1],[2,2],[3,3]]){
  await detail.selectOption(String(choice))
  await p.waitForFunction(tier=>{const sky=lab.view.scene.getObjectByName('Firmamento');return !!sky&&sky.material.uniforms.spatialSkyCumulusDetail.value===tier&&(tier?sky.material.defines.SPATIAL_SKY_CUMULUS===1:!sky.material.defines.SPATIAL_SKY_CUMULUS)},tier)
  receipt.push(await p.evaluate(()=>{const sky=lab.view.scene.getObjectByName('Firmamento').material;return {saved:JSON.parse(localStorage.getItem('comedia.settings')).cloudDetail,quality:lab.settings.quality,detail:sky.uniforms.spatialSkyCumulusDetail.value,enabled:sky.defines.SPATIAL_SKY_CUMULUS===1,rain:lab.game.climate.state.rain,gl:lab.view.display.gl.getContext().getError()}}))
 }
 assert.ok(receipt.every((r,i)=>r.saved===i&&r.detail===i&&r.enabled===(i>0)&&r.gl===0))
 assert.deepEqual(errors,[]);assert.deepEqual(network,[])
 writeFileSync(join(out,'ui-proof.json'),JSON.stringify({options,receipt,errors,network},null,2))
 console.log('Actual cloud preference UI all four tiers and real atmospheric temporal progression PASS')
}finally{await browser.close()}
