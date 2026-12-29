// Exercise the real reversible campaign link. Only position and time are
// driven by the test. The ordinary release smoke test uses keyboard input.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {mkdir,writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {completedCampaignFixture} from '../games/divina-comedia/tests/campaign-link-fixtures.mjs'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'

const out=resolve(process.argv[2]??'dist/reflections-regions')
await mkdir(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try {
  const errors=[]
  const page=await newNativeAudioPage(browser,{offline:true,viewport:{width:512,height:288}})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())})
  await page.addInitScript(()=>{
    const raf=requestAnimationFrame.bind(window)
    window.requestAnimationFrame=fn=>raf(t=>{if(!window.frozen)fn(t)})
    Element.prototype.requestPointerLock=undefined
  })
  await page.goto(pathToFileURL(resolve('dist/test-index.html')).href)
  const proof=await page.evaluate(async profile=>{
    Object.assign(lab.settings,{quality:1,postprocessing:true,vol:0,music:0,voices:false})
    await lab.begin(profile)
    window.frozen=true
    lab.endFilm()
    const g=lab.game, v=lab.view, bridge=v.campaignBridge
    const scene=v.scene, mesh=scene.getObjectByName('Water'), u=mesh.material.uniforms
    const river={x:7,z:g.field.river(7)+1.25,y:0,support:0,vy:0,yaw:-.78,pitch:-.25}
    function present(){
      Object.assign(g.p,river)
      v.follow.reset()
      v.draw(1/60,null)
      return {...mesh.userData.reflectionStats}
    }
    const start=present(), map=u.mirrorMap.value
    let disposed=0
    map.addEventListener('dispose',()=>disposed++)
    if(!bridge.begin()||!bridge.active)throw Error('Bridge not available')
    function move(fraction){
      const p=bridge.route.stationAt(bridge.route.length*fraction).point
      Object.assign(g.p,{x:p.x,z:p.z-bridge.origin,y:0,support:0})
      bridge.update()
    }
    const visits=[]
    for(let i=0;i<2;i++){
      move(.84)
      if(scene===v.scene)throw Error('No regional change')
      const target=v.scene.getObjectByName('Water')
      if(!target || target.material.uniforms.mirrorMap.value===map)throw Error('Regional target leak')
      const activeAtEntry=target.material.uniforms.mirrorActive.value
      v.draw(1/60,null)
      move(.12)
      if(scene!==v.scene)throw Error('No return to source')
      const activeAtReturn=u.mirrorActive.value, before=mesh.userData.captures
      const after=present()
      visits.push({activeAtEntry,activeAtReturn,after,captures:mesh.userData.captures-before,
        sameTarget:map===u.mirrorMap.value,disposed})
    }
    const gl=v.display.gl.getContext()
    if(gl.getError()||gl.isContextLost())throw Error('WebGL failure')
    return {start,visits,rebases:bridge.events.filter(e=>e[0]==='origin')}
  },completedCampaignFixture(0))
  await writeFile(resolve(out,'regions.json'),JSON.stringify(proof,null,2))
  assert.equal(proof.start.confidence,1)
  assert.equal(proof.rebases.length,4)
  for(const visit of proof.visits){
    assert.equal(visit.activeAtEntry,0)
    assert.equal(visit.activeAtReturn,0)
    assert.equal(visit.captures,1)
    assert.equal(visit.after.confidence,1)
    assert.equal(visit.disposed,0)
    assert.ok(visit.sameTarget)
  }
  assert.deepEqual(errors,[])
  console.log('Campaign Selva / Aqueronte round trips PASS',proof.rebases)
}finally{await browser.close()}
