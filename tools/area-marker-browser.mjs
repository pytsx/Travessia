import {studioPane,studioDrawer,studioControl,studioInsert} from './studio-workspace-test.mjs'
// Standalone native offline proof of existing authorized attack markers and
// neutral Studio preview. Requires test Divina and Studio bundles.
import assert from 'node:assert/strict'
import {readFile,writeFile,mkdir} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {resolve,join} from 'node:path'
import {chromium} from 'playwright-core'
import {fresh} from '../games/divina-comedia/src/memoria.js'
import {launchNativeAudioBrowser,newNativeAudioPage} from './native-browser-audio.mjs'
const out=process.env.SNAP_DIR??'dist/area-marker-proof'
await mkdir(out,{recursive:true})
const browser=await launchNativeAudioBrowser(chromium,{executablePath:process.env.CHROME_BIN||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const errors=[]
function observe(page){
 page.on('pageerror',e=>errors.push(e.message))
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
 page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())})
 page.setDefaultTimeout(120000)
}
try{
 const p=await newNativeAudioPage(browser,{viewport:{width:900,height:550},offline:true});observe(p)
 await p.addInitScript(()=>{const raf=window.requestAnimationFrame.bind(window);window.requestAnimationFrame=f=>raf(t=>{if(!window.markerProofFrozen)f(t)})})
 await p.goto(pathToFileURL(resolve('dist/test-index.html')).href)
 await p.waitForFunction(()=>window.lab)
 await p.evaluate(()=>{lab.settings.quality=0;lab.settings.vol=0;lab.settings.music=0;lab.settings.voices=false;document.querySelector('#world').requestPointerLock=undefined})
 await p.getByRole('button',{name:'Modo livre',exact:true}).click()
 await p.evaluate(data=>{void lab.begin(data)},{...fresh('Marker native',true),chapter:2,seeds:{2:95}})
 await p.waitForFunction(()=>lab.game?.i===2&&lab.game.mode==='play'&&document.querySelector('#loading').hidden)
 const result=await p.evaluate(()=>{
   window.markerProofFrozen=true
   const g=lab.game,v=lab.view,b=g.boss,d=b.duel
   // Real existing boss plan, same scenario as guardioes test. Only
   // arrange a disposable fixture; never synthesize a visual warning.
   g.mobs=[b];g.friends=[];g.obstacles=[]
   Object.assign(b,{x:g.p.x,z:g.p.z-2.5})
   g.p.pitch=-.35;d.enter(g,b)
   for(let i=1;i<3;i++)g.damage(b,5000,'magia')
   d.plan(g,b)
   if(g.warnings.length!==3)throw Error('actual plan did not emit 3 warnings')
   const w=g.warnings[0],snapshot=()=>JSON.stringify({hp:g.p.hp,warnings:g.warnings.map(a=>[a.x,a.z,a.r,a.life]),time:g.time})
   const before=snapshot()
   v.effects(0)
   const marker=v.warnings.get(w),identity=marker.uuid
   v.effects(0)
   if(before!==snapshot()||v.warnings.get(w).uuid!==identity)throw Error('visual mutated gameplay or recreated marker')
   // Advancing the real authority is independent from visual rendering.
   for(let i=0;i<24;i++)g.projectiles(1/60)
   v.draw(0,null)
   const charge=marker.material.uniforms.charge.value
   const expected=1-w.life/(w.colour?1.35+w.delay:1.65)
   const data={count:v.warnings.size,charge,expected,identity:marker.uuid===identity,hp:g.p.hp,scale:marker.scale.toArray()}
   const png=document.querySelector('#world').toDataURL('image/png')
   for(let i=0;i<180;i++)g.projectiles(1/60)
   v.effects(0)
   data.after=v.warnings.size
   data.expired=g.warnings.length
   data.removed=marker.parent===null
   return {data,png}
 })
 assert.equal(result.data.count,3);assert.equal(result.data.charge,result.data.expected);assert(result.data.charge>0)
 assert(result.data.identity&&result.data.removed);assert.deepEqual(result.data.scale,[1,1,1]);assert.equal(result.data.after,0);assert.equal(result.data.expired,0)
 await writeFile(join(out,'divina.png'),Buffer.from(result.png.split(',')[1],'base64'))
 await p.close()
 const s=await browser.newPage({viewport:{width:1000,height:700},offline:true});observe(s)
 await s.goto(pathToFileURL(resolve('dist/test-workspace.html')).href)
 await s.waitForSelector('#ws:not([inert])');await studioDrawer(s,'console')
 const command=async text=>{await s.fill('#lab-command-line',text);await s.press('#lab-command-line','Enter')}
 const save=async()=>{const [d]=await Promise.all([s.waitForEvent('download'),s.click('#lab-save')]);const doc=JSON.parse(await readFile(await d.path(),'utf8'));await d.delete();return doc}
 await command('hills 173')
 await command('add ball 2 1')
 // FPS is deliberately measured live and is not part of physical state.
 const physicsMetrics=async()=> (await s.locator('#lab-metrics').textContent()).replace(/ · [0-9]+ FPS/,'')
 const doc=await save(),metrics=await physicsMetrics()
 await command('marker 0 0 4 .65')
 await s.locator('#lab-status').getByText(/65%/).waitFor()
 await s.locator('#lab-canvas').screenshot({path:join(out,'studio.png')})
 assert.deepEqual(await save(),doc);assert.equal(await physicsMetrics(),metrics)
 await command('marker-clear');await s.locator('#lab-status').getByText(/removida/).waitFor()
 assert.deepEqual(await save(),doc);assert.equal(await physicsMetrics(),metrics)
 await s.close()
 assert.deepEqual(errors,[])
 await writeFile(join(out,'report.json'),JSON.stringify({divina:result.data,studio:{unchanged: true,metrics}},null,2))
 console.log('Native actual Divina warning + neutral Studio marker PASS',result.data,metrics)
}finally{await browser.close()}
