// Pass a production build from the base commit as argv[2]. Only read public
// layout, input state and animation frame timestamps. Same geometry on both runs.
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'

const out=process.env.USABILITY_DIR??'dist/usability'
await mkdir(out,{recursive:true})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
const report={version:browser.version(),viewport:[1366,768],scenarios:{}}
async function audit(name,file){
  const p=await browser.newPage({viewport:{width:1366,height:768},offline:true})
  p.setDefaultTimeout(90000)
  const errors=[],tasks={}
  p.on('pageerror',e=>errors.push(e.message))
  await p.goto(pathToFileURL(file).href);await p.waitForSelector('#ws:not([inert])')
  const layout=await p.evaluate(()=>{
    const c=document.querySelector('#lab-canvas').getBoundingClientRect()
    const visible=selector=>[...document.querySelectorAll(selector)].filter(el=>{
      const r=el.getBoundingClientRect()
      if(!r.width||!r.height||r.top<0||r.left<0||r.bottom>innerHeight||r.right>innerWidth)return false
      return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
    }).length
    return {visibleControls:visible('#ws :is(button,summary,input,select,textarea)'),visibleFields:visible('#ws :is(input,select,textarea)'),width:c.width,height:c.height,pct:c.width*c.height*100/innerWidth/innerHeight,
      visibleTabs:document.querySelectorAll('#ws-documents [role=tab]:not([hidden])').length&&Number(!!document.querySelector('#ws-documents').offsetHeight)}
  })
  const snapshot=label=>p.screenshot({path:out+'/'+name+'-'+label+'.png'})
  await snapshot('empty')
  const modern=await p.locator('#ws-context').count()>0
  async function task(key,steps,to){
    const start=performance.now()
    const receipt=tasks[key]={clicks:0,panelChanges:0,openedGroups:0,steps:[]}
    const pane=()=>p.locator('#ws-right-tabs [aria-pressed=true]').getAttribute('id')
    const visible=async()=>p.locator(to).evaluate(el=>{
      const r=el.getBoundingClientRect(),box=document.querySelector('#ws-scroll').getBoundingClientRect()
      return !!r.height&&r.top>=box.top&&r.bottom<=box.bottom
    })
    receipt.initiallyInView=await visible()
    for(const action of steps){
      if(action==='#lab-canvas')await p.waitForFunction(()=>document.querySelector('#lab-status').textContent.includes('Clique no terreno'))
      const before=await pane()
      const el=action==='environment'?p.getByText('Ambiente e iluminação',{exact:true}):p.locator(action)
      if(await el.evaluate(e=>e.matches('summary')))receipt.openedGroups++
      await el.click()
      receipt.clicks++;receipt.steps.push(action)
      if(before!==await pane())receipt.panelChanges++
    }
    if(key==='actor')await p.waitForSelector('[data-entity][aria-current]',{state:'attached'})
    receipt.inView=await visible()
    if(!receipt.inView)await p.locator(to).scrollIntoViewIfNeeded()
    assert.ok(await visible(),key)
    receipt.durationMs=Math.round(performance.now()-start)
  }
  await task('ambient',modern?['#ws-context button:has-text("Clima")']:['#ws-world','environment'],'#lab-env-mode')
  await p.click('#ws-inspector')
  await task('spawn',modern?['#ws-context button:has-text("Entrada")']:['#ws-world','#lab-player-spawn-mount summary'],'#lab-spawn-z')
  await p.click('#ws-inspector')
  await task('architecture',modern?['#ws-context button:has-text("Construir")']:['#recipe-structure > summary'],'#recipe-kind')
  await p.click('#ws-inspector')
  await task('actor',['#ws-content','[data-insert=actor]','#lab-canvas'],'#lab-actor-model')
  await p.waitForSelector('[data-entity][aria-current]',{state:'attached'})
  await snapshot('actor')
  await task('patrol',modern?['#ws-context button:has-text("Patrulha")']:['#lab-npc-patrol > summary'],'#lab-npc-patrol-enable')
  await p.click('#ws-inspector')
  const invalid=[]
  await p.fill('#lab-x','999');await p.press('#lab-x','Tab')
  await p.waitForSelector('#lab-status[data-error]')
  invalid.push(await p.locator('#lab-status').textContent())
  assert.deepEqual(errors,[])
  const timings=await p.evaluate(async()=>{
    const times=[]
    for(let i=0;i<26;i++)times.push(await new Promise(requestAnimationFrame))
    const intervals=times.slice(1).map((t,i)=>t-times[i]).sort((a,b)=>a-b)
    return {count:intervals.length,wallFPS:25000/(times[25]-times[0]),medianMs:intervals[12],p95Ms:intervals[23],intervals}
  })
  await p.close()
  return {layout,tasks,errors,invalid,timings}
}
try{
  if(process.argv[2])report.scenarios.before=await audit('before',process.argv[2])
  report.scenarios.after=await audit('after','dist/studio.html')
  console.log(JSON.stringify(report))
}finally{
  await writeFile(out+'/usability.json',JSON.stringify(report,null,2))
  await browser.close()
}
