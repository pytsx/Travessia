// One recorder per mounted game. Match each rAF interval to the work
// submitted by the PREVIOUS callback, including the final callback before pause.
export function recorder(clock = () => performance.now(), limit = 8192) {
  const durations = new Float64Array(limit)
  let game, origin, current, pending, last, slow, frames, elapsed, peak, totals, discarded
  function reset(id = game) {
    game = id
    origin = clock()
    current = pending = last = peak = null
    slow = []
    frames = elapsed = discarded = 0
    totals = {}
  }
  reset()
  function close(now) {
    if (!pending) return
    const row = pending
    pending = null
    const dt = now - row.raf
    if (!(dt > 0)) return
    row.ms = dt
    elapsed += dt
    durations[frames % limit] = dt
    row.frame = ++frames
    row.unattributedMs = Math.max(0, dt - row.callbackMs)
    for (const k in row.systemsMs) totals[k] = (totals[k] || 0) + row.systemsMs[k]
    if (!peak || dt > peak.ms) peak = row
    last = row
    if (dt > 1000 / 30) {
      let largest = row.unattributedMs
      row.largest = 'sem atribuição'
      for (const [k, v] of Object.entries(row.systemsMs))
        if (v > largest) {
          largest = v
          row.largest = k
        }
      slow[discarded % limit] = row
      discarded++
    }
  }
  let stamp
  function mark(name) {
    if (!current) return
    const t = clock(),
      parts = current.systemsMs
    parts[name] = (parts[name] || 0) + t - stamp
    stamp = t
  }
  function report() {
    const sample = durations.slice(0, Math.min(limit, frames)).sort()
    const dropped = Math.max(0, discarded - limit)
    const start = dropped % limit
    return {
      version: 2,
      game,
      startedAtMs: origin,
      budgetMs: 1000 / 30,
      frames,
      elapsedMs: elapsed,
      heapBytes: globalThis.performance?.memory?.usedJSHeapSize ?? null,
      p95FrameMs: sample.length ? sample[Math.ceil(sample.length * 0.95) - 1] : null,
      meanFps: elapsed ? (1000 * frames) / elapsed : null,
      missed: discarded,
      dropped,
      totalsMs: totals,
      worst: peak,
      last,
      unfinished: pending,
      notes:
        'Tempos de CPU incluem espera durante as chamadas. GPU assíncrona em paralelo, nula quando indisponível. Maior parcela não prova causalidade. Intervalo sem atribuição pode incluir espera, navegador e GPU.',
      stalls: slow.slice(start).concat(slow.slice(0, start)),
    }
  }
  return {
    reset,
    report,
    get worst() {
      return peak
    },
    get stats() {
      return { frames, elapsed, missed: discarded, last, heapBytes: globalThis.performance?.memory?.usedJSHeapSize ?? null }
    },
    mark,
    begin(now, playing, start) {
      close(now)
      if (!playing) return
      current = {
        raf: now,
        atMs: start - origin,
        started: start,
        systemsMs: {},
        events: {},
        gpuMs: null,
      }
      stamp = start
      mark('entrada')
    },
    event(key, value = true) {
      if (current) current.events[key] = value
    },
    get active() {
      return current
    },
    end() {
      if (!current) return
      mark('restante')
      current.callbackMs = stamp - current.started
      pending = current
      current = null
    },
    suspend() {
      pending = null
    },
    download() {
      const url = URL.createObjectURL(
        new Blob([JSON.stringify(report())], { type: 'application/json' }),
      )
      const a = document.createElement('a')
      a.href = url
      a.download = game + '-diagnostico-' + Date.now() + '.json'
      a.click()
      setTimeout(() => URL.revokeObjectURL(url), 30000)
    },
  }
}
export const monitor = recorder()
