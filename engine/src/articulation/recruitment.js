import { clamp } from '../physics.js'

// Rapier uses twice the arcsine of a signed component in its motor rows.
// A twist angle only agrees with this on a single rotation axis.
export function coordinate(q,axis){
  const s=q.x*axis.x+q.y*axis.y+q.z*axis.z
  return 2*Math.asin(clamp(q.w<0?-s:s,-1,1))
}

// One dynamic state per active axis. Never integrated into a bone transform.
// inertia is the local reflected inertia in kg m². Response is the minimum
// spring time, not a dwell or deadline. Never exceed the authored K or D.
export function recruit(m,j,target,angle,speed,control,budget,inertia,dt,response=.04,arrival=Infinity){
  const aim=clamp(target,m.min,m.max)
  const fraction=clamp(control,0,1)
  const activation=m.activation??0
  const a=m.activation=activation+(fraction-activation)*-Math.expm1(-dt/response)
  const k=a*Math.min(j.stiffness,inertia/(response*response))
  // A configured motor with both coefficients zero locks relative speed
  // in 0.19.3. Keep the passive relative speed loss within one f32 unit per tick.
  const d=Math.min(j.damping,2*Math.sqrt(inertia*k))
  if(!fraction||!budget||(!k&&!d)){
    m.activation=0
    m.access=1
    m.k=0
    m.d=inertia*2**-23/dt
    m.configureMotor(0,0,0,m.d)
    return Math.abs(m.d*speed)
  }
  // Reduce only the work that accelerates an imminent approach. Preserve
  // damping and restore the load-bearing command once in actual contact.
  const approach=Number.isFinite(arrival)&&(aim-angle)*speed>0
    ?Math.min(k,(d*d/(4*inertia))*Math.abs(speed/(aim-angle))*Math.max(0,arrival)):k
  const old=m.access??1
  m.access=Math.min(approach/k,old+(1-old)*-Math.expm1(-dt/response))
  const spring=k*m.access
  // Scale the spring and damper together. Opposing terms cannot buy extra
  // authority. This is a command budget, not a bound on a solver impulse.
  const ratio=Math.min(1,budget/Math.max(1e-9,Math.abs(spring*(aim-angle))+d*Math.abs(speed)))
  m.k=spring*ratio
  m.d=d*ratio
  m.configureMotor(aim,0,m.k,m.d)
  return Math.abs(m.k*(aim-angle)-m.d*speed)
}
