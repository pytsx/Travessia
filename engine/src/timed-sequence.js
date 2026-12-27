/** Independent, bounded presentation clock. A queued sequence blocks fixed
 * simulation immediately; each scene remains active through its final
 * rendered sample until the caller explicitly finishes or cancels it. */
export class TimedSequence {
  #queue=[];#current=null;#elapsed=0;#duration;#maxDelta;#capacity
  constructor({duration,maxDelta=.12,capacity=8}={}){
    if(!Number.isFinite(duration)||duration<=0||duration>60||!Number.isFinite(maxDelta)||maxDelta<=0||maxDelta>1||!Number.isInteger(capacity)||capacity<1||capacity>64)throw RangeError('Invalid sequence clock')
    this.#duration=duration;this.#maxDelta=maxDelta;this.#capacity=capacity
  }
  get blocked(){return this.#current!==null||this.#queue.length>0}
  get active(){return this.#current!==null}
  get done(){return this.active&&this.#elapsed>=this.#duration}
  enqueue(value){if(value==null||this.#queue.length+Number(this.active)>=this.#capacity)return false;this.#queue.push(value);return true}
  begin(){if(this.active||!this.#queue.length)return false;this.#current=this.#queue.shift();this.#elapsed=0;return true}
  seek(elapsed){
    if(!Number.isFinite(elapsed)||elapsed<0||elapsed>this.#duration)throw RangeError('Invalid presentation seek')
    if(this.active)this.#elapsed=elapsed
    return this.sample()
  }
  advance(dt){if(!Number.isFinite(dt)||dt<0)throw RangeError('Invalid presentation step');if(this.active)this.#elapsed=Math.min(this.#duration,this.#elapsed+Math.min(dt,this.#maxDelta));return this.sample()}
  sample(){return this.active?Object.freeze({value:this.#current,elapsed:this.#elapsed,duration:this.#duration,progress:this.#elapsed/this.#duration,done:this.done}):null}
  finish(){if(!this.active)return false;this.#current=null;this.#elapsed=0;return true}
  cancel(){this.finish();this.#queue.length=0}
}

/** Monotonic presentation time independent of fixed simulation. Reset on a
 * hidden gap; backward timestamps cannot double-count elapsed time. */
export function presentationClock(){
 let previous=null
 return {reset(now=null){previous=Number.isFinite(now)?now:null},sample(now){
  if(!Number.isFinite(now))return 0
  if(previous!==null&&now<previous)return 0
  const dt=previous===null?0:(now-previous)/1000;previous=now;return dt
 }}
}

/** A bounded scalar timeline curve; the host declares key times, values
 * and interpolation, without embedding any game-specific presentation. */
export function presentationCurve(keys){
 if(!Array.isArray(keys)||keys.length<2||keys.length>32)throw RangeError('Invalid presentation curve')
 const points=keys.map((k,i)=>{
  if(!Number.isFinite(k?.at)||!Number.isFinite(k?.value)||(i&&k.at<=keys[i-1].at)||!['linear','smooth'].includes(k.ease??'linear'))throw RangeError('Invalid presentation key')
  return Object.freeze({at:k.at,value:k.value,ease:k.ease??'linear'})
 })
 return at=>{
  if(!Number.isFinite(at))throw RangeError('Invalid curve sample')
  if(at<=points[0].at)return points[0].value
  if(at>=points.at(-1).at)return points.at(-1).value
  const i=points.findIndex(k=>at<=k.at),a=points[i-1],b=points[i]
  let u=(at-a.at)/(b.at-a.at);if(b.ease==='smooth')u=u*u*(3-2*u)
  return a.value+(b.value-a.value)*u
 }
}

/** Marker delivery is a consumed permission to invoke a host port, never
 * gameplay execution in the engine. TimedSequence remains the sole queue
 * and duration authority; retain the final sample until completion. */
export class PresentationDirector extends TimedSequence {
 #paused=false;#clock=presentationClock();#markers=new Map();#taken=new Set()
 constructor({markers=[],...options}={}){
  super(options)
  if(!Array.isArray(markers)||markers.length>32)throw RangeError('Invalid presentation markers')
  for(const {id,at} of markers){
   if(typeof id!=='string'||!id||id.length>64||this.#markers.has(id)||!Number.isFinite(at)||at<0||at>options.duration)throw RangeError('Invalid presentation marker')
   this.#markers.set(id,at)
  }
 }
 begin(now=null){if(!super.begin())return false;this.#paused=false;this.#taken.clear();this.#clock.reset(now);return true}
 get paused(){return this.#paused}
 pause(){if(this.active)this.#paused=true;this.#clock.reset();return this.sample()}
 resume(now=null){this.#paused=false;this.#clock.reset(now);return this.sample()}
 advance(dt){if(!Number.isFinite(dt)||dt<0)throw RangeError('Invalid presentation step');return super.advance(this.#paused?0:dt)}
 // Seeking never grants skipped events or rearms a consumed marker.
 // A new presentation (including an explicit loop) starts a new pass.
 seek(elapsed){
  const frame=super.seek(elapsed)
  this.#clock.reset()
  if(frame)for(const [id,at] of this.#markers)if(at<=elapsed)this.#taken.add(id)
  return frame
 }
 frame(now,{visible=true}={}){
  if(this.#paused||!visible){this.#clock.reset();return this.sample()}
  return this.advance(this.#clock.sample(now))
 }
 takeMarker(id){
  if(!this.#markers.has(id))throw RangeError('Unknown presentation marker')
  const frame=this.sample()
  if(!frame||this.#taken.has(id)||frame.elapsed+1e-9<this.#markers.get(id))return null
  this.#taken.add(id);return Object.freeze({id,value:frame.value,elapsed:frame.elapsed})
 }
 // Explicit skip does not execute future markers.
 complete({skip=false}={}){
  const frame=this.sample();if(!frame||(!frame.done&&!skip))return null
  this.finish();return Object.freeze({...frame,reason:frame.done?'finished':'skipped'})
 }
 finish(){const done=super.finish();if(done){this.#paused=false;this.#taken.clear();this.#clock.reset()}return done}
 cancel(){super.cancel();this.#clock.reset();this.#taken.clear()}
}

// Physical release gate is input-channel neutral; host maps its own control
// buttons and analogue movement. A held button cannot re-arm after pause.
export function createReleaseGate({threshold=.08}={}){
 if(!Number.isFinite(threshold)||threshold<=0||threshold>1)throw RangeError('Invalid release threshold')
 let blocked=false
 return {block(){blocked=true},sample(buttons,magnitude=0){
  if(!Array.isArray(buttons)||!Number.isFinite(magnitude)||magnitude<0)throw RangeError('Invalid physical input sample')
  if(blocked&&!buttons.some(Boolean)&&magnitude<threshold)blocked=false
  return {blocked,buttons:buttons.map(value=>!blocked&&!!value)}
 }}
}
export function createReleaseLatch(){
 const held=new Set()
 return {hold:key=>held.add(key),held:key=>held.has(key),release:key=>held.delete(key),clear:()=>held.clear()}
}
