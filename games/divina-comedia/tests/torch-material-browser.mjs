// Native default proof on one real scene. A temporarily restores the previous
// finish on the actual torch geometry only. No game/pose/camera state changes.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdir,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {fresh} from '../src/memoria.js'
const out=resolve('dist/torch-material-proof')
await mkdir(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,
  args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
  const page=await newNativeAudioPage(browser,{viewport:{width:1200,height:760},offline:true}),errors=[],network=[]
  page.setDefaultTimeout(120000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await page.addInitScript(()=>{const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.torchFixtureFrozen)fn(t)})})
  await page.goto(pathToFileURL(resolve('dist/test-index.html')).href,{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.lab)
  await page.getByRole('button',{name:'Modo livre',exact:true}).click()
  await page.evaluate(data=>{lab.settings.quality=1;void lab.begin(data)},{...fresh('Prova latão PBR',true),seeds:{0:234890}})
  await page.waitForFunction(()=>lab.game?.mode==='play'&&document.querySelector('#loading').hidden)
  const setup=await page.evaluate(()=>{
    window.torchFixtureFrozen=true
    const g=lab.game,v=lab.view,gl=v.display.gl
    v.display.adapt=()=>1;v.display.scale=1;v.display.resize(1)
    const scene=v.scene,stock=v.art.mats.get('@#ba8951'),targets=[],other=[]
    scene.traverse(o=>{
      if(!o.isMesh||!o.userData.staticShadow)return
      if(o.material.name==='PBR / metal')targets.push(o)
      if(o.material===stock)other.push(o)
    })
    if(!targets.length||!other.length)throw Error('Expected both new torch and original architectural brass')
    const m=targets[0].material
    if(targets.some(o=>o.material!==m))throw Error('Expected one scene-private lease')
    const resources=[m,m.map,m.normalMap,m.roughnessMap],counts=resources.map(()=>0)
    resources.forEach((r,i)=>r.addEventListener('dispose',()=>counts[i]++))
    const torch=g.scenery.filter(o=>o.kind==='torch').sort((a,b)=>b.z-a.z)[0],
      torchCount=g.scenery.filter(o=>o.kind==='torch').length
    const parts=targets.reduce((n,o)=>n+(o.isInstancedMesh?o.instanceMatrix.count:1),0)
    const state=()=>JSON.stringify({seed:g.seed,time:g.time,hp:g.p.hp,mana:g.p.mana,x:g.p.x,y:g.p.y,z:g.p.z,
      obstacles:g.obstacles.map(o=>[o.x,o.z,o.r,o.halfX,o.halfZ,o.yaw]),missions:g.mission.finished,
      mobs:g.mobs.map(o=>[o.id,o.x,o.y,o.z,o.hp]),shots:g.shots.length,climate:g.climate.state})
    const initial=state(),at=(x,y,z)=>[x,g.field.height(x,z)+y,z]
    v.cam.position.set(...at(torch.x-1.45,1.55,torch.z+2.15))
    v.cam.lookAt(...at(torch.x,1.28,torch.z));v.cam.fov=48
    v.cam.updateProjectionMatrix();v.cam.updateMatrixWorld()
    v.animateLevel(v.age,0,v.cam)
    function render(value){
      for(const o of targets)o.material=value?m:stock
      const rig=v.animateLevel.daylight
      rig.bindMaterial(value?m:stock);rig.invalidate();v.display.post?.reset()
      gl.info.autoReset=false
      for(let j=0;j<4;j++){gl.info.reset();v.display.render(scene,v.cam)}
      return {camera:[...v.cam.position.toArray(),...v.cam.quaternion.toArray(),v.cam.fov],
        current:targets.every(o=>o.material===(value?m:stock)),original:other.every(o=>o.material===stock),
        stateUnchanged:initial===state(),resources:{...gl.info.memory,programs:gl.info.programs.length},
        gl:gl.getContext().getError()}
    }
    window.torchProbe={render,finish(){
      render(true)
      if(v.campaignBridge?.active)throw Error('Unplanned active bridge')
      // Exercise the actual rebuild path: normal quality replacement removes
      // a scene and creates a new, lower quality material (not another pool
      // held by the old scene).
      v.settings.quality=0;v.build(g);v.resize()
      const next=[]
      v.scene.traverse(o=>{if(o.isMesh&&o.material.name==='PBR / metal')next.push(o.material)})
      return {released:counts,oldScene:scene!==v.scene,newMap:next[0]?.map.image.width,
        unique:new Set(next).size,distinct:next[0]!==m,gl:gl.getContext().getError()}
    }}
    return {seed:g.seed,quality:v.display.quality,hdr:v.display.postprocessing,torchCount,parts,
      batches:targets.length,originalBatches:other.length,mapSize:m.map.image.width}
  })
  assert.equal(setup.parts,13*setup.torchCount);assert.equal(setup.mapSize,256)
  const b=await page.evaluate(()=>torchProbe.render(true))
  await page.locator('#world').screenshot({path:join(out,'default-pbr.png')})
  const a=await page.evaluate(()=>torchProbe.render(false))
  await page.locator('#world').screenshot({path:join(out,'stock.png')})
  assert.deepEqual(a.camera,b.camera)
  assert.ok(a.current&&b.current&&a.original&&b.original&&a.stateUnchanged&&b.stateUnchanged)
  assert.equal(a.gl,0);assert.equal(b.gl,0)
  const finish=await page.evaluate(()=>torchProbe.finish())
  assert.deepEqual(finish.released,[1,1,1,1])
  assert.ok(finish.oldScene&&finish.distinct);assert.equal(finish.newMap,128);assert.equal(finish.unique,1)
  assert.equal(finish.gl,0);assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  const report={setup,a,b,finish,errors,network}
  await writeFile(join(out,'proof.json'),JSON.stringify(report,null,2))
  console.log('Native default torch PBR + scene rebuild PASS',JSON.stringify(report))
}finally{await browser.close()}
