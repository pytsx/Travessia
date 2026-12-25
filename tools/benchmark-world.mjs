// Run after node tools/build.mjs --test on each revision. Pass a PNG path prefix.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'

const scale = Number(process.env.SCALE || 1)
assert(scale >= 0.75 && scale <= 1)
const moving = true,
  weather = process.env.WEATHER || 'auto'
const hardware = process.env.HARDWARE === '1'
const viewport = hardware ? { width: 1920, height: 1080 } : { width: 480, height: 270 }
const browser = await chromium.launch({
  headless: !hardware,
  executablePath: process.env.CHROME_BIN,
  args: [
    ...(hardware
      ? []
      : ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
    '--enable-webgl',
    '--disable-dev-shm-usage',
    '--autoplay-policy=no-user-gesture-required',
  ],
})
const errors = []
async function start(dir, eden, scale, trial, shadowBlit = false) {
  const page = await browser.newPage({ offline: true, viewport })
  page.setDefaultTimeout(120000)
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 300))
  })
  await page.addInitScript(() => {
    // Suppress the self-scheduling game loop but keep one-shot loading callbacks.
    let seed = 131
    Math.random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
    const raf = window.requestAnimationFrame
    window.requestAnimationFrame = (fn) =>
      fn.toString().includes('requestAnimationFrame') ? 0 : raf(fn)
    Element.prototype.requestPointerLock = undefined
  })
  const file = eden ? 'test-index.html' : 'test-titanic.html'
  const url = pathToFileURL(join(dir, file))
  if (trial) url.searchParams.set('trial', trial)
  if (shadowBlit) url.searchParams.set('shadowBlit', '1')
  await page.goto(url.href)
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
    await page.evaluate(
      ({ chapter, seed }) => {
        const g = lab.game
        g.data.free = true
        g.data.seeds[chapter] = seed
        g.load(chapter)
      },
      { chapter: Number(process.env.CHAPTER ?? 5), seed: Number(process.env.SEED ?? 234890) },
    )
    await page.waitForFunction(() => document.querySelector('#loading').hidden, null, {
      polling: 100,
    })
    await page.evaluate(() => {
      const g = lab.game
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
  if (trial) {
    const stats = await page.evaluate(
      async (eden) => window.trial(lab.game, (eden ? lab.view : lab.sea).display),
      eden,
    )
    console.log(trial, stats)
  }
  await page.evaluate(
    ({ eden, moving, weather, reactive, profileShadows }) => {
      const game = lab.game,
        view = eden ? lab.view : lab.sea,
        renderer = view.display.gl
      const gl = renderer.getContext(),
        pixel = new Uint8Array(4)
      const water = view.scene.getObjectByName('Water')
      const costs = { shadowMs: 0, shadowCompositions: 0, shadowStateQueries: 0 }
      if (profileShadows) {
        let composing = false
        const getParameter = gl.getParameter.bind(gl)
        gl.getParameter = (...args) => {
          if (composing) costs.shadowStateQueries++
          return getParameter(...args)
        }
        const cost = (fn) => {
          const t = performance.now()
          composing = true
          try {
            return fn()
          } finally {
            composing = false
            costs.shadowMs += performance.now() - t
            costs.shadowCompositions++
          }
        }
        const copy = renderer.copyTextureToTexture.bind(renderer)
        const render = renderer.render.bind(renderer)
        renderer.copyTextureToTexture = (...args) =>
          args[0].isDepthTexture ? cost(() => copy(...args)) : copy(...args)
        renderer.render = (o, c) =>
          o.material?.name === 'Travessia · composição de profundidade'
            ? cost(() => render(o, c))
            : render(o, c)
      }
      renderer.info.autoReset = false
      if (game.climate) game.climate.set(weather)
      let index = 0
      window.measure = (count, capture = false, pan = 0, freeze = false) => {
        const frames = []
        for (let i = 0; i < count; i++) {
          const before = water.userData.captures ?? 0
          renderer.info.reset()
          costs.shadowMs = costs.shadowCompositions = costs.shadowStateQueries = 0
          const start = performance.now()
          window.probe?.()
          game.climate?.update(3 + index * (eden ? 0.2 : 0.06))
          if (reactive && !eden) game.time = index * 0.06
          if (reactive && game.environment) {
            const dt = eden ? 0.2 : 0.06,
              e = game.environment
            e.update(dt, 0.65)
            if (eden && index % 2 === 0) {
              const x = 7 + index * 0.31,
                z = game.field.river(x) + 0.85
              const at = {
                x,
                z,
                y: game.field.height(x, z) + game.field.submerged({ x, z }, game.time),
              }
              const material = e.react({ type: 'step', at })
              game.fx('step', 0.49, 1, at, material)
            }
            if (!eden && index % 4 === 0) game.splash(0, 69 - index * 0.52, 1.3)
          }
          if (eden) {
            if (moving) {
              game.p.x = 7 + index * 0.31
              game.p.z = game.field.river(game.p.x) + 0.85
            }
            game.p.yaw = -0.69 + pan + (moving ? 0.42 * Math.sin(index * 0.18) : 0)
            if (!freeze) game.time += 0.2
            view.draw(freeze ? 0 : 0.2, null)
          } else {
            if (moving) {
              game.boat.z = 72 - index * 0.52
              game.boat.speed = 8.66
            }
            view.draw(
              game,
              reactive ? game.time : game.time + index * 0.06,
              false,
              { yaw: pan + (moving ? 0.38 * Math.sin(index * 0.18) : 0), pitch: 0.026 },
              false,
            )
          }
          if (reactive) {
            if (eden) lab.audio.listen?.(game, view.cam)
            else lab.sound?.listen(game, view.display.cam)
          }
          // Include completed GPU work instead of measuring command submission.
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
          frames.push({
            ms: performance.now() - start,
            ...(profileShadows ? costs : {}),
            triangles: renderer.info.render.triangles,
            calls: renderer.info.render.calls,
            textures: renderer.info.memory.textures,
            programs: renderer.info.programs.length,
            occluded: view.scene.userData.occluded ?? 0,
            mirror: (water.userData.captures ?? 0) - before,
          })
          if (!freeze) index++
        }
        if (gl.isContextLost()) throw Error('WebGL context lost')
        return { frames, image: capture ? renderer.domElement.toDataURL() : null }
      }
    },
    {
      eden,
      moving,
      weather,
      reactive: process.env.REACTIVE === '1',
      profileShadows: process.env.SHADOW_PROFILE === '1',
    },
  )
  await page.evaluate(
    ({ eden, scale }) => {
      const display = (eden ? lab.view : lab.sea).display
      display.adapt = () => scale
      measure(4)
    },
    { eden, scale },
  )
  if (hardware) {
    const info = await page.evaluate((eden) => {
      const gl = (eden ? lab.view : lab.sea).display.gl.getContext()
      const debug = gl.getExtension('WEBGL_debug_renderer_info')
      return {
        device: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : null,
        width: gl.drawingBufferWidth,
        height: gl.drawingBufferHeight,
      }
    }, eden)
    console.log(info)
    assert(
      info.device && !/swiftshader|llvmpipe|software|basic render|warp/i.test(info.device),
      'GPU física não confirmada',
    )
  }
  return page
}

function deadline(ms) {
  const max = ms.at(-1)
  const late = ms.filter((t) => t > 1000 / 30).length
  console.log({ worstMs: max, minimumFps: 1000 / max, late, samples: ms.length })
  if (process.env.REQUIRE_30 === '1' && late) process.exitCode = 1
}

import { writeFileSync } from 'node:fs'
try {
  for (const eden of process.env.GAME === 'sea'
    ? [false]
    : process.env.GAME === 'eden'
      ? [true]
      : [true, false]) {
    if (process.env.PAIR) {
      // Alternate order every pair of frames to balance mirror refreshes
      // and fluctuations in software rendering throughput.
      const pages = [
        await start(
          process.env.PAIR,
          eden,
          1,
          process.env.CONTROL,
          process.env.SHADOW_CONTROL === 'blit',
        ),
        await start('dist', eden, scale, process.env.TRIAL, process.env.SHADOW_TRIAL === 'blit'),
      ]
      if (process.env.CHECK_POST === '1') {
        assert(!hardware, 'CHECK_POST uses the 480 × 270 fixture')
        const profiles = await Promise.all(
          pages.map((page) =>
            page.evaluate((eden) => {
              const display = (eden ? lab.view : lab.sea).display
              const canvas = display.gl.domElement
              return [display.postprocessing, canvas.width, canvas.height]
            }, eden),
          ),
        )
        assert.deepEqual(profiles, [
          [true, 480, 270],
          [false, 480, 270],
        ])
      }
      if (process.env.STABILITY === '1') {
        for (const page of pages) {
          console.log(
            eden ? 'eden' : 'sea',
            await page.evaluate((eden) => {
              const gl = (eden ? lab.view : lab.sea).display.gl.getContext()
              const width = gl.drawingBufferWidth,
                height = gl.drawingBufferHeight
              const bytes = new Uint8Array(4 * width * height)
              let last,
                delta = 0,
                edge = 0,
                mean = 0
              measure(8, false, 0, true)
              for (let frame = 0; frame < 8; frame++) {
                measure(1, false, 0, true)
                gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, bytes)
                const luma = new Float32Array(width * height)
                for (let i = 0; i < luma.length; i++) {
                  const y = (luma[i] =
                    bytes[i * 4] * 0.2126 + bytes[i * 4 + 1] * 0.7152 + bytes[i * 4 + 2] * 0.0722)
                  mean += y
                  if (last) delta += Math.abs(y - last[i])
                  if (i % width > 1) edge += Math.abs(y - 2 * luma[i - 1] + luma[i - 2])
                }
                last = luma
              }
              return {
                mean: mean / (8 * width * height),
                delta: delta / (7 * width * height),
                edge: edge / (8 * (width - 2) * height),
              }
            }, eden),
          )
          await page.close()
        }
        continue
      }
      const data = [[], []]
      const length = Number(process.env.FRAMES || 48)
      assert(Number.isInteger(length) && length >= 48)
      for (let i = 0; i < length; i++) {
        for (const n of i & 2 ? [1, 0] : [0, 1]) {
          const capture = [7, 23, 47].includes(i)
          const {
            frames: [f],
            image,
          } = await pages[n].evaluate((c) => measure(1, c), capture)
          data[n].push(f)
          if (capture)
            writeFileSync(
              process.argv[2] + (eden ? 'eden' : 'sea') + '-' + n + '-' + i + '.png',
              Buffer.from(image.split(',')[1], 'base64'),
            )
        }
      }
      for (const page of pages) await page.close()
      for (const frames of data) {
        const ms = frames.map((f) => f.ms).sort((a, b) => a - b)
        if (frames === data[1]) deadline(ms)
        console.log(
          eden ? 'eden' : 'sea',
          ms[Math.ceil(length * 0.5) - 1],
          ms[Math.ceil(length * 0.95) - 1],
          ms[length - 1],
          'FPS',
          (1000 * length) / ms.reduce((sum, value) => sum + value, 0),
          frames.reduce((n, f) => n + f.occluded, 0),
          frames.filter((f) => f.mirror).length,
        )
      }
      writeFileSync(process.argv[2] + (eden ? 'eden' : 'sea') + '.json', JSON.stringify(data))
      continue
    }
    const page = await start(process.argv[3] || 'dist', eden, scale)
    const frames = []
    for (let i = 0; i < 48; i++) {
      const {
        frames: [frame],
        image,
      } = await page.evaluate((c) => measure(1, c), [7, 23, 47].includes(i))
      frames.push(frame)
      if (image)
        writeFileSync(
          process.argv[2] + (eden ? 'eden' : 'sea') + i + '.png',
          Buffer.from(image.split(',')[1], 'base64'),
        )
    }
    if (process.env.TRACE)
      writeFileSync(process.argv[2] + (eden ? 'eden' : 'sea') + '.json', JSON.stringify(frames))
    const sorted = frames.map((f) => f.ms).sort((a, b) => a - b)
    deadline(sorted)
    const avg = (key) => Math.round(frames.reduce((sum, f) => sum + f[key], 0) / frames.length)
    console.log(
      eden ? 'eden' : 'sea',
      sorted[23],
      sorted[45],
      sorted[47],
      avg('triangles'),
      avg('occluded'),
      avg('calls'),
      frames.filter((f) => f.mirror).length,
      frames.at(-1).programs - frames[0].programs,
      await page.evaluate(
        (e) => ({
          ...(e ? lab.view : lab.sea).display.gl.info.memory,
          heap: performance.memory?.usedJSHeapSize,
        }),
        eden,
      ),
    )
    if (!eden && process.env.TRACE) {
      // Run separately after the last image. No draw or simulation in these CPU samples.
      console.log(
        'CPU matrix updates (us) and iceberg attribute bytes',
        await page.evaluate(() => {
          const scene = lab.sea.scene,
            hidden = []
          let icebergBytes = 0
          scene.traverse((o) => {
            if (
              o.material?.isMeshPhongMaterial &&
              o.material.flatShading &&
              o.material.vertexColors &&
              o.material.shininess === 45
            ) {
              for (const attr of Object.values(o.geometry.attributes))
                icebergBytes += attr.array.byteLength
              icebergBytes += o.instanceMatrix?.array.byteLength ?? 0
            }
            if (o.name === 'Humano' && !o.visible) hidden.push(o)
          })
          function median(roots) {
            const values = []
            for (let k = 0; k < 13; k++) {
              const start = performance.now()
              for (let i = 0; i < 200; i++) for (const root of roots) root.updateMatrixWorld(true)
              if (k >= 2) values.push((performance.now() - start) * 5)
            }
            return values.sort((a, b) => a - b)[5]
          }
          return {
            icebergBytes,
            hidden: hidden.length,
            hiddenOnly: median(hidden),
            wholeScene: median([scene]),
          }
        }),
      )
    }
    await page.close()
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
