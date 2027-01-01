import { collectOccluders } from './occlusion.js'
import { daylightFor } from './daylight.js'
import * as T from 'three'
export function canvas(size, draw) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  draw(c.getContext('2d'), size)
  const tex = new T.CanvasTexture(c)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}
export function group(parent, x = 0, y = 0, z = 0) {
  const g = new T.Group()
  g.position.set(x, y, z)
  parent.add(g)
  return g
}
export function dynamic(root, trees, eligible) {
  // The joint hierarchy drives matrices. The renderer submits repeated parts in batches.
  const buckets = new Map()
  for (const tree of trees)
    tree.traverse((o) => {
      if (!o.isMesh || o.isSkinnedMesh || o.material.transparent || !o.visible) return
      if (eligible && !eligible(o)) return
      const key = o.material.id + '-' + o.geometry.id + '-' + o.renderOrder + '-' + o.layers.mask
      if (!buckets.has(key)) buckets.set(key, [])
      buckets.get(key).push(o)
    })
  const updates = [], batches = []
  for (const group of buckets.values()) {
    if (group.length < 3) continue
    const f = group[0],
      draw = new T.InstancedMesh(f.geometry, f.material, group.length)
    draw.instanceMatrix.setUsage(T.DynamicDrawUsage)
    draw.castShadow = f.castShadow
    draw.receiveShadow = f.receiveShadow
    draw.frustumCulled = false
    draw.layers.mask = f.layers.mask
    draw.renderOrder = f.renderOrder
    batches.push({ draw, group })
    for (const item of group) {
      if (eligible) item.layers.mask = 0
      else item.visible = false
    }
    root.add(draw)
    updates.push(() => {
      let j = 0
      for (const item of group) {
        let p = eligible ? item : item.parent
        while (p && p.visible) p = p.parent
        if (!p) draw.setMatrixAt(j++, item.matrixWorld)
      }
      draw.count = j
      if (j) draw.instanceMatrix.needsUpdate = true
    })
  }
  function update() {
    for (const t of trees) t.updateMatrixWorld(true)
    for (const fn of updates) fn()
  }
  update.dispose = () => {
    for (const { draw, group } of batches) {
      for (const item of group) {
        if (eligible) item.layers.mask = draw.layers.mask
        else item.visible = true
      }
      draw.removeFromParent()
      draw.dispose()
    }
    updates.length = batches.length = 0
  }
  return update
}
export function instance(root) {
  // Collapse static columns, trees and stonework into draws per geometry and finish.
  root.updateWorldMatrix(true, true)
  const inverse = root.matrixWorld.clone().invert(),
    local = new T.Matrix4()
  const buckets = new Map()
  root.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || o.material.transparent) return
    local.multiplyMatrices(inverse, o.matrixWorld)
    if (o.visible && o.material.depthWrite && !o.material.alphaTest)
      collectOccluders(root, o, local)
    // Three chooses front-face winding per draw, not per instance. A
    // mirrored child must retain its own Mesh (relative to this root).
    if (local.determinantAffine() < 0) return
    const id = o.geometry.id + '-' + o.material.id
    if (!buckets.has(id)) buckets.set(id, [])
    buckets.get(id).push(o)
  })
  for (const list of buckets.values()) {
    if (list.length < 2) continue
    const first = list[0],
      batch = new T.InstancedMesh(first.geometry, first.material, list.length)
    batch.castShadow = first.castShadow
    batch.receiveShadow = first.receiveShadow
    list.forEach((o, i) => {
      batch.setMatrixAt(i, local.multiplyMatrices(inverse, o.matrixWorld))
      o.removeFromParent()
    })
    root.add(batch)
  }
}
// A scene-private borrowed material can own multiple maps via a pool. Generic
// disposal must not free any of those maps separately from the lease.
const sceneLeases = new WeakMap()
function leaseResources(resources){
 const owned=new Set(typeof resources==='function'?resources():resources)
 if(!owned.size||[...owned].some(r=>typeof r?.dispose!=='function'))throw TypeError('Invalid scene resources')
 return owned
}
// Retiring a live scene owner must not retain its callback, material or
// typed arrays until the entire (potentially long-lived) scene is collected.
// Weak tombstones only prevent duplicate generic disposal of a resource
// whose explicit owner has already retired; they never retain the resource.
function retireSceneLease(lease,leases,released,refresh=false){
 if(lease.closed)return
 lease.closed=true
 const owned=lease.owned,supplier=lease.supplier,release=lease.release
 lease.supplier=null;lease.release=null
 let failed=false,failure
 if(refresh&&supplier)try{for(const r of leaseResources(supplier))owned.add(r)}catch(error){failed=true;failure=error}
 for(const r of owned)leases.retired.add(r)
 try{
  release()
  if(!failed&&released)for(const r of owned)released.add(r)
 }catch(error){if(!failed){failed=true;failure=error}}
 finally{const i=leases.indexOf(lease);if(i>=0)leases.splice(i,1);owned.clear()}
 if(failed)throw failure
}
function refreshSceneLeaseResources(leases){
 const all=new Set()
 for(const lease of leases){
  // The supplier enumerates scene-private resources added after the
  // initial lease (e.g. capability-specific derived texture views).
  if(lease.supplier)for(const r of leaseResources(lease.supplier))lease.owned.add(r)
  for(const r of lease.owned){if(all.has(r))throw Error('Duplicate scene resource lease');all.add(r)}
 }
 return all
}
// A transient GPU eviction must not retire an explicitly owned geometry.
// This snapshot is not a retained/shared-scene claim; the actual owner
// still releases the resources when its scene retires.
export function sceneLeaseResources(root){
  return refreshSceneLeaseResources(sceneLeases.get(root) ?? [])
}
export function ownSceneLease(root, resources, release) {
  if (!root?.isScene || typeof release !== 'function') throw TypeError('Invalid scene lease')
  const owned=leaseResources(resources)
  let leases = sceneLeases.get(root)
  if (!leases) {leases=[];leases.retired=new WeakSet();sceneLeases.set(root,leases)}
  const existing=refreshSceneLeaseResources(leases)
  if([...owned].some(r=>existing.has(r)||leases.retired.has(r)))throw Error('Duplicate scene resource lease')
  const lease={owned,supplier:typeof resources==='function'?resources:null,release,closed:false}
  leases.push(lease)
  // Existing owners can ignore the handle. A replaceable owner uses this
  // exact same one-shot release path while the containing scene stays live.
  return ()=>retireSceneLease(lease,leases,undefined,true)
}
export function* disposeSteps(root, shared = new Set(), batch=32, released=new Set()) {
  if(!Number.isInteger(batch)||batch<1)throw new RangeError('Invalid disposal batch')
  const leases = sceneLeases.get(root) ?? []
  const owned=refreshSceneLeaseResources(leases)
  // A lease is explicitly exclusive to this scene; moving its material to a
  // surviving scene requires a different ownership contract.
  for (const resource of owned)
    if (shared.has(resource)) throw Error('Scene-private lease retained elsewhere')
  let failed = false, failure
  try {
    daylightFor(root)?.dispose()
    const free = new Set(), stack=[root]
    while(stack.length){
      for(let i=0;i<batch&&stack.length;i++){
        const o=stack.pop();for(let j=o.children.length-1;j>=0;j--)stack.push(o.children[j])
        if (o.isInstancedMesh) free.add(o)
        if (o.isSkinnedMesh) free.add(o.skeleton)
        if (o.customDepthMaterial) free.add(o.customDepthMaterial)
        if (o.geometry && !o.isSprite) free.add(o.geometry)
        if (o.material)
          for (const mat of Array.isArray(o.material) ? o.material : [o.material]) {
            free.add(mat)
            if (mat.map && !shared.has(mat.map)) free.add(mat.map)
          }
        if (o.shadow) free.add(o.shadow)
      }
      yield
    }
    let count=0
    for (const r of free) if (!owned.has(r)&&!leases.retired?.has(r)&&!shared.has(r)&&!released.has(r)) {released.add(r);r.dispose();if(++count%batch===0)yield}
  } catch (error) {
    failed = true
    failure = error
  } finally {
    // Incremental teardown may be interrupted after the old scene is retired.
    // Close every lease exactly once, including on generator.return(). An
    // owner may fail after disposing some resources; never retry that owner,
    // interrupt later independent leases, or mask the original failure.
    for (const lease of [...leases]) if (!lease.closed) {
      try {
        retireSceneLease(lease,leases,released)
      } catch (error) {
        if (!failed) { failed = true; failure = error }
      }
    }
    if (failed) throw failure
  }
}
export function dispose(root, shared = new Set()) {
  for(const _ of disposeSteps(root,shared)){}
}
// Each section has its own beam and sheer, tapering to a narrow stem.
export function hullGeometry(l, b, bottom, top) {
  const positions = [],
    uv = [],
    idx = []
  for (let i = 0; i <= 64; i++) {
    const u = i / 32 - 1,
      x = l * u
    const half = b * (1 - Math.pow(Math.abs(u), u < 0 ? 5 : 3.7) * 0.987)
    const sheer = Math.pow(u, 4) * b * 0.17
    for (const side of [-1, 1]) {
      positions.push(x, bottom + sheer, side * half, x, top + sheer, side * half)
      uv.push(i / 64, side * 0.5 + 0.5, i / 64, side * 0.33 + 0.5)
    }
    if (i) {
      const k = i * 4
      for (const [a, d] of [
        [0, 1],
        [1, 3],
        [3, 2],
      ])
        idx.push(k - 4 + a, k - 4 + d, k + a, k + a, k - 4 + d, k + d)
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geo.setIndex(idx)
  geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geo.computeVertexNormals()
  return geo
}

// Collapse fixed, additive, axis-aligned halos on a rigid parent. Keep texture,
// opacity, fog and projection identical to SpriteMaterial in both cameras.
export function batchHalos(parent) {
  let quad
  const buckets = new Map()
  for (const o of parent.children) {
    const m = o.material
    if (
      !o.isSprite ||
      !o.visible ||
      !m.visible ||
      !m.map ||
      m.userData.vfxDepthEnvelope ||
      m.blending !== T.AdditiveBlending ||
      m.depthWrite ||
      m.rotation ||
      !m.sizeAttenuation ||
      m.alphaMap ||
      m.alphaTest ||
      m.premultipliedAlpha ||
      o.center.x !== 0.5 ||
      o.center.y !== 0.5 ||
      o.children.length
    )
      continue
    const key = [
      m.map.id,
      ...m.color.toArray(),
      m.opacity,
      m.fog,
      m.depthTest,
      m.toneMapped,
      o.renderOrder,
      o.layers.mask,
    ].join('/')
    if (!buckets.has(key)) buckets.set(key, [])
    buckets.get(key).push(o)
  }
  for (const list of buckets.values()) {
    if (list.length < 3) continue
    const first = list[0],
      { map, color, opacity, fog, depthTest, toneMapped } = first.material
    const mat = new T.MeshBasicMaterial({
      map,
      color,
      opacity,
      fog,
      depthTest,
      toneMapped,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    })
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <project_vertex>',
        `
        vec4 mvPosition=modelViewMatrix*instanceMatrix[3];
        mat4 worldTransform=modelMatrix*instanceMatrix;
        mvPosition.xy+=position.xy*vec2(length(worldTransform[0].xyz),length(worldTransform[1].xyz));
        gl_Position=projectionMatrix*mvPosition;
      `,
      )
    }
    const batch = new T.InstancedMesh((quad ??= new T.PlaneGeometry()), mat, list.length)
    batch.renderOrder = first.renderOrder
    batch.layers.mask = first.layers.mask
    list.forEach((o, i) => {
      o.updateMatrix()
      batch.setMatrixAt(i, o.matrix)
      o.removeFromParent()
    })
    parent.add(batch)
  }
}
