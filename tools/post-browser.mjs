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

  const result = await build({
    entryPoints: ['tests/post.fixture.js'],
    bundle: true,
    format: 'iife',
    globalName: 'fixture',
    write: false,
  })
  await page.addScriptTag({ content: result.outputFiles[0].text })
  const x = await page.evaluate(() => fixture.probe())
  assert.equal(x.error, 0)
  assert(x.ao[0] < 0.98 && x.ao[1] === 1)
  assert(x.base[1] === 0 && x.hdr[1] >= 4 && x.halo[1] > 0.4 && x.far[1] > 0)
  assert(x.normal < x.adapt && x.adapt < x.dark)
  assert.equal(x.single, 1)
  assert(x.accumulated > 0.3 && x.accumulated < 0.94)
  assert.deepEqual(x.size, [233, 233, 1])
  assert.deepEqual(x.reconstructed.slice(0, 3), [175, 233, 129])
  assert(x.reconstructed[3] >= 0 && x.reconstructed[3] < 0.999 && x.reconstructed[4] >= 0.99)
  assert.equal(x.afterCut, 0)
  const cutout=await page.evaluate(()=>fixture.cutoutProbe())
  assert.equal(cutout.error,0,JSON.stringify(cutout))
  assert.equal(cutout.rgbDelta,0,'HDR RGB changed by metadata')
  assert.equal(cutout.aoDelta,0,'Raw AO/depth changed by metadata')
  assert(cutout.rawMin<.98&&cutout.marked>100&&cutout.improved>0&&cutout.positiveWorld>100,JSON.stringify(cutout))
  assert(cutout.overlayPixels>0&&cutout.overlayMarked===0,JSON.stringify(cutout))
  assert.equal(cutout.ordinaryHistoryDelta,0,'Ordinary surface AO changed')
  assert.equal(cutout.externalMin,0,'Metadata escaped into ordinary target')
  assert(cutout.resizedMarked>0&&cutout.restoredMarked>0,JSON.stringify(cutout))
  assert.deepEqual(cutout.size,[175,97,233,129])
  console.log('HDR cutout confidence native',JSON.stringify(cutout))
  console.log('HDR, oclusão, seleção de luzes, adaptação e redimensionamento OK')
} finally {
  await browser.close()
}
