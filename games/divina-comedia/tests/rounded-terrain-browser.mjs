// Native real-world same-seed A/B. Build the two HTMLs from the same source
// tree changing only the Selva recipe's roundness (0 versus .12).
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {launchNativeAudioBrowser,newNativeAudioPage} from '../../../tools/native-browser-audio.mjs'
import {pathToFileURL} from 'node:url'
import {mkdir,writeFile} from 'node:fs/promises'
import {resolve,join} from 'node:path'
import {generateWorld} from '@travessia/engine'
import {gameSpec} from '../game.js'
import {fresh} from '../src/memoria.js'
// The independent ridge A/B deliberately disables later material relief in
// both source builds. It measures rounding, not the coupled new deposits.
const baseline=generateWorld({...gameSpec.world,valley:{...gameSpec.world.valley,ridgeRoundness:0,rockRelief:0,earthRelief:0}})
const frames=[
 {id:'crest-walk',x:30.75,z:46.5,targetX:30.75,targetZ:40.5,eye:1.67},
 {id:'crest-oblique',x:25.5,z:47.5,targetX:30.75,targetZ:43.5,eye:4.0},
 {id:'far-ridge',x:-46.0,z:24.5,targetX:-40.5,targetZ:21,eye:3.2},
 {id:'main-path',x:baseline.path(43),z:43,targetX:baseline.path(25),targetZ:25,eye:1.67}
].map(r=>({...r,y:baseline.height(r.x,r.z)+r.eye,targetY:baseline.height(r.targetX,r.targetZ)+.7}))
const out=resolve('dist/rounded-terrain-proof');await mkdir(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,
 args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try{
 const result=[]
 for(const [id,html,roundness] of [['before',process.argv[2],0],['after',process.argv[3],.12]]){
  assert(html,'Supply before and after test HTMLs')
  const page=await newNativeAudioPage(browser,{viewport:{width:1100,height:680},offline:true}),errors=[],network=[]
  page.setDefaultTimeout(120000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())})
  page.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())})
  await page.addInitScript(()=>{const raf=requestAnimationFrame.bind(window);window.requestAnimationFrame=fn=>raf(t=>{if(!window.terrainProofFrozen)fn(t)})})
  await page.goto(pathToFileURL(resolve(html)).href,{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.lab)
  await page.getByRole('button',{name:'Modo livre',exact:true}).click()
  await page.evaluate(data=>{lab.settings.quality=1;void lab.begin(data)},{...fresh('Diagnóstico relevo',true),seeds:{0:234890}})
  await page.waitForFunction(()=>lab.game?.mode==='play'&&document.querySelector('#loading').hidden)
  const scene=await page.evaluate(()=>{
   window.terrainProofFrozen=true
   const g=lab.game,v=lab.view,d=v.display
   d.adapt=()=>1;d.scale=1;d.resize(1)
   g.climate.advance();g.climate.advance();g.climate.set('clear');g.climate.update(4.5)
   const summary={seed:g.seed,chapter:g.i,roundness:g.field.spec.valley.ridgeRoundness??0,materialRelief:(g.field.spec.valley.rockRelief??0)+(g.field.spec.valley.earthRelief??0),resolution:g.field.resolution,
    weather:{...g.climate.state},scenery:g.scenery.map(({kind,x,z,r,h,spin})=>({kind,x,z,r,h,spin})),
    items:g.items.map(({kind,x,z,id})=>({kind,x,z,id})),star:{x:g.star.x,z:g.star.z},crossing:g.field.crossing,
    hdr:d.postprocessing,actor:[g.p.x,g.p.z,g.p.hp,g.p.mana]}
   window.terrainRender=frame=>{
    const cam=v.cam;cam.position.set(frame.x,frame.y,frame.z)
    cam.lookAt(frame.targetX,frame.targetY,frame.targetZ);cam.fov=73;cam.updateProjectionMatrix();cam.updateMatrixWorld()
    v.animateLevel(4.5,0,cam);d.post?.reset()
    d.gl.info.autoReset=false
    for(let i=0;i<8;i++){d.gl.info.reset();d.render(v.scene,cam);const e=d.gl.getContext().getError();if(e)throw Error('Native GL '+e)}
    return{position:cam.position.toArray(),rotation:cam.quaternion.toArray(),fov:cam.fov,
      fog:[v.scene.fog.density,...v.scene.fog.color.toArray()],calls:d.gl.info.render.calls,triangles:d.gl.info.render.triangles,
      png:d.gl.domElement.toDataURL('image/png')}
   }
   return summary
  })
  assert.equal(scene.roundness,roundness);assert.equal(scene.materialRelief,0,'Disable material relief in both independent ridge comparison builds');assert.equal(scene.seed,234890);assert.equal(scene.resolution,192);assert(scene.hdr)
  const views=[]
  for(const frame of frames){
   const {png,...meta}=await page.evaluate(f=>terrainRender(f),frame)
   await writeFile(join(out,id+'-'+frame.id+'.png'),Buffer.from(png.split(',')[1],'base64'))
   views.push({id:frame.id,...meta});console.log(id,frame.id,meta.calls,meta.triangles)
  }
  assert.deepEqual(errors,[]);assert.deepEqual(network,[])
  result.push({id,scene,views})
  await page.context().close()
 }
 const [a,b]=result
 for(const key of ['seed','chapter','resolution','weather','scenery','items','star','crossing','hdr','actor'])assert.deepEqual(a.scene[key],b.scene[key],key)
 for(let i=0;i<frames.length;i++)for(const key of ['position','rotation','fov','fog'])assert.deepEqual(a.views[i][key],b.views[i][key],frames[i].id+' '+key)
 await writeFile(join(out,'proof.json'),JSON.stringify(result,null,2));console.log('Exact native terrain A/B complete')
}finally{await browser.close()}
