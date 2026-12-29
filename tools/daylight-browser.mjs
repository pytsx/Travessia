import { chromium } from 'playwright-core'
import { build } from 'esbuild'
import assert from 'node:assert/strict'

const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || undefined,
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-webgl',
    '--enable-unsafe-swiftshader',
    '--disable-dev-shm-usage',
  ],
})
try {
  const page = await browser.newPage({ viewport: { width: 320, height: 180 }, offline: true })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error' || /GL_INVALID|GL_OUT_OF_MEMORY/i.test(m.text()))
      errors.push(m.text().slice(0, 300))
  })
  const result = await build({
    entryPoints: ['tests/daylight.fixture.js'],
    bundle: true,
    format: 'iife',
    globalName: 'fixture',
    write: false,
  })
  await page.addScriptTag({ content: result.outputFiles[0].text })
  const report = await page.evaluate(() => fixture.probe())
  console.log(JSON.stringify(report))
  for (const row of report) {
    assert(row.lit)
    for (const [i, channels] of row.channels.entries()) {
      if (i >= 10) assert.deepEqual(channels, [0, 0, 0])
      else if (i % 2) assert.deepEqual(channels, [0, 1, 0])
      else assert.deepEqual(channels, [1, 0, i === 0 ? 5 : 0])
    }
    for (const { image, fog } of row.snapshots) {
      assert(image.max <= 1, JSON.stringify(image))
      assert(fog.max <= 1, JSON.stringify(fog))
    }
  }
  const clipped = await page.evaluate(() => fixture.probe(true))
  for (const row of clipped) {
    assert.equal(row.regions.length, 2)
    for (const [, , w, h] of row.regions) assert(w * h < [384, 768, 1536][row.quality] ** 2)
    for (const { image, fog } of row.snapshots) {
      assert.equal(image.max, 0)
      assert.equal(fog.max, 0)
    }
    console.log('Restored depth', row.quality, row.regions)
  }
  const receivers=await page.evaluate(()=>fixture.receiverPlaneProbe())
  console.log(JSON.stringify(receivers))
  for(const view of receivers) {
    // From the back view the projected shadow falls behind the cube; the
    // opposite angle exposes it in the measured lower-screen ground region.
    if(view.face==='left')assert(view.shadowPixels>1000,'Projected cube shadow absent: '+JSON.stringify(view))
    assert.equal(view.staleCapture,view.priorCapture)
    assert(view.freshCapture>view.staleCapture)
    for(const face of view.faces) {
      assert(face.fresh.count>20,'Insufficient native face pixels: '+JSON.stringify(view))
      assert(face.fresh.ratio<=.025,'Receiver-plane acne: '+JSON.stringify(view))
      // A moving receiver is also compared against the preceding dynamic map.
      assert(face.stale.ratio<=.04,'Stale depth receiver acne: '+JSON.stringify(view))
    }
  }
  const streamed=await page.evaluate(()=>fixture.streamingMaterialProbe())
  console.log('Streamed daylight material A/B/A',JSON.stringify(streamed))
  assert.ok(streamed.variation.color.mean>3,'independent rigs must produce different visible lighting')
  assert.ok(streamed.variation.reflection.mean>3,'independent rigs must produce different reflection lighting')
  for(const sample of streamed.samples){
    assert.equal(sample.error,0)
    for(const image of [sample.color,sample.reflection,sample.fog])assert.equal(image.max,0,'native material/rig ownership must be pixel-identical to independent oracle')
    assert.equal(sample.programs,streamed.initial,'equivalent scene variants must share shader programs')
  }
  assert.deepEqual(errors, [])
  console.log(
    'Composição estática/dinâmica sem consultas UNPACK, cobertura alfa e PCF equivalentes nas três qualidades',
  )
} finally {
  await browser.close()
}
