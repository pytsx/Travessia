import { actors } from '@travessia/engine/humans'
import { prepareCharacters } from '@travessia/engine/character-controller'
import { comparison, soundBank } from './stage.js'
import { examples } from './pilots.js'
const $ = (id) => document.getElementById(id)
function message(value, error = false) {
  $('message').textContent = value
  $('message').className = error ? 'error' : ''
}
const stateLabels = {
  running: 'em curso',
  finished: 'concluída',
  paused: 'pausada',
  recovering: 'retorno',
  cancelled: 'cancelada',
}
async function open() {
  const [data] = await Promise.all([actors(), prepareCharacters()])
  const context = new AudioContext()
  const bank = soundBank(context)
  const ui = comparison($('scene'), data, bank.audio)
  let first = false,
    key = 'hold',
    plans,
    playing = false,
    elapsed = 0,
    previous = 0,
    limit = 1,
    started = false,
    done = false,
    live = false
  const progress = []
  function tracks() {
    $('tracks').replaceChildren()
    const plan = plans[1]
    progress.length = 0
    for (const t of [...plan.tracks, ...plan.markers]) {
      const row = document.createElement('div'),
        rail = document.createElement('div'),
        strip = document.createElement('i'),
        cursor = document.createElement('b')
      row.className = 'lane'
      rail.className = 'rail'
      strip.className = 'strip'
      cursor.className = 'playhead'
      row.textContent = t.use + (t.after ? ' ← ' + t.after : '') + ' · ' + (t.start ?? t.tick)
      strip.style.left = (100 * (t.start ?? t.tick)) / plan.duration + '%'
      strip.style.width = t.ticks ? (100 * t.ticks) / plan.duration + '%' : '4px'
      if (!t.ticks) strip.style.background = '#d16c2c'
      row.title = JSON.stringify(t)
      rail.append(strip, cursor)
      row.append(rail)
      $('tracks').append(row)
      progress.push(cursor)
    }
  }
  function draw() {
    const states = ui.draw(first)
    for (const [i, s] of states.entries()) {
      const panel = $(i ? 'right' : 'left')
      panel.replaceChildren()
      const name = document.createElement('strong'),
        meter = document.createElement('div'),
        event = document.createElement('div')
      name.textContent =
        plans[i].recipe.id + '  ·  ' + s.phase + '  /  ' + (stateLabels[s.state] || s.state)
      meter.className = 'readout'
      meter.textContent =
        Math.round(s.charge * 100) +
        '% · ' +
        s.calls +
        ' draws · ' +
        s.particles +
        ' partículas · ' +
        s.leases +
        ' ator · ' +
        s.effects +
        ' VFX'
      const markers = s.events.filter((e) => ['preview', 'accepted', 'denied'].includes(e.type))
      event.className = 'liveLog'
      event.textContent =
        [
          ...markers.map(
            (e) =>
              e.marker +
              ' @' +
              e.tick +
              ' ' +
              { preview: 'visual', accepted: 'aceito', denied: 'negado' }[e.type],
          ),
          ...s.physical,
          s.reason,
        ]
          .filter(Boolean)
          .join(' · ') || '—'
      panel.append(name, meter, event)
    }
    $('events').textContent = JSON.stringify(
      { mode: live ? 'live' : 'preview', audio: bank.audio.stats(), A: states[0], B: states[1] },
      null,
      2,
    )
    $('time').textContent = elapsed + ' / ' + limit + ' ticks'
    $('seek').value = elapsed
    for (const cursor of progress)
      cursor.style.left = Math.min(99.8, (100 * elapsed) / plans[1].duration) + '%'
    $('play').textContent = playing
      ? 'Em execução'
      : done
        ? 'Repetir'
        : !started && $('mode').value === 'live'
          ? 'Executar'
          : 'Reproduzir'
    $('play').disabled = playing
    $('pause').disabled = !playing
    $('seek').disabled = live
  }
  function start(authorized = false) {
    playing = false
    done = false
    elapsed = 0
    previous = 0
    started = authorized
    live = authorized
    ui.clock.pause()
    ui.clock.pause(false)
    limit = Math.max(...ui.pair.map((s, i) => s.start(plans[i], key, $('condition').value, live)))
    $('seek').max = limit
    message(
      live
        ? 'Dois mundos isolados. A física recebe apenas pedidos aceitos.'
        : 'Prévia sem autoridade. Arraste o tempo ou altere a receita de B.',
    )
    draw()
  }
  function load(id) {
    key = id
    const a = examples[id],
      b = structuredClone(a)
    b.id = id + '-b'
    for (const t of b.tracks) if ('intensity' in t.params) t.params.intensity = 0.66
    plans = [ui.pair[0].validate(a), ui.pair[1].validate(b)]
    $('json').value = JSON.stringify(b, null, 2)
    for (const button of document.querySelectorAll('[data-key]'))
      button.classList.toggle('active', button.dataset.key === key)
    tracks()
    start()
  }
  function apply(text) {
    try {
      const candidate = ui.pair[1].validate(JSON.parse(text))
      plans[1] = candidate
      $('json').value = JSON.stringify(candidate.recipe, null, 2)
      tracks()
      start()
      message('Receita validada. A prévia voltou ao início.')
    } catch (e) {
      message(e.message, true)
    }
  }
  function advance(dt) {
    elapsed += ui.clock.step(Math.min(dt, (limit - elapsed) / 60))
    if (elapsed >= limit) {
      playing = false
      done = true
    }
    draw()
  }
  function frame(now) {
    if (playing) {
      const delta = previous ? (now - previous) / 1000 : 0
      previous = now
      advance(delta)
    }
    requestAnimationFrame(frame)
  }
  function ready() {
    if (done || (!live && $('mode').value === 'live')) start($('mode').value === 'live')
    for (const s of ui.pair) s.run.resume()
    previous = 0
    started = true
  }
  $('play').onclick = () => {
    context.resume()
    ready()
    playing = true
    draw()
  }
  $('step').onclick = () => {
    context.resume()
    playing = false
    ready()
    advance(Math.min(3, limit - elapsed) / 60)
  }
  $('pause').onclick = () => {
    playing = false
    for (const s of ui.pair) s.run.pause()
    draw()
  }
  function cancel(reason) {
    for (const s of ui.pair) s.run.cancel(reason)
    if (!playing) {
      for (const s of ui.pair) s.run.dispose()
      done = true
    }
    draw()
  }
  $('stop').onclick = () => cancel('input')
  window.addEventListener('blur', () => {
    if (playing) {
      playing = false
      cancel('focus')
    }
  })
  $('seek').oninput = () => {
    if (live) return
    const target = +$('seek').value
    start()
    playing = false
    for (; elapsed < target; elapsed++) ui.clock.step(1 / 60)
    draw()
  }
  for (const button of document.querySelectorAll('[data-key]'))
    button.onclick = () => load(button.dataset.key)
  $('reset').onclick = () => start()
  $('mode').onchange = () => {
    $('mode').className = $('mode').value
    start()
  }
  $('condition').onchange = () => start()
  for (const name of ['first', 'third'])
    $(name).onclick = () => {
      first = name === 'first'
      $('first').classList.toggle('active', first)
      $('third').classList.toggle('active', !first)
      draw()
    }
  $('copy').onclick = () => {
    plans[0] = ui.pair[0].validate(plans[1].recipe)
    start()
  }
  $('apply').onclick = () => apply($('json').value)
  $('open').onclick = () => $('file').click()
  $('file').onchange = async () => {
    const file = $('file').files[0]
    if (file && file.size <= 256000) apply(await file.text())
    else message('Arquivo excede 256 KB', true)
    $('file').value = ''
  }
  $('save').onclick = () => {
    const d = plans[1].recipe
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }))
    link.download = d.id + '.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 2000)
  }
  window.addEventListener('resize', draw)
  window.addEventListener(
    'pagehide',
    () => {
      playing = false
      ui.dispose()
      bank.dispose()
      context.close()
    },
    { once: true },
  )
  load(key)
  $('seek').value = 36
  $('seek').oninput()
  requestAnimationFrame(frame)
}
open().catch((e) => {
  message(e.message, true)
  console.error(e)
})
