import { chromium } from 'playwright-core'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'

const record = process.argv.includes('--record')
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-dev-shm-usage'],
})
const html = 'dist/Travessia-Acoes.html'
assert.doesNotMatch(readFileSync(html, 'utf8'), /(__TEST__|__atmosphereProof|__actionTest)/)
const errors = [],
  report = {}
try {
  const p = await browser.newPage({ offline: true, viewport: { width: 1280, height: 720 } })
  p.on('pageerror', (e) => errors.push(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error' || /GL_INVALID|WebGL:.*ERROR/i.test(m.text()))
      errors.push(m.text().slice(0, 220))
  })
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url())
  })
  p.setDefaultTimeout(75000)
  await p.goto(pathToFileURL(html).href)
  const status = async () => JSON.parse(await p.textContent('#events'))
  const choose = (k) => p.click('[data-key="' + k + '"]')
  const waitEnd = () => p.waitForFunction(() => document.getElementById('play').textContent === 'Repetir')
  await p.waitForFunction(() => document.querySelector('#events').textContent)
  const start = await status()
  assert.equal(start.A.tick, 36)
  assert.ok(start.A.charge > start.B.charge)
  assert.equal(start.audio.emitted, 0)
  await p.screenshot({ path: 'dist/Travessia-Acoes.png' })
  await p.click('#first')
  await p.screenshot({ path: 'dist/actions-1p.png' })
  await p.click('#third')
  await p.locator('#seek').fill('85')
  const seek = await status()
  assert.deepEqual(seek.A.physical, [])
  assert.ok(seek.A.events.some((e) => e.type === 'preview'))
  assert.equal(seek.audio.emitted, 0)
  await p.locator('#edit summary').click()
  const draft = JSON.parse(await p.inputValue('#json'))
  draft.id = 'demo-b'
  draft.phases.at(-1).ticks += 4
  await p.fill('#json', JSON.stringify(draft))
  await p.click('#apply')
  assert.equal((await status()).B.duration, 119)
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('#save')])
  const path = await d.path()
  assert.deepEqual(JSON.parse(readFileSync(path, 'utf8')), draft)
  await p.fill('#json', '{}')
  await p.click('#apply')
  await p.waitForSelector('#message.error')
  assert.equal((await status()).B.duration, 119)
  await p.setInputFiles('#file', path)
  await p.waitForFunction(
    () =>
      !document.querySelector('#message.error') && document.querySelector('#json').value.includes('demo-b'),
  )
  assert.deepEqual(JSON.parse(await p.inputValue('#json')), draft)
  assert.equal((await status()).mode, 'preview')
  await p.locator('#edit summary').click()
  await choose('hold')
  await p.selectOption('#mode', 'live')
  await p.click('#play')
  await p.click('#pause')
  const paused = await status()
  assert.equal(paused.A.state, 'paused')
  await p.click('#play')
  await waitEnd()
  const resumed = await status()
  assert.equal(resumed.A.events.filter((e) => e.type === 'accepted').length, 1)
  await p.click('#step')
  await p.click('#stop')
  const cancelled = await status()
  assert.equal(cancelled.A.leases + cancelled.A.effects + cancelled.audio.active, 0)
  assert.deepEqual(cancelled.A.physical, [])
  report.cancelled = cancelled
  for (const c of ['wall', 'far', 'deny']) {
    await choose('push')
    await p.selectOption('#condition', c)
    await p.click('#play')
    await waitEnd()
    const denied = await status()
    assert.equal(denied.A.reason, 'denied')
    assert.deepEqual(denied.A.physical, [])
    report[c] = denied
  }
  await p.selectOption('#condition', 'ok')
  let frame = 0
  if (record) mkdirSync('dist/action-frames', { recursive: true })
  for (const key of ['hold', 'tap', 'push', 'welcome']) {
    for (const view of record ? ['third', 'first'] : ['third']) {
      await choose(key)
      await p.click('#' + view)
      const readings = []
      if (record) {
        await p.evaluate(() => window.scrollTo(0, 0))
        do {
          await p.locator('#step').evaluate((b) => b.click())
          const snapshot = await status()
          readings.push(snapshot)
          await p.screenshot({ path: 'dist/action-frames/' + String(frame++).padStart(4, '0') + '.png' })
          if (snapshot.A.time >= snapshot.A.duration) break
          assert.ok(readings.length < 100)
        } while (true)
      } else {
        await p.click('#play')
        await waitEnd()
      }
      const r = await status()
      assert.equal(r.A.leases + r.B.leases + r.A.effects + r.B.effects + r.audio.active, 0)
      assert.deepEqual(r.A.physical, r.B.physical)
      assert.deepEqual(
        r.A.physical,
        key === 'welcome' ? [] : key === 'push' ? ['impulse'] : ['launch', 'hit 1:0'],
      )
      if (key === 'welcome') assert.equal(r.A.sound, 'played')
      assert.equal(
        await p.evaluate(() => document.querySelector('canvas').getContext('webgl2').getError()),
        0,
      )
      report[key + '-' + view] = {
        ...r,
        peakDraws: Math.max(r.A.calls, ...readings.map((f) => f.A.calls)),
        peakVoices: Math.max(0, ...readings.map((f) => f.audio.active)),
      }
      console.log(key, view, frame, r.A.physical, r.A.peak)
    }
  }
  assert.deepEqual(errors, [])
  writeFileSync('dist/action-proof.json', JSON.stringify(report, null, 2))
  console.log(
    'Offline WebGL, native JSON save and reimport, isolated authority, pause, cancellation, resource checks OK',
  )
} finally {
  await browser.close()
}
