import assert from 'node:assert/strict'

// Exercise the applications' mouse handlers, active controllers and actual
// perspective cameras. No frames are simulated while we inspect each sample.
export async function checkLookTurn(page, name) {
  const results = await page.evaluate((key) => {
    const walking = key === 'view',
      view = lab[key],
      g = lab.game
    const canvas = view.display.gl.domElement,
      cam = view.display.cam
    const p = walking ? g.p : lab.camera
    const initial = { yaw: p.yaw, pitch: p.pitch }
    const third = () => (walking ? lab.settings.third : lab.third)
    const toggle = () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV' }))
    const move = (dx, dy = 0) =>
      canvas.dispatchEvent(
        new MouseEvent('mousemove', {
          movementX: dx,
          movementY: dy,
          clientX: 320,
          clientY: 180,
          bubbles: true,
        }),
      )
    const delta = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
    const vec = cam.position.clone()
    const heading = () => {
      if (walking) view.camera(1 / 60, null)
      else view.camera(g, g.time, false, p, third())
      cam.getWorldDirection(vec)
      return Math.atan2(vec.x, -vec.z)
    }
    const reports = []
    for (let j = 0; j < 2; j++) {
      for (const direction of [1, -1]) {
        let prev = heading(),
          minStep = Infinity,
          maxStep = 0
        const start = p.yaw,
          startPitch = p.pitch
        for (let k = 0; k < 110; k++) {
          if (k === 90) move(-direction * 960, 540)
          move(direction * (k === 109 ? 7 : 25))
          const next = heading(),
            step = direction * delta(prev, next)
          minStep = Math.min(minStep, step)
          maxStep = Math.max(maxStep, step)
          prev = next
        }
        reports.push({
          outside: third(),
          minStep,
          maxStep,
          turned: direction * (p.yaw - start),
          tilted: p.pitch - startPitch,
        })
      }
      move(56, -7)
      const yaw = p.yaw,
        pitch = p.pitch
      toggle()
      if (p.yaw !== yaw || p.pitch !== pitch)
        throw Error('Trocar a câmera alterou a orientação do jogador')
      move(-56, 7)
    }
    Object.assign(p, initial)
    heading()
    return reports
  }, name)
  assert.notEqual(results[0].outside, results[2].outside)
  for (const r of results) {
    assert.ok(Math.abs(r.turned - 2 * Math.PI) < 0.001, JSON.stringify(r))
    assert.equal(r.tilted, 0)
    assert.ok(r.minStep > 0 && r.maxStep < 0.12, JSON.stringify(r))
  }
  console.log('Giro completo nos dois sentidos, duas câmeras e rejeição de salto OK')
}
