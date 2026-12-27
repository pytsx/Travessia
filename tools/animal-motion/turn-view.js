import { createQuadruped as A } from 'approved-205'
import { createQuadruped as B } from 'previous-turn'
import { createQuadruped as C } from '../../engine/src/creatures/quadruped.js'
import { prepareCharacters } from '@travessia/engine/character-controller'
import { fixedStep } from '../../engine/src/core.js'
import { stage } from './stage.js'
import { turnTrial } from './turns.js'

const el = (id) => document.getElementById(id)
const number = (x) => x.toFixed(2).replace('.', ',')
const feet = ['AE', 'AD', 'PE', 'PD']
async function start() {
  await prepareCharacters()
  const canvas = el('screen'),
    display = stage(canvas, 3)
  let session,
    paused = false,
    previous,
    raf,
    elapsed = 0
  const play = (flag) => {
    paused = !flag
    el('play').textContent = paused ? 'Reproduzir' : 'Pausar'
  }
  function draw() {
    const { states, frame, world, input, duration } = session
    const rows = states.map((s, i) => {
      const down = s.legs.map((l) => +l.planted)
      el('row' + i).textContent =
        number(s.cycles) + ' ciclos   ·   ' + down.reduce((a, b) => a + b) + ' apoios'
      el('paws' + i).textContent = feet.map((name, k) => name + (down[k] ? ' ●' : ' ○')).join('   ')
      return { cycles: s.cycles, down, speed: s.speed, error: Math.max(...s.legs.map((l) => l.error)) }
    })
    el('info').textContent =
      input.label +
      '   /   ' +
      world.ticks +
      ' de ' +
      duration +
      '   ·   Orientação ' +
      Math.round((frame.yaw * 180) / Math.PI) +
      '°   ·   ' +
      number(states[2].speed) +
      ' m/s'
    const calls = display.draw(el('marks').checked)
    return { tick: world.ticks, duration, label: input.label, yaw: frame.yaw, rows, calls }
  }
  function options() {
    return {
      animal: el('animal').value,
      mode: el('mode').value,
      sign: Number(el('side').value),
      angle: el('angle').value === 'curve' ? 'curve' : Number(el('angle').value),
      terrain: el('terrain').value,
    }
  }
  function reset(config = options()) {
    session?.world.dispose()
    session = turnTrial({ ...config, factories: [A, B, C] })
    display.bind(session, config.animal)
    elapsed = 0
    previous = undefined
    play(true)
    return draw()
  }
  function tick() {
    if (session.world.ticks === session.duration) return reset()
    session.world.step(fixedStep)
    if (session.world.ticks === session.duration) play(false)
    return draw()
  }
  el('play').onclick = () => {
    if (session.world.ticks === session.duration) reset()
    else play(paused)
  }
  el('reset').onclick = () => reset()
  el('step').onclick = () => {
    tick()
    play(false)
  }
  el('marks').onchange = draw
  for (const select of document.querySelectorAll('select')) select.onchange = () => reset()
  function loop(now) {
    if (!paused) {
      elapsed += Math.min(0.12, (now - (previous ?? now)) / 1000)
      while (elapsed + 1e-12 >= fixedStep && !paused) {
        session.world.step(fixedStep)
        elapsed -= fixedStep
        if (session.world.ticks === session.duration) play(false)
      }
      draw()
    }
    previous = now
    raf = requestAnimationFrame(loop)
  }
  reset()
  if (__TEST__)
    window.turnFrame = (config) => {
      const result = config ? reset(config) : tick()
      return { ...result, gl: display.gl.getContext().getError(), jpg: canvas.toDataURL('image/jpeg', 0.95) }
    }
  else raf = requestAnimationFrame(loop)
  addEventListener(
    'pagehide',
    () => {
      cancelAnimationFrame(raf)
      display.dispose()
      session.world.dispose()
    },
    { once: true },
  )
}
start().catch((e) => {
  el('info').textContent = 'Verifique se o navegador oferece WebGL 2.'
  console.error(e)
})
