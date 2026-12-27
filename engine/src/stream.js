// A loader produces CPU descriptors. The renderer owns GPU batches independently.
export function worldStream({
  size,
  radius,
  seed = 0,
  budget = 4,
  lodFor = (distance,radius)=>Number(radius>0&&distance===radius),
  loadSector,
  unloadSector = () => {},
  sampleTerrain,
  state = new Map(),
  onError = console.error,
}) {
  if (
    !Number.isFinite(size) ||
    size <= 0 ||
    !Number.isInteger(radius) ||
    radius < 0 ||
    !Number.isInteger(budget) ||
    budget < 1 ||
    typeof loadSector !== 'function' || typeof lodFor !== 'function'
  )
    throw new TypeError('sector options')
  const active = new Map(),
    pending = new Map()
  let queue = [],
    cx,
    cz,
    requestKey,
    closed = false,
    revision = 0,
    running = 0
  function release(key) {
    const entry = active.get(key)
    if (entry) {
      active.delete(key)
      revision++
      unloadSector(key, entry.value)
    }
  }
  async function start(cell) {
    const { key, x, z, lod } = cell
    const controller = new AbortController()
    pending.set(key, { lod, controller })
    running++
    try {
      await Promise.resolve()
      if (controller.signal.aborted) return
      const value = await loadSector(key, {
        ...cell,
        signal: controller.signal,
        state: state.get(key),
        seed: (seed ^ Math.imul(x, 73856093) ^ Math.imul(z, 19349663)) >>> 0,
      })
      if (controller.signal.aborted) {
        unloadSector(key, value)
        return
      }
      release(key)
      active.set(key, { lod, value })
      revision++
    } catch (error) {
      if (!controller.signal.aborted) {
        queue.push(cell)
        onError(error, key)
      }
    } finally {
      running--
      if (pending.get(key)?.controller === controller) pending.delete(key)
    }
  }
  function update({ x, z }, explicitKeys=null) {
    if (closed) return
    const a = Math.floor(x / size),
      b = Math.floor(z / size)
    if (!Number.isFinite(a) || !Number.isFinite(b)) throw new TypeError('observer')
    let explicit=null
    if(explicitKeys!==null){
      if(!Array.isArray(explicitKeys)||explicitKeys.length>64||new Set(explicitKeys).size!==explicitKeys.length)throw RangeError('Invalid explicit sector keys')
      explicit=explicitKeys.map(key=>{if(typeof key!=='string'||!/^(-?\d+),(-?\d+)$/.test(key))throw RangeError('Invalid explicit sector key');const [x,z]=key.split(',').map(Number);if(!Number.isSafeInteger(x)||!Number.isSafeInteger(z)||key!==x+','+z)throw RangeError('Invalid explicit sector key');return {key,x,z}})
    }
    const signature=explicit?explicit.map(c=>c.key).sort().join(';'):null
    if (cx !== a || cz !== b || requestKey!==signature) {
      cx = a
      cz = b
      requestKey=signature
      const wanted = new Map()
      queue = []
      const cells=explicit??Array.from({length:(radius*2+1)**2},(_,index)=>{
        const x=a+Math.floor(index/(radius*2+1))-radius,z=b+index%(radius*2+1)-radius;return {key:x+','+z,x,z}
      })
      for(const cell of cells){
          const {key,x,z}=cell,d=Math.max(Math.abs(x-a),Math.abs(z-b)),lod=lodFor(d,radius)
          if(!Number.isSafeInteger(lod)||lod<0)throw RangeError('Invalid sector LOD')
          wanted.set(key, lod)
          if (active.get(key)?.lod !== lod && pending.get(key)?.lod !== lod)
            queue.push({ key, x, z, lod, d })
        }
      queue.sort((a, b) => a.d - b.d)
      for (const [key, p] of pending)
        if (wanted.get(key) !== p.lod) {
          p.controller.abort()
          pending.delete(key)
        }
      for (const key of active.keys()) if (!wanted.has(key)) release(key)
    }
    const slots = Math.min(queue.length, budget - running)
    for (let i = 0; i < slots; i++) start(queue.shift())
  }
  return {
    update,
    sampleTerrain,
    state,
    get revision() {
      return revision
    },
    get count() {
      return active.size
    },
    get backlog() {
      return queue.length + running
    },
    *values() {
      for (const entry of active.values()) yield entry.value
    },
    dispose() {
      closed = true
      queue = []
      for (const p of pending.values()) p.controller.abort()
      pending.clear()
      for (const key of active.keys()) release(key)
    },
  }
}
