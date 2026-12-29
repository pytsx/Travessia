// Optional local diagnostics for the actual progressive destination generator.
// Never adds a yield, changes a clock, renderer, resource lifetime or sim input.
// F9 eventValue accepts at most 24 flat object fields; keep this list bounded.
export const bridgePreparationPhases=Object.freeze(['sky','lighting','terrain-grid','terrain-inputs','pbr-soil','pbr-trail','pbr-rock','pbr-deposit','terrain-material','terrain-bed-depth','terrain-sectors','terrain-continuation','crossing','water','flora','torch','scenery','chapter-ornaments','pickups','instance','static-scenery','motes','level-final','unattributed'])
const phases=new Set(bridgePreparationPhases)
// A frame may execute multiple iterator.resume calls. Weak ownership does not
// extend the lifetime of diagnostic frame rows retained by the existing monitor.
const receipts=new WeakMap()
export function bridgePreparationProbe({clock=()=>performance.now(),active,event,link,chapter,quality}){
 let slice=null
 const mark=name=>{
  if(!slice)return
  const at=Math.max(slice.stamp,clock()),key=phases.has(name)?name:'unattributed'
  const elapsed=at-slice.stamp;slice.stamp=at
  slice.parts[key]=(slice.parts[key]??0)+elapsed
  if(elapsed>slice.max){slice.max=elapsed;slice.winner=key}
 }
 return Object.freeze({mark,
  upload(bytes){const row=active();if(!row)return;event('pontePbrUploads',(row.events?.pontePbrUploads??0)+1);event('pontePbrUploadBytes',(row.events?.pontePbrUploadBytes??0)+bytes)},
  step(fn){
   const row=active()
   if(!row||slice)return fn()
   const start=clock();slice={start,stamp:start,parts:Object.create(null),max:0,winner:null}
   try{return fn()}finally{
    mark('unattributed')
    const completed=slice;slice=null
    let frame=receipts.get(row)
    if(!frame){frame={parts:Object.create(null),total:0,slices:0,context:[],maxSlice:0,maxChild:0,winner:null};receipts.set(row,frame)}
    const duration=completed.stamp-completed.start
    frame.total+=duration;frame.slices++;frame.maxSlice=Math.max(frame.maxSlice,duration)
    if(completed.max>frame.maxChild){frame.maxChild=completed.max;frame.winner=completed.winner}
    for(const [key,ms] of Object.entries(completed.parts))frame.parts[key]=(frame.parts[key]??0)+ms
    const context=link+'/'+chapter+'/q'+quality
    if(!frame.context.includes(context)&&frame.context.length<3)frame.context.push(context)
    // Do not call monitor.mark here: its exclusive coarse stage remains intact.
    // The diagnostic event copier accepts a flat map of labels and scalars.
    event('ponteMontagemFilhosMs',frame.parts)
    event('ponteMontagemTotalMs',frame.total)
    event('ponteMontagemSlices',frame.slices)
    event('ponteMontagemContexto',frame.context.join(' | ').slice(0,96))
    event('ponteMontagemMaiorFatiaMs',frame.maxSlice)
    event('ponteMontagemMaiorFilhoMs',frame.maxChild)
    event('ponteMontagemMaiorFilho',frame.winner)
   }
  }
 })
}
// Native generator adapter preserves the iterator protocol, yield values and
// return/throw/cancel paths. No elapsed time is carried across suspension.
export function observeBridgePreparation(iterator,probe,label){
 if(!probe)return iterator
 return {next(value){try{return iterator.next(value)}finally{probe.mark(label)}},
  return(value){return iterator.return(value)},throw(error){return iterator.throw(error)},[Symbol.iterator](){return this}}
}
