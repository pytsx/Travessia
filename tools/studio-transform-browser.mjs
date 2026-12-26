// Real Studio canvas, native pointer interaction and document/history verification.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright-core'

const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN })
try {
  const page = await browser.newPage({ offline: true, viewport: { width: 1280, height: 800 } })
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', e => { if (e.type() === 'error') errors.push(e.text()) })
  await page.goto(pathToFileURL('dist/test-studio.html').href)
  await page.locator('#lab-status').getByText(/Plano de 64/).waitFor()
  await page.fill('#lab-command-line', 'add block 0 0')
  await page.press('#lab-command-line', 'Enter')
  await page.locator('#lab-selection option:checked').getByText(/Bloco/).waitFor({ state:'attached' })
  const canvas = page.locator('#lab-canvas')
  const values = async () => Object.fromEntries(await Promise.all(['x','y','z','yaw','scale'].map(async k => [k,Number(await page.inputValue('#lab-'+k))])))
  const saved = async () => {
    const [download] = await Promise.all([page.waitForEvent('download'),page.click('#lab-save')])
    return JSON.parse(await readFile(await download.path(),'utf8')).entities[0]
  }
  // Locate the actual colored official gizmo arrow/ring in the rendered
  // canvas, not an invented test endpoint or Three private control state.
  async function startDrag(color) {
    const box = await canvas.boundingBox()
    await page.mouse.move(box.x+box.width*0.45,box.y+20)
    await page.waitForTimeout(180)
    const image=(await canvas.screenshot()).toString('base64')
    const points=await page.evaluate(async ({image,color})=>{
      const bitmap=await createImageBitmap(new Blob([Uint8Array.from(atob(image),c=>c.charCodeAt(0))],{type:'image/png'}))
      const cv=document.createElement('canvas');cv.width=bitmap.width;cv.height=bitmap.height
      const ctx=cv.getContext('2d',{willReadFrequently:true});ctx.drawImage(bitmap,0,0)
      const {data}=ctx.getImageData(0,0,cv.width,cv.height),result=[]
      const matches=(x,y)=>{
        const i=4*(y*cv.width+x),[r,g,b]=data.slice(i,i+3)
        return color==='red'?r>135&&r>g*1.6&&r>b*1.45:g>135&&g>r*1.45&&g>b*1.35
      }
      for(let y=Math.floor(cv.height*.25);y<cv.height*.75;y+=2)for(let x=Math.floor(cv.width*.28);x<cv.width*.72;x+=2){
        if(!matches(x,y))continue
        let count=0
        for(let dy=-3;dy<=3;dy++)for(let dx=-3;dx<=3;dx++)if(matches(x+dx,y+dy))count++
        result.push({x:x/cv.width,y:y/cv.height,count})
      }
      result.sort((a,b)=>b.count-a.count)
      const spaced=[]
      for(const p of result){if(spaced.every(q=>Math.hypot((p.x-q.x)*cv.width,(p.y-q.y)*cv.height)>8))spaced.push(p);if(spaced.length===12)break}
      return spaced
    },{image,color})
    assert.ok(points.length,'Official transform gizmo handle is visible')
    for(const p of points){
      const x=box.x+p.x*box.width,y=box.y+p.y*box.height
      await page.mouse.move(x,y);await page.mouse.down()
      if((await page.locator('#lab-status').textContent()).includes('Arraste o eixo'))return {x,y}
      await page.mouse.up()
      await page.selectOption("#lab-selection","1")
      await page.waitForTimeout(60)
    }
    assert.fail('Native pointer could not activate the official transform handle')
  }
  const initial=await values()
  assert.deepEqual(initial,{x:0,y:0,z:0,yaw:0,scale:1})
  const move=await startDrag('red')
  await page.mouse.move(move.x+65,move.y+15,{steps:9})
  await page.waitForFunction(x=>Number(document.querySelector('#lab-x').value)!==x,initial.x)
  await page.mouse.up()
  await page.locator('#lab-status').getByText(/Mundo editado/).waitFor()
  const changed=await values()
  assert.notEqual(changed.x,initial.x)
  assert.equal(changed.x*4,Math.round(changed.x*4))
  assert.equal((await saved()).x,changed.x)
  await page.click('#lab-undo')
  assert.deepEqual(await values(),initial,'One undo restores the whole drag, not one pointer sample')
  assert.match(await page.locator('#lab-selection option:checked').textContent(),/Bloco/)
  await page.click('#lab-redo')
  assert.deepEqual(await values(),changed)
  // Cancel a second in-progress transform: preview may change, but no
  // document mutation/history entry survives Escape.
  const cancel=await startDrag('red')
  await page.mouse.move(cancel.x-45,cancel.y-12,{steps:6})
  await page.keyboard.press('Escape')
  await page.mouse.up()
  assert.deepEqual(await values(),changed)
  assert.equal((await saved()).x,changed.x)
  await page.click('#lab-undo')
  assert.deepEqual(await values(),initial,'Cancelled drag added no undo entry')
  await page.click('#lab-redo')
  assert.deepEqual(await values(),changed)
  // Other official modes are exercised as actual native drags as well.
  await page.selectOption('#lab-gizmo-mode','rotate')
  const turn=await startDrag('green')
  await page.mouse.move(turn.x+45,turn.y+30,{steps:8})
  if((await values()).yaw===changed.yaw)await page.mouse.move(turn.x-25,turn.y+55,{steps:8})
  await page.waitForFunction(y=>Number(document.querySelector('#lab-yaw').value)!==y,changed.yaw)
  await page.mouse.up()
  await page.locator('#lab-status').getByText(/Mundo editado/).waitFor()
  const rotated=await values()
  assert.ok(Number.isInteger(rotated.yaw/5))
  assert.equal((await saved()).yaw,rotated.yaw)
  await page.click('#lab-undo')
  assert.deepEqual(await values(),changed)
  await page.click('#lab-redo')
  assert.deepEqual(await values(),rotated)
  await page.selectOption('#lab-gizmo-mode','scale')
  const scale=await startDrag('red')
  await page.mouse.move(scale.x+65,scale.y+15,{steps:8})
  await page.waitForFunction(s=>Number(document.querySelector('#lab-scale').value)!==s,rotated.scale)
  await page.mouse.up()
  await page.locator('#lab-status').getByText(/Mundo editado/).waitFor()
  const final=await values()
  assert.ok(final.scale>=.25&&final.scale<=3)
  assert.equal((await saved()).scale,final.scale)
  await page.click('#lab-undo')
  assert.deepEqual(await values(),rotated)
  await page.click('#lab-redo')
  assert.deepEqual(await values(),final)
  await page.uncheck('#lab-gizmo-snap')
  assert.equal(await page.isChecked('#lab-gizmo-snap'),false)
  await page.click('#lab-run')
  await page.locator('#lab-gizmo-hint').getByText(/Reinicie a simulação/).waitFor()
  await page.click('#lab-reset')
  assert.deepEqual(await values(),final)
  assert.deepEqual(errors,[])
  console.log('Studio TransformControls: native drag, snapping, document save, one undo/redo, Escape rollback and simulation reset OK')
} finally { await browser.close() }
