import './build.mjs'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { readFile, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { surfaceRecipe, surfaceBytes } from '@travessia/engine/pbr-surfaces'
import finishes from '../../engine/assets/materials/distinct-finishes-v1.json' with { type: 'json' }

const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader',
    '--enable-webgl','--disable-dev-shm-usage','--disable-audio-output'],
})
try {
  const page = await browser.newPage({ offline: true, viewport: {width: 1360, height: 900} })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()) })
  page.on('request', r => { if (/^https?:/.test(r.url())) errors.push(r.url()) })
  page.setDefaultTimeout(90000)
  await page.goto(pathToFileURL('dist/Travessia-Materiais.html').href)
  const stats = () => page.locator('#stats').evaluate(el => JSON.parse(el.dataset.metrics))
  const capture = () => page.locator('#view').evaluate(c => {
    const {width:w,height:h} = c
    const data = c.getContext('2d').getImageData(0,0,w,h).data
    let total = 0
    for (let y=0;y<h;y++) for (let x=0;x<w/2;x++) for (let ch=0;ch<3;ch++) {
      const k=4*(y*w+x)+ch
      total += Math.abs(data[k]-data[k+w*2])
    }
    return {delta:total/(w*h*1.5), url:c.toDataURL('image/png')}
  })
  const save = async () => {
    const download = page.waitForEvent('download')
    await page.click('#export')
    return JSON.parse(await readFile(await (await download).path(),'utf8'))
  }
  const results = [], columns = []
  const resources = new Map()
  async function load(key, recipe) {
    await page.setInputFiles('#file',{
      name:key+'.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(recipe))
    })
    await page.waitForSelector('#status:text("Receita B carregada.")')
  }
  for (const {key,label,recipe} of finishes.items) {
    await load(key, recipe)
    assert.deepEqual(await save(),surfaceRecipe(recipe))
    const samples=[]
    for (const light of [0,1]) {
      await page.locator('#lights button').nth(light).click()
      const m=await stats(), {delta,url}=await capture()
      assert.equal(m.quality,1)
      assert.equal(m.index,light)
      assert.equal(m.bytes,2*surfaceBytes(1))
      assert.ok(m.calls>0 && m.calls<=36)
      assert.ok(delta>0.1, key+' recipe must visibly differ from family base')
      const live=[m.textures,m.geometries,m.programs]
      if (resources.has(key)) assert.deepEqual(live,resources.get(key),'same recipe resource counts across lights')
      resources.set(key,live)
      samples.push(url)
      results.push({key,light,delta,...m})
    }
    assert.notEqual(samples[0],samples[1])
    columns.push({label,samples})
  }
  // Revisit each recipe after moving between families and restore exact exported data.
  for(const {key,recipe} of finishes.items){
    await load(key,recipe)
    assert.deepEqual(await save(),surfaceRecipe(recipe))
    const m=await stats()
    assert.deepEqual([m.textures,m.geometries,m.programs],resources.get(key),'same recipe resources after revisiting')
  }
  const saved=await save()
  await page.click('#reset')
  assert.ok((await capture()).delta<0.1)
  await load('reopened',saved)
  assert.deepEqual(await save(),saved)
  for (const q of [0,2,1]) {
    await page.selectOption('#quality',String(q))
    const m=await stats()
    assert.equal(m.bytes,2*surfaceBytes(q))
    assert.equal(m.quality,q)
    assert.deepEqual(await save(),saved)
    assert.ok((await capture()).delta>0.1)
  }
  const restored=await stats()
  assert.deepEqual([restored.textures,restored.geometries,restored.programs],resources.get(finishes.items.at(-1).key))
  assert.deepEqual(errors,[])
  await page.screenshot({path:'dist/pbr-finishes-panel.png',fullPage:true})
  const sheet=await browser.newPage({offline:true,viewport:{width:1680,height:1200}})
  await sheet.setContent(`<!doctype html><meta charset="utf-8"><style>
  body{margin:36px;background:#141717;color:#eee;font:18px system-ui}h1{font-size:40px;margin:10px 0 0}
  p{color:#bbb;margin:8px 0 24px}main{display:grid;grid-template-columns:185px repeat(2,1fr);gap:12px;align-items:center}
  img{width:100%;display:block;border-radius:5px}strong{font-weight:600}small{color:#d6ee91}
  section{position:relative}span{position:absolute;top:9px;left:10px;font-size:14px;background:#222b;padding:5px;border-radius:4px}span+span{left:52%}</style>
  <small>TRAVESSIA / CINCO FAMÍLIAS PBR</small><h1>Cinco famílias de materiais, o mesmo renderer</h1>
  <p>A: base PBR original. B: acabamento autoral da família. 256², mesma câmera e luz em A/B. Sem novos shaders.</p>
  <main><div></div><b>Dia</b><b>Entardecer</b>${columns.map(({label,samples})=>'<strong>'+label+'</strong>'+samples.map(src=>'<section><img src="'+src+'"><span>A</span><span>B</span></section>').join('')).join('')}</main>`)
  await sheet.evaluate(()=>Promise.all([...document.images].map(i=>i.decode())))
  await sheet.screenshot({path:'dist/pbr-finishes-comparison.png',fullPage:true})
  await writeFile('dist/pbr-finishes-metrics.json',JSON.stringify(results,null,2))
  console.log(JSON.stringify({results,resources:Object.fromEntries(resources),roundTrip:true,errors},null,2))
} finally {
  await browser.close()
}
