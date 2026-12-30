import * as T from 'three'
import { sweepCamera } from './boom.js'
import { clamp } from './physics.js'

const level = () => 0
const empty = []

// All angles are world-space headings (+X from -Z). The controlled body is
// read-only. Only a collision-free return to the desired distance is damped.
export function followCamera(camera, profile) {
  const offset = new T.Vector3(), target = new T.Vector3(), aimAnchor = new T.Vector3()
  const impactVector = new T.Vector3(), localImpact = new T.Vector3()
  const impactRotation = new T.Quaternion(), impactEuler = new T.Euler(0, 0, 0, 'YXZ')
  const inverse = new T.Quaternion(), slopeAim = new T.Vector3(), preTiltDirection=new T.Vector3()
  let presentationAim=null,presentationDirection=null
  let fraction = 1, eyeHeight, lift = 0
  function reset() {
    fraction = 1
    lift = 0
    eyeHeight = undefined
    presentationAim=presentationDirection=null
  }
  function update(dt, {
    body, eye, eyeTarget=eye, third, yaw = body.yaw, pitch = body.pitch ?? 0, roll = 0,
    distance = profile.distance, shoulder = profile.shoulder ?? 0, elevation = 0,
    horizontal = false, aimDistance, forward = 0, height = level, obstacles = empty,
    minDistance = 0, focusY = eye,
    terrainSweep, occupied, frame, seat, hit = 0, impact, tension, gait, slope, motion = true, zoom = 0, fov = profile.fov,
  }) {
    presentationAim=presentationDirection=null
    const elapsed = Math.max(0, dt)
    const speed = body.moving ?? 0
    const sway = motion && !(gait && !third) && profile.sway && !(body.y >= 0.01)
      ? Math.min(0.038, speed * profile.sway) * Math.sin(body.cycle ?? 0) : 0
    const smoothing = profile.eyeResponse
    if(!Number.isFinite(eyeTarget))eyeTarget=eye
    eyeHeight = !smoothing || eyeHeight == null || Math.abs(eyeHeight - eye) > 0.7 || body.y > 0
      ? eye : eyeTarget + (eyeHeight - eyeTarget) * Math.exp(-elapsed * smoothing)
    const angle = clamp(pitch, -1.49, 1.49) + hit
    camera.position.set(body.x, eyeHeight + sway + hit, body.z)
    camera.rotation.set(angle, -yaw, roll + hit + sway * 0.12, 'YXZ')
    // For gameplay-authored temporary heading changes, preserve the existing
    // sight convergence even after a collision-swept presentation offset.
    const tensionOn=motion&&!frame&&tension&&[tension.x,tension.y,tension.z,tension.roll,tension.maxTranslation].every(Number.isFinite)&&
      tension.maxTranslation>=0&&tension.maxTranslation<=.08&&Math.abs(tension.roll)<=.04&&
      (Math.hypot(tension.x,tension.y,tension.z)>1e-7||Math.abs(tension.roll)>1e-7)
    const aimLock=impact?.aimLock||tensionOn
    if(aimLock && aimDistance!=null)
      aimAnchor.set(Math.sin(yaw)*Math.cos(angle),Math.sin(angle),-Math.cos(yaw)*Math.cos(angle))
        .multiplyScalar(aimDistance).add(target.set(body.x,eye,body.z))
    function sweep() {
      let stop = sweepCamera(body, eyeHeight, obstacles, height, offset.x, offset.y, offset.z)
      // A voxel host can sweep the camera ball directly against its
      // resident trimesh instead of casting one vertical ray every 10 cm.
      if(terrainSweep){
        const from={x:body.x,y:eyeHeight,z:body.z}
        const to={x:body.x+offset.x,y:eyeHeight+offset.y,z:body.z+offset.z}
        const hit=terrainSweep(from,to,.23)
        if(hit)stop=Math.min(stop,clamp(hit.fraction,0,1))
      }
      if (occupied) {
        const steps = Math.ceil(offset.length() * stop / 0.15)
        for (let i = 1; i <= steps; i++) {
          const t = i * stop / steps
          if (occupied(body.x + offset.x * t, body.z + offset.z * t, 0.23)) {
            stop = (i - 1) * stop / steps
            break
          }
        }
      }
      return stop
    }
    let external = false
    if (third) {
      offset.set(shoulder, elevation, Math.max(minDistance, distance))
      if (horizontal) offset.applyAxisAngle(T.Object3D.DEFAULT_UP, -yaw)
      else offset.applyQuaternion(camera.quaternion)
      const decay = Math.exp(-profile.response * elapsed)
      let stop
      if (minDistance > 0) {
        // Raise the orbit along the requested azimuth when compression
        // would put the camera inside the actor. Re-sweep each candidate:
        // clamping the radius alone would put the lens through the wall.
        const length = offset.length()
        const base = Math.max(0, Math.asin(clamp(offset.y / length, -1, 1)))
        const limit = Math.max(base, Math.PI / 2 - .001)
        const heading = Math.atan2(offset.x, offset.z)
        let angle = Math.min(limit, base + lift * decay)
        if (angle - base < .001) angle = base
        for (;;) {
          const radius = length * Math.cos(angle)
          offset.set(radius * Math.sin(heading), length * Math.sin(angle), radius * Math.cos(heading))
          stop = sweep()
          if (stop * length >= minDistance || angle >= limit) break
          angle = Math.min(limit, angle + .18)
        }
        lift = angle - base
        fraction = Math.max(fraction, minDistance / length)
      } else stop = sweep()
      fraction = Math.min(stop, 1 - (1 - fraction) * decay)
      external = offset.length() * fraction > (minDistance > 0 ? 0 : profile.clearance ?? 0.6)
      if (external) {
        if (aimDistance != null) {
          target.set(0, 0, -aimDistance).applyQuaternion(camera.quaternion).add(camera.position)
        }
        camera.position.set(body.x, eyeHeight, body.z).addScaledVector(offset, fraction)
        if (aimDistance != null) camera.lookAt(target)
        else if (minDistance > 0) camera.lookAt(body.x, focusY, body.z)
        else camera.rotation.x -= profile.tilt ?? 0
      }
    }
    if (!external && frame) camera.position.copy(seat).applyMatrix4(frame)
    if (!external && forward) {
      const dx = Math.sin(yaw) * forward, dz = -Math.cos(yaw) * forward
      const safe = sweepCamera(body, eyeHeight, obstacles, height, dx, 0, dz)
      camera.position.x += dx * safe
      camera.position.z += dz * safe
    }
    if (motion && gait && !third && !frame) {
      // Rotate horizontal travel into world space, keeping bob vertical.
      offset.set(gait.x, gait.y, gait.z).applyAxisAngle(T.Object3D.DEFAULT_UP, -yaw)
      const base = {x:camera.position.x,z:camera.position.z}
      const safe = sweepCamera(base,camera.position.y,obstacles,height,offset.x,offset.y,offset.z)
      if (!occupied || !occupied(base.x+offset.x*safe,base.z+offset.z*safe,.23))
        camera.position.addScaledVector(offset,safe)
      camera.quaternion.multiply(impactRotation.setFromEuler(impactEuler.set(gait.pitch,0,gait.roll,'YXZ')))
    }
    // Present the absorbed hit *after* normal boom/aim/seat placement.
    // Never write the controlled actor or feed this rotation back into aim.
    let aimingRoll=0
    if (motion && (impact||tensionOn) && !frame) {
      impactVector.set(impact?.x??0,impact?.y??0,impact?.z??0)
      const hasImpact=impactVector.lengthSq()>0
      if(hasImpact){
        const rotation=impact.rotation
        if(rotation)localImpact.set(rotation.x,rotation.y,rotation.z)
        else localImpact.copy(impactVector)
        localImpact.applyQuaternion(inverse.copy(camera.quaternion).invert())
      }
      impactVector.multiplyScalar(impact?.maxTranslation??0)
      if(tensionOn){
        // Camera-local continuous envelope composed in metres with the
        // existing impact before the same collision/boom sweep. Preserve
        // the old total impact bound if they overlap.
        offset.set(tension.x,tension.y,tension.z)
        offset.clampLength(0,tension.maxTranslation).applyQuaternion(camera.quaternion)
        impactVector.add(offset).clampLength(0,Math.max(impact?.maxTranslation??0,tension.maxTranslation))
        aimingRoll=tension.roll
      }
      if (impactVector.lengthSq() > 0 || hasImpact) {
        const base = { x: camera.position.x, z: camera.position.z }
        let safe = sweepCamera(base, camera.position.y, obstacles, height, impactVector.x, impactVector.y, impactVector.z)
        // Preserve the original boom line of sight as well as the local sweep.
        const dx = base.x - body.x + impactVector.x * safe
        const dy = camera.position.y - eyeHeight + impactVector.y * safe
        const dz = base.z - body.z + impactVector.z * safe
        if (sweepCamera(body, eyeHeight, obstacles, height, dx, dy, dz) < .999 ||
            (occupied && occupied(base.x + impactVector.x * safe, base.z + impactVector.z * safe, .23))) safe = 0
        camera.position.addScaledVector(impactVector, safe)
        // A backward impulse tips the view up; a side impulse turns and
        // rolls toward the displacement. Coefficients keep the angular norm
        // <= maxRotation and work with pitch/free-look/third-person yaw.
        if(hasImpact){
          const r = impact.maxRotation
          if(aimLock&&aimDistance!=null){
            aimingRoll+=-localImpact.x*.55*r+(impact.roll??0)
          }else{
            impactEuler.set((localImpact.z * .75 + localImpact.y * .25) * r,
              -localImpact.x * .55 * r, -localImpact.x * .55 * r, 'YXZ')
            camera.quaternion.multiply(impactRotation.setFromEuler(impactEuler))
          }
        }
      }
    }
    // The effective aiming condition is gameplay, even in reduced motion.
    // Converge after every permitted displacement, including zero or an
    // opposing impulse, and add only roll (no second cosmetic yaw/pitch).
    if(aimLock&&aimDistance!=null&&!frame){
      camera.lookAt(aimAnchor)
      if(motion&&aimingRoll)camera.quaternion.multiply(impactRotation.setFromEuler(impactEuler.set(0,0,aimingRoll,'YXZ')))
    }else if(tensionOn&&aimingRoll)camera.quaternion.multiply(impactRotation.setFromEuler(impactEuler.set(0,0,aimingRoll,'YXZ')))
    // Last, pure visual orientation: does not change boom placement or
    // existing impact/tension sweeps. The host may project the authoritative
    // aim point into the tilted presentation instead of lying with a centered
    // reticle. First-person only; never alter vehicle seats or free orbit.
    const tiltOn=motion&&!third&&!frame&&slope&&
      [slope.pitch,slope.roll].every(Number.isFinite)&&
      Math.abs(slope.pitch)<=Math.PI/4&&Math.abs(slope.roll)<=Math.PI/4&&
      (Math.abs(slope.pitch)>0||Math.abs(slope.roll)>0)
    if(tiltOn){
      // Read the exact camera direction before presentation-only terrain tilt.
      // Consumers that fire along the rendered camera ray may preserve their
      // prior authority without duplicating the camera rotation math.
      presentationDirection=preTiltDirection.set(0,0,-1).applyQuaternion(camera.quaternion)
      camera.quaternion.multiply(impactRotation.setFromEuler(impactEuler.set(slope.pitch,0,slope.roll,'YXZ')))
      if(aimDistance!=null)slopeAim.set(Math.sin(yaw)*Math.cos(angle),Math.sin(angle),-Math.cos(yaw)*Math.cos(angle))
        .multiplyScalar(aimDistance).add(target.set(body.x,eye,body.z))
    }
    const desired = clamp(fov - zoom * (profile.zoom ?? 0), 1, 179)
    if (Math.abs(camera.fov - desired) > 0.01) {
      camera.fov += clamp(elapsed * 10, 0, 1) * (desired - camera.fov)
      camera.updateProjectionMatrix()
    }
    camera.updateMatrixWorld()
    if(tiltOn&&aimDistance!=null){
      slopeAim.project(camera)
      if([slopeAim.x,slopeAim.y,slopeAim.z].every(Number.isFinite)&&slopeAim.z>=-1&&slopeAim.z<=1)
        presentationAim={x:slopeAim.x,y:slopeAim.y}
    }
    return external
  }
  return { update, reset, get presentationAim(){return presentationAim}, get presentationDirection(){return presentationDirection} }
}
