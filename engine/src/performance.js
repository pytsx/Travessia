import { monitor } from './diagnostics.js'
// Keep raw presentation intervals (including hitches) separate from CPU
// submission and optional asynchronous WebGL time. Never block on a query.
export function timings(capacity = 600) {
  const values = new Float64Array(capacity)
  let count = 0
  return {
    add(ms) {
      if (Number.isFinite(ms) && ms >= 0) values[count++ % capacity] = ms
    },
    snapshot() {
      const a = values.slice(0, Math.min(count, capacity)).sort()
      const at = (p) => a[Math.ceil(p * a.length) - 1] ?? null
      return {
        samples: a.length,
        median: at(0.5),
        p95: at(0.95),
        p99: at(0.99),
        max: at(1),
        over50: a.filter((x) => x > 50).length,
      }
    },
  }
}
export function profiler(gl) {
  const frame = timings(),
    cpu = timings(),
    gpu = timings()
  const timer = gl.getExtension('EXT_disjoint_timer_query_webgl2')
  let pending, active, start, last, owner
  function discard() {
    if (pending) gl.deleteQuery(pending)
    pending = null
  }
  return {
    begin() {
      start = performance.now()
      frame.add(start - last)
      last = start
      if (!timer || gl.isContextLost()) return
      if (gl.getParameter(timer.GPU_DISJOINT_EXT)) discard()
      if (pending && gl.getQueryParameter(pending, gl.QUERY_RESULT_AVAILABLE)) {
        const ms = gl.getQueryParameter(pending, gl.QUERY_RESULT) / 1e6
        gpu.add(ms)
        if (owner) owner.gpuMs = ms
        discard()
      }
      if (!pending && !gl.getQuery(timer.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)) {
        active = gl.createQuery()
        if (active) gl.beginQuery(timer.TIME_ELAPSED_EXT, active)
      }
    },
    end() {
      if (active) {
        gl.endQuery(timer.TIME_ELAPSED_EXT)
        owner = monitor.active
        pending = active
        active = null
      }
      cpu.add(performance.now() - start)
    },
    snapshot: () => ({ frame: frame.snapshot(), submit: cpu.snapshot(), gpu: gpu.snapshot() }),
    dispose: discard,
  }
}

// The display clock is independent of the fixed simulation and its catch-up cap.
// Preserve every missed deadline for the whole run, even after the ring wraps.
export function frameBudget() {
  let previous, samples, total, worst, late, streak, longest
  function reset() {
    previous = undefined
    samples = total = worst = late = streak = longest = 0
  }
  reset()
  return {
    reset,
    suspend() {
      previous = undefined
      streak = 0
    },
    tick(now) {
      const dt = now - previous
      previous = now
      if (!(dt > 0)) return
      samples++
      total += dt
      worst = Math.max(worst, dt)
      if (dt > 1000 / 30) {
        late++
        longest = Math.max(longest, ++streak)
      } else streak = 0
    },
    snapshot: () => ({
      samples,
      late,
      longest,
      worstMs: worst || null,
      averageFps: samples ? (1000 * samples) / total : null,
      minimumFps: worst ? 1000 / worst : null,
    }),
  }
}

// Opt-in HUD. No readback, GPU query or per-frame DOM changes.
export function framePanel(canvas) {
  const budget = frameBudget()
  const panel = document.createElement('div')
  panel.dataset.travessiaFps = ''
  panel.style.cssText =
    'position:fixed;top:8px;left:50%;transform:translateX(-50%);z-index:2147483647;pointer-events:none;white-space:pre;text-align:center;font:12px/1.45 monospace;background:#050910db;color:#fff;padding:5px 10px;border-radius:5px'
  panel.hidden = true
  document.body.append(panel)
  let next = 0
  function reset(event) {
    if (event.code !== 'F8' || event.repeat) return
    budget.reset()
    monitor.reset()
    panel.hidden = true
    next = 0
  }
  addEventListener('keydown', reset)
  document.addEventListener('visibilitychange', budget.suspend)
  return {
    snapshot: budget.snapshot,
    sample(now, playing) {
      if (!playing || document.hidden) {
        budget.suspend()
        return
      }
      budget.tick(now)
      if (now < next) return
      const data = budget.snapshot()
      if (!data.samples) return
      next = now + 500
      panel.hidden = false
      panel.textContent = `${data.averageFps.toFixed(1)} FPS méd. · ${data.minimumFps.toFixed(1)} mín. · pior ${data.worstMs.toFixed(1)} ms\n${data.late}/${data.samples} acima de 33,33 ms · ${canvas.width}×${canvas.height} · F8 zerar · F9 exportar`
      const worst = monitor.worst
      if (worst?.largest)
        panel.textContent +=
          '\nMaior parcela no pico · ' +
          worst.largest +
          ' · ' +
          (worst.systemsMs[worst.largest] ?? worst.unattributedMs).toFixed(1) +
          ' ms'
    },
    dispose() {
      removeEventListener('keydown', reset)
      document.removeEventListener('visibilitychange', budget.suspend)
      panel.remove()
    },
  }
}
