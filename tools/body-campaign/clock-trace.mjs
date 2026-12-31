// Browser-only diagnostic. Units of 1/600 s make both half-steps and
// missed frames exact. Game.tick and the real renderer remain in charge.
export function installClockTrace({cadence,castOnly=false}){
  const camera=lab.view.cam.clone()
  let inFrame=0,hidden=0
  const {game:g,view:v}=lab,dt=1/60,gl=v.display.gl.getContext()
  const intervals=cadence==='irregular'?[3,27,6,11,48,5,9,12,4,19]:[600/Number(cadence)]
  const raw=[],inputs=[],tick=g.tick.bind(g)
  let t=0,draws=0,last=0,next=intervals[0],acquired=null,solved=null
  g.tick=(seconds,input)=>{
    if(seconds!==dt)throw Error('Expected a single fixed step')
    inputs.push({...input})
    return tick(seconds,input)
  }
  const xyz=p=>[p.x,p.y,p.z]
  const transform=b=>[...xyz(b.position),...b.quaternion.toArray(),...xyz(b.scale)]
  window.guardSample=(id,parts,frame)=>{
    if(id!==101)return
    const bodies=parts.map(({s,body})=>{
      const q=body.rotation()
      return [s.id,...xyz(body.translation()),q.x,q.y,q.z,q.w,...xyz(body.linvel()),...xyz(body.angvel())]
    })
    if(!frame)acquired={tick:t+1,bodies}
    else solved={bodies,contacts:frame.contacts,reactions:frame.reactions,joints:frame.joints,deepest:frame.deepest}
  }
  function draw(){
    // In the irregular run move only the presentation camera. Neither
    // the simulation's view nor the player's aim is an input to the test.
    const third=lab.settings.third
    if(cadence==='irregular')lab.settings.third=!!(Math.floor(draws/31)%2)
    const alpha=(next-t*10)/10
    try{
      if(!castOnly)v.draw((next-last)/600,null,-1,0,alpha)
      else{
        // Software-only cadence test. Exercise actual culling, pose
        // interpolation and batches. Do not claim GPU submissions.
        const a=g.i===1&&g.mobs.find(m=>m.id===100&&m.kind==='guarda')
        if(a){
          const y=g.field.height(a.x,a.z)+1
          camera.position.set(a.x,y,a.z+4)
          camera.lookAt(a.x,y,a.z+(cadence==='irregular'&&Math.floor(draws/31)%2?9:0))
          camera.updateMatrixWorld()
          v.cast.draw(next/600,camera,true,-1,0,null,alpha)
          if(v.cast.pool.get(a)?.group.parent)inFrame++
          else hidden++
        }
      }
    }
    finally{lab.settings.third=third}
    last=next
    next+=intervals[++draws%intervals.length]
  }
  while(next<10)draw()
  proof.trace=true
  proof.record=(section,shot=null)=>{
    t++
    const a=g.i===1&&g.mobs.find(m=>m.id===100&&m.kind==='guarda')
    const port=a&&v.cast.pool.get(a)?.run.articulated
    const r=a&&g.dizimoPilot.receipts.find(row=>row.id===100)
    const row={tick:t,section,shot,chapter:g.i,player:[g.p.x,g.p.y,g.p.z,g.p.hp],input:inputs.at(-1)}
    if(a){
      const {rig}=port
      row.clock=port.poseClock
      row.actor=[a.x,a.y,a.z,a.yaw,a.hp,a.moving,a.vy,a.grounded,r?.owner,r?.joints,r?.phase,r?.returns]
      row.pose=[rig.root.parent.matrixWorld.toArray(),transform(rig.root),...rig.skeleton.bones.map(transform)]
      row.velocity=[r?.velocity,r?.spin,solved?.bodies.map(b=>b.slice(8))]
      row.native=[solved?.bodies,solved?.joints]
      row.contacts=[r?.poseClock?.loads,r?.contactRows,solved?.contacts,solved?.reactions,solved?.deepest]
    }
    raw.push(row)
    solved=null
    while(next<(t+1)*10)draw()
    if(gl.isContextLost())throw Error('Lost renderer')
  }
  proof.flush=async()=>{
    if(!acquired||inputs.length!==t||gl.getError())throw Error('Incomplete native trace')
    const encoder=new TextEncoder()
    const hash=async data=>{
      const bytes=await crypto.subtle.digest('SHA-256',encoder.encode(JSON.stringify(data,(_,v)=>{
        if(typeof v==='number'&&!Number.isFinite(v))throw Error('Non-finite measurement')
        return v
      })))
      return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')
    }
    for(const row of raw)if(row.pose){
      for(const k of ['pose','velocity','native','contacts'])row[k]=await hash(row[k])
    }
    return {cadence,castOnly,inFrame,hidden,draws,acquired,raw}
  }
}
