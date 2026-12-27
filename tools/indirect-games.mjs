import { launchNativeAudioBrowser, newNativeAudioPage } from './native-browser-audio.mjs'
// Run after node tools/build.mjs --test. This is a smoke test, not a GPU benchmark.
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const browser = await launchNativeAudioBrowser(chromium,{
  executablePath: process.env.CHROME_BIN || undefined,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
try {
  for (const game of process.argv.length > 2
    ? process.argv.slice(2)
    : ['titanic', 'index']) {
    const page = await newNativeAudioPage(browser,{ viewport: { width: 320, height: 180 }, offline: true })
    page.setDefaultTimeout(180000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('console', (m) => {
      if (m.type() === 'error' || /GL_INVALID|GL_OUT_OF_MEMORY/i.test(m.text()))
        errors.push(m.text().slice(0, 800))
    })
    await page.goto(pathToFileURL('dist/test-' + game + '.html').href + '?gi=1&seed=123')
    if (game === 'index') {
      await page.getByRole('button', { name: 'Campanha', exact: true }).click()
      await page.locator('#name').fill('Lívia')
      await page.evaluate(() => (lab.settings.quality = 0))
      await page.getByRole('button', { name: 'Iniciar campanha', exact: true }).click()
    }
    await page
      .waitForFunction(
        () => {
          const view = window.lab?.sea ?? window.lab?.view
          return ['ready', 'failed', 'unsupported'].includes(view?.display?.probes?.stats.status)
        },
        null,
        { polling: 150 },
      )
      .catch((e) => {
        throw Error(errors.join('\n') || e.message)
      })
    const report = await page.evaluate(async () => {
      const view = window.lab?.sea ?? window.lab?.view
      const { probes, gl } = view.display
      const slices = probes.stats.slices
      for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame)
      return {
        ...probes.stats,
        added: probes.stats.slices - slices,
        glError: gl.getContext().getError(),
      }
    })
    console.log(game, report)
    assert.deepEqual(errors, [])
    assert.equal(report.glError, 0)
    assert.equal(report.active, 1)
    assert.equal(report.added, 0)
    await page.close()
  }
} finally {
  await browser.close()
}
