// Default campaign, ordinary menu/continue route, original environment,
// actual Rapier movement and actual existing rendering. Instrumented build
// measures climate/occlusion; production can additionally witness the same
// valid saved campaign without test hooks or feature switches.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {pathToFileURL} from 'node:url'
import {Game} from '../src/jogo.js'
import {worldClimate} from '@travessia/engine'
import {gameSpec} from '../game.js'
import {fresh,key} from '../src/memoria.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
const out=resolve(process.env.SNAP_DIR||'dist/campaign-spatial-climate-proof'),production=process.argv.includes('--production')
mkdirSync(out,{recursive:true})
// Genuine checkpoint from the normal campaign at an existing automatic
// rainy front, not a forced manual weather setting or an authored scene.
// Seed 1024 and t=205 have a naturally traversable coherent wet→dry front even when
// software rendering severely limits the effective native walking speed.
// Both routes use the same authored coherent-front checkpoint.
const seed=1024,frontTime=205
const data={...fresh('Clima local'),origin:'fire',difficulty:.57,seeds:{0:seed,1:seed+1}}
const fixture=new Game(data)
fixture.mode='play';fixture.time=frontTime;fixture.climate.update(frontTime,fixture.p.x,fixture.p.z,frontTime);fixture.save();fixture.disposeMotion()
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const page=await newNativeAudioPage(browser,{viewport:{width:780,height:500},offline:true})
page.setDefaultTimeout(120000)
const errors=[],network=[]
page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())})
page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
try{
  await page.addInitScript(({data,k,production})=>{
    if(!localStorage.getItem(k)){localStorage.setItem(k,JSON.stringify(data));localStorage.setItem('comedia.names',JSON.stringify([data.name]));localStorage.setItem('comedia.settings',JSON.stringify({quality:0}))}
    document.addEventListener('DOMContentLoaded',()=>{document.querySelector('#world').requestPointerLock=undefined})
    if(!production){
      const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.climateFixtureFrozen)fn(t)})
    }
  },{data,k:key(data.name,false),production})
  await page.goto(pathToFileURL(resolve(production?'dist/index.html':'dist/test-index.html')).href)
  assert.equal(new URL(page.url()).search,'')
  assert.equal(await page.evaluate(()=>typeof window.lab),production?'undefined':'object')
  await page.getByRole('button',{name:'Campanha',exact:true}).click()
  if(!production)await page.evaluate(()=>{lab.settings.quality=0})
  await page.getByRole('button',{name:'Continuar · Selva Escura',exact:true}).click()
  await page.waitForFunction(()=>document.querySelector('#loading').hidden)
  await page.keyboard.press('Space')
  if(production){
    await page.waitForFunction(()=>!document.querySelector('#hud').hidden,{},{timeout:120000})
    const frames=[]
    // Observe only the ordinary player-facing chart and raw save generated
    // when it opens. White arrow is the precise visible player marker.
    async function chart(){
      await page.keyboard.press('Tab')
      const map=page.locator('canvas[aria-label^="Mapa topográfico"]')
      await map.waitFor({state:'visible'})
      const observed=await map.evaluate((canvas,k)=>{
        const rgba=canvas.getContext('2d').getImageData(0,0,560,560).data
        let x=0,z=0,count=0
        for(let j=0;j<560;j++)for(let i=0;i<560;i++){
          const k=(j*560+i)*4
          if(rgba[k]>=250&&rgba[k+1]>=250&&rgba[k+2]>=250&&rgba[k+3]===255){x+=i;z+=j;count++}
        }
        return {x:(x/count-280)/5,z:(z/count-280)/5,count,save:JSON.parse(localStorage.getItem(k))}
      },key(data.name,false))
      assert.ok(observed.count>10)
      const saved=observed.save
      const clock=worldClimate({...gameSpec.world,seed:data.seeds[0]},{spatial:{seed:data.seeds[0],phaseTime:saved.weatherFieldTime,cell:26,frontProfile:"air-mass-v2",
        checkpoint:saved.weatherFieldCheckpoint.value,x:observed.x,z:observed.z}})
      const origin=clock.sampleAt(frames[0]?.x??observed.x,frames[0]?.z??observed.z)
      const record={time:saved.weatherFieldTime,x:observed.x,z:observed.z,rain:clock.state.rain,wind:[clock.state.windX,clock.state.windZ],
        pressure:clock.state.pressure,humidity:clock.state.humidity,mode:clock.state.mode,
        sameTimeOrigin:{rain:origin.rain,wind:[origin.windX,origin.windZ],pressure:origin.pressure,humidity:origin.humidity}}

      await page.screenshot({path:join(out,`production-map-${frames.length}.png`)})
      await page.getByRole('button',{name:'Retomar',exact:true}).click()
      return record
    }
    await page.screenshot({path:join(out,'production-rain.png')})
    frames.push(await chart())
    assert.ok(frames[0].rain>.35,JSON.stringify(frames[0]))
    // Walk to the actual front crossing, not an assumed wall-time distance.
    // At the destination the spawn must still be wet at the exact same
    // simulation instant: this explicitly excludes a merely global clearing.
    const crossed=()=>{const a=frames[0],b=frames.at(-1);return a.z-b.z>20&&b.rain<=.005&&b.sameTimeOrigin.rain>.30}
    for(let n=1;n<=24&&!crossed();n++){
      await page.keyboard.down('KeyW');try{await page.waitForTimeout(4200)}finally{await page.keyboard.up('KeyW')}
      await page.screenshot({path:join(out,`production-moving-${n}.png`)})
      frames.push(await chart());console.log('Production native position',frames.at(-1))
    }
    const a=frames[0],b=frames.at(-1)
    assert.ok(crossed()&&frames.every(f=>f.mode==='auto'),JSON.stringify(frames))
    assert.ok(Math.hypot(b.wind[0]-b.sameTimeOrigin.wind[0],b.wind[1]-b.sameTimeOrigin.wind[1])>.1,JSON.stringify(b))
    assert.ok(b.sameTimeOrigin.humidity-b.humidity>.15,JSON.stringify(b))
    await page.screenshot({path:join(out,'production-dry.png')})
    assert.deepEqual(errors,[]);assert.deepEqual(network,[])
    writeFileSync(join(out,'production.json'),JSON.stringify({offline:true,featureSwitch:false,lab:false,frames,errors,network},null,2))
    console.log('Normal production campaign offline PASS',JSON.stringify(frames))
  }else{
    await page.waitForFunction(()=>lab.game?.mode==='play'&&!document.querySelector('#hud').hidden)
    const setup=await page.evaluate(()=>{
      window.climateFixtureFrozen=true
      const g=lab.game,v=lab.view,d=v.display
      d.adapt=()=>1;d.scale=1;d.resize(1)
      d.setOpticalPreferences({depthOfField:false,motionBlur:false,reducedMotion:false,paused:false})
      const before=g.climate.sampleAt(0,43),after=g.climate.sampleAt(0,5)
      window.climateProof={before,after,prev:g.climate.state.rain,maxDelta:0}
      return {mode:g.climate.state.mode,spatial:g.climate.state.spatial,seed:g.seed,chapter:g.i,normal:!g.data.free,before,after}
    })
    assert.equal(setup.spatial,true);assert.equal(setup.normal,true);assert.equal(setup.mode,'auto')
    assert.ok(setup.before.rain>.35&&setup.after.rain<.005)
    const frames=[]
    for(const ticks of [0,300,300]){
      const value=await page.evaluate(ticks=>{
        const g=lab.game,v=lab.view,d=v.display,proof=window.climateProof
        for(let i=0;i<ticks;i++){
          const {x,z}=g.p,aim=g.field.path(z-2)
          g.tick(1/60,{x:Math.max(-.75,Math.min(.75,(aim-x)*.3)),z:1})
          proof.maxDelta=Math.max(proof.maxDelta,Math.abs(proof.prev-g.climate.state.rain));proof.prev=g.climate.state.rain
        }
        v.draw(1/60,null);d.post?.reset();v.draw(1/60,null)
        const rain=v.scene.getObjectByName('Rain'),state=g.climate.state
        return{time:state.time,x:g.p.x,z:g.p.z,rain:state.rain,mode:state.mode,wind:[state.windX,state.windZ],
          fog:v.scene.fog.density,rainVisible:rain.visible,rainVertices:rain.geometry.drawRange.count,
          maxDelta:proof.maxDelta,gl:d.gl.getContext().getError(),png:d.gl.domElement.toDataURL('image/png')}
      },ticks)
      const {png,...frame}=value
      writeFileSync(join(out,`campaign-${frames.length}.png`),Buffer.from(png.split(',')[1],'base64'));frames.push(frame)
    }
    const [a,,b]=frames
    assert.ok(a.rain>.35&&a.rainVisible&&a.rainVertices>0,JSON.stringify(a))
    assert.ok(b.rain<.02&&!b.rainVisible&&a.z-b.z>35&&b.maxDelta<.03,JSON.stringify(b))
    assert.ok(frames.every(f=>f.mode==='auto'&&f.gl===0))
    assert.deepEqual(errors,[]);assert.deepEqual(network,[])
    writeFileSync(join(out,'report.json'),JSON.stringify({setup,frames,errors,network},null,2))
    console.log('Normal campaign wet-to-dry proof PASS',JSON.stringify({setup,frames}))
  }
}finally{await browser.close()}
