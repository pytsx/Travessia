// Rebuild at the safe campaign visit, as in the graphics menu. A streamed
// connection would defer that rebuild until the next safe visit.
import assert from 'node:assert/strict'
import {chromium} from 'playwright-core'
import {writeFile} from 'node:fs/promises'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'

const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try {
  const errors=[]
  const page=await newNativeAudioPage(browser,{offline:true,viewport:{width:384,height:216}})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
  page.on('console',m=>{if(m.type()==='error'||/GL_INVALID|GL_OUT_OF_MEMORY/.test(m.text()))errors.push(m.text())})
  await page.addInitScript(()=>{Element.prototype.requestPointerLock=undefined})
  await page.goto(pathToFileURL(resolve(process.argv[2]??'dist','test-index.html')).href)
  const proof=await page.evaluate(async profile=>{
    Object.assign(lab.settings,{quality:1,postprocessing:true,third:false,vol:0,music:0,voices:false})
    await lab.begin(profile)
    lab.endFilm()
    const g=lab.game, v=lab.view, d=v.display, r=d.gl, gl=r.getContext()
    if(g.connection?.active)throw Error('Expected a safe visit')
    d.adapt=()=>1
    const rows=[]
    const current=()=>v.cast.hero.run.viewmodel.scene.children.filter(o=>o.isInstancedMesh)
    for(const quality of [1,0,2,1,0,2,1]){
      const old=v.animateLevel.daylight.map
      let maps=0, batches=0
      const previous=current()
      if(rows.length){
        old.addEventListener('dispose',()=>maps++)
        for(const o of previous)o.addEventListener('dispose',()=>batches++)
        lab.settings.quality=quality
        v.resize()
        g.prepareForestVisit()
        v.build(g)
      }
      Object.assign(g.p,{x:7,z:g.field.river(7)+1.25,y:0,vy:0,yaw:-.78,pitch:-.25})
      v.follow.reset()
      for(let i=0;i<3;i++)v.draw(1/60,null)
      const map=v.animateLevel.daylight.map
      const water=v.scene.getObjectByName('Water')
      rows.push({quality,size:map.width,hdr:!!d.post,weight:water.material.uniforms.mirrorActive.value,
        active:current().length,maps,batches,previous:previous.length,
        memory:{...r.info.memory,programs:r.info.programs.length}})
      if(gl.getError()||gl.isContextLost())throw Error('WebGL failure during quality change')
    }
    return rows
  },{...fresh('Orçamento'),origin:'fire',seeds:{0:234890,1:234891}})
  await writeFile(resolve(process.argv[3]??'dist/quality-roundtrip.json'),JSON.stringify(proof,null,2))
  for(const [i,row] of proof.entries()){
    assert.equal(row.size,[384,768,1536][row.quality])
    assert.equal(row.weight,1)
    assert(row.hdr)
    if(i){assert.equal(row.maps,1);assert.equal(row.batches,row.previous)}
    if(i>3)assert.deepEqual(row.memory,proof[i-3].memory)
  }
  assert.deepEqual(errors,[])
  console.log('Campaign quality round trip',proof.map(r=>r.size))
}finally{await browser.close()}
