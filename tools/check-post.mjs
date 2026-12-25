import assert from 'node:assert/strict'

// WebGL errors persist until read. Fail at the first checkpoint with the
// scene seed, rather than attributing a previous draw error to HDR readback.
export function watchWebGL(page) {
  page.on('console', (message) => {
    if (message.type() === 'warning' && /WebGL|GL_INVALID|GL_OUT_OF_MEMORY/i.test(message.text()))
      console.warn(message.text().slice(0, 360))
  })
}

export async function checkGL(page, key, phase) {
  const info = await page.evaluate((key) => {
    const { display } = lab[key]
    const gl = display.gl.getContext()
    return {
      error: gl.getError(),
      lost: gl.isContextLost(),
      seed: lab.game?.seed,
      chapter: lab.game?.i,
      scale: display.scale,
      size: [gl.drawingBufferWidth, gl.drawingBufferHeight],
    }
  }, key)
  const details = key + ' · ' + phase + ' ' + JSON.stringify(info)
  console.log(details)
  assert.equal(info.lost, false, details)
  assert.equal(info.error, 0, details)
}

// Inspect the actual half-float output in the test builds only.
export async function checkPost(page, name) {
  const enabled = () => page.evaluate((key) => lab[key].display.postprocessing, name)
  assert.equal(await enabled(), false)
  await checkGL(page, name, 'antes do HDR')
  await page.keyboard.press('b')
  assert.equal(await enabled(), true)
  await page.waitForFunction((key) => lab[key].display.post?.samples >= 2, name)
  const { exposure, weight, before, binding, error } = await page.evaluate((key) => {
    const { gl, post } = lab[key].display
    const ctx = gl.getContext(),
      output = gl.getRenderTarget()
    const data = new Float32Array(4)
    const before = ctx.getError()
    try {
      gl.setRenderTarget(post.meters[1 - post.index])
      const binding = ctx.getError()
      ctx.readPixels(0, 0, 1, 1, ctx.RGBA, ctx.FLOAT, data)
      return { before, binding, exposure: data[0], weight: post.u.historyWeight.value, error: ctx.getError() }
    } finally {
      gl.setRenderTarget(output)
    }
  }, name)
  assert.equal(before, 0, 'WebGL durante renderização HDR')
  assert.equal(binding, 0, 'WebGL na seleção do medidor')
  assert.equal(error, 0, 'WebGL durante leitura da exposição')
  assert(exposure >= 0.85 && exposure <= 1.48)
  assert(weight > 0 && weight < 1)
  const resized = await page.evaluate(async (key) => {
    const d = lab[key].display
    const adapt = d.adapt
    const next = () => new Promise((r) => requestAnimationFrame(r))
    try {
      d.adapt = () => 0.75
      for (let i = 0; i < 12; i++) {
        await next()
        const p = d.post
        if (d.scale !== 0.75 || p.samples < 2) continue
        const out = p.history[1 - p.index]
        return (
          p.world.width === Math.round(out.width * 0.75) &&
          p.world.height === Math.round(out.height * 0.75) &&
          out.width === d.gl.domElement.width &&
          out.height === d.gl.domElement.height &&
          p.u.historyWeight.value > 0 &&
          d.gl.getContext().getError() === 0
        )
      }
      return false
    } finally {
      d.adapt = adapt
    }
  }, name)
  assert.ok(resized)
  await page.keyboard.press('b')
  assert.equal(await enabled(), false)
  assert.ok(await page.evaluate((key) => !lab[key].display.post, name))
  await checkGL(page, name, 'após desligar o HDR')
  console.log('HDR, exposição e reconstrução temporal em 75% OK')
}
