// Shared, immutable search index. A record is a frame, not a clip transition.
export const strides = ['walk','run','back','right','left']
const directions = [[0,1],[0,1],[0,-1],[1,0],[-1,0]]
const lengths = [1.45,2.53,0.812,0.433,0.433]
// The lateral CMU pass begins mid-step. Its mirrored opposite starts on
// the other foot. Align both to the shared left-first stance clock.
const strideOffsets={right:.125,left:.625}
export const stridePhase=(id,phase)=>strideOffsets[id]?(phase+strideOffsets[id])%1:phase
const alignedPhase=(id,phase)=>strideOffsets[id]?(phase+1-strideOffsets[id])%1:phase
const databases = new WeakMap()
function index(clips) {
  if (databases.has(clips)) return databases.get(clips)
  const rows = []
  for (const [i,id] of strides.entries()) {
    const clip = clips[id]
    const joints = clip.tracks.filter(t=>/^(thigh|calf|foot)_[lr]\.quaternion$/.test(t.name))
    if (joints.length !== 6) throw Error('Incomplete leg capture '+id)
    const n = joints[0].times.length-1
    const [x,z] = directions[i]
    for (let f=0;f<n;f++) {
      const pose = new Float32Array(24)
      joints.forEach((joint,k)=>pose.set(joint.values.subarray(4*f,4*f+4),4*k))
      rows.push({id,phase:alignedPhase(id,f/n),x,z,pose,length:lengths[i],run:Number(id==='run')})
    }
  }
  databases.set(clips,rows)
  return rows
}
function poseCost(a,b) {
  let cost=0
  for(let j=0;j<24;j+=4) {
    let dot=0
    for(let k=j;k<j+4;k++) dot+=a[k]*b[k]
    cost+=1-Math.abs(dot)
  }
  return cost
}
export class MotionMatcher {
  constructor(clips) {
    this.rows=index(clips)
    this.weights={walk:1,run:0,back:0,right:0,left:0}
  }
  update(gait,dt,reset,flying,axis=1) {
    if(reset) { this.current=null; this.remaining=0; gait.matchedLength=0 }
    if(flying || !gait.move) return
    const dx=Math.sin(gait.delta)*axis, dz=Math.cos(gait.delta)
    this.remaining-=dt
    if(!this.current || this.remaining<=0 || dx*this.x+dz*this.z<0.85) {
      this.remaining=0.09
      this.x=dx
      this.z=dz
      let previous, nearest=Infinity
      for(const row of this.rows) if(row.id===this.current) {
        const diff=Math.abs(row.phase-gait.phase), d=Math.min(diff,1-diff)
        if(d<nearest){nearest=d;previous=row}
      }
      let best, minimum=Infinity
      for(const row of this.rows) {
        const diff=Math.abs(row.phase-gait.phase), phase=Math.min(diff,1-diff)
        const trajectory=(dx-row.x)**2+(dz-row.z)**2
        const cost=trajectory*3 + (row.run-gait.run)**2*(row.z===1?1:0)
          + phase*phase*8 + (previous?poseCost(previous.pose,row.pose):0)
          + (row.id===this.current?0:0.09)
        if(cost<minimum){minimum=cost;best=row}
      }
      if(this.current!==best.id) gait.phase=best.phase
      this.current=best.id
      this.length=best.length
    }
    // Blend the two adjacent directional captures, not a cardinal snap at
    // 45 degrees. The matched forward speed variant and shared phase stay.
    const side=Math.max(0,Math.abs(dx)-.06),longitudinal=Math.max(0,Math.abs(dz)-.06)
    const lateral=side/(side+longitudinal||1),straight=1-lateral
    const lateralId=dx>0?'right':'left'
    const forwardId=dz<0?'back':this.current==='walk'||this.current==='run'?this.current:gait.run>.5?'run':'walk'
    const alpha=reset?1:1-Math.exp(-dt*17)
    for(const id of strides)this.weights[id]+=((id===lateralId?lateral:id===forwardId?straight:0)-this.weights[id])*alpha
    gait.directionalWeight=this.weights.back+this.weights.right+this.weights.left
    gait.sourceLength=gait.directionalWeight>.001?strides.reduce((sum,id,i)=>sum+lengths[i]*this.weights[id],0):this.length
    gait.presentationAxis=axis
    // The lateral capture was a short measured sidestep, not a 4.7m/s
    // crab shuffle. Broaden each cycle at normal travel; very high speed
    // gradually recovers cadence so leg reach remains plausible.
    const fast=Math.max(0,Math.min(1,(gait.speed-4.7)/2.3))
    const cadence=2.65-(.8-.7*fast)*gait.directionalWeight
    gait.matchedLength=Math.max(gait.sourceLength,gait.speed/cadence)
  }
}

// Match an incoming non-cyclic action to the current skeleton. The action
// semantics (boarding, swimming, sitting) stay entirely in the application.
export function matchActionEntry(clip,bones) {
  const channels=clip.tracks.filter(t=>/^(spine_01|upperarm_[lr]|thigh_[lr]|calf_[lr])\.quaternion$/.test(t.name))
    .map(track=>({q:bones[track.name.split('.')[0]].quaternion, sample:track.createInterpolant()}))
  let best=0, minimum=Infinity
  for(let i=0;i<24;i++) {
    const time=clip.duration*i/24
    let score=0
    for(const {q,sample} of channels) {
      const a=sample.evaluate(time)
      score+=1-Math.abs(q.x*a[0]+q.y*a[1]+q.z*a[2]+q.w*a[3])
    }
    if(score<minimum) { minimum=score;best=time }
  }
  return best
}
