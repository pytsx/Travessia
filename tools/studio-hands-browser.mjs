import {openStudioWorkspace,studioGameDocument,studioSceneDocument} from './studio-workspace-test.mjs'
// Exercise the shipped controls. Only Canvas pixels and exported JSON cross
// the boundary to the second, independently bundled, offline consumer.
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'

execFileSync(process.execPath,['tools/build-hand-player.mjs'],{stdio:'inherit'})
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']})
try {
  const context=await browser.newContext({offline:true,viewport:{width:1440,height:960}})
  const page=await context.newPage()
  const errors=[],requests=[]
  function watch(tab){
    tab.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
    tab.on('console',msg=>{if(msg.type()==='error'||/GL_INVALID/i.test(msg.text()))errors.push(msg.text())})
    tab.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())})
    tab.setDefaultTimeout(60000)
  }
  watch(page)
  await openStudioWorkspace(page)
  await studioGameDocument(page)
  const scene=()=>page.locator('#ws [data-editor-type=game] input:not([type=file]),#ws [data-editor-type=game] select')
    .evaluateAll(els=>els.map(el=>[el.id,el.value,el.checked]))
  const before=await scene();assert.ok(before.length>0,'actual game document controls')
  await studioSceneDocument(page)
  const openHands=async()=>{await page.locator('#ws-project-files button',{hasText:'Novo gesto'}).click();await page.waitForSelector('#ws[data-document=hands] #hand-screen canvas')}
  await openHands()
  const field=id=>page.locator('#hand-'+id)
  const change=async(k,v)=>{await field(k).fill(v);await field(k).press('Tab')}
  const add=id=>page.locator('[data-source="'+id+'"]').click()
  const canvas=page.locator('#hand-screen canvas')
  const scrub=n=>field('phase').fill(String(n))
  const save=async()=>{
    const [file]=await Promise.all([page.waitForEvent('download'),field('save').click()])
    return readFile(await file.path())
  }
  const input=buffer=>field('file').setInputFiles({name:'gestos.json',mimeType:'application/json',buffer})
  await canvas.waitFor()
  const starter=await save()
  await field('new').click()
  assert.ok(await field('save').isDisabled())
  await change('id','estudo-visual')
  await field('search').fill('entrelaçar')
  await add('interlace')
  await field('search').fill('elevar')
  await scrub(.68)
  await field('pin').click()
  const reference=await canvas.screenshot()
  await add('lift-woven-indices')
  await change('duration','.75')
  await change('fadeIn','.1')
  await change('fadeOut','.18')
  await scrub(.78)
  const edited=await canvas.screenshot()
  await field('compare').click()
  await scrub(.68)
  assert.deepEqual(await canvas.screenshot(),reference)
  await field('compare').click()
  await scrub(.78)
  assert.deepEqual(await canvas.screenshot(),edited)
  assert.notDeepEqual(edited,reference)
  const mask=page.locator('[data-mask="index-2"]')
  await mask.click()
  assert.equal(await mask.getAttribute('aria-pressed'),'false')
  await field('undo').click()
  assert.equal(await mask.getAttribute('aria-pressed'),'true')
  await field('redo').click()
  assert.equal(await mask.getAttribute('aria-pressed'),'false')
  await field('all').click()
  async function drag(selector,dx){
    const target=page.locator(selector).first()
    await target.scrollIntoViewIfNeeded()
    // The unified drawer clips and scrolls the timeline. A DOM bounding box
    // alone is not a hit test; choose an exposed point on the real clip/grip.
    const point=await target.evaluate(el=>{
      const r=el.getBoundingClientRect(), grip=el.tagName==='I'
      for(const fy of [.5,.3,.7])for(const fx of [.5,.3,.7,.15,.85]){
        const x=r.left+r.width*fx,y=r.top+r.height*fy
        const hit=document.elementFromPoint(x,y)
        if(grip?hit===el:hit?.closest('.hs-clip')===el&&hit.tagName!=='I')return {x,y}
      }
      return null
    })
    assert.ok(point,'visible native timeline drag target: '+selector)
    const {x,y}=point
    await page.mouse.move(x,y)
    await page.mouse.down()
    await page.mouse.move(x+dx,y,{steps:4})
    await page.mouse.up()
  }
  const clip='[data-clip="clip-2"]'
  const initial=+await field('start').inputValue()
  await drag(clip,-110)
  assert.ok(+await field('start').inputValue()<initial)
  await drag(clip+' i',65)
  assert.ok(+await field('duration').inputValue()>.75)
  await field('mark').click()
  await field('markerId').fill('trama')
  await page.getByRole('button',{name:'Salvar marco'}).click()
  await field('addpose').click()
  await field('joint').selectOption('index-2')
  await field('flex').fill('0.045')
  await page.getByRole('button',{name:'Adicionar ao catálogo'}).click()
  await add('pose-1')
  await field('hand').selectOption('r')
  await field('model').selectOption('woman')
  await field('register').click()
  await page.getByText('Registrada · estudo-visual@1').waitFor()
  const json=await save()
  const doc=JSON.parse(json)
  assert.equal(doc.poses['pose-1'].joints['index-2'].flex,.045)
  assert.equal(doc.clips[2].hand,'r')
  assert.equal(doc.markers[0].id,'trama')
  await input(Buffer.from('{"editor":{}}'))
  await page.getByText(/incompatível/).waitFor()
  assert.deepEqual(await save(),json)
  await field('new').click()
  await input(json)
  await page.waitForFunction(()=>document.querySelector('#hand-id').value==='estudo-visual')
  assert.deepEqual(await save(),json)
  await scrub(0)
  await field('loop').check()
  await scrub(.985)
  await field('play').click()
  await page.waitForFunction(()=>Number(document.querySelector('#hand-phase').value)<.2)
  await field('play').click()
  await field('cancel').click()
  await page.getByText('Cancelado',{exact:true}).waitFor()
  assert.deepEqual(await save(),json)
  const handTab=await page.locator('#ws-documents [data-document]:not([data-document=scene]) [role=tab][aria-selected=true]').evaluate(b=>b.parentElement.dataset.document)
  await studioGameDocument(page)
  assert.deepEqual(await scene(),before)
  assert.equal(await canvas.count(),0)
  await page.locator(`#ws-documents [data-document="${handTab}"] [role=tab]`).click()
  await canvas.waitFor()
  assert.deepEqual(await save(),json)
  await page.reload()
  await page.waitForSelector('#ws:not([inert])')
  await openHands()
  await canvas.waitFor()
  assert.deepEqual(await save(),starter)
  await field('library').selectOption('estudo-visual@1')
  assert.deepEqual(await save(),json)
  const width=await field('screen').evaluate(el=>el.clientWidth)
  const player=await page.context().newPage()
  watch(player)
  await player.goto(pathToFileURL('dist/hand-player.html').href)
  await player.waitForSelector('canvas')
  await player.locator('#screen').evaluate((el,w)=>el.style.width=w+'px',width)
  await player.setInputFiles('#file',{name:'score.json',mimeType:'application/json',buffer:json})
  await player.getByText('estudo-visual · v1').waitFor()
  // Same GL viewport. Read synchronously during the input event because
  // WebGL's drawing buffer is discarded on presentation.
  const render=(tab,selector,phase)=>tab.evaluate(([selector,phase])=>{
    const el=document.querySelector(selector)
    el.value=phase
    el.dispatchEvent(new Event('input',{bubbles:true}))
    return document.querySelector(selector.startsWith('#hand')?'#hand-screen canvas':'#screen canvas').toDataURL()
  },[selector,phase])
  const samples=new Set()
  for(const t of [0,.19,.42,.56,.63,.84,1,.56]){
    const a=await render(page,'#hand-phase',t)
    const b=await render(player,'#preview-phase',t)
    assert.ok(a===b,'pixel mismatch at phase '+t)
    samples.add(a)
  }
  assert.ok(samples.size>=5)
  assert.deepEqual(errors,[])
  assert.deepEqual(requests,[])
  console.log('Studio hands: drag/resize, masks, A/B, marker, custom pose, history, loop, cancellation, persistence and 8 cross-host pixel matches OK')
} finally { await browser.close() }
