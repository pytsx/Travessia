// The model and worker live in inert JSON scripts in the offline document.
// Studio reads the same scripts from its already embedded game.
export function embeddedVoice(html) {
  const start = html.indexOf('<script id="neural"')
  const worker = html.indexOf('<script id="piper"', start)
  const end = html.indexOf('</script>', worker)
  if (start < 0 || worker < start || end < worker) throw Error('Voz neural ausente')
  return html.slice(start,end+9)
}

export function neuralVoice(context, {html, fixture, stats = {}} = {}) {
  const script = id => {
    if (!html) return document.querySelector('#'+id).textContent
    const tag = '<script id="'+id+'" type="application/json">'
    const start = html.indexOf(tag)
    if (start < 0) throw Error('Pacote de voz incompleto')
    return html.slice(start+tag.length,html.indexOf('</script>',start))
  }
  const cache = new Map()
  let pending, url, worker, serial = 0
  Object.assign(stats,{worker:'initializing',requested:0,received:0,stale:0,failed:0,hits:0})
  function release() {
    if (url) URL.revokeObjectURL(url)
    url = null
  }
  function cancel() {
    if (!pending) return
    worker.postMessage({cancel:pending.id})
    pending.resolve(null)
    pending = null
  }
  function fail(stage,message) {
    release()
    stats.worker = stage
    stats.failed++
    pending?.reject(Error(String(message).slice(0,350)))
    pending = null
    worker?.terminate()
    console.error('Síntese · '+stage,String(message).slice(0,350))
  }
  try {
    url = URL.createObjectURL(new Blob([fixture || JSON.parse(script('piper'))],{type:'text/javascript'}))
    worker = new Worker(url)
    worker.onerror = e => fail('worker-error',e.message)
    worker.onmessageerror = () => fail('message-error','Resposta inválida')
    worker.onmessage = ({data}) => {
      release()
      if (data.type === 'ready') { stats.worker='ready'; return }
      if (data.type === 'init-error') return fail(data.type,data.error)
      if (!Number.isInteger(data.id)) return
      stats.received++
      if (data.id !== pending?.id) { stats.stale++; return }
      const {key,resolve,reject} = pending
      pending = null
      stats.lastResponse = data.id
      try {
        if (data.error) throw Error(data.error)
        if (!(data.pcm instanceof Float32Array) || !data.pcm.length) throw Error('PCM inválido')
        const buffer = context.createBuffer(1,data.pcm.length,22050)
        buffer.copyToChannel(data.pcm,0)
        const result = {buffer,markers:data.markers ?? []}
        if (cache.size >= 16) cache.delete(cache.keys().next().value)
        cache.set(key,result)
        resolve(result)
      } catch (error) { stats.failed++; reject(error) }
    }
    worker.postMessage({init:script('neural')})
  } catch (error) { fail('worker-error',error) }
  return {
    worker, cancel,
    get busy() { return !!pending },
    request(text,speaker,id = --serial) {
      cancel()
      const key = JSON.stringify([speaker,text])
      stats.lastRequest = id
      stats.requested++
      if (cache.has(key)) {
        stats.hits++
        stats.lastResponse = id
        return Promise.resolve(cache.get(key))
      }
      if (!['ready','initializing'].includes(stats.worker))
        return Promise.reject(Error('Sintetizador indisponível'))
      return new Promise((resolve,reject)=>{
        worker.postMessage({id,text,speaker})
        pending = {id,key,resolve,reject}
      })
    },
    dispose() { cancel(); release(); worker?.terminate(); cache.clear() },
  }
}
