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
  await page.goto(pathToFileURL('dist/test-workspace.html').href)
  await page.waitForSelector('#ws:not([inert])')
  assert.equal(await page.locator('#studio-bar').isVisible(),false)
  await page.click('#ws-console')
  await page.fill('#lab-command-line', 'add block 0 0')
  await page.press('#lab-command-line', 'Enter')
  await page.waitForSelector('[data-entity="1"][aria-current]')
  await page.click('#ws-console')
  const canvas = page.locator('#lab-canvas')
  const values = async () => Object.fromEntries(await Promise.all(['x','y','z','yaw','scale'].map(async k => [k,Number(await page.inputValue('#lab-'+k))])))
  const saved = async () => {
    const [download] = await Promise.all([page.waitForEvent('download'),page.click('#lab-save')])
    return JSON.parse(await readFile(await download.path(),'utf8')).entities[0]
  }
  const state=()=>page.evaluate(()=>window.__studioTransformTest.state())
  const wait=async(check,label,...args)=>{
    try { await page.waitForFunction(check,...args) }
    catch(error) {
      console.error('Transform diagnostic',JSON.stringify({label,state:await state().catch(()=>null),fields:await values().catch(()=>null)}))
      throw error
    }
  }
  // Use read-only geometry from the actual picker in a test build. Never
  // drive a private control method: all actions are native mouse events.
  async function startDrag(mode,axis) {
    await canvas.focus()
    await wait(({mode})=>window.__studioTransformTest?.state().enabled&&window.__studioTransformTest.state().mode===mode&&window.__studioTransformTest.state().frame>0,'ready',{mode})
    const ready=await state()
    await wait(frame=>window.__studioTransformTest.state().frame>frame,'fresh picker frame',ready.frame)
    const point=await page.evaluate(axis=>window.__studioTransformTest.handle(axis),axis)
    assert.ok(point,'Actual picker has an unobstructed exact '+mode+' '+axis+' handle')
    await page.mouse.move(point.x,point.y)
    await wait(axis=>window.__studioTransformTest.state().axis===axis,'hover',axis)
    const hover=await state()
    // The r186 plane updates during the next rendered frame. Wait after
    // actual hover, especially on the Windows SwiftShader runner.
    await wait(frame=>window.__studioTransformTest.state().frame>frame,'post-hover-frame',hover.frame)
    const expected=await page.evaluate(({x,y})=>window.__studioTransformTest.planePoint(x,y),point)
    assert.ok(expected?.every(Number.isFinite),'Valid official ray/plane intersection')
    await page.mouse.down()
    await wait(axis=>{const s=window.__studioTransformTest.state();return s.axis===axis&&s.dragging&&!s.orbit},'native drag',axis)
    const started=await state()
    assert.ok(started.pointStart.every((v,i)=>Math.abs(v-expected[i])<.08),'Official native pointer start matches actual plane')
    assert.match(await page.locator('#lab-status').textContent(),/Arraste o eixo/)
    return started
  }
  async function moveDrag(started,amount,field,previous) {
    const target=await page.evaluate(amount=>window.__studioTransformTest.dragTarget(amount),amount)
    assert.ok(target&&Number.isFinite(target.x)&&Number.isFinite(target.y),'Projected native drag target')
    await page.mouse.move(target.x,target.y,{steps:12})
    await wait(({axis,previews,field,previous})=>{
      const s=window.__studioTransformTest.state()
      return s.axis===axis&&s.dragging&&!s.orbit&&s.previews>previews&&s.preview&&
        s.preview[field]!==previous&&Number(document.querySelector('#lab-'+field).value)===s.preview[field]
    },'native preview',{axis:started.axis,previews:started.previews,field,previous})
    const preview=await state()
    assert.ok(preview.cameraPosition.every((v,i)=>Math.abs(v-started.cameraPosition[i])<1e-8),'Orbit must not move while transforming')
    assert.ok(preview.cameraQuaternion.every((v,i)=>Math.abs(v-started.cameraQuaternion[i])<1e-8))
    return preview
  }
  const initial=await values()
  assert.deepEqual(initial,{x:0,y:0,z:0,yaw:0,scale:1})
  const move=await startDrag('translate','X')
  await moveDrag(move,1.5,'x',initial.x)
  await page.mouse.up()
  await page.locator('#lab-status').getByText(/Mundo editado/).waitFor()
  const changed=await values()
  assert.notEqual(changed.x,initial.x)
  assert.equal(changed.y,initial.y);assert.equal(changed.z,initial.z)
  assert.equal(changed.x*4,Math.round(changed.x*4))
  assert.equal((await saved()).x,changed.x)
  await page.click('#lab-undo')
  assert.deepEqual(await values(),initial,'One undo restores the whole drag, not one pointer sample')
  assert.match(await page.locator('#lab-selection option:checked').textContent(),/Bloco/)
  await page.click('#lab-redo')
  assert.deepEqual(await values(),changed)
  // Cancel a second in-progress transform: preview may change, but no
  // document mutation/history entry survives Escape.
  const cancel=await startDrag('translate','X')
  await moveDrag(cancel,-1,'x',changed.x)
  await page.keyboard.press('Escape')
  await page.mouse.up()
  assert.deepEqual(await values(),changed)
  assert.equal((await saved()).x,changed.x)
  await page.click('#lab-undo')
  assert.deepEqual(await values(),initial,'Cancelled drag added no undo entry')
  await page.click('#lab-redo')
  assert.deepEqual(await values(),changed)
  // Other official modes are exercised as actual native drags as well.
  await page.click('#ws-rotate')
  const turn=await startDrag('rotate','Y')
  await moveDrag(turn,.7,'yaw',changed.yaw)
  await page.mouse.up()
  await page.locator('#lab-status').getByText(/Mundo editado/).waitFor()
  const rotated=await values()
  assert.ok(Number.isInteger(rotated.yaw/5))
  assert.equal(rotated.x,changed.x);assert.equal(rotated.y,changed.y);assert.equal(rotated.z,changed.z);assert.equal(rotated.scale,changed.scale)
  assert.equal((await saved()).yaw,rotated.yaw)
  await page.click('#lab-undo')
  assert.deepEqual(await values(),changed)
  await page.click('#lab-redo')
  assert.deepEqual(await values(),rotated)
  await page.click('#ws-scale')
  const scale=await startDrag('scale','X')
  await moveDrag(scale,.7,'scale',rotated.scale)
  await page.mouse.up()
  await page.locator('#lab-status').getByText(/Mundo editado/).waitFor()
  const final=await values()
  assert.ok(final.scale>=.25&&final.scale<=3)
  assert.equal(final.x,rotated.x);assert.equal(final.y,rotated.y);assert.equal(final.z,rotated.z);assert.equal(final.yaw,rotated.yaw)
  assert.equal((await saved()).scale,final.scale)
  await page.click('#lab-undo')
  assert.deepEqual(await values(),rotated)
  await page.click('#lab-redo')
  assert.deepEqual(await values(),final)
  await page.click('#ws-snap')
  assert.equal(await page.locator('#ws-snap').getAttribute('aria-pressed'),'false')
  await page.click('#ws-world')
  await page.getByText('Teste de física',{exact:true}).click()
  await page.click('#lab-run')
  await page.waitForFunction(()=>!window.__studioTransformTest.state().enabled)
  await page.click('#lab-reset')
  await page.click('#ws-inspector')
  assert.deepEqual(await values(),final)
  assert.deepEqual(errors,[])
  console.log('Studio TransformControls: native drag, snapping, document save, one undo/redo, Escape rollback and simulation reset OK')
} finally { await browser.close() }
