import assert from 'node:assert/strict'

// Inspect the actual half-float output in the test builds only.
export async function checkPost(page, name) {
  const enabled = () => page.evaluate((key) => lab[key].display.postprocessing, name)
  assert.equal(await enabled(), false)
  await page.keyboard.press('b')
  assert.equal(await enabled(), true)
  await page.waitForFunction((key) => lab[key].display.post?.samples >= 2, name)
  const { exposure, weight, error } = await page.evaluate((key) => {
    const { gl, post } = lab[key].display
    const ctx = gl.getContext(),
      output = gl.getRenderTarget()
    const data = new Float32Array(4)
    try {
      gl.setRenderTarget(post.meters[1 - post.index])
      ctx.readPixels(0, 0, 1, 1, ctx.RGBA, ctx.FLOAT, data)
      return { exposure: data[0], weight: post.u.historyWeight.value, error: ctx.getError() }
    } finally {
      gl.setRenderTarget(output)
    }
  }, name)
  assert.equal(error, 0)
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
  console.log('HDR, exposição e reconstrução temporal em 75% OK')
}
