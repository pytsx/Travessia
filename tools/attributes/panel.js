import { fixedStep } from '@travessia/engine'
import { prepareCharacters } from '@travessia/engine/character-controller'
import { compileAttributes, previewAttributes } from '@travessia/engine/attributes'
import original from '../../engine/examples/attributes/station.json'
import { command, station } from './station.js'

const $ = (key) => document.getElementById(key)
const write = (key, value) => ($(key).textContent = value)
const fmt = (n) => n.toLocaleString('pt-BR', { maximumFractionDigits: 3 })
const labels = {
  apply: 'Efeito aplicado',
  pulse: 'Recuperação',
  expired: 'Expirou',
  renew: 'Renovado',
  reserve: 'Reserva criada',
  release: 'Reserva liberada',
  settle: 'Reserva consumida',
  recover: 'Recuperado',
  cancel: 'Cancelado',
  set: 'Atualizado',
  immune: 'Imune',
  paused: 'Simulação pausada',
  insufficient: 'Saldo insuficiente',
  unique: 'Efeito já ativo',
  cap: 'Limite de acúmulo',
  invalid: 'Pedido inválido',
  missing: 'Sem reserva ou efeito',
  timeout: 'Reserva expirou',
  condition: 'Condição ausente',
  quota: 'Limite da sessão',
}
let sim,
  plan,
  playing = false,
  sequence = 0,
  last,
  activeKey
function preview() {
  const ticks = Number($('scrub').value)
  const result = previewAttributes(plan.recipe, {
    entities: [{ id: 'unit' }],
    requests: [command('preview', 'apply', { effect: $('effect').value })],
    ticks,
  })
  const a = result.entities[0].attributes
  write('time', 'Tick ' + ticks)
  write(
    'preview',
    fmt(a.speed.effective) +
      ' m/s　·　' +
      fmt(a.energy.current) +
      ' u　·　' +
      result.entities[0].active.length +
      ' ativo(s)',
  )
}
function render() {
  const s = sim.service,
    row = s.inspect('unit'),
    { energy, speed, resistance, immune } = row.attributes
  write('phase', playing ? 'Em execução' : s.paused ? 'Em pausa' : 'Pronto')
  write('tick', 'Tick ' + s.tick)
  write('energy', fmt(energy.current))
  write('available', fmt(energy.available) + ' livres · ' + fmt(energy.reserved) + ' em reserva')
  write('speed', fmt(speed.effective))
  write('base', 'Base ' + fmt(speed.base) + ' m/s')
  write('distance', fmt(-sim.actor.z || 0))
  write('ratio', fmt(resistance.current * 100) + '%')
  $('resist').value = resistance.current * 100
  $('immune').checked = immune.current
  $('reserve').disabled = !!row.holds.length
  $('release').disabled = $('settle').disabled = !row.holds.length
  write('play', playing ? 'Pausar' : s.paused ? 'Retomar' : 'Executar')
  $('step').disabled = playing
  write('count', row.active.length + ' / 16')
  const key = JSON.stringify(row.active)
  if (activeKey !== key) {
    activeKey = key
    const list = $('active')
    list.replaceChildren()
    if (!row.active.length) list.textContent = 'Nenhum efeito ativo.'
    for (const x of row.active) {
      const item = document.createElement('div'),
        button = document.createElement('button')
      item.className = 'row'
      item.textContent = x.effect + ' · até o tick ' + x.end
      button.textContent = 'Cancelar'
      button.onclick = () => send('cancel', { instance: x.instance })
      item.append(button)
      list.append(item)
    }
  }
  const events = s.events()
  write(
    'events',
    events
      .slice(-5)
      .reverse()
      .map(
        (e) =>
          String(e.tick).padStart(4, '0') +
          '  ' +
          (labels[e.reason] ?? e.reason) +
          ' · ' +
          e.attributes[0],
      )
      .join('\n') || 'Aguardando a primeira operação.',
  )
  if ($('inspect').open) write('snapshot', JSON.stringify({ row, events }, null, 2))
}
function send(kind, payload) {
  const r = sim.service.request(command('lab' + ++sequence, kind, payload))
  write(
    'result',
    (r.status === 'denied' ? 'Recusado · ' : '') + (labels[r.reason] ?? r.reason) + ' · tick ' + r.tick,
  )
  render()
}
function validate(recipe) {
  const next = compileAttributes(recipe)
  for (const [key, type] of Object.entries({
    energy: 'resource',
    speed: 'number',
    immune: 'flag',
    resistance: 'number',
  })) {
    if (next.attributes[key]?.type !== type)
      throw Error('A estação exige o atributo ' + key + ' do tipo ' + type)
  }
  if (!['slow', 'load', 'charge'].every((k) => Object.hasOwn(next.effects, k)))
    throw Error('Mantenha os efeitos slow, load e charge nesta estação.')
  return next
}
function reset(recipe) {
  const next = validate(recipe)
  const trial = station(next.recipe)
  sim?.world.dispose()
  sim = trial
  plan = next
  playing = false
  sequence = 0
  activeKey = null
  $('editor').value = JSON.stringify(plan.recipe, null, 2)
  $('effect').replaceChildren(...plan.recipe.effects.map((e) => new Option(e.id, e.id)))
  $('scrub').max = Math.max(
    360,
    ...plan.recipe.effects.map((e) => Math.min(36000, e.delay + e.duration)),
  )
  $('scrub').value = 0
  write('warning', '')
  write('result', 'Escolha uma operação e avance a simulação.')
  render()
  preview()
}
function frame(now) {
  if (playing) {
    sim.world.step(last === undefined ? fixedStep : (now - last) / 1000)
    last = now
    render()
  }
  requestAnimationFrame(frame)
}
function guarded(fn) {
  return async () => {
    try {
      write('warning', '')
      await fn()
    } catch (error) {
      write('warning', error.message)
    }
  }
}
async function main() {
  await prepareCharacters()
  reset(original)
  $('play').onclick = () => {
    playing = !playing
    last = undefined
    sim.pause(!playing)
    render()
  }
  $('step').onclick = () => {
    const paused = sim.service.paused
    sim.pause(false)
    sim.world.step(fixedStep)
    sim.pause(paused)
    render()
  }
  $('reset').onclick = () => reset(plan.recipe)
  $('inspect').ontoggle = render
  for (const kind of ['reserve', 'recover'])
    $(kind).onclick = () =>
      send(kind, {
        attribute: 'energy',
        amount: $('amount').valueAsNumber,
        ...(kind === 'reserve' ? { duration: 300 } : {}),
      })
  for (const kind of ['settle', 'release'])
    $(kind).onclick = () => send(kind, { reservation: sim.service.inspect('unit').holds[0]?.operation })
  for (const effect of ['slow', 'load', 'charge']) $(effect).onclick = () => send('apply', { effect })
  $('resist').onchange = () =>
    send('set', { attribute: 'resistance', value: Number($('resist').value) / 100 })
  $('immune').onchange = () => send('set', { attribute: 'immune', value: $('immune').checked })
  $('effect').onchange = $('scrub').oninput = preview
  $('original').onclick = () => reset(original)
  const edited = () => {
    if ($('editor').value.length > 128000) throw Error('Receita muito grande.')
    return validate(JSON.parse($('editor').value)).recipe
  }
  $('apply').onclick = guarded(() => reset(edited()))
  $('save').onclick = guarded(() => {
    const blob = new Blob([JSON.stringify(edited(), null, 2)], { type: 'application/json' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = 'estacao-v1.json'
    link.click()
    requestAnimationFrame(() => URL.revokeObjectURL(link.href))
  })
  $('open').onclick = () => $('file').click()
  $('file').onchange = guarded(async () => {
    const file = $('file').files[0]
    $('file').value = ''
    if (!file) return
    if (file.size > 128000) throw Error('Arquivo muito grande.')
    reset(JSON.parse(await file.text()))
  })
  addEventListener('pagehide', () => sim.world.dispose(), { once: true })
  requestAnimationFrame(frame)
}
guarded(main)()
