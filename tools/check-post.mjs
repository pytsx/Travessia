import assert from 'node:assert/strict'

// Inspect the actual half-float output in the test builds only.
export async function checkPost(page, name) {
  const enabled = () => page.evaluate((key) => lab[key].display.postprocessing, name)
  assert.equal(await enabled(), true)
  await page.keyboard.press('b')
  assert.equal(await enabled(), false)
  await page.keyboard.press('b')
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
  console.log('Pós-processamento, exposição e histórico temporal OK')
}
