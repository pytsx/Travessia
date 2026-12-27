// Test-only native A/B within one real loaded Selva scene and one Display.
// Camera positions are explicit scenic fixture views, not player teleports.
// No gameplay ticks while comparing; no new renderer or asset.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdir,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {fresh} from '../src/memoria.js'
const film=process.argv.includes('--film')
const out=resolve(film?'dist/pbr-stone-final':'dist/pbr-stone-proof');await mkdir(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
  const page=await newNativeAudioPage(browser,{viewport:film?{width:900,height:570}:{width:1200,height:760},offline:true}),errors=[],network=[]
  page.setDefaultTimeout(120000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await page.addInitScript(()=>{const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.pbrFixtureFrozen)fn(t)})})
  await page.goto(pathToFileURL(resolve('dist/test-index.html')).href,{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.lab)
  await page.getByRole('button',{name:'Modo livre',exact:true}).click()
  await page.evaluate(data=>{lab.settings.quality=1;void lab.begin(data)},{...fresh('Prova pedra PBR',true),seeds:{0:234890}})
  await page.waitForFunction(()=>lab.game?.mode==='play'&&document.querySelector('#loading').hidden)
  const setup=await page.evaluate(async()=>{
    window.pbrFixtureFrozen=true
    const g=lab.game,v=lab.view,gl=v.display.gl
    v.display.adapt=()=>1;v.display.scale=1;v.display.resize(1)
    const pilot=await lab.stonePilot(1)
    const snapshots=[]
    const state=()=>JSON.stringify({seed:g.seed,time:g.time,hp:g.p.hp,mana:g.p.mana,x:g.p.x,y:g.p.y,z:g.p.z,
      obstacles:g.obstacles.map(o=>[o.x,o.z,o.r,o.halfX,o.halfZ,o.yaw]),missions:g.mission.finished,
      mobs:g.mobs.map(o=>[o.id,o.x,o.y,o.z,o.hp]),shots:g.shots.length,climate:g.climate.state})
    const initial=state()
    const views=[
      {id:'wide',eye:[0,2.4,-34.8],target:[0,2.4,-43],fov:58},
      {id:'detail',eye:[4.45,1.9,-39.2],target:[2.96,2.5,-43],fov:54}
    ]
    window.pbrProbe={pilot,views,initial,snapshots,
      place(index){
        const c=views[index],at=(p)=>[p[0],g.field.height(p[0],p[2])+p[1],p[2]]
        v.cam.position.set(...at(c.eye));v.cam.lookAt(...at(c.target));v.cam.fov=c.fov
        v.cam.updateProjectionMatrix();v.cam.updateMatrixWorld()
        v.animateLevel(v.age,0,v.cam)
      },
      filmFrame(frame,value){
        pilot.use(value)
        const t=frame/17
        const eye=[4.45*t,2.4-.5*t,-34.8-4.4*t],target=[2.96*t,2.4+.1*t,-43]
        const at=p=>[p[0],g.field.height(p[0],p[2])+p[1],p[2]]
        v.cam.position.set(...at(eye));v.cam.lookAt(...at(target));v.cam.fov=58-4*t
        v.cam.updateProjectionMatrix();v.cam.updateMatrixWorld()
        v.animateLevel(v.age,0,v.cam)
        gl.info.reset();v.display.render(v.scene,v.cam)
        return {camera:[...v.cam.position.toArray(),...v.cam.quaternion.toArray(),v.cam.fov],
          stateUnchanged:initial===state(),gl:gl.getContext().getError()}
      },
      sample(value){
        pilot.use(value)
        gl.info.autoReset=false
        for(let i=0;i<4;i++)v.display.render(v.scene,v.cam)
        const samples=[]
        for(let i=0;i<8;i++){
          gl.info.reset();const start=performance.now()
          v.display.render(v.scene,v.cam)
          samples.push({cpuMs:performance.now()-start,calls:gl.info.render.calls,triangles:gl.info.render.triangles})
        }
        const result={active:value,stats:pilot.stats(),camera:[...v.cam.position.toArray(),...v.cam.quaternion.toArray(),v.cam.fov],
          memory:{...gl.info.memory,programs:gl.info.programs.length},samples,stateUnchanged:initial===state(),gl:gl.getContext().getError()}
        snapshots.push(result);return result
      },
      finish(){
        pilot.dispose();gl.info.reset();v.display.render(v.scene,v.cam)
        return {stats:pilot.stats(),memory:{...gl.info.memory,programs:gl.info.programs.length},stateUnchanged:initial===state(),gl:gl.getContext().getError()}
      }}
    return {seed:g.seed,chapter:g.i,quality:v.display.quality,hdr:v.display.postprocessing,pilot:pilot.stats()}
  })
  const cases=[]
  for(let i=0;i<2;i++){
    const name=i?'detail':'wide'
    await page.evaluate(i=>pbrProbe.place(i),i)
    const a=await page.evaluate(()=>pbrProbe.sample(false))
    await page.locator('#world').screenshot({path:join(out,name+'-baseline.png')})
    const b=await page.evaluate(()=>pbrProbe.sample(true))
    await page.locator('#world').screenshot({path:join(out,name+'-pbr.png')})
    assert.deepEqual(a.camera,b.camera)
    assert.ok(a.stateUnchanged&&b.stateUnchanged&&a.gl===0&&b.gl===0)
    assert.equal(a.stats.pool.bytes,1048572)
    assert.equal(a.stats.targets,b.stats.targets)
    assert.equal(a.stats.instances,b.stats.instances)
    assert.equal(a.memory.geometries,b.memory.geometries)
    cases.push({name,a,b})
  }
  const filmFrames=[]
  if(film){
    for(const value of [false,true]){
      const prefix=value?'pbr':'stock',frames=[]
      for(let i=0;i<18;i++){
        const frame=await page.evaluate(({i,value})=>pbrProbe.filmFrame(i,value),{i,value})
        assert.ok(frame.stateUnchanged&&frame.gl===0)
        frames.push(frame.camera)
        await page.locator('#world').screenshot({path:join(out,prefix+'-'+String(i).padStart(3,'0')+'.png')})
      }
      filmFrames.push(frames)
    }
    assert.deepEqual(filmFrames[0],filmFrames[1])
  }
  const finish=await page.evaluate(()=>pbrProbe.finish())
  assert.equal(finish.stats.pool.bytes,0);assert.equal(finish.stats.pool.textures,0)
  assert.ok(finish.stateUnchanged&&finish.gl===0)
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  const report={setup,cases,finish,filmFrames:film?filmFrames[0].length*2:0,errors,network}
  await writeFile(join(out,'proof.json'),JSON.stringify(report,null,2))
  console.log('Native Selva stone material A/B PASS',JSON.stringify(report))
}finally{await browser.close()}
