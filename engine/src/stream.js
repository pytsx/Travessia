// A loader produces CPU descriptors. The renderer owns GPU batches independently.
export function worldStream({
  size,
  radius,
  seed = 0,
  budget = 4,
  dimensions = 2,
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
    ![2,3].includes(dimensions) ||
    (dimensions===3&&(radius>2||budget>16)) ||
    typeof loadSector !== 'function' || typeof lodFor !== 'function'
  )
    throw new TypeError('sector options')
  const spatial=dimensions===3,
    active = new Map(),
    pending = new Map()
  let queue = [],
    cx,
    cy,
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
  // The desired signature is already admitted before retirement. A failed
  // release callback must not strand its independent peers behind that same
  // signature (or leave them resident after the stream closes).
  function releaseMatching(accept) {
    const errors = []
    for (const key of active.keys()) if (accept(key)) {
      try { release(key) } catch (error) { errors.push(error) }
    }
    if (errors.length === 1) throw errors[0]
    if (errors.length) throw new AggregateError(errors, 'Sector release failed')
  }
  async function start(cell) {
    const { key, x, z, lod } = cell
    const controller = new AbortController()
    pending.set(key, { lod, controller })
    running++
    // Once a replacement reached old-owner retirement, its cleanup fault
    // remains reportable even if that callback synchronously closes or
    // changes the desired stream. It must never enqueue a stale owner.
    let replacementFailure = false
    try {
      await Promise.resolve()
      if (controller.signal.aborted) return
      const value = await loadSector(key, {
        ...cell,
        signal: controller.signal,
        state: state.get(key),
        seed: (seed ^ Math.imul(x, 73856093) ^ Math.imul(z, 19349663) ^ (spatial?Math.imul(cell.y,83492791):0)) >>> 0,
      })
      if (controller.signal.aborted) {
        unloadSector(key, value)
        return
      }
      try { release(key) }
      catch (error) {
        replacementFailure = true
        // The new lease was prepared but has not been admitted. Retire it
        // once, even when retiring the previous owner failed after mutation.
        try { unloadSector(key, value) }
        catch (cleanup) { throw new AggregateError([error, cleanup], 'Sector replacement cleanup failed') }
        throw error
      }
      // A release port may synchronously dispose or update this stream.
      // Recheck ownership before publishing the already prepared candidate.
      if (closed || controller.signal.aborted) {
        replacementFailure = true
        unloadSector(key, value)
        return
      }
      active.set(key, { lod, value })
      revision++
    } catch (error) {
      if (!controller.signal.aborted) {
        queue.push(cell)
        onError(error, key)
      } else if (replacementFailure) onError(error, key)
    } finally {
      running--
      if (pending.get(key)?.controller === controller) pending.delete(key)
    }
  }
  function update(observer, explicitKeys=null) {
    const {x,z}=observer
    if (closed) return
    const a = Math.floor(x / size),
      b = Math.floor(z / size)
    const c=spatial?Math.floor(observer.y/size):undefined
    if (!Number.isFinite(a) || !Number.isFinite(b) || spatial&&![a,b,c].every(n=>Number.isSafeInteger(n)&&Number.isSafeInteger(n-radius)&&Number.isSafeInteger(n+radius))) throw new TypeError('observer')
    let explicit=null
    if(explicitKeys!==null){
      if(!Array.isArray(explicitKeys)||explicitKeys.length>64||new Set(explicitKeys).size!==explicitKeys.length)throw RangeError('Invalid explicit sector keys')
      explicit=explicitKeys.map(key=>{
        if(typeof key!=='string'||!(spatial?/^(-?\d+),(-?\d+),(-?\d+)$/:/^(-?\d+),(-?\d+)$/).test(key))throw RangeError('Invalid explicit sector key')
        const coords=key.split(',').map(Number)
        if(!coords.every(Number.isSafeInteger)||key!==coords.join(','))throw RangeError('Invalid explicit sector key')
        return spatial?{key,x:coords[0],y:coords[1],z:coords[2]}:{key,x:coords[0],z:coords[1]}
      })
    }
    const signature=explicit?explicit.map(c=>c.key).sort().join(';'):null
    if (cx !== a || cz !== b || spatial&&cy!==c || requestKey!==signature) {
      const wanted = new Map(),nextQueue=[]
      const width=radius*2+1
      // Preserve legacy XZ enumeration and order. The spatial option adds a
      // bounded Y axis to the same desired/pending/active/retire scheduler.
      const cells=explicit??Array.from({length:width**dimensions},(_,index)=>{
        if(spatial){
          const x=a+Math.floor(index/(width*width))-radius,y=c+Math.floor(index/width)%width-radius,z=b+index%width-radius
          return {key:x+','+y+','+z,x,y,z}
        }
        const x=a+Math.floor(index/width)-radius,z=b+index%width-radius;return {key:x+','+z,x,z}
      })
      for(const cell of cells){
          const {key,x,z}=cell,d=Math.max(Math.abs(x-a),Math.abs(z-b),spatial?Math.abs(cell.y-c):0),lod=lodFor(d,radius)
          if(!Number.isSafeInteger(lod)||lod<0)throw RangeError('Invalid sector LOD')
          wanted.set(key, lod)
          if (active.get(key)?.lod !== lod && pending.get(key)?.lod !== lod)
            nextQueue.push(spatial?{key,x,y:cell.y,z,lod,d}:{key,x,z,lod,d})
        }
      // Admit the complete validated desired set before updating the observer
      // signature or mutating queue/active/pending leases, in either mode.
      cx=a;cz=b;if(spatial)cy=c;requestKey=signature;queue=nextQueue
      queue.sort((a, b) => a.d - b.d)
      for (const [key, p] of pending)
        if (wanted.get(key) !== p.lod) {
          p.controller.abort()
          pending.delete(key)
        }
      releaseMatching(key => !wanted.has(key))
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
      releaseMatching(() => true)
    },
  }
}
