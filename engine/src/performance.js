import { monitor, GPU_STAGES } from './diagnostics.js'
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
// Diagnostic stages are mutually exclusive with the whole-frame query.
export {GPU_STAGES}
export function profiler(gl, recorder=monitor, {passes=false}={}) {
  const frame=timings(),cpu=timings(),gpu=timings()
  const timer=gl.getExtension('EXT_disjoint_timer_query_webgl2')
  const rotating=passes===true&&recorder.detailed===true
  let pending=null,active=null,start,last,measuring=false,slot=0,stage=null,owner=null,attempted=false
  function discard(reason='discarded') {
    if(!pending)return
    try{gl.deleteQuery(pending.query)}catch{}
    if(reason&&pending.stage!=='frame')recorder.gpuPassInvalid?.(pending.owner,pending.stage,reason)
    pending=null;if(reason)recorder.gpuEvent?.(reason)
  }
  function fail(){recorder.gpuCapability?.('unavailable');recorder.gpuEvent?.('failed')}
  const lost=()=>gl.isContextLost()
  function open(name){
    attempted=true
    try{
      if(gl.getQuery(timer.TIME_ELAPSED_EXT,gl.CURRENT_QUERY)){recorder.gpuEvent?.('busy');return false}
      const query=gl.createQuery()
      if(!query)return false
      try{gl.beginQuery(timer.TIME_ELAPSED_EXT,query);active={query,stage:name,owner};recorder.gpuEvent?.('submitted');return true}
      catch(error){gl.deleteQuery(query);throw error}
    }catch{fail();return false}
  }
  function close(){
    if(!active)return
    const sample=active;active=null
    try{
      if(lost()){gl.deleteQuery(sample.query);recorder.gpuEvent?.('contextLost');recorder.gpuCapability?.('context-lost');if(sample.stage!=='frame')recorder.gpuPassInvalid?.(sample.owner,sample.stage,'contextLost')}
      else{gl.endQuery(timer.TIME_ELAPSED_EXT);pending=sample}
    }catch{try{gl.deleteQuery(sample.query)}catch{};if(sample.stage!=='frame')recorder.gpuPassInvalid?.(sample.owner,sample.stage,'failed');fail()}
  }
  return {
    begin(){
      stage=owner=null;attempted=false
      measuring=recorder.enabled!==false
      if(!measuring){discard();last=undefined;return}
      start=performance.now();frame.add(start-last);last=start
      if(!timer){recorder.gpuCapability?.('unsupported');return}
      if(lost()){discard('contextLost');recorder.gpuCapability?.('context-lost');return}
      recorder.gpuCapability?.('available')
      try{
        if(gl.getParameter(timer.GPU_DISJOINT_EXT)) {if(pending)discard('disjoint');else recorder.gpuEvent?.('disjoint');return}
        if(pending&&gl.getQueryParameter(pending.query,gl.QUERY_RESULT_AVAILABLE)){
          const ms=gl.getQueryParameter(pending.query,gl.QUERY_RESULT)/1e6,{owner,stage}=pending
          if(gl.getParameter(timer.GPU_DISJOINT_EXT)){discard('disjoint');return}
          if(Number.isFinite(ms)&&ms>=0){if(stage==='frame'){gpu.add(ms);recorder.gpuSample?.(owner,ms)}else recorder.gpuPassSample?.(owner,stage,ms)}
          else{recorder.gpuEvent?.('failed');if(stage!=='frame')recorder.gpuPassInvalid?.(owner,stage,'failed')}
          discard(null)
        }
        if(pending){recorder.gpuEvent?.('pending');return}
        if(gl.getQuery(timer.TIME_ELAPSED_EXT,gl.CURRENT_QUERY)){recorder.gpuEvent?.('busy');return}
        owner=recorder.active
        // In a diagnostic session only sample an attributable presentation.
        if(rotating&&!owner)return
        stage=rotating&&slot%2===1?GPU_STAGES[(slot>>1)%GPU_STAGES.length]:'frame'
        slot=(slot+1)%(2*GPU_STAGES.length)
        if(stage==='frame')open(stage)
        else recorder.gpuPassPlan?.(owner,stage)
      }catch{if(pending?.stage!=='frame'&&pending)recorder.gpuPassInvalid?.(pending.owner,pending.stage,'failed');discard(null);fail()}
    },
    get stages(){return rotating&&stage&&stage!=='frame'?this:null},
    pass(name,draw,didDraw){
      if(stage!==name||attempted)return draw()
      const opened=open(name)
      if(opened)recorder.gpuPassSubmitted?.(owner,name)
      else recorder.gpuPassInvalid?.(owner,name,'failed')
      let result,completed=false
      try{result=draw();completed=true;return result}finally{if(opened){close();if(!completed){discard('failed')}else if(didDraw&&!didDraw(result)){discard(null);recorder.gpuPassSkipped?.(owner,name)}}}
    },
    end(){
      if(!measuring)return
      close()
      if(stage&&stage!=='frame'&&!attempted)recorder.gpuPassSkipped?.(owner,stage)
      stage=owner=null;cpu.add(performance.now()-start);measuring=false
    },
    snapshot:()=>({frame:frame.snapshot(),submit:cpu.snapshot(),gpu:gpu.snapshot()}),
    dispose(){
      if(active){try{if(!lost())gl.endQuery(timer.TIME_ELAPSED_EXT);gl.deleteQuery(active.query)}catch{};active=null}
      discard();last=undefined;measuring=false;stage=owner=null
    },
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
