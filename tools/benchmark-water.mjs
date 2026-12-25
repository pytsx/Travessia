// Build both revisions with node tools/build.mjs --test. First argument is
// the baseline dist directory. Compare in the same browser, alternating order.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'

const [baseline, current = 'dist', select = 'both'] = process.argv.slice(2)
assert(baseline, 'Pass the baseline dist directory')
assert(['both', 'eden', 'titanic'].includes(select), 'Select both, eden or titanic')
const weather = process.argv.find((arg) => arg.startsWith('--weather='))?.split('=')[1] ?? 'auto'
const samples = 24
const moving = process.argv.includes('--move')
const browser = await chromium.launch({
  executablePath: process.env.CHROME_BIN,
  args: [
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-webgl',
    '--enable-unsafe-swiftshader',
    '--disable-dev-shm-usage',
    '--autoplay-policy=no-user-gesture-required',
  ],
})
const median = (list) => {
  if (!list.length) return null
  const s = list.slice().sort((a, b) => a - b)
  return (s[Math.floor((s.length - 1) / 2)] + s[Math.floor(s.length / 2)]) / 2
}
const errors = []
async function start(dir, eden) {
  const page = await browser.newPage({ offline: true, viewport: { width: 720, height: 405 } })
  page.setDefaultTimeout(120000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 300))
  })
  await page.addInitScript(() => {
    // Suppress the self-scheduling game loop but keep one-shot loading callbacks.
    const raf = window.requestAnimationFrame
    window.requestAnimationFrame = (fn) =>
      fn.toString().includes('requestAnimationFrame') ? 0 : raf(fn)
    Element.prototype.requestPointerLock = undefined
  })
  const file = eden ? 'test-index.html' : 'test-titanic.html'
  await page.goto(pathToFileURL(join(dir, file)).href)
  if (eden) {
    await page.evaluate(() => {
      lab.settings.quality = 1
      document.querySelector('#menu button').click()
      document.querySelector('#choices button').click()
    })
    await page.waitForFunction(
      () => !!lab.game && document.querySelector('#loading').hidden,
      null,
      {
        polling: 100,
      },
    )
    await page.evaluate(() => {
      const g = lab.game
      g.data.free = true
      g.data.seeds[5] = 234890
      g.load(5)
      lab.endFilm()
      g.mode = 'play'
      lab.settings.third = true
      lab.settings.motion = false
      lab.view.resize()
      Object.assign(g.p, {
        x: 7,
        z: g.field.river(7) + 0.85,
        yaw: -0.69,
        pitch: -0.19,
        moving: 3,
        vy: 0,
        y: 0,
      })
      Object.assign(g.guide, { x: 5, z: g.field.river(7) - 0.8, moving: 2.2 })
      g.time = 2
    })
  } else {
    await page.waitForFunction(
      () => window.lab?.sea && !document.querySelector('#primary').disabled,
      null,
      { polling: 100 },
    )
    await page.evaluate(() => document.querySelector('#primary').click())
  }
  await page.evaluate(
    ({ eden, moving, weather }) => {
      const game = lab.game,
        view = eden ? lab.view : lab.sea,
        renderer = view.display.gl
      const gl = renderer.getContext(),
        pixel = new Uint8Array(4)
      const water = view.scene.getObjectByName('Water')
      renderer.info.autoReset = false
      if (game.climate) game.climate.set(weather)
      let index = 0
      window.measure = (count, capture = false, pan = 0) => {
        const frames = []
        for (let i = 0; i < count; i++) {
          const before = water.userData.captures ?? 0
          renderer.info.reset()
          const start = performance.now()
          game.climate?.update(3 + index * (eden ? 0.2 : 0.06))
          if (eden) {
            if (moving) {
              game.p.x = 7 + index * 0.31
              game.p.z = game.field.river(game.p.x) + 0.85
            }
            game.p.yaw = -0.69 + pan + (moving ? 0.42 * Math.sin(index * 0.18) : 0)
            game.time += 0.2
            view.draw(0.2, null)
          } else {
            if (moving) {
              game.boat.z = 72 - index * 0.52
              game.boat.speed = 8.66
            }
            view.draw(
              game,
              game.time + index * 0.06,
              false,
              { yaw: pan + (moving ? 0.38 * Math.sin(index * 0.18) : 0), pitch: 0.026 },
              false,
            )
          }
          // Include completed GPU work instead of measuring command submission.
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
          frames.push({
            ms: performance.now() - start,
            triangles: renderer.info.render.triangles,
            mirror: (water.userData.captures ?? 0) - before,
          })
          index++
        }
        if (gl.isContextLost()) throw Error('WebGL context lost')
        return { frames, image: capture ? renderer.domElement.toDataURL() : null }
      }
    },
    { eden, moving, weather },
  )
  await page.evaluate(() => measure(4))
  return page
}

async function check(pages, pan) {
  const images = []
  for (const page of pages)
    images.push((await page.evaluate((p) => measure(2, true, p), pan)).image)
  return pages[0].evaluate(async (urls) => {
    const canvas = document.createElement('canvas')
    canvas.width = 720
    canvas.height = 405
    const ctx = canvas.getContext('2d')
    const [a, b] = await Promise.all(
      urls.map(async (src) => {
        const img = new Image()
        img.src = src
        await img.decode()
        ctx.drawImage(img, 0, 0)
        return ctx.getImageData(0, 0, 720, 405).data
      }),
    )
    let different = 0,
      sum = 0
    for (let i = 0; i < a.length; i += 4) {
      const delta =
        Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])
      if (delta) different++
      sum += delta
    }
    return { different, mae: sum / (720 * 405 * 3) }
  }, images)
}
function summary(frames) {
  return {
    medianMs: median(frames.map((f) => f.ms)),
    meanMs: frames.reduce((s, f) => s + f.ms, 0) / frames.length,
    mirrors: frames.reduce((s, f) => s + f.mirror, 0),
    mirrorMs: median(frames.filter((f) => f.mirror).map((f) => f.ms)),
    triangles: median(frames.map((f) => f.triangles)),
  }
}
try {
  for (const name of ['eden', 'titanic']) {
    if (select !== 'both' && select !== name) continue
    const pages = [],
      data = [[], []]
    for (const dir of [baseline, current]) pages.push(await start(dir, name === 'eden'))
    for (let i = 0; i < samples / 2; i++) {
      for (const j of i % 2 ? [1, 0] : [0, 1]) {
        data[j].push(...(await pages[j].evaluate(() => measure(2))).frames)
      }
    }
    const [before, after] = data.map(summary)
    const change = 100 * (after.medianMs / before.medianMs - 1)
    console.log(JSON.stringify({ name, moving, weather, samples, before, after, change }))
    for (const pan of [0, 0.46, -0.38]) {
      const pixels = await check(pages, pan)
      console.log(JSON.stringify({ name, pan, ...pixels }))
    }
    for (const p of pages) await p.close()
    assert.deepEqual(errors, [])
    assert(after.mirrors > 0)
    if (before.mirrors) assert.equal(after.mirrors, before.mirrors)
  }
} finally {
  await browser.close()
}
