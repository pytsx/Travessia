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
  advance(dt){if(!Number.isFinite(dt)||dt<0)throw RangeError('Invalid presentation step');if(this.active)this.#elapsed=Math.min(this.#duration,this.#elapsed+Math.min(dt,this.#maxDelta));return this.sample()}
  sample(){return this.active?Object.freeze({value:this.#current,elapsed:this.#elapsed,duration:this.#duration,progress:this.#elapsed/this.#duration,done:this.done}):null}
  finish(){if(!this.active)return false;this.#current=null;this.#elapsed=0;return true}
  cancel(){this.finish();this.#queue.length=0}
}
