// Presentation-only camera optics. Distances are view-space metres, aperture
// is an artistic circle-of-confusion coefficient (not a physical f-number).
const defaults=Object.freeze({enabled:false,focus:null,farFocus:null,farStrength:1,aperture:0.7,maxBlur:4,shutter:0.16,maxMotion:4,blend:.35})
const limits={farStrength:[0,2],aperture:[0,4],maxBlur:[0,12],shutter:[0,1],maxMotion:[0,16],blend:[0,5]}
export function opticalProfile(profile={},base=defaults){
  if(!profile||typeof profile!=='object'||Array.isArray(profile))throw TypeError('optical profile')
  for(const key of Object.keys(profile))if(!Object.hasOwn(defaults,key))throw TypeError('optical profile field '+key)
  const p={...base,...profile}
  if(typeof p.enabled!=='boolean'||(p.focus!==null&&(!Number.isFinite(p.focus)||p.focus<.2||p.focus>200)))throw RangeError('optical focus')
  if(p.farFocus!==null&&(!Number.isFinite(p.farFocus)||p.farFocus<.2||p.farFocus>200))throw RangeError('optical far focus')
  for(const [key,[lo,hi]] of Object.entries(limits))if(!Number.isFinite(p[key])||p[key]<lo||p[key]>hi)throw RangeError('optical '+key)
  return Object.freeze(p)
}
const mix=(a,b,t)=>a+(b-a)*t
export function createCameraOptics(profile={}){
  let baseline=opticalProfile(profile),active=baseline,from=baseline,to=baseline,elapsed=Infinity,duration=0,sequence=0
  const intents=new Map()
  const choose=()=>[...intents.values()].sort((a,b)=>b.priority-a.priority||b.order-a.order)[0]?.profile??baseline
  const retarget=()=>{
    const next=choose()
    if(Object.keys(defaults).every(k=>next[k]===to[k]))return
    from=active;to=next;elapsed=0;duration=next.blend
  }
  return {
    setProfile(profile){baseline=opticalProfile(profile);retarget()},
    setIntent(id,profile,{priority=0}={}){
      if(typeof id!=='string'||!id||id.length>128||!Number.isInteger(priority)||Math.abs(priority)>1000)throw RangeError('optical intent')
      if(!intents.has(id)&&intents.size>=32)throw RangeError('optical intent count')
      intents.set(id,{profile:opticalProfile(profile,baseline),priority,order:++sequence});retarget()
    },
    release(id){intents.delete(id);retarget()},
    clear(){intents.clear();retarget()},
    update(dt,{reducedMotion=false,depthOfField=true,motionBlur=true,quality=1,focusMode='fixed'}={}){
      if(!Number.isFinite(dt)||dt<0||!Number.isInteger(quality)||quality<0||quality>2)throw RangeError('optical time or quality')
      if(!['fixed','dynamic'].includes(focusMode))throw RangeError('optical focus mode')
      if(from!==to){
        elapsed+=dt
        const raw=duration===0?1:Math.min(1,elapsed/duration),t=raw*raw*(3-2*raw)
        active={...to,enabled:from.enabled||to.enabled,focus:to.focus,
          aperture:mix(from.enabled?from.aperture:0,to.enabled?to.aperture:0,t),shutter:mix(from.enabled?from.shutter:0,to.enabled?to.shutter:0,t),
          farStrength:mix(from.farStrength,to.farStrength,t),maxBlur:mix(from.maxBlur,to.maxBlur,t),maxMotion:mix(from.maxMotion,to.maxMotion,t)}
        if(raw===1)active=from=to
      }
      const enabled=active.enabled&&!reducedMotion
      return Object.freeze({...active,enabled,farFocus:enabled&&depthOfField&&focusMode==='fixed'&&active.focus===null?active.farFocus:null,
        aperture:enabled&&depthOfField?active.aperture:0,maxBlur:Math.min(active.maxBlur,[3,5,8][quality]),
        shutter:enabled&&motionBlur?active.shutter:0,maxMotion:Math.min(active.maxMotion,[3,5,8][quality])})
    }
  }
}
export function opticalShutter(profile,dt,cut=false,paused=false){
  // Nominal shutter is a fraction of a 60Hz frame; adapt to elapsed render
  // time, disable on discontinuities, never use stale colour/history as blur.
  return cut||paused||!Number.isFinite(dt)||dt<=0||dt>.12?0:Math.min(1,profile.shutter/(60*dt))
}
