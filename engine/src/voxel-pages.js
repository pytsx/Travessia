import { bakeVoxelHeightfieldSource } from './voxel-heightfield-source.js'
import { reduceVoxelFarMesh } from './voxel-far-lod.js'
import { dataRow } from './voxel-structure.js'
import { createPhysicalMaterialCatalogue } from './physical-materials.js'

// Optional host for the cell contract. A page owns one half-open 8x8 core,
// never its halo. Global addresses survive eviction and cross-page deposits.
export function voxelPages(options, saved, api) {
  const { seed, cellSize, heightAt, materialAt, deepMaterial } = options
  // A page's recipe key must describe the mechanical identity for its whole
  // lifetime. Capture caller-owned palette and coefficients before caching
  // either source pages or matter receipts: later authoring is a new recipe,
  // never a silent alteration of the mass or work of a transported lot.
  if (!Array.isArray(options.materials)) throw RangeError('Invalid voxel material palette')
  const materials = Object.freeze([...options.materials])
  const profiles = createPhysicalMaterialCatalogue(options.profiles)
  const { chunkCells: n, maxDeltas } = api.voxelBudget
  const side = n * cellSize, chunks = [3, 1, 3], key = p => p.join(',')
  const dual=!!api.meshChunk.dual
  const cache = new Map()
  let deltas = new Map(), cargo = new Map()
  let revision = 0, epoch = 0, writing = false
  // Presentation choices are deliberately absent. Swapping extractors never
  // changes which positive lattice sample a transported lot belongs to.
  const canonical = value => JSON.stringify(value,(_,v)=>v && typeof v==='object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])) : v)
  // Functions with identical source can capture different generator data.
  // The host versions all inputs that are not explicit in this manifest.
  const generator = options.generatorKey
  if (typeof generator !== 'string' || !/^[a-zA-Z][\w./:-]{0,118}[-:/@]v?[1-9]\d{0,8}$/.test(generator))
    throw TypeError('A versioned generatorKey is required for persistent voxel pages')
  const recipeKey = canonical({seed,cellSize,materials,profiles,deepMaterial,n,generator})
  function atomic(run) {
    if(writing)throw Error('Concurrent voxel transaction')
    const oldRevision=revision, before=[...deltas], tickets=[...cargo]
    writing=true
    try {
      const value=run()
      if(value?.then)throw TypeError('Synchronous transaction required')
      return value
    } catch(e) {
      deltas.clear()
      cargo.clear()
      for(const [k,v] of before)deltas.set(k,v)
      for(const [k,v] of tickets)cargo.set(k,v)
      revision=oldRevision
      epoch++
      throw e
    } finally {writing=false}
  }
  const check = ok => { if (!ok) throw RangeError('Invalid paged voxel state') }
  const int = Number.isSafeInteger
  function point(k) {
    check(typeof k === 'string' && k.length <= 40)
    const p = k.split(',').map(Number)
    check(p.length === 3 && key(p) === k && p.every(int) && p[1] > 0 && p[1] < n &&
      Math.max(Math.abs(p[0]), Math.abs(p[2])) * cellSize < 999900)
    return p
  }
  const sector = ([x,,z]) => [Math.floor(x/n), Math.floor(z/n)]
  function source(x,z) {
    check(int(x) && int(z))
    const id = key([x,z])
    if (cache.has(id)) return cache.get(id)
    const origin = [(x-1)*side, 0, (z-1)*side]
    const heightfieldSource = bakeVoxelHeightfieldSource({origin, chunks, cellSize,
      heightAt, materialAt, deepMaterial, paletteSize: materials.length})
    const base = api.createVoxelField({version:1, seed, chunks, cellSize, ground:4,
      relief:0, cave:null, materials, heightfieldSource,
      mechanics:{version:1,profiles}, residency:{version:1,mode:'streamed'}})
    const page = {base, contract:api.cellRecipe(base.recipe),
      local: ([a,b,c]) => [a-(x-1)*n,b,c-(z-1)*n],
      key: ([a,b,c]) => key([a+(x-1)*n,b,c+(z-1)*n])}
    if (cache.size === api.voxelBudget.maxChunks) cache.delete(cache.keys().next().value)
    cache.set(id,page)
    return page
  }
  function original(k) {
    const p = point(k), page = source(...sector(p))
    return page.base.sample(...page.local(p))
  }
  function identity(home) {
    const [shapeQ,idx] = original(home), material = materials[idx], volumeM3 = cellSize ** 3
    check(shapeQ > 0)
    return Object.freeze({home,origin:Object.freeze(point(home)),shapeQ,material,volumeM3,
      massKg:profiles[material].densityKgM3*volumeM3})
  }
  function load(s) {
    check(dataRow(s,['version','recipeKey','revision','deltas','carried']) && s.version === 2 && s.recipeKey === recipeKey &&
      int(s.revision) && s.revision >= 0 && Array.isArray(s.deltas) && Array.isArray(s.carried) &&
      s.deltas.length+s.carried.length <= maxDeltas && s.deltas.length <= s.revision &&
      s.revision+s.carried.length <= api.MAX_REVISION && (s.revision-s.carried.length)%2 === 0)
    revision = s.revision
    const displaced = new Set()
    for (const row of s.deltas) {
      check(Array.isArray(row) && row.length === 2)
      const [at, home] = row, initial = original(at)[0] > 0 ? at : null
      check(!deltas.has(at) && initial !== home)
      if (initial) displaced.add(initial)
      deltas.set(at,home)
    }
    for (const home of deltas.values()) if (home !== null) check(displaced.delete(home))
    for (const row of s.carried) {
      check(Array.isArray(row) && row.length === 2)
      const [ticket,home] = row
      check(int(ticket) && ticket > 0 && ticket <= revision && !cargo.has(ticket) && displaced.delete(home))
      cargo.set(ticket,Object.freeze({ticket,...identity(home)}))
    }
    check(!displaced.size)
  }
  if (saved !== null) load(saved)
  function project(x,z,changes=deltas) {
    const page = source(x,z), rows = []
    for (const [k,home] of changes) {
      const p = page.local(point(k))
      if (p[0] > 0 && p[0] < n*3 && p[2] > 0 && p[2] < n*3) rows.push([p,home])
    }
    // Positions are rounded to f32 only after adding the global origin.
    // Both owners therefore produce the very same seam even at negative x.
    const extract=dual?Object.assign((chunk,sample,_,dims,count)=>api.meshChunk(chunk,sample,
      (a,b,c)=>[(a+(x-1)*n)*cellSize,b*cellSize,(c+(z-1)*n)*cellSize],dims,count),{dual}):api.meshChunk
    return api.cellField(page.contract,null,page.base,extract,api.voxelBudget,
      api.MAX_REVISION,{rows,identity,key:page.key,revision,cargo})
  }
  function mesh(x,z,lod=0,changes=deltas) {
    const data = project(x,z,changes).mesh('1,0,1')
    const ox = (x+.5)*side, oz = (z+.5)*side
    if(dual)for(let i=0;i<data.cells.length;i+=4){
      data.cells[i]+=(x-1)*n
      data.cells[i+2]+=(z-1)*n
    }
    else for (let i=0; i<data.vertices.length; i+=3) {
      data.vertices[i] += ox
      data.vertices[i+2] += oz
    }
    return lod ? reduceVoxelFarMesh(data,{min:[x*side,0,z*side],
      max:[(x+1)*side,side,(z+1)*side],cellSize}) : data
  }
  function read(p) {
    const at = key(p), home = deltas.has(at) ? deltas.get(at) : original(at)[0]>0 ? at : null
    return home === null ? null : identity(home)
  }
  function prepare(request) {
    const generation = epoch
    const at = key(request.center), p = point(at), region = sector(p)
    const field = project(...region)
    const tx = field.prepare({...request,center:source(...region).local(p)})
    if (tx.denied) return tx
    const dig = request.mode === 'dig', {home,ticket} = tx.matter.cargo
    const next = new Map(deltas), value = dig ? null : home
    if (value === (original(at)[0]>0 ? at : null)) next.delete(at)
    else next.set(at,value)
    check(next.size+cargo.size+(dig?1:-1) <= maxDeltas)
    const item = Object.freeze({ticket,...identity(home)})
    const keys = tx.keys.map(k => {
      const [x,,z] = k.split(',').map(Number)
      return key([x+region[0]-1,z+region[1]-1])
    })
    return Object.freeze({keys:Object.freeze(keys),item,effort:tx.effort,
      mesh(x,z,lod=0) {
        check(epoch === generation && revision === tx.from)
        return mesh(x,z,lod,next)
      },
      commit() {
        check(epoch === generation && revision === tx.from)
        if (next.has(at)) deltas.set(at,value)
        else deltas.delete(at)
        if (dig) cargo.set(ticket,item)
        else cargo.delete(ticket)
        revision = tx.target
        return item
      }})
  }
  // Project into a private draft. Mesh each affected region only once,
  // then publish the whole permutation with one compare-and-swap.
  function prepareBatch(requests){
    check(Array.isArray(requests)&&requests.length>0&&requests.length<=16)
    const originalDeltas=deltas,originalCargo=cargo,from=revision,token=epoch
    const keys=new Set(),seen=new Set(),items=[]
    deltas=new Map(deltas)
    cargo=new Map(cargo)
    let next,inventory,target
    try{
      for(const request of requests){
        const k=key(request.center)
        check(!seen.has(k))
        seen.add(k)
        const tx=prepare(request)
        check(!tx.denied)
        for(const k of tx.keys)keys.add(k)
        items.push(tx.commit())
      }
      next=deltas
      inventory=cargo
      target=revision
    }finally{deltas=originalDeltas;cargo=originalCargo;revision=from}
    function fresh(){check(revision===from&&epoch===token)}
    return Object.freeze({keys:Object.freeze([...keys]),items:Object.freeze(items),
      mesh(x,z,lod=0){fresh();return mesh(x,z,lod,next)},
      commit(){
        fresh()
        deltas=next
        cargo=inventory
        revision=target
        return items
      }})
  }
  return Object.freeze({cellsPerSide:n,prepareBatch,mesher:dual?'dual':'tetra',read,prepare,mesh,side,atomic,carried:()=>[...cargo.values()],
    get revision(){return revision},get cached(){return cache.size},
    snapshot:()=>({version:2,recipeKey,revision,deltas:[...deltas].sort(([a],[b])=>a<b?-1:a>b?1:0),
      carried:[...cargo.values()].map(({ticket,home})=>[ticket,home])})})
}
