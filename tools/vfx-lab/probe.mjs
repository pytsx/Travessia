import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { writeFileSync } from 'node:fs'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN || '/tmp/chromium',
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--disable-dev-shm-usage',
    '--no-sandbox',
  ],
})
try {
  const p = await browser.newPage({ offline: true, viewport: { width: 1440, height: 900 } })
  p.on('console', (m) => console.log(m.type(), m.text().slice(0, 600)))
  p.on('pageerror', (e) => console.log(e.stack))
  await p.goto(pathToFileURL('dist/Travessia-VFX.html').href + '?capture', { timeout: 180000 })
  await p.evaluate(() => window.ready)
  for (const i of [42, 57, 80]) {
    const start = Date.now()
    const [stats, uri] = await p.evaluate((i) => {
      lab.seek(i)
      return [lab.draw(0), lab.canvas.toDataURL()]
    }, i)
    console.log(i, stats, Date.now() - start)
    writeFileSync('../frame' + i + '.png', Buffer.from(uri.split(',')[1], 'base64'))
  }
} finally {
  await browser.close()
}
