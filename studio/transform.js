// TransformControls is a disposable preview. Only these document fields are committed.
export const snapSteps = Object.freeze({ translate: 0.25, rotate: 5, scale: 0.1 })
const clamp = (v, min, max) => Math.max(min, Math.min(max, v))
const round = (v, step) => step ? Math.round(v / step) * step : v
const clean = v => Math.round(v * 1e6) / 1e6
const wrap = v => ((v + 180) % 360 + 360) % 360 - 180
export function projectTransform(entity, mode, start, current, snap = true, limit = 28) {
  const result = { x: entity.x, y: entity.y, z: entity.z, yaw: entity.yaw, scale: entity.scale }
  const step = snap ? snapSteps[mode] : 0
  if (mode === 'translate') {
    for (const k of ['x', 'y', 'z']) {
      const delta = current.position[k] - start.position[k]
      if (!Number.isFinite(delta)) return null
      if (Math.abs(delta) > 1e-8)
        result[k] = clean(clamp(round(entity[k] + delta, step), k === 'y' ? 0 : -limit, k === 'y' ? 16 : limit))
    }
  } else if (mode === 'rotate' && entity.kind !== 'platform') {
    const delta = wrap(current.yaw - start.yaw)
    if (!Number.isFinite(delta)) return null
    if (Math.abs(delta) > 1e-8) result.yaw = clean(clamp(round(entity.yaw + delta, step), -360, 360))
  } else if (mode === 'scale') {
    const values = ['x','y','z'].map(k => current.scale[k] / start.scale[k])
    if (!values.every(Number.isFinite)) return null
    const ratio = values.reduce((a,b) => Math.abs(b-1) > Math.abs(a-1) ? b : a)
    if (Math.abs(ratio-1) > 1e-8) result.scale = clean(clamp(round(entity.scale * ratio, step), 0.25, 3))
  }
  return result
}
export const changedTransform = (entity, next) => !!next && Object.keys(next).some(k => entity[k] !== next[k])

// Apply exactly the snapped delta of the primary gizmo. Validation is atomic:
// a member outside the map invalidates the gesture instead of shearing it.
export function groupTransform(anchor,next,member){
  if(member.id===anchor.id)return next
  const yaw=next.yaw-anchor.yaw,angle=yaw*Math.PI/180
  const s=Math.sin(angle),c=Math.cos(angle),ratio=next.scale/anchor.scale
  const dx=member.x-anchor.x,dz=member.z-anchor.z
  return {
    x:clean(next.x+ratio*(c*dx+s*dz)),z:clean(next.z+ratio*(c*dz-s*dx)),
    y:clean(next.y+ratio*(member.y-anchor.y)),scale:clean(member.scale*ratio),
    yaw:member.kind==='platform'||!yaw?member.yaw:clean(wrap(member.yaw+yaw))
  }
}
