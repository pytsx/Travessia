import { BufferGeometry, Mesh, Vector3 } from 'three'

// Only the two audited Quaternius attachments have this gap between
// eyelashes and brows. Share attributes and partition whole triangles once.
// Never re-author a vertex, skin weight, bone or facial morph.
function separateBrows(mesh, eyes) {
  const source = mesh?.geometry, points = source?.attributes.position
  const gap = points?.count === 646 && source.index?.count === 2952 ? .0063 :
    points?.count === 912 && source.index?.count === 4440 ? .01 : 0
  if (!gap || !mesh.parent || eyes.length !== 2) return null
  const above = eyes[0].position.y + gap
  const part = i => points.getY(i) < above ? 0 : points.getX(i) > 0 ? 1 : 2
  const bins = [[],[],[]], indices = source.index.array
  for (let i=0;i<indices.length;i+=3) {
    const a = indices[i], b = indices[i+1], c = indices[i+2], n = part(a)
    if (part(b) !== n || part(c) !== n) return null
    bins[n].push(a,b,c)
  }
  if (bins.some(bin => !bin.length)) return null
  const parts = bins.map(bin => {
    const g = new BufferGeometry()
    for (const [key,value] of Object.entries(source.attributes)) g.setAttribute(key,value)
    g.setIndex(bin)
    return g
  })
  mesh.geometry = parts[0]
  const pair = parts.slice(1).map(g => {
    const brow = new Mesh(g,mesh.material)
    mesh.parent.add(brow)
    return brow
  })
  return {
    set(lift, tilt, asymmetry) {
      for (let i=0;i<2;i++) {
        const sign = i ? -1 : 1, x = sign*Math.abs(eyes[0].position.x), y = above+.011
        const angle = -sign*tilt*.095, cos = Math.cos(angle), sin = Math.sin(angle)
        const dy = Math.max(-.003,Math.min(.005,lift*.004+sign*asymmetry*.003))
        pair[i].rotation.z = angle
        pair[i].position.set(x*(1-cos)+y*sin,y*(1-cos)-x*sin+dy,0)
      }
    },
    dispose() {
      mesh.geometry = source
      for (const part of pair) part.removeFromParent()
      for (const geometry of parts) geometry.dispose()
    },
  }
}

const owners = new WeakSet()
export function bindFace(features = {}, { morphs, autoBlink = true, brows = true } = {}) {
  if (owners.has(features)) throw new Error('Face already controlled')
  const { detail, blinkAt, animate, jaw } = features
  const eyes = detail && animate && blinkAt && features.eyes?.length === 2 ? features.eyes : []
  const pupils = eyes.map(o => o.children[0])
  const origin = new Vector3()
  for (const eye of eyes) origin.addScaledVector(eye.position,.5)
  const point = new Vector3()
  // Explicit named, existing morph targets only. Invalid or absent bindings
  // degrade per channel. Never guess indices from a mesh name.
  const extra = []
  for (const key of ['smile','frown','cheek','press','round','stretch']) {
    const mesh = morphs?.[key]?.mesh, name = morphs?.[key]?.name
    const index = mesh?.morphTargetDictionary?.[name], weights = mesh?.morphTargetInfluences
    if (typeof name === 'string' && Number.isInteger(index) && Number.isFinite(weights?.[index]) &&
        mesh.geometry?.morphAttributes.position?.[index] && !(mesh === jaw && index === 0)) {
      if (extra.some(t => t.weights === weights && t.index === index)) throw new Error('Duplicate facial morph')
      extra.push({key,weights,index,base:weights[index]})
    }
  }
  const pair = brows ? separateBrows(features.brows,eyes) : null
  const capabilities = { eyes: !!eyes.length, closure: eyes.length ? 'legacy-scale' : false,
    brows: !!pair, jaw: !!jaw?.geometry?.morphAttributes.position?.[0],
    morphs: Object.freeze(extra.map(t=>t.key)) }
  owners.add(features)
  function focus(target,out) {
    out.yaw = out.pitch = 0
    if (!eyes.length) return
    detail.worldToLocal(point.copy(target)).sub(origin)
    if (point.z <= .001 || !Number.isFinite(point.lengthSq())) return
    out.yaw = Math.atan2(point.x,point.z)
    out.pitch = Math.atan2(point.y,Math.hypot(point.x,point.z))
  }
  function apply(pose,time) {
    if (eyes.length) {
      const blink = autoBlink && time !== null ? blinkAt(time) : 0
      animate(time,pose.jaw,Math.max(blink,pose.closure))
      for (const pupil of pupils) {
        pupil.rotation.set(-pose.pitch,pose.yaw,0,'YXZ')
        pupil.position.set(0,0,.91).applyQuaternion(pupil.quaternion)
      }
    }
    pair?.set(pose.brow,pose.tilt,pose.asymmetry)
    for (const t of extra) t.weights[t.index] = t.base+(1-t.base)*pose[t.key]
  }
  return {
    capabilities: Object.freeze(capabilities), focus, apply,
    reset() { apply({closure:0,jaw:0,yaw:0,pitch:0,brow:0,tilt:0,asymmetry:0,
      smile:0,frown:0,cheek:0,press:0,round:0,stretch:0},null) },
    dispose() { pair?.dispose(); owners.delete(features) },
  }
}
