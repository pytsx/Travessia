// Private diagnostic instrumentation; never used by a production bundle or
// required gate. Observes JS submissions, not GPU completion/compositing.
export async function installFramebufferTiming(page,label){
 await page.addInitScript(label=>{
  const limit=1024,records=[],counts={writes:0,resizeCallbacks:0,draws:0,frames:0};let dropped=0,pressure=0,phase='open',context=null,lastCss=null
  const note=(type,data={})=>{if(records.length===limit){records.shift();dropped++}records.push({type,phase,at:performance.now(),...data})}
  const canvas=()=>document.getElementById('lab-canvas')
  const size=c=>c?{css:[c.clientWidth,c.clientHeight],backing:[c.width,c.height],dpr:devicePixelRatio}:null
  // Avoid forcing layout every RAF; cache actual logical extent on observed resize or phase boundary.
  const frameSize=c=>c?{css:lastCss?.slice()??null,backing:[c.width,c.height],dpr:devicePixelRatio}:null
  const proto=HTMLCanvasElement.prototype,getContext=proto.getContext
  proto.getContext=function(type,...args){const gl=Reflect.apply(getContext,this,[type,...args]);if(type==='webgl2'&&this.id==='lab-canvas'&&gl&&context!==gl){context=gl;note('context',{aa:gl.getContextAttributes()?.antialias,...size(this)})}return gl}
  for(const k of ['width','height']){
   const d=Object.getOwnPropertyDescriptor(proto,k)
   Object.defineProperty(proto,k,{...d,set(v){const watched=this.id==='lab-canvas',before=watched?size(this):null;Reflect.apply(d.set,this,[v]);if(watched){counts.writes++;note('backing-write',{axis:k,requested:Number(v),before,after:size(this)})}}})
  }
  const NativeRO=window.ResizeObserver
  window.ResizeObserver=class extends NativeRO{constructor(fn){super(function(entries,owner){const relevant=entries.filter(e=>e.target.id==='lab-canvas');if(relevant.length){counts.resizeCallbacks++;lastCss=[relevant.at(-1).target.clientWidth,relevant.at(-1).target.clientHeight];note('resize-callback',{entries:relevant.map(e=>({width:e.contentRect.width,height:e.contentRect.height,...size(e.target)}))})}return Reflect.apply(fn,this,[entries,owner])})}}
  const gl=WebGL2RenderingContext.prototype
  for(const k of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced']){const old=gl[k];gl[k]=function(...args){const result=Reflect.apply(old,this,args);if(this===context)counts.draws++;return result}}
  const raf=window.requestAnimationFrame
  window.requestAnimationFrame=function(fn){return Reflect.apply(raf,this,[function(t){const before=counts.draws,start=performance.now();let injected=0
   // Same bounded positive control as the existing lifecycle diagnostic.
   // Never write canvas sizes, renderer scale or GL state directly.
   if(pressure>0){pressure--;const until=performance.now()+42;while(performance.now()<until){}injected=performance.now()-start}
   try{return Reflect.apply(fn,this,[t])}finally{const draws=counts.draws-before;if(draws){counts.frames++;note('render-raf',{raf:t,start,duration:performance.now()-start,draws,pressureMs:injected,...frameSize(canvas())})}}
  }])}
  for(const type of ['click','change','keydown','pointerdown'])addEventListener(type,e=>{if(e.isTrusted)note('trusted-dom',{event:type,target:e.target?.closest?.('[id]')?.id||e.target?.tagName,key:e.key??null})},true)
  window.studioTimingStudy=Object.freeze({mark(name){phase=name;const c=canvas();lastCss=c?[c.clientWidth,c.clientHeight]:null;note('mark',{name,...size(canvas()),counts:{...counts}})},pressure(n){if(!Number.isInteger(n)||n<0||n>72)throw RangeError('bounded pressure');pressure=n;note('pressure',{remaining:n})},
   frames(){return counts.frames},read(){const info=context?.getExtension('WEBGL_debug_renderer_info');const renderer=info?context.getParameter(info.UNMASKED_RENDERER_WEBGL):null;return {label,renderer,timeOrigin:performance.timeOrigin,at:performance.now(),counts:{...counts},size:size(canvas()),aa:context?.getContextAttributes()?.antialias??null,remaining:pressure,dropped,records:structuredClone(records)}}})
 },label)
}
// Deterministic analysis; timing coincidence is explicitly not causation.
export function summarizeTiming(receipt){
 if(receipt?.aa!==true||!Array.isArray(receipt.records)||receipt.dropped!==0)throw Error('Incomplete AA native timing receipt')
 const grouped={}
 for(const r of receipt.records){const p=grouped[r.phase]??={marks:0,frames:0,draws:0,backingWrites:0,realWrites:0,resizeCallbacks:0,pressureFrames:0,css:[],backing:[]}
  if(r.type==='mark')p.marks++
  if(r.type==='render-raf'){p.frames++;p.draws+=r.draws;p.pressureFrames+=Number(r.pressureMs>0);const c=JSON.stringify(r.css),b=JSON.stringify(r.backing);if(!p.css.includes(c))p.css.push(c);if(!p.backing.includes(b))p.backing.push(b)}
  if(r.type==='backing-write'){p.backingWrites++;p.realWrites+=Number(JSON.stringify(r.before.backing)!==JSON.stringify(r.after.backing))}
  if(r.type==='resize-callback')p.resizeCallbacks++
 }
 return Object.fromEntries(Object.entries(grouped).map(([name,p])=>[name,{...p,backingStable:p.frames>0&&p.backingWrites===0&&p.backing.length===1,observedAdaptiveChange:p.realWrites>0&&p.css.length===1&&p.css[0]!=='null'&&p.backing.length>1,causal:false}]))
}
