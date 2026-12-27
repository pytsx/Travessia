import { stage } from './stage.js'
import { candidate } from './lanes.js'
import { compileSet } from './preview.js'
import { dustSet } from './dust.js'
import { family } from '../../games/divina-comedia/experiments/vfx/palette.js'
import { adapter } from '../../games/divina-comedia/experiments/vfx/presentation.js'
const catalog = {
  fire: ['Brasa', 'Selva escura · Meteoro · grau I · carga, voo e impacto', (c) => family('fire', c)],
  ice: ['Geada', 'Selva escura · Nevasca · grau I · condensação e onda', (c) => family('ice', c)],
  bolt: ['Raio', 'Selva escura · Tempestade · grau I · arco dirigido', (c) => family('bolt', c)],
  ward: ['Véu', 'Selva escura · Espelho · grau I · início da proteção', (c) => family('ward', c)],
  dust: ['Poeira', 'Contato com o solo · cena de materiais', dustSet],
}

const el = (k) => document.getElementById(k),
  status = (s) => (el('status').textContent = s)
const labels = ['Original', 'Substituição', 'Autoria']
const parts = {
  charge: 'Preparação',
  flight: 'Voo',
  burst: 'Emissão',
  impact: 'Impacto',
  wave: 'Onda',
  link: 'Conexão',
  shield: 'Escudo',
  dust: 'Poeira',
}
const cap = location.search.includes('capture')
const isolated = new URLSearchParams(location.search).get('variant') === 'C'
const options = (sel, list) => sel.replaceChildren(...list.map(([k, v]) => new Option(v, k)))
const canvases = labels.map((label, i) => {
  const fig = document.createElement('figure')
  fig.innerHTML =
    '<figcaption><b>' +
    String.fromCharCode(65 + i) +
    '</b>' +
    label +
    '</figcaption><canvas width="512" height="384"></canvas><p>—</p>'
  el('panes').append(fig)
  return fig.querySelector('canvas')
})
options(
  el('kind'),
  Object.entries(catalog).map(([k, v]) => [k, v[0]]),
)
async function boot() {
  const lab = await stage(document.createElement('canvas'), 512, 384, !isolated)
  const b = lab.add((ctx) => candidate(ctx, adapter)),
    c = lab.add((ctx) => candidate(ctx, adapter))
  let data,
    playing = false,
    solo = isolated ? 2 : -1,
    scale = 1,
    base = 1,
    scheduled = 0
  if (isolated) {
    el('lanes').hidden = true
    el('panes').classList.add('solo')
    canvases[0].parentElement.hidden = canvases[1].parentElement.hidden = true
  }
  const kind = () => el('kind').value,
    part = () => el('part').value
  const recipe = () => data.recipes[part()]
  const leaves = (nodes) => nodes.flatMap((n) => (n.children ? leaves(n.children) : [n]))
  const layer = () => leaves(recipe().components)[Number(el('layer').value)]
  const setup = () => {
    const tier = Number(el('quality').value)
    b.configure(catalog[kind()][2](false), tier)
    c.configure(data, tier)
    lab.setup({ kind: kind(), third: el('view').value === 'third', mode: el('mode').value })
  }
  const show = (tick = Number(el('seek').value)) => {
    tick = Math.max(1, Math.min(120, tick))
    el('seek').value = tick
    lab.seek(tick)
    for (const [i, canvas] of canvases.entries()) {
      if (solo >= 0 && solo !== i) continue
      const result = lab.draw(i)
      canvas.getContext('2d').drawImage(lab.canvas, 0, 0)
      canvas.nextElementSibling.textContent = result.segments + ' segmentos · ' + result.calls + ' chamadas'
    }
    const r = c.stats()
    el('stats').textContent =
      r.effects +
      ' efeitos · ' +
      r.particles +
      ' partículas · ' +
      r.instances +
      ' malhas · ' +
      r.batches +
      ' lotes · ' +
      r.dropped +
      ' descartes · ' +
      r.lost +
      ' vínculos ausentes · ' +
      r.clamped +
      ' ajustes de limite'
    el('time').textContent = (tick / 60).toFixed(2).replace('.', ',') + ' s   /   ' + tick + ' de 120'
    el('charge').value = Math.min(tick, 50)
    el('chargeVal').textContent =
      kind() === 'dust' ? '—' : tick >= 51 ? 'Liberada' : Math.round((tick * 100) / 51) + '%'
    status(
      'Por cena · ' +
        r.budget.particles +
        ' partículas / ' +
        r.budget.segments +
        ' segmentos / ' +
        r.budget.instances +
        ' malhas',
    )
  }
  function defer(rebuild = false) {
    cancelAnimationFrame(scheduled)
    scheduled = requestAnimationFrame(() => {
      try {
        if (rebuild) setup()
        show()
      } catch (e) {
        status(e.message)
      }
    })
  }
  function stop() {
    playing = false
    el('play').textContent = '▶ Reproduzir'
    cancelAnimationFrame(scheduled)
  }
  function raw() {
    el('json').value = JSON.stringify(data, null, 2)
  }
  function property() {
    const plan = compileSet(data)[part()],
      node = plan.components[Number(el('layer').value)]
    base = node.size
    scale = 1
    options(
      el('socket'),
      [
        ...new Set([
          '',
          'focus',
          'r',
          'l',
          'launch',
          'tail',
          'projected',
          ...plan.external,
          ...plan.anchors.map((v) => v.id),
        ]),
      ].map((k) => [k, k || 'Origem']),
    )
    el('socket').value = node.socket ?? ''
    el('color').value = '#' + node.color.getHexString()
    for (const [id, v] of Object.entries({
      scale,
      opacity: node.opacity,
      curve: node.sizeCurve[Math.floor(node.sizeCurve.length / 2)],
    })) {
      el(id).value = v
      el(id + 'Val').value = v.toFixed(2)
    }
    raw()
  }
  function layers() {
    options(
      el('layer'),
      leaves(recipe().components).map((n, i) => [String(i), n.id + ' · ' + (n.type ?? n.use)]),
    )
    property()
  }
  function edit() {
    options(
      el('part'),
      Object.keys(data.recipes).map((k) => [k, parts[k] ?? k]),
    )
    layers()
  }
  function choose() {
    stop()
    const [title, subtitle, factory] = catalog[kind()]
    el('title').textContent = title
    el('subtitle').textContent = subtitle
    el('seek').value = kind() === 'dust' ? 24 : 43
    el('charge').disabled = el('view').disabled = kind() === 'dust'
    el('ticks').textContent =
      kind() === 'dust' ? 'Contato · suspensão · depósito' : 'Preparação · liberação no passo 51 · dissipação'
    data = factory(true)
    edit()
    setup()
    if (!cap) show()
  }
  el('kind').onchange = choose
  el('part').onchange = layers
  el('layer').onchange = property
  el('restore').onclick = choose
  for (const k of ['view', 'mode', 'quality'])
    el(k).onchange = () => {
      stop()
      defer(true)
    }
  for (const k of ['scale', 'color', 'curve', 'socket', 'opacity'])
    el(k).oninput = () => {
      stop()
      const node = layer(),
        target = node.use ? (node.override ??= {}) : node,
        n = Number(el(k).value)
      if (k === 'socket') {
        if (el(k).value) target.socket = el(k).value
        else delete target.socket
      }
      if (k === 'scale') target.size = Math.min(100, Math.max(0.0001, base * n))
      if (k === 'opacity') target.opacity = n
      if (k === 'curve') {
        const a = compileSet(data)[part()].components[Number(el('layer').value)].sizeCurve
        target.sizeCurve = [a[0], n, a.at(-1)]
      }
      if (k === 'color') {
        target.color = el(k).value
        if (target.gradient) target.gradient[0] = target.color
      }
      if (el(k + 'Val')) el(k + 'Val').value = n.toFixed(2)
      raw()
      defer(true)
    }
  el('play').onclick = () => {
    if (playing) return stop()
    playing = true
    el('play').textContent = 'Ⅱ Pausar'
    let at = Number(el('seek').value)
    if (at === 120) at = 0
    let start = performance.now()
    function frame(now) {
      if (!playing) return
      const delta = Math.min(4, Math.floor((now - start) * 0.06))
      if (delta > 0) {
        at += delta
        show(at)
        start = now
      }
      if (at >= 120) return stop()
      scheduled = requestAnimationFrame(frame)
    }
    scheduled = requestAnimationFrame(frame)
  }
  el('seek').oninput = () => {
    stop()
    defer()
  }
  el('charge').oninput = () => {
    el('seek').value = el('charge').value
    stop()
    defer()
  }
  for (const [k, d] of [
    ['prev', -1],
    ['next', 1],
    ['reset', -120],
  ])
    el(k).onclick = () => {
      stop()
      show(Number(el('seek').value) + d)
    }
  el('lanes').onclick = (e) => {
    if (!e.target.dataset.id) return
    solo = Number(e.target.dataset.id)
    for (const child of el('lanes').children) child.classList.toggle('on', child === e.target)
    el('panes').classList.toggle('solo', solo !== -1)
    canvases.forEach((v, i) => (v.parentElement.hidden = solo >= 0 && solo !== i))
    show()
  }
  el('save').onclick = () => {
    const link = document.createElement('a')
    link.download = kind() + '-vfx.json'
    link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 3000)
  }
  function apply(text) {
    stop()
    try {
      if (text.length > 256000) throw Error('Limite de 256 kB')
      const next = JSON.parse(text)
      compileSet(next)
      if (
        Object.keys(next.recipes).sort().join() !==
        Object.keys(catalog[kind()][2](false).recipes).sort().join()
      )
        throw Error('Escolha a família correspondente antes de abrir.')
      data = next
      edit()
      setup()
      show()
    } catch (e) {
      status(e.message)
    }
  }
  el('apply').onclick = () => apply(el('json').value)
  el('file').onchange = async (e) => {
    const file = e.target.files[0]
    if (file) apply(await file.text())
    e.target.value = ''
  }
  choose()
  if (cap)
    window.lab = {
      ...lab,
      select(id, third = false, mode = 'forest') {
        el('kind').value = id
        el('view').value = third ? 'third' : 'first'
        el('mode').value = mode
        choose()
      },
      dump: () => JSON.stringify(data),
    }
  return true
}
window.ready = boot().catch((e) => {
  status(e.message)
  throw e
})
