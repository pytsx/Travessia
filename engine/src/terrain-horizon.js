import { FrontSide, Matrix4, Vector3 } from 'three'

const identity = new Matrix4()
function opaque(m) {
  return m && m.visible && m.depthWrite && m.depthTest && m.side === FrontSide &&
    !m.transparent && !m.alphaTest && !m.alphaHash && !m.displacementMap &&
    !m.isShaderMaterial && !m.clippingPlanes?.length && !m.wireframe
}

// Opt in before sector compaction, on a stationary terrainSurfaceSteps grid.
// Each intervening row/column is a continuous piecewise-linear edge. If all
// rays to a box cross below that edge they must first cross the opaque bed.
export function terrainHorizon(mesh, n) {
  const { geometry } = mesh
  const p = geometry.attributes.position, index = geometry.index, stride = n + 1
  let version = p.version
  const corner = new Vector3(), eye = new Vector3()
  if (!Number.isInteger(n) || n < 1 || stride * stride !== p.count || geometry.index?.count !== n*n*6)
    throw RangeError('Expected a square height field')
  const ox = p.getX(0), oz = p.getZ(0), dx = (p.getX(n)-ox)/n, dz = (p.getZ(n*stride)-oz)/n
  const ids = index.array
  // Sector compaction legitimately rewrites these same indices in place.
  // Replacement storage loses the certified grid topology; any other
  // noncanonical in-place edit must explicitly retire the certificate.
  let topologyValid = true
  const certifiedTopology=()=>topologyValid && geometry.index===index && index.array===ids
  // Reject displaced edges, holes and alternate topologies. The bounds
  // used below expand by more than the permitted grid rounding error.
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const v = j*stride+i, k = (j*n+i)*6
    if (!(dx > 0 && dz > 0 && Number.isFinite(p.getY(v)) &&
        p.getX(v) === p.getX(i) && p.getZ(v) === p.getZ(j*stride) &&
        Math.abs(p.getX(v)-ox-i*dx) < .001 && Math.abs(p.getZ(v)-oz-j*dz) < .001))
      throw RangeError('Expected regular XZ coordinates')
    if (i < n && j < n && (ids[k] !== v || ids[k+1] !== v+stride || ids[k+2] !== v+1 ||
        ids[k+3] !== v+stride || ids[k+4] !== v+stride+1 || ids[k+5] !== v+1))
      throw RangeError('Expected an unbroken plane grid')
  }

  let clearance
  function above(camera) {
    if (!certifiedTopology() || !camera.isPerspectiveCamera || camera.near < .03 || p.version !== version ||
        p !== geometry.attributes.position || geometry !== mesh.geometry || !mesh.matrixWorld.equals(identity) ||
        !mesh.visible || !camera.layers.test(mesh.layers) || mesh.isInstancedMesh ||
        !(Array.isArray(mesh.material) ? mesh.material.every(opaque) : opaque(mesh.material))) return false
    eye.setFromMatrixPosition(camera.matrixWorld)
    // Start above the surface even at the corners of an off-axis near plane.
    let radius = 0
    for (let x = -1; x <= 1; x += 2) for (let y = -1; y <= 1; y += 2)
      radius = Math.max(radius, corner.set(x, y, -1).applyMatrix4(camera.projectionMatrixInverse).length())
    clearance = radius*1.1 + .02
    const a = Math.floor((eye.x-clearance-ox)/dx), b = Math.ceil((eye.x+clearance-ox)/dx)
    const c = Math.floor((eye.z-clearance-oz)/dz), d = Math.ceil((eye.z+clearance-oz)/dz)
    if (!(a >= 0 && b <= n && c >= 0 && d <= n)) return false
    for (let j = c; j <= d; j++) for (let i = a; i <= b; i++)
      if (p.getY(j*stride+i) >= eye.y-clearance) return false
    return true
  }

  function hidden({ min, max }) {
    const x0 = min.x-eye.x, x1 = max.x-eye.x, z0 = min.z-eye.z, z1 = max.z-eye.z
    const xAxis = Math.max(x0, -x1) > Math.max(z0, -z1)
    const a = xAxis ? x0 : z0, b = xAxis ? x1 : z1
    const near = Math.max(a, -b), far = Math.max(-a, b)
    // Leave a 20% depth gap and 4 cm vertical clearance at the blocker.
    if (near < 8 || far > 150) return false
    const origin = xAxis ? eye.x : eye.z, across = xAxis ? eye.z : eye.x
    const x = xAxis ? z0 : x0, y = xAxis ? z1 : x1
    const offset = xAxis ? ox : oz, step = xAxis ? dx : dz
    const base = xAxis ? oz : ox, width = xAxis ? dz : dx
    const dir = a > 0 ? 1 : -1
    const start = dir > 0 ? Math.ceil((origin-offset)/step) : Math.floor((origin-offset)/step)
    // Skipping rows can only miss a blocker. Never skip a vertex along
    // a tested edge, even for a narrow notch between two high vertices.
    for (let line = start+dir*3; line >= 0 && line <= n; line += dir*4) {
      const distance = dir*((xAxis ? p.getX(line) : p.getZ(line*stride))-origin)
      if (distance > near*.8) break
      if (distance <= clearance) continue
      const low = distance/far, high = distance/near
      const top = eye.y + (max.y-eye.y)*(max.y > eye.y ? high : low) + .04
      const left = Math.floor((across + x*(x < 0 ? high : low)-base-.01)/width)
      const right = Math.ceil((across + y*(y > 0 ? high : low)-base+.01)/width)
      if (left < 0 || right > n) continue
      const first = xAxis ? line+stride*left : line*stride+left, jump = xAxis ? stride : 1
      let j = 0
      while (j <= right-left && p.getY(first+j*jump) > top) j++
      if (j > right-left) return true
    }
    return false
  }
  // The returned predicate is valid for this synchronous selection only.
  const select=camera=>above(camera)?hidden:null
  // Opt-in from the canonical height-grid edit transaction. Only Y may
  // change on the known stationary grid. Retain the conservative horizon
  // proof after bounds refresh; unannounced position updates still deny it.
  select.invalidateTopology=()=>{topologyValid=false}
  select.refreshHeights=ids=>{
    if(!certifiedTopology()||geometry!==mesh.geometry||p!==geometry.attributes.position||!Array.isArray(ids)||ids.some(id=>!Number.isSafeInteger(id)||id<0||id>=p.count||!Number.isFinite(p.getY(id))||Math.abs(p.getX(id)-ox-(id%stride)*dx)>=.001||Math.abs(p.getZ(id)-oz-Math.floor(id/stride)*dz)>=.001))throw RangeError('Invalid horizon height edit')
    version=p.version
  }
  return select
}
