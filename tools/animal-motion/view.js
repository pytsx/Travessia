import { createQuadruped as approved } from 'approved-205'
import { prepareCharacters } from '@travessia/engine/character-controller'
import { fixedStep } from '../../engine/src/core.js'
import { trial } from './trial.js'
import { stage } from './stage.js'

const el = (id) => document.getElementById(id)
const modes = {
  stand: 'Em pé',
  alert: 'Alerta',
  walk: 'Passo',
  slow: 'Passo lento',
  trot: 'Trote',
  run: 'Corrida',
  turn: 'Giro',
  lateral: 'Lateral',
  reverse: 'Recuo',
  jump: 'Salto',
  land: 'Pouso',
  rest: 'Descanso',
}
const transitions = {
  accelerate: 'Acelerando',
  brake: 'Freando',
  landing: 'Aterrissagem',
  flight: 'Em voo',
  steady: 'Estável',
}
const fmt = (n) => n.toFixed(2).replace('.', ',')
const names = ['AE', 'AD', 'PE', 'PD']
async function open() {
  await prepareCharacters()
  const canvas = el('screen'),
    display = stage(canvas)
  let s,
    paused = false,
    cancelled = false,
    last,
    raf
  const snapshot = () =>
    s.states.map((v) => ({
      gait: v.gait,
      feet: v.legs.map((l) => +l.planted),
      speed: v.speed,
      phase: v.cycles,
      error: Math.max(...v.legs.map((l) => l.error)),
      transition: v.transition,
    }))
  function draw() {
    const calls = display.draw(el('feet').checked)
    const rows = snapshot()
    for (const [j, v] of rows.entries()) {
      el('pose' + j).textContent = modes[v.gait] + ' · ' + v.feet.filter(Boolean).length + ' apoios'
      el('phase' + j).textContent = fmt(v.phase) + ' ciclos  ·  IK ' + fmt(v.error * 1000) + ' mm'
      v.feet.forEach((down, k) => {
        const a = el('paw' + j + k)
        a.classList.toggle('on', !!down)
        a.textContent = names[k] + ' ' + (down ? '●' : '○')
      })
    }
    el('cue').textContent = s.input.label
    el('meters').textContent = fmt(rows[1].speed) + ' m/s'
    el('demand').textContent = fmt(s.input.requested) + ' m/s'
    el('status').textContent = s.states[1].outsideEnvelope
      ? 'Fora do perfil'
      : transitions[rows[1].transition]
    el('time').textContent = 'Quadro ' + s.world.ticks + '   ·   ' + calls + ' desenhos'
    return { rows, calls, tick: s.world.ticks, label: s.input.label, requested: s.input.requested }
  }
  function pause(value) {
    paused = value
    el('play').textContent = value ? 'Reproduzir' : 'Pausar'
  }
  function cancel(value) {
    cancelled = value
    s.cancel(value)
    el('cancel').textContent = value ? 'Retomar' : 'Cancelar'
  }
  function reset() {
    s?.world.dispose()
    const animal = el('rig').value
    s = trial({ animal, terrain: el('ground').value, baseline: approved })
    display.bind(s, animal)
    el('name').textContent = animal === 'fox' ? 'Raposa' : 'Cão de montanha'
    el('motion').value = 'course'
    el('look').value = 0
    cancel(false)
    pause(false)
    draw()
  }
  function manual(jump = false) {
    const name = el('motion').value
    if (name === 'course' && !jump) {
      s.manual(null)
      cancel(false)
      return
    }
    if (name === 'course') el('motion').value = 'hold'
    const yaw = s.frame.yaw
    const speed = Number(el('speed').value)
    const x = s.actor.x,
      z = s.actor.z
    const aim = {
      label: el('motion').selectedOptions[0].textContent,
      posture: el('posture').value,
      jump,
      shift: Number(el('weight').value),
    }
    const angles = { forward: 0, reverse: Math.PI, left: Math.PI / 2, right: -Math.PI / 2 }
    if (Object.hasOwn(angles, name)) {
      const a = yaw + angles[name],
        dx = Math.sin(a),
        dz = Math.cos(a)
      const bound = (pos, d, b) => (Math.abs(d) < 1e-6 ? Infinity : Math.max(0, (Math.sign(d) * b - pos) / d))
      const length = Math.min(bound(x, dx, 0.51), bound(z, dz, 0.94))
      aim.x = x + dx * length
      aim.z = z + dz * length
      aim.speed = Math.min(speed, name === 'forward' ? 2.4 : name === 'reverse' ? 0.73 : 0.37)
    } else if (name === 'cw' || name === 'ccw') aim.turn = (name === 'cw' ? 1 : -1) * Math.min(speed * 2, 1.6)
    s.manual(aim)
    cancel(false)
  }
  el('rig').onchange = el('ground').onchange = el('reset').onclick = reset
  el('play').onclick = () => pause(!paused)
  el('step').onclick = () => {
    pause(true)
    s.world.step(fixedStep)
    draw()
  }
  el('cancel').onclick = () => {
    cancel(!cancelled)
    pause(false)
  }
  el('feet').onchange = draw
  el('look').oninput = () => {
    s.input.gaze = Number(el('look').value)
  }
  el('motion').onchange = () => manual()
  for (const key of ['posture', 'weight', 'speed'])
    el(key).oninput = () => {
      if (el('motion').value === 'course') el('motion').value = key === 'speed' ? 'forward' : 'hold'
      el('request').textContent = fmt(Number(el('speed').value))
      manual()
    }
  el('jump').onclick = () => {
    manual(true)
    pause(false)
  }
  function loop(now) {
    if (!paused) {
      s.world.step(Math.min(0.12, (now - (last ?? now)) / 1000) * Number(el('rate').value))
      draw()
    }
    last = now
    raf = requestAnimationFrame(loop)
  }
  reset()
  if (__TEST__)
    window.animalFrame = (ticks, pixels = true) => {
      for (let i = 0; i < ticks; i++) s.world.step(fixedStep)
      const report = draw()
      return {
        ...report,
        gl: display.gl.getContext().getError(),
        jpg: pixels ? canvas.toDataURL('image/jpeg', 0.94) : null,
      }
    }
  else raf = requestAnimationFrame(loop)
  addEventListener(
    'pagehide',
    () => {
      cancelAnimationFrame(raf)
      display.dispose()
      s.world.dispose()
    },
    { once: true },
  )
}
open().catch((e) => {
  el('cue').textContent = 'Verifique o suporte a WebGL 2'
  console.error(e)
})
