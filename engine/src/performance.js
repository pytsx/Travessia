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
  let pending, active, start, last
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
        gpu.add(gl.getQueryParameter(pending, gl.QUERY_RESULT) / 1e6)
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
        pending = active
        active = null
      }
      cpu.add(performance.now() - start)
    },
    snapshot: () => ({ frame: frame.snapshot(), submit: cpu.snapshot(), gpu: gpu.snapshot() }),
    dispose: discard,
  }
}
