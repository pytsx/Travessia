import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
})
try {
  const p = await browser.newPage({ offline: true })
  const errors = []
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('request', (r) => {
    if (/^http/.test(r.url())) errors.push(r.url())
  })
  await p.goto(pathToFileURL('dist/Travessia-Comportamento.html').href)
  await p.click('#play')
  assert.equal(await p.evaluate(() => !!window.proof), false)
  await p.click('#editor summary')
  const data = JSON.parse(await p.inputValue('textarea'))
  data.states[0].action.speed = 0.9
  await p.fill('textarea', JSON.stringify(data))
  const d = p.waitForEvent('download')
  await p.click('#save')
  const path = await (await d).path()
  assert.deepEqual(JSON.parse(readFileSync(path)), data)
  await p.fill('textarea', '{}')
  await p.click('#apply')
  assert.match(await p.innerText('#message'), /recipe/)
  await p.setInputFiles('#open', {
    name: 'patrol.json',
    mimeType: 'application/json',
    buffer: readFileSync(path),
  })
  await p.waitForFunction(() => document.querySelector('#message').innerText.includes('válida'))
  await p.click('#apply')
  await p.waitForFunction(() => document.querySelector('#message').innerText.includes('aplicada'))
  await p.click('#step')
  assert.deepEqual(JSON.parse(await p.inputValue('textarea')), data)
  assert.deepEqual(errors, [])
  console.log('Offline production: edit, reject, download, reopen, apply and step PASS')
} finally {
  await browser.close()
}
