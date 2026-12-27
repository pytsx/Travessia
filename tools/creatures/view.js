import { prepareCharacters } from '@travessia/engine/character-controller'
import { fixedStep } from '../../engine/src/core.js'
import { createSession } from './session.js'
import { stage } from './stage.js'
import drills from './drills.json' with { type: 'json' }

const el = (id) => document.getElementById(id)
const labels = {
  walk: 'Passo',
  trot: 'Trote',
  run: 'Corrida',
  stand: 'Em pé',
  rest: 'Descanso',
  alert: 'Atenção',
  turn: 'Giro',
}
const trials = { walk: 1, back: 2, trot: 3, turn: 4, run: 6, rest: 10 }

async function start() {
  await prepareCharacters()
  const canvas = document.querySelector('canvas'),
    view = stage(canvas)
  let session,
    paused = false,
    canceled = false,
    last,
    frame
  function pause(v) {
    paused = v
    el('play').textContent = v ? 'Reproduzir' : 'Pausar'
  }
  function draw() {
    const s = session.state
    const { calls, triangles } = view.draw(s, el('feet').checked)
    const count = s.legs.filter((l) => l.planted).length
    el('mode').textContent =
      Math.abs(s.balance) > 0.05
        ? 'Recuperação de equilíbrio'
        : s.gait === 'walk' && Math.cos(session.actor.travel - session.pilot.rig.root.rotation.y) < 0
          ? 'Marcha à ré'
          : labels[s.gait]
    el('meters').textContent = [
      s.speed.toFixed(2) + ' m/s',
      s.distance.toFixed(2) + ' m',
      count + ' de 4 apoios',
    ].join('   ·   ')
    el('stats').textContent =
      calls +
      ' chamadas de desenho · ' +
      triangles.toLocaleString('pt-BR') +
      ' triângulos · 60 Hz de simulação'
  }
  function reset() {
    session?.world.dispose()
    const grade = Number(el('grade').value),
      name = el('trial').value
    let start = -0.91,
      sequence
    if (name !== 'all') {
      const cue = { ...drills.sequence[trials[name]] }
      if (name === 'back') start = 0.91
      if (name === 'run') cue.goal = 0.91
      if (name === 'turn' || name === 'rest') start = 0
      sequence = [cue, { ticks: 1e9, posture: cue.posture }]
    }
    session = createSession({ grade, start, sequence })
    view.bind(session, grade)
    session.options.gaze = Number(el('look').value)
    el('cancel').textContent = 'Cancelar movimento'
    canceled = false
    pause(false)
    draw()
  }
  el('play').onclick = () => pause(!paused)
  el('reset').onclick = el('grade').onchange = el('trial').onchange = reset
  el('feet').onchange = draw
  el('look').oninput = () => {
    session.options.gaze = Number(el('look').value)
  }
  el('step').onclick = () => {
    pause(true)
    session.world.step(fixedStep)
    draw()
  }
  el('cancel').onclick = () => {
    canceled = !canceled
    if (canceled) session.cancel()
    else session.resume()
    el('cancel').textContent = canceled ? 'Retomar movimento' : 'Cancelar movimento'
    pause(false)
  }
  el('balance').onclick = () => {
    session.recover()
    pause(false)
  }
  function advance(now) {
    if (!paused) {
      session.world.step(Math.min(0.12, (now - (last ?? now)) / 1000) * Number(el('rate').value))
      draw()
    }
    last = now
    frame = requestAnimationFrame(advance)
  }
  reset()
  if (__TEST__) {
    window.capture = (ticks) => {
      for (let i = 0; i < ticks; i++) session.world.step(fixedStep)
      draw()
      return {
        image: canvas.toDataURL('image/jpeg', 0.95),
        tick: session.world.ticks,
        error: view.gl.getContext().getError(),
        calls: view.gl.info.render.calls,
      }
    }
  } else frame = requestAnimationFrame(advance)
  addEventListener(
    'pagehide',
    () => {
      cancelAnimationFrame(frame)
      view.dispose()
      session.world.dispose()
    },
    { once: true },
  )
}
start().catch((e) => {
  el('mode').textContent = 'Não foi possível abrir o laboratório. Verifique WebGL 2.'
  console.error(e)
})
